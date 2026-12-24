/**
 * `curveLabel`: a formula beside a graph at one input, off the curve along
 * its normal, following `x`, the graph's function and the axes. KaTeX cannot
 * lay anything out outside a browser, so the outline is a fake with one
 * unit-wide glyph per character.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axes } from "../coords/axes.js";
import { functionGraph } from "../coords/function-graph.js";
import { track } from "../reactive/track.js";
import type { Scene } from "../scene/scene.js";
import { createScene } from "../scene/scene.js";
import type { SceneNode } from "../scene/types.js";
import type { ShapeSpec } from "../spec/types.js";
import { curveLabel } from "./curve-label.js";
import type { LatexOutline } from "./outline.js";

const fake = (tex: string): LatexOutline => ({
	parts: [...tex].map((char, index) => ({
		kind: "glyph" as const,
		box: { minX: index, minY: 0, maxX: index + 1, maxY: 1 },
		char,
		polylines: [
			[
				{ x: index, y: 0 },
				{ x: index + 1, y: 0 },
				{ x: index + 1, y: 1 },
				{ x: index, y: 1 },
			],
		],
	})),
	width: tex.length,
	height: 1,
});

vi.mock("./outline.js", () => ({
	latexOutline: vi.fn(async (tex: string) => fake(tex)),
}));

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

let scene: Scene;

beforeEach(() => {
	scene = createScene({
		headless: true,
		size: { width: 1000, height: 500 },
		units: 10,
	});
});
afterEach(() => scene.dispose());

/** Data 0..10 by 0..100 in a 10 by 5 box: the line y = 10x is scene (x - 5, x / 2 - 2.5), through the origin at x = 5. */
async function mount(children: SceneNode[]) {
	scene.add(
		axes.create({
			xRange: [0, 10],
			yRange: [0, 100],
			width: 10,
			height: 5,
			axis: { numbers: false },
			children,
		}),
	);
	scene.commit();
	await tick();
	scene.commit();
	await tick();
	scene.commit();
}

function shapes(): ShapeSpec[] {
	return scene
		.snapshot()
		.filter((spec): spec is ShapeSpec => spec.kind === "shape");
}

/** The label's glyph box (a shape drawn from the fake outline, one unit tall before scaling). */
function labelBox(tex: string) {
	const label = shapes().find((spec) => spec.polylines.length === tex.length);
	if (!label) return null;
	const points = label.polylines.flat();
	return {
		minX: Math.min(...points.map((p) => p.x)),
		maxX: Math.max(...points.map((p) => p.x)),
		minY: Math.min(...points.map((p) => p.y)),
		maxY: Math.max(...points.map((p) => p.y)),
	};
}

/** Distance from the point to the line y = x / 2 through the scene units. */
const lineDistance = (x: number, y: number) =>
	Math.abs(0.5 * x - y) / Math.hypot(0.5, 1);

describe("curveLabel", () => {
	it("sits above the curve, off the line, and not centred on it", async () => {
		const graph = functionGraph.create({ function: (x) => 10 * x });
		await mount([
			graph,
			curveLabel.create({ graph, x: 5, tex: "abcd", fontSize: 0.5 }),
		]);
		const box = labelBox("abcd");
		expect(box).not.toBeNull();
		const b = box as NonNullable<typeof box>;
		const centre = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
		// The curve point at x = 5 is the scene origin; the label is up and
		// away from it, and its nearest corner is a gap from the line.
		expect(centre.y).toBeGreaterThan(0.1);
		const nearest = Math.min(
			...[
				[b.minX, b.minY],
				[b.maxX, b.minY],
				[b.minX, b.maxY],
				[b.maxX, b.maxY],
			].map(([px, py]) => lineDistance(px as number, py as number)),
		);
		expect(nearest).toBeCloseTo(0.15, 3);
	});

	it("sits below the curve for side below", async () => {
		const graph = functionGraph.create({ function: (x) => 10 * x });
		await mount([
			graph,
			curveLabel.create({
				graph,
				x: 5,
				tex: "abcd",
				fontSize: 0.5,
				side: "below",
			}),
		]);
		const b = labelBox("abcd");
		expect(b).not.toBeNull();
		expect(((b?.minY ?? 0) + (b?.maxY ?? 0)) / 2).toBeLessThan(-0.1);
	});

	it("follows x", async () => {
		const graph = functionGraph.create({ function: (x) => 10 * x });
		const x = track(2);
		await mount([graph, curveLabel.create({ graph, x, tex: "abcd" })]);
		const before = labelBox("abcd");
		x.set(8);
		scene.commit();
		await tick();
		scene.commit();
		const after = labelBox("abcd");
		expect((after?.minX ?? 0) - (before?.minX ?? 0)).toBeCloseTo(6, 3);
	});

	it("follows the graph's function", async () => {
		const graph = functionGraph.create({ function: (x) => 10 * x });
		await mount([graph, curveLabel.create({ graph, x: 5, tex: "abcd" })]);
		const before = labelBox("abcd");
		graph.set("function", (x: number) => 20 * x);
		scene.commit();
		await tick();
		scene.commit();
		const after = labelBox("abcd");
		expect((after?.minY ?? 0) - (before?.minY ?? 0)).toBeGreaterThan(1);
	});

	it("draws a halo by default and none for halo false", async () => {
		const graph = functionGraph.create({ function: (x) => 10 * x });
		await mount([graph, curveLabel.create({ graph, x: 5, tex: "abcd" })]);
		const withHalo = shapes().filter((spec) => spec.polylines.length === 4);
		const bare = functionGraph.create({ function: (x) => 10 * x });
		scene.dispose();
		scene = createScene({
			headless: true,
			size: { width: 1000, height: 500 },
			units: 10,
		});
		await mount([
			bare,
			curveLabel.create({ graph: bare, x: 5, tex: "abcd", halo: false }),
		]);
		const without = shapes().filter((spec) => spec.polylines.length === 4);
		expect(withHalo.length).toBe(without.length + 1);
	});

	it("draws nothing where the graph is undefined", async () => {
		const graph = functionGraph.create({
			function: (x) => (x > 6 ? Number.NaN : 10 * x),
		});
		await mount([graph, curveLabel.create({ graph, x: 8, tex: "abcd" })]);
		expect(labelBox("abcd")).toBeNull();
	});

	it("throws outside a coordinate system", () => {
		const graph = functionGraph.create({ function: (x) => x });
		scene.add(curveLabel.create({ graph, x: 1, tex: "a" }));
		expect(() => scene.commit()).toThrow(/must be rendered inside/);
	});
});

describe("curveLabel on a y-down stage", () => {
	it("keeps `above` above the curve on screen", async () => {
		scene.setView({ yUp: false });
		const graph = functionGraph.create({ function: () => 50 });
		await mount([
			graph,
			curveLabel.create({ graph, x: 5, tex: "abcd", fontSize: 0.5 }),
			curveLabel.create({
				graph,
				x: 5,
				tex: "abc",
				fontSize: 0.5,
				side: "below",
			}),
		]);
		// The curve is at y = 0; up the screen is the smaller y.
		expect(labelBox("abcd")?.maxY).toBeCloseTo(-0.15, 6);
		expect(labelBox("abc")?.minY).toBeCloseTo(0.15, 6);
	});
});
