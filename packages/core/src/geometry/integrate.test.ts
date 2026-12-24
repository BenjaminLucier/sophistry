import { describe, expect, it } from "vitest";
import { integrate } from "./integrate.js";

describe("integrate", () => {
	it("integrates known functions", () => {
		expect(integrate(Math.sin, 0, Math.PI)).toBeCloseTo(2, 9);
		expect(integrate((x) => x * x, 0, 3)).toBeCloseTo(9, 10);
		expect(integrate(Math.exp, 0, 1)).toBeCloseTo(Math.E - 1, 9);
		expect(integrate((x) => 1 / x, 1, Math.E)).toBeCloseTo(1, 9);
		expect(integrate((x) => Math.exp(-x * x), -6, 6)).toBeCloseTo(
			Math.sqrt(Math.PI),
			9,
		);
	});

	it("negates for reversed bounds and is zero for equal bounds", () => {
		expect(integrate(Math.sin, Math.PI, 0)).toBeCloseTo(-2, 9);
		expect(integrate(Math.sin, 1, 1)).toBe(0);
	});

	it("is exact for a constant and a line", () => {
		expect(integrate(() => 5, 2, 4)).toBeCloseTo(10, 12);
		expect(integrate((x) => 2 * x + 1, -1, 3)).toBeCloseTo(12, 12);
	});

	it("catches a narrow feature the first probes would miss", () => {
		const bump = (x: number) => Math.exp(-((x - 0.3) ** 2) / 1e-4);
		expect(integrate(bump, 0, 1)).toBeCloseTo(Math.sqrt(Math.PI) * 1e-2, 7);
	});

	it("handles an integrand that is zero on the coarse probes", () => {
		expect(integrate((x) => Math.sin(8 * Math.PI * x) ** 2, 0, 1)).toBeCloseTo(
			0.5,
			8,
		);
	});

	it("handles kinks and sqrt endpoints within tolerance", () => {
		expect(integrate(Math.abs, -1, 2)).toBeCloseTo(2.5, 9);
		expect(integrate(Math.sqrt, 0, 1, { tolerance: 1e-9 })).toBeCloseTo(
			2 / 3,
			6,
		);
	});

	it("returns NaN for non-finite bounds or integrand values", () => {
		expect(integrate(Math.sin, 0, Number.POSITIVE_INFINITY)).toBeNaN();
		expect(integrate(Math.sin, Number.NEGATIVE_INFINITY, 0)).toBeNaN();
		expect(integrate(Math.sin, Number.NaN, 1)).toBeNaN();
		expect(integrate(() => Number.NaN, 0, 1)).toBeNaN();
		expect(integrate((x) => 1 / x, 0, 1)).toBeNaN();
	});

	it("stops refining at the rounding error of a large integrand", () => {
		for (const scale of [1, 1e6, 1e12, 1e100]) {
			let calls = 0;
			const f = (x: number) => {
				calls++;
				if (calls > 100_000) throw new Error("too many evaluations");
				return scale * Math.exp(x);
			};
			const exact = scale * (Math.exp(20) - 1);
			expect(Math.abs(integrate(f, 0, 20) / exact - 1)).toBeLessThan(1e-13);
		}
	});

	it("respects options", () => {
		const loose = integrate(Math.sin, 0, Math.PI, {
			tolerance: 1e-3,
			panels: 1,
			maxDepth: 3,
		});
		expect(Math.abs(loose - 2)).toBeLessThan(1e-3);
	});
});
