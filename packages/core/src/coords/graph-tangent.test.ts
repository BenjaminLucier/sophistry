/**
 * The tangent in data units: the slope it exposes, the line it draws (to the
 * edge of the plotting area, or a segment of a given length), nothing where
 * the slope is not a number, vertical tangents of parametric curves, and its
 * label.
 */

import { describe, expect, it } from "vitest";
import { track } from "../reactive/index.js";
import { rect } from "../shapes/rect.js";
import type { ShapeSpec } from "../spec/types.js";
import { axes } from "./axes.js";
import { derivative, tangent, tangentSlope } from "./graph-tangent.js";
import { mount } from "./test-scene.js";

/** Data 0..10 by 0..100 in the 10 by 5 box: scene x -5..5, y -2.5..2.5. */
function plot(
	children: Parameters<typeof axes.create>[0]["children"],
	extra = {},
) {
	const node = axes.create({
		xRange: [0, 10],
		yRange: [0, 100],
		width: 10,
		height: 5,
		axis: { numbers: false },
		children,
		...extra,
	});
	return { node, scene: mount(node) };
}

function drawn(scene: ReturnType<typeof mount>, zIndex = 7) {
	const spec = scene.shapes().find((s: ShapeSpec) => s.zIndex === zIndex);
	const points = spec?.polylines[0];
	return points && points.length >= 2
		? { a: points[0]!, b: points[points.length - 1]! }
		: null;
}

const square = (x: number) => x * x;

describe("tangent to a graph", () => {
	it("exposes the slope in data units", () => {
		const touch = tangent.create({ of: square, at: 3 });
		plot([touch]);
		expect(tangentSlope(touch).peek()).toBeCloseTo(6, 5);
	});

	it("runs through the touching point to the edge of the plotting area", () => {
		// Data (4, 16) is scene (-1, -1.7); data slope 8 is 8 * 5/100 / (10/10) = 0.4 in scene.
		const { scene } = plot([tangent.create({ of: square, at: 4, zIndex: 7 })]);
		const { a, b } = drawn(scene)!;
		const left = a.x < b.x ? a : b;
		const right = a.x < b.x ? b : a;
		const slope = (right.y - left.y) / (right.x - left.x);
		expect(slope).toBeCloseTo(0.4, 5);
		// Through (-1, -1.7).
		expect(left.y + slope * (-1 - left.x)).toBeCloseTo(-1.7, 5);
		// It leaves through the bottom edge (at x = -3) and the right edge (at y = 0.7).
		expect(left.y).toBeCloseTo(-2.5, 6);
		expect(left.x).toBeCloseTo(-3, 6);
		expect(right.x).toBeCloseTo(5, 6);
		expect(right.y).toBeCloseTo(0.7, 6);
	});

	it("is a segment of the given length in scene units", () => {
		const { scene } = plot([
			tangent.create({ of: square, at: 4, length: 2, zIndex: 7 }),
		]);
		const { a, b } = drawn(scene)!;
		expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(2, 6);
		expect((a.x + b.x) / 2).toBeCloseTo(-1, 6);
	});

	it("follows its point and reports the new slope", () => {
		const at = track(2);
		const touch = tangent.create({ of: square, at, zIndex: 7 });
		const { scene } = plot([touch]);
		expect(tangentSlope(touch).peek()).toBeCloseTo(4, 5);
		at.set(5);
		scene.commit();
		expect(tangentSlope(touch).peek()).toBeCloseTo(10, 5);
		expect(drawn(scene)).not.toBeNull();
	});

	it("draws nothing, and reads NaN, where the function is undefined", () => {
		const touch = tangent.create({
			of: (x) => Math.sqrt(x - 5),
			at: 3,
			zIndex: 7,
		});
		const { scene } = plot([touch]);
		expect(tangentSlope(touch).peek()).toBeNaN();
		expect(drawn(scene)).toBeNull();
	});

	it("draws nothing at a point whose slope is not finite", () => {
		const { scene } = plot([
			tangent.create({ of: () => Number.POSITIVE_INFINITY, at: 3, zIndex: 7 }),
			tangent.create({
				of: (x) => (x === 4 ? Number.NaN : x),
				at: 4,
				zIndex: 8,
			}),
		]);
		expect(drawn(scene, 7)).toBeNull();
		expect(drawn(scene, 8)).toBeNull();
	});

	it("comes back once the point is defined again", () => {
		const at = track(3);
		const touch = tangent.create({
			of: (x) => Math.sqrt(x - 5),
			at,
			zIndex: 7,
		});
		const { scene } = plot([touch]);
		expect(drawn(scene)).toBeNull();
		at.set(7);
		scene.commit();
		expect(drawn(scene)).not.toBeNull();
		expect(tangentSlope(touch).peek()).toBeCloseTo(1 / (2 * Math.sqrt(2)), 4);
	});

	it("throws for a node that is not a tangent", () => {
		expect(() => tangentSlope(rect.create({ width: 1, height: 1 }))).toThrow(
			/tangent/,
		);
	});

	it("derivative is a central difference and NaN without a step", () => {
		expect(derivative(square, 3, 1e-4)).toBeCloseTo(6, 6);
		expect(derivative(square, 3, 0)).toBeNaN();
	});
});

