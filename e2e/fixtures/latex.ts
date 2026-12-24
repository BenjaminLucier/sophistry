import {
	createScene,
	group,
	type Point,
	type Scene,
	text,
} from "@sophistry/core";
import {
	type MathTexNode,
	type MathTexProps,
	mathTex,
	mathTransform,
	type PlacedPart,
} from "@sophistry/core/latex";
import katex from "katex";

/**
 * Hooks for `latex.spec.ts`: each draws a formula with the public API and
 * reads back where its pixels landed. Boxes are in device pixels of the
 * canvas, y down.
 */

export interface PixelBox {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/** How a formula is shown; what is left out takes the library's default. */
export interface Shown {
	tex: string;
	fontSize?: number;
	scale?: number;
	rotation?: number;
	x?: number;
	y?: number;
	displayMode?: boolean;
	yUp?: boolean;
	/** Scale of a group around the formula. */
	groupScale?: number;
}

type Channel = "ink" | "red" | "black";

const WIDTH = 640;
const HEIGHT = 400;
const UNITS = 16;

const stages: Record<string, Scene> = {};

/** A white stage, emptied; one per orientation. */
function stage(yUp = true): Scene {
	const key = String(yUp);
	let scene = stages[key];
	if (!scene) {
		const host = document.createElement("div");
		host.style.cssText = `width:${WIDTH}px;height:${HEIGHT}px`;
		const canvas = document.createElement("canvas");
		// The first context decides: painted by the CPU from the start, a picture
		// does not change its anti-aliasing after a few reads.
		canvas.getContext("2d", { willReadFrequently: true });
		host.append(canvas);
		document.getElementById("root")?.append(host);
		scene = createScene({
			canvas,
			units: UNITS,
			background: "#ffffff",
			yUp,
		});
		stages[key] = scene;
	}
	for (const child of [...scene.root.children]) child.dispose();
	return scene;
}

const painted = () =>
	new Promise<void>((resolve) =>
		requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
	);

function pixels(scene: Scene): ImageData {
	const canvas = scene.canvas as HTMLCanvasElement;
	const context = canvas.getContext("2d") as CanvasRenderingContext2D;
	return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** Whether a pixel over white belongs to `channel`, faint edges included. */
function matches(data: Uint8ClampedArray, i: number, channel: Channel) {
	const [r, g, b] = [data[i], data[i + 1], data[i + 2]] as number[];
	if (channel === "red") return r - Math.max(g, b) > 8;
	if (channel === "black") return r < 247 && Math.abs(r - g) <= 8;
	return Math.min(r, g, b) < 247;
}

function inkBox(image: ImageData, channel: Channel = "ink"): PixelBox | null {
	const { data, width, height } = image;
	const box = { left: width, top: height, right: 0, bottom: 0 };
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (!matches(data, (y * width + x) * 4, channel)) continue;
			box.left = Math.min(box.left, x);
			box.right = Math.max(box.right, x + 1);
			box.top = Math.min(box.top, y);
			box.bottom = Math.max(box.bottom, y + 1);
		}
	}
	return box.right > box.left ? box : null;
}

/** A box in scene units on the canvas. */
function toPixels(
	scene: Scene,
	box: { minX: number; minY: number; maxX: number; maxY: number } | null,
): PixelBox | null {
	if (!box) return null;
	const view = scene.canonicalView.peek();
	const x = [box.minX, box.maxX].map((value) => view.a * value + view.e);
	const y = [box.minY, box.maxY].map((value) => view.d * value + view.f);
	return {
		left: Math.min(...x),
		right: Math.max(...x),
		top: Math.min(...y),
		bottom: Math.max(...y),
	};
}

function union(boxes: (PixelBox | null)[]): PixelBox | null {
	const some = boxes.filter((box) => box !== null);
	if (some.length === 0) return null;
	return {
		left: Math.min(...some.map((box) => box.left)),
		top: Math.min(...some.map((box) => box.top)),
		right: Math.max(...some.map((box) => box.right)),
		bottom: Math.max(...some.map((box) => box.bottom)),
	};
}

