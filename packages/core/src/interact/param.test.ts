import { describe, expect, it } from "vitest";
import { angleParam, scalarParam, snapToStep } from "./param.js";

const ctx = undefined as never;
const deg = (d: number) => (d * Math.PI) / 180;

describe("scalarParam step", () => {
	const param = scalarParam(
		{ x: 0, y: 0 },
		{ x: 10, y: 0 },
		{ range: [1, 10], step: 4 },
	);
	const at = (x: number) => param.toValue({ x, y: 0 }, ctx);

	it("makes lo reachable when it is not a multiple of step", () => {
		expect(at(0)).toBe(1);
	});

	it("never overshoots hi", () => {
		expect(at(10)).toBeLessThanOrEqual(10);
		expect(at(9)).toBeLessThanOrEqual(10);
	});

	it("snaps in steps from lo", () => {
		expect(at(5)).toBe(5);
	});
});

describe("snapToStep float noise", () => {
	it("is exact for -4 + 60 * 0.1", () => {
		expect(2.0000000000000004).not.toBe(2);
		expect(snapToStep(2.0000000000000004, 0.1, -4)).toBe(2);
		const param = scalarParam(
			{ x: 0, y: 0 },
			{ x: 1, y: 0 },
			{ range: [-4, 6], step: 0.1 },
		);
		expect(param.toValue({ x: 0.6, y: 0 }, ctx)).toBe(2);
	});

	it("gives 0.57 for step 0.01, not 0.5700000000000001", () => {
		expect(57 * 0.01).not.toBe(0.57);
		expect(snapToStep(0.5712, 0.01)).toBe(0.57);
		const param = scalarParam(
			{ x: 0, y: 0 },
			{ x: 1, y: 0 },
			{ range: [0, 1], step: 0.01 },
		);
		expect(param.toValue({ x: 0.57, y: 0 }, ctx)).toBe(0.57);
	});

	it("gives 0.15 from a range starting at 0.05", () => {
		const param = scalarParam(
			{ x: 0, y: 0 },
			{ x: 1, y: 0 },
			{ range: [0.05, 1.05], step: 0.1 },
		);
		expect(param.toValue({ x: 0.1, y: 0 }, ctx)).toBe(0.15);
		expect(snapToStep(0.15, 0.1, 0.05)).toBe(0.15);
	});

	it("handles exponent-form steps and non-positive steps", () => {
		expect(snapToStep(0.00000030000000000000004, 1e-7)).toBe(3e-7);
		expect(snapToStep(1.234, 0)).toBe(1.234);
		expect(snapToStep(7, 5, 2)).toBe(7);
	});
});

describe("scalarParam keys", () => {
	const param = scalarParam(
		{ x: 0, y: 0 },
		{ x: 4, y: 0 },
		{ range: [-4, 6], step: 0.1 },
	);
	const right = { x: 1, y: 0 };
	const left = { x: -1, y: 0 };

	it("advertises its own step in value units", () => {
		expect(param.step).toBe(0.1);
	});

	it("moves one snap per key without drift", () => {
		let value = -4;
		for (let i = 0; i < 60; i++)
			value = param.nudge?.(value, right, 0.1) as number;
		expect(value).toBe(2);
		expect(param.nudge?.(2, left, 0.1)).toBe(1.9);
	});

	it("goes to the next grid point from between two, and stops at the ends", () => {
		expect(param.nudge?.(0.04, right, 0.1)).toBe(0.1);
		expect(param.nudge?.(0.04, left, 0.1)).toBe(0);
		expect(param.nudge?.(6, right, 0.1)).toBe(6);
	});

	it("ignores keys across the segment", () => {
		expect(param.nudge?.(1, { x: 0, y: 1 }, 0.1)).toBe(1);
	});
});

describe("angleParam", () => {
	const pivot = { x: 0, y: 0 };

	it("keys turn along the arc, one snap each: Left and Up counter-clockwise", () => {
		const param = angleParam(pivot, { step: deg(1) });
		const start = deg(158);
		const left = param.nudge?.(start, { x: -1, y: 0 }, deg(1)) as number;
		const up = param.nudge?.(start, { x: 0, y: 1 }, deg(1)) as number;
		const right = param.nudge?.(start, { x: 1, y: 0 }, deg(1)) as number;
		const down = param.nudge?.(start, { x: 0, y: -1 }, deg(1)) as number;
		expect(left).toBeCloseTo(deg(159), 12);
		expect(up).toBeCloseTo(deg(159), 12);
		expect(right).toBeCloseTo(deg(157), 12);
		expect(down).toBeCloseTo(deg(157), 12);
	});

	it("never stalls: 60 Left presses from 100 degrees reach 160", () => {
		const param = angleParam(pivot, { step: deg(1) });
		let value = deg(100);
		for (let i = 0; i < 60; i++) {
			value = param.nudge?.(value, { x: -1, y: 0 }, deg(1)) as number;
		}
		expect(value).toBeCloseTo(deg(160), 10);
	});

	it("steps to the next multiple from between two", () => {
		const param = angleParam(pivot, { step: deg(5) });
		expect(param.nudge?.(deg(158), { x: -1, y: 0 }, deg(5))).toBeCloseTo(
			deg(160),
			12,
		);
		expect(param.nudge?.(deg(158), { x: 1, y: 0 }, deg(5))).toBeCloseTo(
			deg(155),
			12,
		);
	});

	it("exposes its step for the key step to inherit", () => {
		expect(angleParam(pivot, { step: deg(1) }).step).toBe(deg(1));
	});

	it("snapTo snaps a drag to the nearest listed angle", () => {
		const snaps = [0, deg(30), deg(45), deg(90)];
		const param = angleParam(pivot, { snapTo: snaps });
		const at = (degrees: number) => {
			const radius = 2;
			const start = { x: radius, y: 0 };
			const c = { origin: 0, start, pointer: start, event: undefined as never };
			return param.toValue(
				{
					x: radius * Math.cos(deg(degrees)),
					y: radius * Math.sin(deg(degrees)),
				},
				c,
			);
		};
		expect(at(38)).toBeCloseTo(deg(45), 12);
		expect(at(20)).toBeCloseTo(deg(30), 12);
		expect(at(80)).toBeCloseTo(deg(90), 12);
	});

	it("snapTo keys move to the next listed angle, wrapping round the turn", () => {
		const param = angleParam(pivot, { snapTo: [0, deg(90), deg(270)] });
		const ccw = { x: -1, y: 0 };
		const cw = { x: 1, y: 0 };
		expect(param.nudge?.(0, ccw, 1)).toBeCloseTo(deg(90), 12);
		expect(param.nudge?.(deg(100), ccw, 1)).toBeCloseTo(deg(270), 12);
		expect(param.nudge?.(deg(270), ccw, 1)).toBeCloseTo(deg(360), 12);
		expect(param.nudge?.(0, cw, 1)).toBeCloseTo(deg(-90), 12);
		expect(param.nudge?.(deg(45), cw, 1)).toBeCloseTo(0, 12);
	});

	it("keys respect clamp", () => {
		const param = angleParam(pivot, { step: deg(10), clamp: [0, deg(90)] });
		expect(param.nudge?.(deg(90), { x: -1, y: 0 }, deg(10))).toBeCloseTo(
			deg(90),
			12,
		);
	});
});
