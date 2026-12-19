/**
 * A line through a point: named by a point and a direction, two points or an
 * equation, in data units inside `axes`, and cut to the clip area it is drawn
 * in (an axes' plotting area, a clipping group, else the visible frame).
 */

import { describe, expect, it } from "vitest";
import { axes } from "../coords/axes.js";
import { mount } from "../coords/test-scene.js";
import { track } from "../reactive/index.js";
import { frameContext } from "../scene/context.js";
import { SceneGraph } from "../scene/graph.js";
import { group } from "../scene/group.js";
import type { ShapeSpec } from "../spec/types.js";
import { line } from "./line.js";
import { lineExtent, resolveLine } from "./line-extent.js";

/** Data 0..10 by 0..100 over the 10 by 5 box centred on the origin: x in -5..5, y in -2.5..2.5. */
function plot(children: Parameters<typeof axes.create>[0]["children"]) {
	const node = axes.create({
		xRange: [0, 10],
		yRange: [0, 100],
		width: 10,
		height: 5,
		axis: { numbers: false },
		children,
	});
	return mount(node);
}

function drawn(scene: ReturnType<typeof mount>, zIndex = 7) {
	const spec = scene.shapes().find((s) => s.zIndex === zIndex);
	const points = spec?.polylines[0];
	return points && points.length >= 2
		? { a: points[0]!, b: points[points.length - 1]! }
		: null;
}