/** Adds the formula and waits until it is on the canvas. */
async function show(
	shown: Shown,
	extra: MathTexProps | object = {},
): Promise<{ scene: Scene; node: MathTexNode }> {
	const { groupScale, yUp, ...props } = shown;
	const scene = stage(yUp);
	const node = mathTex.create({ fill: "#000000", ...props, ...extra });
	scene.add(
		groupScale === undefined
			? node
			: group.create({ scale: groupScale, children: [node] }),
	);
	await node.ready();
	await painted();
	return { scene, node };
}

/** The reported box of a formula and the box of the pixels it painted. */
async function boundsAndInk(shown: Shown) {
	const { scene, node } = await show(shown);
	return {
		bounds: toPixels(scene, node.bounds()),
		ink: inkBox(pixels(scene)),
	};
}

/** What `partFill` paints red next to the boxes `partBounds` gives the same parts. */
async function selectPart(shown: Shown, char: string) {
	const { scene, node } = await show(shown, {
		partFill: { [char]: "#ff0000" },
	});
	const parts = node.parts();
	const image = pixels(scene);
	return {
		chars: parts.map((part) => part.char ?? part.kind),
		red: inkBox(image, "red"),
		bounds: union(
			parts.map((part, index) =>
				part.char === char ? toPixels(scene, node.partBounds(index)) : null,
			),
		),
	};
}

/**
 * A line of text with a formula set into it: the bottom of the text's own
 * letters (black) and of the formula's red ones. Neither goes below the
 * baseline, so the two bottoms are the two baselines.
 */
async function baselines(options: {
	tex: string;
	fontSize: number;
	yUp?: boolean;
	groupScale?: number;
}) {
	const scene = stage(options.yUp);
	const formula = mathTex.create({
		tex: options.tex,
		fontSize: options.fontSize,
		fill: "#ffffff",
	});
	const line = text.create({
		text: ["HH ", { inline: formula }, " HH"],
		fontSize: options.fontSize,
		color: "#000000",
	});
	scene.add(group.create({ scale: options.groupScale ?? 1, children: [line] }));
	await formula.ready();
	await painted();
	const image = pixels(scene);
	return {
		text: inkBox(image, "black")?.bottom,
		formula: inkBox(image, "red")?.bottom,
	};
}

type Outlined = Pick<PlacedPart, "polylines">;

const closedLines = (parts: readonly Outlined[]) =>
	parts.flatMap((part) =>
		part.polylines.map((line) => [...line, line[0] as (typeof line)[number]]),
	);

/** Distance from a point to the nearest segment of any of the lines. */
function distanceTo(lines: readonly Point[][], point: Point): number {
	let nearest = Number.POSITIVE_INFINITY;
	for (const line of lines) {
		for (let i = 1; i < line.length; i++) {
			const [a, b] = [line[i - 1], line[i]] as [Point, Point];
			const [dx, dy] = [b.x - a.x, b.y - a.y];
			const along = (point.x - a.x) * dx + (point.y - a.y) * dy;
			const t = Math.min(1, Math.max(0, along / (dx * dx + dy * dy || 1)));
			nearest = Math.min(
				nearest,
				Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy),
			);
		}
	}
	return nearest;
}

/** How far any point of either set of outlines is from the other set, in scene units. */
function deviation(a: readonly Outlined[], b: readonly Outlined[]): number {
	const [first, second] = [closedLines(a), closedLines(b)];
	let furthest = 0;
	for (const [from, to] of [
		[first, second],
		[second, first],
	] as const) {
		for (const point of from.flat()) {
			furthest = Math.max(furthest, distanceTo(to, point));
		}
	}
	return furthest;
}

