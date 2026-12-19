/**
 * The drag projections that work in whatever units the node lives in (data
 * units inside axes): along a graph, along a parametric curve, along a line.
 */

import { describe, expect, it } from "vitest";
import { track } from "../reactive/index.js";
import type { DragContext } from "./constrain.js";
import { curveParam, graphParam, lineParam } from "./param.js";

const ctx = {} as DragContext<number>;

describe("graphParam", () => {
	const f = (x: number) => x * x;

	it("takes x from the pointer and the point from the graph", () => {
		const param = graphParam(f);
		expect(param.toValue({ x: 1.5, y: 99 }, ctx)).toBe(1.5);
		expect(param.toPoint(3)).toEqual({ x: 3, y: 9 });
	});

	it("keeps x in the range and on the step", () => {
		const param = graphParam(f, { range: [-1, 2], step: 0.25 });
		expect(param.toValue({ x: 5, y: 0 }, ctx)).toBe(2);
		expect(param.toValue({ x: -5, y: 0 }, ctx)).toBe(-1);
		expect(param.toValue({ x: 0.61, y: 0 }, ctx)).toBe(0.5);
		// Steps count from the low end of the range.
		expect(
			graphParam(f, { range: [0.1, 2], step: 0.25 }).toValue(
				{ x: 0.4, y: 0 },
				ctx,
			),
		).toBeCloseTo(0.35, 12);
	});

	it("steps x by arrow keys in the units of x, and stops at the range", () => {
		const param = graphParam(f, { range: [0, 1], step: 0.1 });
		expect(param.step).toBe(0.1);
		expect(param.nudge?.(0.3, { x: 1, y: 0 }, 0.1)).toBeCloseTo(0.4, 12);
		expect(param.nudge?.(0.3, { x: -1, y: 0 }, 0.1)).toBeCloseTo(0.2, 12);
		// Up increases, down decreases.
		expect(param.nudge?.(0.3, { x: 0, y: 1 }, 0.1)).toBeCloseTo(0.4, 12);
		expect(param.nudge?.(1, { x: 1, y: 0 }, 0.1)).toBe(1);
		expect(param.nudge?.(0, { x: -1, y: 0 }, 0.1)).toBe(0);
	});

	it("without a step moves by the amount it is given", () => {
		const param = graphParam(f);
		expect(param.step).toBeUndefined();
		expect(param.nudge?.(1, { x: 1, y: 0 }, 0.25)).toBeCloseTo(1.25, 12);
	});
});

describe("curveParam", () => {
	const circle = (t: number) => ({ x: Math.cos(t), y: Math.sin(t) });
	const param = curveParam(circle, [0, 2 * Math.PI]);

	it("finds the nearest parameter, however far off the curve the pointer is", () => {
		expect(param.toValue({ x: 0, y: 5 }, ctx)).toBeCloseTo(Math.PI / 2, 6);
		expect(param.toValue({ x: -0.2, y: 0.01 }, ctx)).toBeCloseTo(Math.PI, 1);
		const t = param.toValue({ x: 3, y: 3 }, ctx);
		expect(t).toBeCloseTo(Math.PI / 4, 6);
		expect(param.toPoint(t).x).toBeCloseTo(Math.SQRT1_2, 6);
	});

	it("is exact between samples", () => {
		const t = 1.2345678;
		expect(param.toValue(circle(t), ctx)).toBeCloseTo(t, 8);
	});

	it("keeps t inside its span", () => {
		const half = curveParam(circle, [0, Math.PI]);
		// Nearest on the half circle to (0, -5) is an end.
		const t = half.toValue({ x: 0.5, y: -5 }, ctx);
		expect(t).toBeGreaterThanOrEqual(0);
		expect(t).toBeLessThanOrEqual(Math.PI);
		expect(t).toBeCloseTo(0, 6);
	});

	it("snaps to the step from the start of the span", () => {
		const stepped = curveParam(circle, [0, 2 * Math.PI], { step: Math.PI / 4 });
		expect(stepped.toValue(circle(0.9), ctx)).toBeCloseTo(Math.PI / 4, 12);
		expect(stepped.step).toBeCloseTo(Math.PI / 4, 12);
	});

	it("skips parameters where the curve is not defined", () => {
		const holey = curveParam(
			(t) => ({ x: t, y: t < 1 ? Number.NaN : 0 }),
			[0, 2],
		);
		expect(holey.toValue({ x: 0.2, y: 0 }, ctx)).toBeCloseTo(1, 1);
	});

	it("moves t the way the key points along the curve", () => {
		// At t = 0 the circle heads up: Up grows t, Down shrinks it, Right does nothing.
		expect(param.nudge?.(0, { x: 0, y: 1 }, 0.1)).toBeCloseTo(0.1, 12);
		expect(param.nudge?.(1, { x: 0, y: -1 }, 0.1)).toBeCloseTo(0.9, 12);
		expect(param.nudge?.(0, { x: 1, y: 0 }, 0.1)).toBe(0);
		// At t = pi the circle heads down.
		expect(param.nudge?.(Math.PI, { x: 0, y: -1 }, 0.1)).toBeCloseTo(
			Math.PI + 0.1,
			12,
		);
	});
});

describe("lineParam", () => {
	it("projects the pointer onto the line and reads t in steps of the direction", () => {
		const param = lineParam({ x: 0, y: 1 }, { x: 1, y: 2 });
		// (3, 7) is on the line at t = 3.
		expect(param.toValue({ x: 3, y: 7 }, ctx)).toBeCloseTo(3, 12);
		expect(param.toPoint(3)).toEqual({ x: 3, y: 7 });
		// Off the line: the foot of the perpendicular.
		expect(param.toValue({ x: 0, y: 6 }, ctx)).toBeCloseTo(2, 12);
	});

	it("keeps t in range and on the step", () => {
		const param = lineParam(
			{ x: 0, y: 0 },
			{ x: 1, y: 0 },
			{ range: [-1, 1], step: 0.5 },
		);
		expect(param.toValue({ x: 9, y: 0 }, ctx)).toBe(1);
		expect(param.toValue({ x: 0.3, y: 0 }, ctx)).toBe(0.5);
	});

	it("follows a line that moves", () => {
		const through = track({ x: 0, y: 0 });
		const param = lineParam(through, () => ({ x: 1, y: 0 }));
		expect(param.toValue({ x: 4, y: 0 }, ctx)).toBe(4);
		through.set({ x: 3, y: 0 });
		expect(param.toValue({ x: 4, y: 0 }, ctx)).toBe(1);
		expect(param.toPoint(2)).toEqual({ x: 5, y: 0 });
	});

	it("does not divide by a zero direction", () => {
		const param = lineParam({ x: 1, y: 1 }, { x: 0, y: 0 });
		expect(param.toValue({ x: 5, y: 5 }, ctx)).toBe(0);
	});

	it("steps by key in the direction of the line", () => {
		const param = lineParam({ x: 0, y: 0 }, { x: 1, y: 1 }, { step: 0.5 });
		expect(param.nudge?.(0, { x: 1, y: 0 }, 0.5)).toBe(0.5);
		expect(param.nudge?.(0, { x: -1, y: 0 }, 0.5)).toBe(-0.5);
		expect(param.nudge?.(0, { x: 1, y: -1 }, 0.5)).toBe(0);
	});
});
