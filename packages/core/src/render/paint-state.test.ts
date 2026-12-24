/**
 * Canvas state across a frame, on a context that keeps real state (transform,
 * clips, alpha, dash, paints and the save stack) and records what each drawing
 * call would paint with. Seeded random frames: no spec paints differently for
 * the ones before it, the layer cache gives the picture of a full paint, and a
 * draw that throws leaves nothing behind.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Random, random } from "../geometry/random.js";
import type { Matrix } from "../geometry/transform.js";
import { compose, IDENTITY } from "../geometry/transform.js";
import type {
	ClipRegion,
	DrawSpec,
	MarksSpec,
	Paint,
	ShapeSpec,
	StrokeStyle,
	TextSpec,
} from "../spec/types.js";
import { createCanvasRenderer, paintSpecs } from "./canvas-renderer.js";
import { createLayerCache, type LayerFrame } from "./layer-cache.js";
import { createPaintCache } from "./paint.js";

/** The state `save()` keeps, as far as the painters write it. */
interface State {
	transform: Matrix;
	clips: string[];
	dash: number[];
	props: Record<string, unknown>;
}

interface FakeCanvas {
	width: number;
	height: number;
	/** What is on the canvas: one entry per drawing call since it was cleared. */
	painted: string[];
	depth(): number;
	state(): State;
	ctx: CanvasRenderingContext2D;
}

const INITIAL = {
	globalAlpha: 1,
	fillStyle: "#000000",
	strokeStyle: "#000000",
	lineWidth: 1,
	lineCap: "butt",
	lineJoin: "miter",
	lineDashOffset: 0,
	font: "10px sans-serif",
	textAlign: "start",
	textBaseline: "alphabetic",
	letterSpacing: "0px",
};

const BAD_COLOR = "no-such-color";

function fakeCanvas(width = 200, height = 200): FakeCanvas {
	const initial = (): State => ({
		transform: IDENTITY,
		clips: [],
		dash: [],
		props: { ...INITIAL },
	});
	let state = initial();
	let stack: State[] = [];
	let path: string[] = [];
	const canvas = { width, height, painted: [] as string[] } as FakeCanvas;
	const paint = (op: string, ...args: unknown[]) => {
		canvas.painted.push(JSON.stringify([op, args, state]));
	};
	const gradient = (kind: string, ...args: number[]) => {
		const stops: unknown[] = [];
		return {
			toJSON: () => [kind, args, stops],
			addColorStop(offset: number, color: string) {
				if (color === BAD_COLOR) throw new SyntaxError("invalid colour");
				stops.push([offset, color]);
			},
		};
	};
	const methods: Record<string, unknown> = {
		canvas,
		save: () => stack.push(copyState(state)),
		restore: () => {
			state = stack.pop() ?? state;
		},
		reset: () => {
			state = initial();
			stack = [];
			path = [];
			canvas.painted.length = 0;
		},
		setTransform: (
			a: number,
			b: number,
			c: number,
			d: number,
			e: number,
			f: number,
		) => {
			state.transform = { a, b, c, d, e, f };
		},
		transform: (
			a: number,
			b: number,
			c: number,
			d: number,
			e: number,
			f: number,
		) => {
			state.transform = compose(state.transform, { a, b, c, d, e, f });
		},
		getTransform: () => state.transform,
		setLineDash: (dash: number[]) => {
			state.dash = [...dash];
		},
		beginPath: () => {
			path = [];
		},
		clip: () => {
			state.clips = [...state.clips, JSON.stringify([path, state.transform])];
		},
		fill: (p?: unknown) => paint("fill", p ?? path),
		stroke: (p?: unknown) => paint("stroke", p ?? path),
		fillRect: (...a: unknown[]) => paint("fillRect", a),
		strokeRect: (...a: unknown[]) => paint("strokeRect", a),
		fillText: (...a: unknown[]) => paint("fillText", a),
		strokeText: (...a: unknown[]) => paint("strokeText", a),
		clearRect: () => {
			canvas.painted.length = 0;
		},
		drawImage: (image: FakeCanvas, ...a: unknown[]) => {
			// A whole canvas pasted at the origin is its picture, exactly.
			const m = state.transform;
			const plain = JSON.stringify(m) === JSON.stringify(IDENTITY);
			if (plain && image.painted) canvas.painted.push(...image.painted);
			else paint("drawImage", image.painted, a);
		},
		measureText: (text: string) => ({ width: text.length * 5 }),
		createLinearGradient: (...a: number[]) => gradient("linear", ...a),
		createRadialGradient: (...a: number[]) => gradient("radial", ...a),
	};
	for (const op of ["moveTo", "lineTo", "bezierCurveTo", "rect", "closePath"])
		methods[op] = (...a: unknown[]) => path.push(JSON.stringify([op, a]));
	canvas.ctx = new Proxy(methods, {
		get: (target, key) =>
			key in target ? target[key as string] : state.props[key as string],
		set: (_, key, value) => {
			state.props[key as string] = value;
			return true;
		},
	}) as unknown as CanvasRenderingContext2D;
	canvas.depth = () => stack.length;
	canvas.state = () => state;
	return canvas;
}