/** The largest difference of any colour channel between two images. */
function largestDifference(a: ImageData, b: ImageData): number {
	let largest = 0;
	for (let i = 0; i < a.data.length; i++) {
		largest = Math.max(
			largest,
			Math.abs((a.data[i] as number) - (b.data[i] as number)),
		);
	}
	return largest;
}

/** A morph at both ends, against the two formulas drawn on their own. */
async function morphEnds(
	from: string,
	to: string,
	mismatch?: "fade" | "morph",
) {
	const ends = [];
	for (const [blend, tex] of [
		[0, from],
		[1, to],
	] as const) {
		// One node per part, as the morph draws it: a rasteriser may smooth one
		// large path otherwise than the same outlines in several.
		const alone = await show({ tex }, { partFill: () => "#000000" });
		const expected = pixels(alone.scene);
		const parts = alone.node.parts();
		const scene = stage();
		const morph = scene.add(
			mathTransform.create({ from, to, blend, mismatch, fill: "#000000" }),
		);
		await morph.ready();
		await painted();
		const visible = morph.morphedParts().filter((part) => part.opacity > 0);
		ends.push({
			difference: largestDifference(expected, pixels(scene)),
			painted: inkBox(expected) !== null,
			deviation: deviation(visible, parts),
		});
	}
	return ends;
}

/**
 * Starts a formula and changes it at once. Reports what was typeset and,
 * when `settle` runs, the outcome beside the last formula drawn on its own.
 */
function changeWhileLoading(sources: readonly string[]) {
	const scene = stage();
	const typeset: string[] = [];
	const node = scene.add(
		mathTex.create({
			tex: sources[0],
			fill: "#000000",
			onTypeset: (placed) =>
				typeset.push(placed.parts.map((part) => part.char).join("")),
		}),
	);
	scene.commit();
	for (const tex of sources.slice(1)) {
		node.update({ tex });
		scene.commit();
	}
	return {
		look: async () => {
			await painted();
			return { ink: inkBox(pixels(scene)), pending: node.pending() };
		},
		settle: async () => {
			await node.ready();
			await painted();
			const image = pixels(scene);
			const alone = await show({ tex: sources.at(-1) as string });
			return {
				typeset,
				difference: largestDifference(image, pixels(alone.scene)),
			};
		},
	};
}

/** Changes a formula that is already up; `next` is held back by the caller. */
async function replace(first: string, next: string) {
	const { scene, node } = await show({ tex: first });
	const before = pixels(scene);
	node.update({ tex: next });
	scene.commit();
	const pending = node.pending();
	const kept = largestDifference(before, pixels(scene)) === 0;
	await node.ready();
	await painted();
	const after = pixels(scene);
	const alone = await show({ tex: next });
	return {
		pending,
		kept,
		difference: largestDifference(after, pixels(alone.scene)),
	};
}

/** Status, parts and red ink of a formula that has nothing or no valid TeX. */
async function outcome(tex: string) {
	const errors: string[] = [];
	const { scene, node } = await show(
		{ tex },
		{ onError: (error: unknown) => errors.push(String(error)) },
	);
	const image = pixels(scene);
	return {
		status: node.status.peek(),
		parts: node.parts().length,
		bounds: toPixels(scene, node.bounds()),
		ink: inkBox(image),
		red: inkBox(image, "red"),
		errors,
	};
}

/**
 * KaTeX's own rendering of the formulas in the page, one absolute box each,
 * and the same formulas on the canvas with the same top-left and size.
 * `compareWithKatex` takes a screenshot of the first.
 */
const CELL = { width: WIDTH, height: 320, fontSize: 48, inset: 24 };