describe("a line through a point inside axes", () => {
	it("runs to the plotting area's edges, with the point and direction in data units", () => {
		const scene = plot([
			// Data (2, 20) is scene (-3, -1.5); data slope 10 per unit is 0.5 in scene.
			line.create({
				through: { x: 2, y: 20 },
				direction: { x: 1, y: 10 },
				zIndex: 7,
			}),
		]);
		const { a, b } = drawn(scene)!;
		const left = a.x < b.x ? a : b;
		const right = a.x < b.x ? b : a;
		// Leaves the box at its left and right edges (or top/bottom, whichever is first).
		expect(left.x).toBeCloseTo(-5, 6);
		expect(left.y).toBeCloseTo(-2.5, 6);
		// Scene slope: 0.5 per scene unit of x over (10/10 x, 100/5 y): 10 data -> 0.5 y per 1 x.
		expect(right.y).toBeCloseTo(2.5, 6);
		expect(right.x).toBeCloseTo(-3 + (2.5 + 1.5) / 0.5 / 1, 6);
	});

	it("ends on the box edge whichever way it leaves", () => {
		const scene = plot([
			line.create({
				through: { x: 5, y: 50 },
				direction: { x: 1, y: 0 },
				zIndex: 7,
			}),
		]);
		const { a, b } = drawn(scene)!;
		expect(Math.min(a.x, b.x)).toBeCloseTo(-5, 9);
		expect(Math.max(a.x, b.x)).toBeCloseTo(5, 9);
		expect(a.y).toBeCloseTo(0, 9);
	});

	it("takes two points and follows them when they are Readables", () => {
		const p = track({ x: 0, y: 0 });
		const q = track({ x: 10, y: 100 });
		const scene = plot([line.create({ through: [p, q], zIndex: 7 })]);
		let { a, b } = drawn(scene)!;
		expect(Math.min(a.x, b.x)).toBeCloseTo(-5, 9);
		expect(Math.max(a.y, b.y)).toBeCloseTo(2.5, 9);
		// Dragging q level with p turns the line flat.
		q.set({ x: 10, y: 0 });
		scene.commit();
		({ a, b } = drawn(scene)!);
		expect(a.y).toBeCloseTo(-2.5, 9);
		expect(b.y).toBeCloseTo(-2.5, 9);
		expect(Math.abs(b.x - a.x)).toBeCloseTo(10, 9);
	});

	it("takes slope and intercept, and an equation, in data units", () => {
		const sloped = plot([line.create({ slope: 10, intercept: 20, zIndex: 7 })]);
		const first = drawn(sloped)!;
		// y = 10x + 20 meets x = 0 at data y = 20: scene (-5, -1.5).
		const left = first.a.x < first.b.x ? first.a : first.b;
		expect(left.x).toBeCloseTo(-5, 9);
		expect(left.y).toBeCloseTo(-1.5, 9);

		// 10 x + 0 y = 50 is the vertical line x = 5: scene x = 0.
		const vertical = plot([
			line.create({ equation: { a: 1, b: 0, c: 5 }, zIndex: 7 }),
		]);
		const second = drawn(vertical)!;
		expect(second.a.x).toBeCloseTo(0, 9);
		expect(second.b.x).toBeCloseTo(0, 9);
		expect(Math.abs(second.a.y - second.b.y)).toBeCloseTo(5, 9);
	});

	it("is cut by the plotting area, so it never overruns the box", () => {
		const scene = plot([
			line.create({
				through: { x: 5, y: 50 },
				direction: { x: 3, y: 50 },
				zIndex: 7,
			}),
		]);
		const { a, b } = drawn(scene)!;
		for (const end of [a, b]) {
			expect(Math.abs(end.x)).toBeLessThanOrEqual(5 + 1e-9);
			expect(Math.abs(end.y)).toBeLessThanOrEqual(2.5 + 1e-9);
		}
	});

	it("draws nothing for a zero direction or equal points", () => {
		const scene = plot([
			line.create({
				through: { x: 5, y: 50 },
				direction: { x: 0, y: 0 },
				zIndex: 7,
			}),
			line.create({
				through: [
					{ x: 3, y: 3 },
					{ x: 3, y: 3 },
				],
				zIndex: 8,
			}),
		]);
		expect(drawn(scene, 7)).toBeNull();
		expect(drawn(scene, 8)).toBeNull();
	});

	it("draws nothing when the line misses the area", () => {
		const scene = plot([
			line.create({
				through: { x: 5, y: 500 },
				direction: { x: 1, y: 0 },
				zIndex: 7,
			}),
		]);
		expect(drawn(scene)).toBeNull();
	});

	it("keeps drawing a plain segment from from and to", () => {
		const scene = plot([
			line.create({ from: { x: 0, y: 0 }, to: { x: 10, y: 100 }, zIndex: 7 }),
		]);
		const { a, b } = drawn(scene)!;
		expect(a.x).toBeCloseTo(-5, 9);
		expect(b.x).toBeCloseTo(5, 9);
	});

	it("follows a change of the plotted range", () => {
		const node = axes.create({
			xRange: [0, 10],
			yRange: [0, 100],
			width: 10,
			height: 5,
			axis: { numbers: false },
			children: [
				line.create({
					through: { x: 5, y: 50 },
					direction: { x: 1, y: 0 },
					zIndex: 7,
				}),
			],
		});
		const scene = mount(node);
		node.set("width", 6);
		scene.commit();
		const { a, b } = drawn(scene)!;
		expect(Math.abs(b.x - a.x)).toBeCloseTo(6, 6);
	});
});

