/**
 * Placement and bounds of a formula from its measurement on: clipping, em
 * scaling, centring, the matrix grid and the two ends of a morph. The
 * measurement itself comes from a browser's layout, so here it is made up.
 */

import { describe, expect, it, vi } from "vitest";
import { boundsOf, unionBounds } from "../geometry/bounds.js";
import type { Bounds, Point, Polyline } from "../geometry/index.js";
import { random } from "../geometry/random.js";
import { placeOutline } from "./latex.js";
import { matrixLayout } from "./matrix.js";
import type { MeasuredSvg, Measurement, PixelRect } from "./measure.js";
import { HOST_FONT_SIZE, intersect } from "./measure.js";
import type { MorphedPart } from "./morph.js";
import { morphLatex } from "./morph.js";
import type { LatexOutline } from "./outline.js";
import { outlineLatex } from "./outline.js";
import type { PlacedLatex } from "./placed.js";

let measurement: Measurement;
vi.mock("./measure.js", async (original) => ({
	...(await original<typeof import("./measure.js")>()),
	measureLatex: () => Promise.resolve(measurement),
}));

type Random = ReturnType<typeof random>;

function rect(rng: Random): PixelRect {
	return {
		x: rng.uniform(-300, 300),
		y: rng.uniform(-300, 300),
		width: rng.uniform(1, 400),
		height: rng.uniform(1, 400),
	};
}

function svg(rng: Random, clip: PixelRect | null): MeasuredSvg {
	const points = Array.from(
		{ length: rng.int(3, 8) },
		() => `${rng.uniform(-50, 50)} ${rng.uniform(-50, 50)}`,
	);
	return {
		kind: "svg",
		d: `M${points.join("L")}Z`,
		matrix: [
			rng.uniform(0.5, 4),
			0,
			rng.uniform(-1, 1),
			rng.uniform(0.5, 4),
			rng.uniform(-100, 100),
			rng.uniform(-100, 100),
		],
		clip,
	};
}

function expectInside(box: Bounds, around: Bounds, slack = 1e-9) {
	expect(box.minX).toBeGreaterThanOrEqual(around.minX - slack);
	expect(box.minY).toBeGreaterThanOrEqual(around.minY - slack);
	expect(box.maxX).toBeLessThanOrEqual(around.maxX + slack);
	expect(box.maxY).toBeLessThanOrEqual(around.maxY + slack);
}

describe("outlineLatex", () => {
	it("keeps every part inside its clip, in ems, with a box around its outline", async () => {
		const rng = random(7);
		for (let run = 0; run < 100; run++) {
			const clip = rect(rng);
			measurement = {
				atoms: [svg(rng, clip)],
				box: { x: 0, y: 0, width: 600, height: 200 },
				baseline: 150,
			};
			const outline = await outlineLatex(`clip ${run}`);
			expect(outline.width).toBeCloseTo(600 / HOST_FONT_SIZE, 12);
			expect(outline.height).toBeCloseTo(200 / HOST_FONT_SIZE, 12);
			expect(outline.baseline).toBeCloseTo(150 / HOST_FONT_SIZE, 12);
			for (const part of outline.parts) {
				expect(part.box).toEqual(boundsOf(part.polylines));
				expectInside(part.box, {
					minX: clip.x / HOST_FONT_SIZE,
					minY: clip.y / HOST_FONT_SIZE,
					maxX: (clip.x + clip.width) / HOST_FONT_SIZE,
					maxY: (clip.y + clip.height) / HOST_FONT_SIZE,
				});
			}
		}
	});

	it("drops a part that its clip hides", async () => {
		const hidden = { x: 0, y: 0, width: 0, height: 0 };
		measurement = {
			atoms: [svg(random(1), hidden), svg(random(2), null)],
			box: { x: 0, y: 0, width: 10, height: 10 },
		};
		expect((await outlineLatex("hidden")).parts).toHaveLength(1);
	});
});

describe("intersect", () => {
	it("is the same either way round and lies inside both", () => {
		const rng = random(11);
		for (let run = 0; run < 200; run++) {
			const [a, b] = [rect(rng), rect(rng)];
			const both = intersect(a, b);
			expect(intersect(b, a)).toEqual(both);
			if (both.width === 0) continue;
			for (const one of [a, b]) {
				expect(intersect(one, both).width).toBeCloseTo(both.width, 9);
				expect(intersect(one, both).height).toBeCloseTo(both.height, 9);
			}
		}
	});
});