function renderKatex(formulas: readonly string[]) {
	const sheet = document.createElement("div");
	sheet.id = "katex-sheet";
	sheet.style.cssText = `position:absolute;left:0;top:0;width:${CELL.width}px;height:${CELL.height * formulas.length}px;background:#fff;color:#000;z-index:9`;
	formulas.forEach((tex, index) => {
		const cell = document.createElement("div");
		cell.style.cssText = `position:absolute;left:${CELL.inset}px;top:${index * CELL.height + CELL.inset}px;font-size:${CELL.fontSize}px;line-height:normal;white-space:nowrap;width:max-content`;
		katex.render(tex, cell, { displayMode: true, output: "html" });
		// Display maths brings block margins; the canvas starts at the box.
		const block = cell.querySelector<HTMLElement>(".katex-display");
		if (block) block.style.margin = "0";
		sheet.append(cell);
	});
	document.body.append(sheet);
	return document.fonts.ready.then(() => {});
}

/**
 * For each formula, the share of dark pixels in either picture with no dark
 * pixel of the other within `reach` pixels.
 */
async function compareWithKatex(
	formulas: readonly string[],
	screenshot: string,
	reach: number,
) {
	const response = await fetch(`data:image/png;base64,${screenshot}`);
	const bitmap = await createImageBitmap(await response.blob());
	const sheet = document.createElement("canvas");
	sheet.width = bitmap.width;
	sheet.height = bitmap.height;
	const context = sheet.getContext("2d") as CanvasRenderingContext2D;
	context.drawImage(bitmap, 0, 0);
	const cells = [...document.querySelectorAll("#katex-sheet .katex-html")].map(
		(element, index) => {
			const box = element.getBoundingClientRect();
			return {
				left: box.left + scrollX,
				top: box.top + scrollY - index * CELL.height,
			};
		},
	);

	const result: { tex: string; stray: number; dark: number }[] = [];
	const unit = WIDTH / UNITS;
	for (const [index, tex] of formulas.entries()) {
		const at = cells[index] as { left: number; top: number };
		const { scene, node } = await show({ tex, fontSize: CELL.fontSize / unit });
		const placed = node.placed();
		if (!placed) throw new Error(`no formula for ${tex}`);
		node.update({
			x: at.left / unit - UNITS / 2 + placed.width / 2,
			y: (HEIGHT / 2 - at.top) / unit - placed.height / 2,
		});
		await painted();
		const size = { width: CELL.width, height: CELL.height };
		const canvas = scene.canvas as HTMLCanvasElement;
		const own = (
			canvas.getContext("2d") as CanvasRenderingContext2D
		).getImageData(0, 0, size.width, size.height);
		const theirs = context.getImageData(
			0,
			index * CELL.height,
			size.width,
			size.height,
		);
		const a = darkPixels(own);
		const b = darkPixels(theirs);
		const lonely =
			lonelyPixels(a, b, size, reach) + lonelyPixels(b, a, size, reach);
		const dark = count(a) + count(b);
		result.push({ tex, dark, stray: lonely / Math.max(1, dark) });
	}
	return result;
}

function darkPixels(image: ImageData): Uint8Array {
	const dark = new Uint8Array(image.width * image.height);
	for (let i = 0; i < dark.length; i++) {
		if ((image.data[i * 4 + 1] as number) < 128) dark[i] = 1;
	}
	return dark;
}

const count = (dark: Uint8Array) => dark.reduce((sum, value) => sum + value, 0);

function lonelyPixels(
	of: Uint8Array,
	among: Uint8Array,
	size: { width: number; height: number },
	reach: number,
): number {
	let lonely = 0;
	for (let y = 0; y < size.height; y++) {
		for (let x = 0; x < size.width; x++) {
			if (!of[y * size.width + x]) continue;
			let near = false;
			for (let dy = -reach; dy <= reach && !near; dy++) {
				for (let dx = -reach; dx <= reach && !near; dx++) {
					const column = x + dx;
					if (column < 0 || column >= size.width) continue;
					near = among[(y + dy) * size.width + column] === 1;
				}
			}
			if (!near) lonely++;
		}
	}
	return lonely;
}

export const latexHooks = {
	boundsAndInk,
	selectPart,
	baselines,
	morphEnds,
	changeWhileLoading,
	replace,
	outcome,
	renderKatex,
	compareWithKatex,
};