describe("a line through a point outside axes", () => {
	it("is cut by a clipping group", () => {
		const scene = mount(
			group.create({
				clip: { minX: -2, minY: -1, maxX: 3, maxY: 1 },
				children: [
					line.create({
						through: { x: 0, y: 0 },
						direction: { x: 1, y: 0.5 },
						zIndex: 7,
					}),
				],
			}),
		);
		const { a, b } = drawn(scene)!;
		const left = a.x < b.x ? a : b;
		const right = a.x < b.x ? b : a;
		expect(left.x).toBeCloseTo(-2, 9);
		expect(left.y).toBeCloseTo(-1, 9);
		expect(right.x).toBeCloseTo(2, 9);
		expect(right.y).toBeCloseTo(1, 9);
	});

	it("is cut in the group's own units when the group is moved and scaled", () => {
		const scene = mount(
			group.create({
				x: 10,
				scale: 2,
				clip: { minX: -1, minY: -1, maxX: 1, maxY: 1 },
				children: [
					line.create({
						through: { x: 0, y: 0 },
						direction: { x: 1, y: 0 },
						zIndex: 7,
					}),
				],
			}),
		);
		const { a, b } = drawn(scene)!;
		// Two group units wide, drawn twice as wide about the group's x of 10.
		expect(Math.min(a.x, b.x)).toBeCloseTo(8, 9);
		expect(Math.max(a.x, b.x)).toBeCloseTo(12, 9);
	});

	it("runs to the visible frame without a clip", () => {
		const scene = mount(
			line.create({
				through: { x: 0, y: 0 },
				direction: { x: 1, y: 0 },
				zIndex: 7,
			}),
		);
		const { a, b } = drawn(scene)!;
		expect(Math.abs(b.x - a.x)).toBeCloseTo(16, 9);
	});
});

describe("a line through a point follows the visible frame", () => {
	it("runs to a frame that is panned or resized", () => {
		const frame = track({ minX: -8, minY: -4.5, maxX: 8, maxY: 4.5 });
		const node = line.create({
			through: { x: 0, y: 0 },
			direction: { x: 1, y: 0 },
			zIndex: 7,
		});
		const graph = new SceneGraph({ schedule: () => {} });
		graph.root.provide(frameContext, frame);
		graph.root.add(node);
		graph.commit();
		const spec = () => graph.frame.find((s) => s.zIndex === 7) as ShapeSpec;
		const width = () => {
			const points = spec().polylines[0]!;
			return Math.abs(points[points.length - 1]!.x - points[0]!.x);
		};
		expect(width()).toBeCloseTo(16, 9);
		frame.set({ minX: -3, minY: -2, maxX: 5, maxY: 2 });
		graph.commit();
		expect(width()).toBeCloseTo(8, 9);
	});
});

describe("naming a line", () => {
	it("prefers a point and direction, then slope and intercept, then an equation", () => {
		expect(
			resolveLine({
				through: { x: 1, y: 1 },
				direction: { x: 2, y: 0 },
				slope: 5,
			}),
		).toEqual({ through: { x: 1, y: 1 }, direction: { x: 2, y: 0 } });
		expect(
			resolveLine({ slope: 2, intercept: 3, equation: { a: 1, b: 1, c: 1 } }),
		).toEqual({
			through: { x: 0, y: 3 },
			direction: { x: 1, y: 2 },
		});
		const found = resolveLine({ equation: { a: 1, b: 1, c: 2 } })!;
		expect(found.through).toEqual({ x: 1, y: 1 });
		expect(found.direction).toEqual({ x: -1, y: 1 });
	});

	it("rejects degenerate and non-finite lines", () => {
		expect(resolveLine({ equation: { a: 0, b: 0, c: 1 } })).toBeNull();
		expect(resolveLine({ slope: Number.NaN })).toBeNull();
		expect(resolveLine({ through: { x: Number.NaN, y: 0 } })).toBeNull();
	});

	it("intersects the chords of several regions", () => {
		const box = (minX: number, maxX: number) => ({
			rings: [
				[
					{ x: minX, y: -1 },
					{ x: maxX, y: -1 },
					{ x: maxX, y: 1 },
					{ x: minX, y: 1 },
				],
			],
		});
		const found = lineExtent(
			{ through: { x: 0, y: 0 }, direction: { x: 1, y: 0 } },
			[box(-3, 4), box(-1, 6)],
		);
		expect(found).toEqual([-1, 4]);
		expect(
			lineExtent({ through: { x: 0, y: 5 }, direction: { x: 1, y: 0 } }, [
				box(-3, 4),
			]),
		).toBeNull();
	});
});