function copyState(state: State): State {
	return { ...state, props: { ...state.props } };
}

const COLORS = ["#f00", "#0f0", "#00f", "rgba(1, 2, 3, 0.5)"] as const;
const CLIPS: (readonly ClipRegion[])[] = [
	[{ rings: [box(0, 0, 60)] }],
	[{ rings: [box(20, 20, 90)] }, { rings: [box(0, 0, 60)] }],
];

function box(x: number, y: number, size: number) {
	return [
		{ x, y },
		{ x: x + size, y },
		{ x: x + size, y: y + size },
		{ x, y: y + size },
		{ x, y },
	];
}

function randomPaint(r: Random): Paint {
	if (r() < 0.7) return pick(r, COLORS);
	return {
		kind: "linear",
		from: { x: 0, y: 0 },
		to: { x: 50, y: 50 },
		stops: [
			{ offset: 0, color: pick(r, COLORS) },
			{ offset: 1, color: pick(r, COLORS) },
		],
	};
}

const pick = <T>(r: Random, from: readonly T[]) =>
	from[r.int(0, from.length - 1)] as T;

const reveal = (r: Random) => (r() < 0.6 ? 1 : r() < 0.3 ? 0 : r());

function randomStyle(r: Random): StrokeStyle {
	return {
		stroke: r() < 0.3 ? "none" : randomPaint(r),
		strokeWidth: r.uniform(0, 5),
		fill: r() < 0.3 ? null : randomPaint(r),
		along:
			r() < 0.2 ? { colors: ["#111", "#222", "#333"], scope: "shape" } : null,
		opacity: r() < 0.5 ? 1 : r(),
		fillOpacity: r() < 0.5 ? 1 : r(),
		...(r() < 0.2 ? { strokeOpacity: r() } : {}),
		lineCap: pick(r, ["butt", "round", "square"] as const),
		lineJoin: pick(r, ["miter", "round", "bevel"] as const),
		dash: r() < 0.3 ? [3, 2] : null,
		dashOffset: r() < 0.5 ? 0 : 1.5,
	};
}

let nextId = 1;

function randomSpec(r: Random): DrawSpec {
	const id = nextId++;
	const clip = r() < 0.5 ? undefined : pick(r, CLIPS);
	const base = { id, zIndex: 0, progress: reveal(r), clip };
	const at = { x: r.uniform(0, 80), y: r.uniform(0, 80) };
	const kind = r.int(0, 3);
	if (kind === 0) {
		const spec: TextSpec = {
			...base,
			kind: "text",
			text: "label",
			at,
			rotation: r() < 0.5 ? 0 : r(),
			style: {
				fill: pick(r, COLORS),
				fontSize: 10,
				fontFamily: "sans-serif",
				fontWeight: 400,
				italic: false,
				align: pick(r, ["left", "center", "right"] as const),
				baseline: "middle",
				opacity: r() < 0.5 ? 1 : r(),
				letterSpacing: r() < 0.5 ? 0 : 2,
				...(r() < 0.4 ? { halo: { color: "#fff", width: 2 } } : {}),
			},
		};
		return spec;
	}
	if (kind === 1) {
		const count = r.int(1, 5);
		const each = <T>(make: () => T) => Array.from({ length: count }, make);
		const spec: MarksSpec = {
			...base,
			kind: "marks",
			shape:
				r() < 0.3
					? { kind: "outline", polylines: [box(-5, -5, 10)], closed: true }
					: { kind: "circle" },
			count,
			centers: Float64Array.from(
				each(() => [r.uniform(0, 80), r.uniform(0, 80)]).flat(),
			),
			extents: Float64Array.from(each(() => r.uniform(1, 8))),
			fills: r() < 0.5 ? pick(r, COLORS) : each(() => pick(r, COLORS)),
			alphas: r() < 0.7 ? null : Float32Array.from(each(() => r())),
			style: { ...randomStyle(r), fill: null, along: null },
			bounds: { minX: -10, minY: -10, maxX: 100, maxY: 100 },
			...(r() < 0.3 ? { strokes: each(() => pick(r, COLORS)) } : {}),
			...(r() < 0.3
				? { dashes: each(() => (r() < 0.5 ? null : [r.int(1, 4), 1])) }
				: {}),
			...(r() < 0.3
				? { strokeWidths: Float32Array.from(each(() => r.uniform(0, 5))) }
				: {}),
		};
		return spec;
	}
	const polylines = [box(at.x, at.y, r.uniform(5, 40))];
	const spec: ShapeSpec = {
		...base,
		kind: "shape",
		polylines,
		closed: r() < 0.7,
		fillFrom: 0,
		style: randomStyle(r),
		...(r() < 0.3
			? { write: { pieces: [0], lagRatio: 0.2, outlineWidth: 1 } }
			: {}),
		...(r() < 0.3
			? {
					local: {
						polylines,
						transform: { a: 0, b: 2, c: -2, d: 0, e: 3, f: 4 },
					},
				}
			: {}),
	};
	return spec;
}

const VIEW: Matrix = { a: 1.5, b: 0, c: 0, d: -1.5, e: 10, f: 190 };
const viewport = { x: 0, y: 0, width: 200, height: 200 };

