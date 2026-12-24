import { describe, expect, it } from "vitest";
import { crossings, solve } from "./solve.js";

describe("solve", () => {
	it("does not report a pole as a root", () => {
		expect(solve((x) => 1 / x, 0, [-1, 1.01])).toEqual([]);
		expect(solve((x) => 1 / x, 0, [-1, 1])).toEqual([]);
		expect(crossings((x) => 1 / x, 0, [-1, 1.01])).toEqual([]);
		const roots = solve(Math.tan, 0, [-2, 2]);
		expect(roots).toHaveLength(1);
		expect(roots[0]).toBeCloseTo(0, 10);
	});

	it("reports a finite jump across the target", () => {
		const jump = (x: number) => (x < 0.3 ? -1 + 9 * (x - 0.3) : 1);
		const roots = solve(jump, 0, [-1, 1]);
		expect(roots).toHaveLength(1);
		expect(roots[0]).toBeCloseTo(0.3, 10);
	});

	it("finds every crossing, ascending", () => {
		const roots = solve(Math.sin, 0, [0.5, 10]);
		expect(roots).toHaveLength(3);
		expect(roots[0]).toBeCloseTo(Math.PI, 10);
		expect(roots[1]).toBeCloseTo(2 * Math.PI, 10);
		expect(roots[2]).toBeCloseTo(3 * Math.PI, 10);
	});

	it("solves against a non-zero target", () => {
		const roots = solve((x) => x * x, 4, [-5, 5]);
		expect(roots).toHaveLength(2);
		expect(roots[0]).toBeCloseTo(-2, 10);
		expect(roots[1]).toBeCloseTo(2, 10);
		expect(solve(Math.cos, 0.5, [0, Math.PI])[0]).toBeCloseTo(Math.PI / 3, 10);
	});

	it("reports a tangency at a sample point", () => {
		const roots = solve((x) => x * x, 0, [-1, 1]);
		expect(roots).toHaveLength(1);
		expect(roots[0]).toBeCloseTo(0, 6);
	});

	it("reports a tangency between sample points", () => {
		const roots = solve((x) => (x - 0.3) ** 2, 0, [-1, 1]);
		expect(roots).toHaveLength(1);
		expect(roots[0]).toBeCloseTo(0.3, 6);
	});

	it("reports a tangent root of higher order", () => {
		const roots = solve((x) => (x - 0.3) ** 4, 0, [-1, 1]);
		expect(roots).toHaveLength(1);
		expect(roots[0]).toBeCloseTo(0.3, 2);
	});

	it("reports a tangency to a non-zero target", () => {
		const roots = solve((x) => 1 - (x - 0.7) ** 2, 1, [-2, 2]);
		expect(roots).toHaveLength(1);
		expect(roots[0]).toBeCloseTo(0.7, 6);
	});

	it("finds crossings and tangencies together", () => {
		// (x - 1)^2 (x + 1) touches 0 at 1 and crosses at -1.
		const roots = solve((x) => (x - 1) ** 2 * (x + 1), 0, [-2, 2]);
		expect(roots).toHaveLength(2);
		expect(roots[0]).toBeCloseTo(-1, 10);
		expect(roots[1]).toBeCloseTo(1, 5);
	});

	it("does not report near misses", () => {
		expect(solve((x) => x * x + 0.01, 0, [-1, 1])).toEqual([]);
		expect(solve((x) => x * x, -1, [-1, 1])).toEqual([]);
	});

	it("can turn tangency detection off", () => {
		expect(
			solve((x) => x * x - 0.09, 0, [-1, 0], { tangentTolerance: 0 }),
		).toHaveLength(1);
		expect(
			solve((x) => (x - 0.3) ** 2, 0, [-1, 1], { tangentTolerance: 0 }),
		).toEqual([]);
	});

	it("includes roots at the ends of the interval", () => {
		expect(solve((x) => x, 0, [0, 1])).toEqual([0]);
		expect(solve((x) => x - 1, 0, [0, 1])).toEqual([1]);
	});

	it("accepts bounds in either order and a degenerate interval", () => {
		expect(solve((x) => x - 1, 0, [3, -3])[0]).toBeCloseTo(1, 10);
		expect(solve((x) => x, 0, [0, 0])).toEqual([0]);
		expect(solve((x) => x, 1, [0, 0])).toEqual([]);
	});

	it("returns nothing for non-finite input", () => {
		expect(solve((x) => x, 0, [0, Number.POSITIVE_INFINITY])).toEqual([]);
		expect(solve((x) => x, 0, [Number.NaN, 1])).toEqual([]);
		expect(solve((x) => x, Number.NaN, [-1, 1])).toEqual([]);
	});

	it("skips non-finite samples", () => {
		const roots = solve((x) => Math.log(x) - 1, 0, [-1, 5]);
		expect(roots).toHaveLength(1);
		expect(roots[0]).toBeCloseTo(Math.E, 10);
		expect(solve(() => Number.NaN, 0, [-1, 1])).toEqual([]);
	});

	it("finds closely spaced roots when sampled finely", () => {
		const roots = solve((x) => Math.sin(40 * x), 0, [0.1, 1], {
			samples: 4000,
		});
		expect(roots.length).toBe(11);
	});
});

describe("crossings", () => {
	it("returns only sign changes", () => {
		expect(crossings((x) => x * x, 0, [-1, 1])).toEqual([]);
		const cubic = crossings((x) => x * x * x, 0, [-1, 1]);
		expect(cubic).toHaveLength(1);
		expect(cubic[0]).toBeCloseTo(0, 6);
		const mixed = crossings((x) => (x - 1) ** 2 * (x + 1), 0, [-2, 2]);
		expect(mixed).toHaveLength(1);
		expect(mixed[0]).toBeCloseTo(-1, 10);
	});

	it("counts an exact sample hit as a crossing only with a sign change", () => {
		expect(crossings((x) => x, 0, [-1, 1])).toEqual([0]);
		expect(crossings((x) => Math.abs(x), 0, [-1, 1])).toEqual([]);
	});

	it("does not count a root at the end of the interval", () => {
		expect(crossings((x) => x, 0, [0, 1])).toEqual([]);
	});

	it("finds sine crossings", () => {
		expect(crossings(Math.sin, 0.5, [0, 2 * Math.PI])).toHaveLength(2);
	});
});