describe("tangent to a parametric curve", () => {
	const circle = (t: number) => ({
		x: 5 + 4 * Math.cos(t),
		y: 50 + 40 * Math.sin(t),
	});

	it("is vertical where the curve runs straight up", () => {
		const touch = tangent.create({ curve: circle, at: 0, zIndex: 7 });
		const { scene } = plot([touch]);
		expect(tangentSlope(touch).peek()).toBe(Number.POSITIVE_INFINITY);
		const { a, b } = drawn(scene)!;
		// The point is data (9, 50): scene x = 4; the line runs the box's height.
		expect(a.x).toBeCloseTo(4, 6);
		expect(b.x).toBeCloseTo(4, 6);
		expect(Math.abs(b.y - a.y)).toBeCloseTo(5, 6);
	});

	it("reads a finite slope elsewhere, and infinity either way up or down", () => {
		const slanted = tangent.create({ curve: circle, at: Math.PI / 4 });
		const left = tangent.create({ curve: circle, at: Math.PI });
		const top = tangent.create({ curve: circle, at: Math.PI / 2 });
		const downward = tangent.create({ curve: (t) => circle(-t), at: 0 });
		plot([slanted, left, top, downward]);
		// dy/dx = (40 cos t) / (-4 sin t) = -10 at pi/4.
		expect(tangentSlope(slanted).peek()).toBeCloseTo(-10, 4);
		expect(Math.abs(tangentSlope(left).peek())).toBe(Number.POSITIVE_INFINITY);
		expect(tangentSlope(top).peek()).toBeCloseTo(0, 3);
		expect(tangentSlope(downward).peek()).toBe(Number.NEGATIVE_INFINITY);
	});

	it("draws nothing at a cusp", () => {
		const cusp = (t: number) => ({
			x: t * t,
			y: t * t * t * 0 + Math.abs(t) * 0,
		});
		const touch = tangent.create({ curve: cusp, at: 0, zIndex: 7 });
		const { scene } = plot([touch]);
		expect(tangentSlope(touch).peek()).toBeNaN();
		expect(drawn(scene)).toBeNull();
	});
});

describe("tangent label", () => {
	it("is text placed beside the end where the line leaves the box", () => {
		const { scene } = plot([
			tangent.create({ of: square, at: 4, label: "tangent", zIndex: 7 }),
		]);
		const [label] = scene.texts();
		expect(label?.text).toBe("tangent");
		const { a, b } = drawn(scene)!;
		const end = a.x < b.x ? b : a;
		expect(Math.hypot(label!.at.x - end.x, label!.at.y - end.y)).toBeLessThan(
			1.5,
		);
		expect(label!.at.y).toBeGreaterThan(end.y - 0.2);
	});

	it("has no label when nothing is drawn", () => {
		const { scene } = plot([
			tangent.create({ of: () => Number.NaN, at: 4, label: "none" }),
		]);
		expect(scene.texts()).toHaveLength(0);
	});
});