/** What `specs` paint on a clean canvas under {@link VIEW}. */
function paintAll(specs: readonly DrawSpec[]): FakeCanvas {
	const canvas = fakeCanvas();
	const v = VIEW;
	canvas.ctx.setTransform(v.a, v.b, v.c, v.d, v.e, v.f);
	paintSpecs(canvas.ctx, specs, new Map(), createPaintCache(), VIEW, {
		viewport,
	});
	return canvas;
}

describe("canvas state", () => {
	it("no spec paints differently for the ones painted before it", () => {
		for (let seed = 1; seed <= 200; seed++) {
			const r = random(seed);
			const specs = Array.from({ length: 12 }, () => randomSpec(r));
			const together = paintAll(specs);
			const alone = specs.flatMap((spec) => paintAll([spec]).painted);
			expect(together.painted, `seed ${seed}`).toEqual(alone);
			expect(together.depth(), `seed ${seed}`).toBe(0);
			expect(together.state(), `seed ${seed}`).toEqual({
				...fakeCanvas().state(),
				transform: VIEW,
			});
		}
	});
});

describe("the layer cache", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it.each([
		["cheap", 0],
		["expensive", 10],
	])(
		"gives a full paint's picture over random edits of a %s scene",
		(_, ms) => {
			let blits = 0;
			for (let seed = 1; seed <= 20; seed++) {
				const r = random(seed);
				let time = 0;
				const layers = createLayerCache({
					surface: (width, height) => {
						const canvas = fakeCanvas(width, height);
						return { canvas: canvas as never, ctx: canvas.ctx };
					},
					repaint: () => {},
					now: () => {
						time += ms;
						return time;
					},
				});
				const canvas = fakeCanvas();
				let specs = Array.from({ length: 45 }, () => randomSpec(r));
				let view: Matrix = VIEW;
				let fill = "#fff";
				for (let step = 0; step < 25; step++) {
					const edit = r();
					if (edit < 0.6) {
						// Mostly near the end, where a still prefix is worth keeping.
						const i = r() < 0.8 ? r.int(38, specs.length - 1) : r.int(0, 37);
						specs = specs.with(i, randomSpec(r));
					} else if (edit < 0.7) specs = [...specs, randomSpec(r)];
					else if (edit < 0.75) specs = specs.slice(0, 40);
					else if (edit < 0.9) view = { ...view, e: view.e + 1 };
					else if (edit < 0.95) fill = fill === "#fff" ? "#000" : "#fff";
					const paints = createPaintCache();
					const frame: LayerFrame = {
						specs,
						view,
						width: 200,
						height: 200,
						key: [fill],
						background: (ctx) => {
							ctx.setTransform(1, 0, 0, 1, 0, 0);
							ctx.clearRect(0, 0, 200, 200);
							ctx.fillStyle = fill;
							ctx.fillRect(0, 0, 200, 200);
						},
						draw: (ctx, from, to) =>
							paintSpecs(ctx, specs, new Map(), paints, view, {
								viewport,
								from,
								to,
							}),
					};
					if (layers.paint(canvas.ctx, frame) === "blit") {
						// A moved copy stands in until the view is still.
						blits++;
						vi.runAllTimers();
						expect(layers.paint(canvas.ctx, frame)).toBe("full");
					}
					const full = fakeCanvas();
					frame.background(full.ctx);
					full.ctx.setTransform(view.a, view.b, view.c, view.d, view.e, view.f);
					frame.draw(full.ctx, 0, specs.length);
					expect(canvas.painted, `seed ${seed}, step ${step}`).toEqual(
						full.painted,
					);
				}
			}
			if (ms > 0) expect(blits).toBeGreaterThan(0);
		},
	);
});

describe("a draw that throws", () => {
	it("leaves no clip or saved state for the next frame", () => {
		const good = clippedSquare("#f00");
		const bad = clippedSquare({
			kind: "linear",
			from: { x: 0, y: 0 },
			to: { x: 1, y: 1 },
			stops: [{ offset: 0, color: BAD_COLOR }],
		});
		const canvas = fakeCanvas();
		const renderer = createCanvasRenderer({
			canvas: Object.assign(canvas, {
				getContext: () => canvas.ctx,
			}) as unknown as HTMLCanvasElement,
		});
		const frame = (specs: DrawSpec[]) => {
			renderer.setFrame(specs);
			renderer.paint();
		};
		frame([good]);
		const picture = [...canvas.painted];
		expect(() => frame([good, bad])).toThrow(SyntaxError);
		frame([{ ...good }]);
		expect(canvas.painted).toEqual(picture);
		expect(canvas.depth()).toBe(0);
	});
});

/** A clipped square filled with `fill`. */
function clippedSquare(fill: Paint): ShapeSpec {
	return {
		kind: "shape",
		id: nextId++,
		zIndex: 0,
		polylines: [box(10, 10, 30)],
		closed: true,
		fillFrom: 0,
		style: { ...randomStyle(random(1)), stroke: "none", fill, opacity: 1 },
		progress: 1,
		clip: CLIPS[0],
	};
}