/** A formula of random triangles: `chars` names them, so two formulas share some. */
function formula(rng: Random, chars: readonly string[]): LatexOutline {
	const width = rng.uniform(1, 8);
	const height = rng.uniform(0.5, 3);
	return {
		width,
		height,
		baseline: height * 0.7,
		parts: chars.map((char) => {
			const ring: Polyline = Array.from({ length: 3 }, () => ({
				x: rng.uniform(0, width),
				y: rng.uniform(0, height),
			}));
			ring.push({ ...(ring[0] as Point) });
			return {
				kind: "glyph" as const,
				char,
				polylines: [ring],
				box: boundsOf([ring]),
			};
		}),
	};
}

describe("placeOutline", () => {
	it("centres the formula, turns y up and keeps each part's box on its outline", () => {
		const rng = random(5);
		for (let run = 0; run < 100; run++) {
			const source = formula(rng, ["a", "b", "c"]);
			const scale = rng.uniform(0.1, 3);
			const placed = placeOutline(source, scale);
			expect(placed.width).toBeCloseTo(source.width * scale, 12);
			expect(placed.height).toBeCloseTo(source.height * scale, 12);
			expect(placed.baseline).toBeCloseTo(-0.2 * source.height * scale, 9);
			placed.parts.forEach((part, i) => {
				const from = source.parts[i]?.box as Bounds;
				expect(part.box).toEqual(boundsOf(part.polylines));
				expect(part.box.minX).toBeCloseTo(
					(from.minX - source.width / 2) * scale,
					9,
				);
				expect(part.box.maxY).toBeCloseTo(
					(source.height / 2 - from.minY) * scale,
					9,
				);
				expectInside(part.box, {
					minX: -placed.width / 2,
					minY: -placed.height / 2,
					maxX: placed.width / 2,
					maxY: placed.height / 2,
				});
			});
		}
	});
});

describe("morphLatex ends", () => {
	const visible = (parts: MorphedPart[]) =>
		parts
			.filter((part) => part.opacity > 0)
			.map((part) => boundsOf(part.polylines))
			.sort((a, b) => a.minX - b.minX);
	const boxes = (placed: PlacedLatex) =>
		placed.parts.map((part) => part.box).sort((a, b) => a.minX - b.minX);

	it.each(["fade", "morph"] as const)(
		"draws exactly the first formula at 0 and the second at 1 (mismatch %s)",
		(mismatch) => {
			const rng = random(23);
			const chars = ["a", "b", "c", "2", "+"];
			for (let run = 0; run < 100; run++) {
				const some = () => chars.filter(() => rng.chance(0.6));
				const from = placeOutline(formula(rng, some()), 1);
				const to = placeOutline(formula(rng, some()), 1.4);
				const morph = morphLatex(from, to, { mismatch });
				for (const [t, end] of [
					[0, from],
					[1, to],
				] as const) {
					const drawn = visible(morph(t));
					const wanted = boxes(end);
					expect(drawn).toHaveLength(wanted.length);
					drawn.forEach((box, i) => {
						expectInside(box, wanted[i] as Bounds, 1e-6);
						expectInside(wanted[i] as Bounds, box, 1e-6);
					});
				}
			}
		},
	);
});

describe("matrixLayout bounds", () => {
	it("is as large as its brackets, which enclose every entry", () => {
		const rng = random(3);
		for (let run = 0; run < 100; run++) {
			const rows = Array.from({ length: rng.int(1, 5) }, () =>
				Array.from({ length: rng.int(1, 5) }, () => rng.uniform(-99, 99)),
			);
			const layout = matrixLayout(rows, {
				center: { x: rng.uniform(-3, 3), y: rng.uniform(-3, 3) },
				fontSize: rng.uniform(0.2, 2),
				brackets: rng.chance(0.5) ? "round" : "square",
			});
			const brackets = layout.brackets as NonNullable<typeof layout.brackets>;
			const box = unionBounds(
				boundsOf([brackets.left]),
				boundsOf([brackets.right]),
			) as Bounds;
			expect(layout.width).toBeCloseTo(box.maxX - box.minX, 9);
			expect(layout.height).toBeCloseTo(box.maxY - box.minY, 9);
			for (const { x, y } of layout.cells)
				expectInside({ minX: x, minY: y, maxX: x, maxY: y }, box);
		}
	});

	it.each([
		["no rows", []],
		["one row without entries", [[]]],
	])("draws upright brackets one line tall for %s", (_name, rows) => {
		const layout = matrixLayout(rows);
		expect(layout.cells).toEqual([]);
		expect(layout.height).toBeCloseTo(matrixLayout([[1]]).height, 12);
		const { left } = layout.brackets as NonNullable<typeof layout.brackets>;
		const [top, , bottom] = left;
		expect((top as Point).y).toBeGreaterThan((bottom as Point).y);
	});
});
