import { describe, expect, it } from "vitest";
import { matrixTex, numberTex } from "./tex-number.js";

describe("numberTex", () => {
	it("prints negative zero and rounded-away values as 0", () => {
		expect(numberTex(-0)).toBe("0");
		expect(numberTex(0)).toBe("0");
		expect(numberTex(-0.0001)).toBe("0");
		expect(numberTex(-1e-12, { digits: 6 })).toBe("0");
		expect(numberTex(-0.0001, { fraction: true, digits: 2 })).toBe("0");
	});

	it("uses a plain minus and trims trailing zeros", () => {
		expect(numberTex(-1.5)).toBe("-1.5");
		expect(numberTex(2)).toBe("2");
		expect(numberTex(2.5)).toBe("2.5");
		expect(numberTex(-10)).toBe("-10");
		expect(numberTex(100)).toBe("100");
		expect(numberTex(1 / 3)).toBe("0.333");
		expect(numberTex(2 / 3, { digits: 2 })).toBe("0.67");
		expect(numberTex(1234.5678, { digits: 0 })).toBe("1235");
	});

	it("renders simple rationals as fractions", () => {
		expect(numberTex(0.5, { fraction: true })).toBe("\\frac{1}{2}");
		expect(numberTex(-0.75, { fraction: true })).toBe("-\\frac{3}{4}");
		expect(numberTex(1 / 3, { fraction: true })).toBe("\\frac{1}{3}");
		expect(numberTex(2 / 3, { fraction: true })).toBe("\\frac{2}{3}");
		expect(numberTex(7 / 4, { fraction: true })).toBe("\\frac{7}{4}");
		expect(numberTex(-22 / 7, { fraction: true })).toBe("-\\frac{22}{7}");
		expect(numberTex(0.1 + 0.2, { fraction: true })).toBe("\\frac{3}{10}");
	});

	it("keeps integers and non-rationals out of fractions", () => {
		expect(numberTex(3, { fraction: true })).toBe("3");
		expect(numberTex(-0, { fraction: true })).toBe("0");
		expect(numberTex(Math.PI, { fraction: true })).toBe("3.142");
		expect(numberTex(Math.SQRT2, { fraction: true, maxDenominator: 10 })).toBe(
			"1.414",
		);
	});

	it("respects the denominator limit", () => {
		expect(numberTex(1 / 7, { fraction: true, maxDenominator: 6 })).toBe(
			"0.143",
		);
		expect(numberTex(1 / 7, { fraction: true, maxDenominator: 7 })).toBe(
			"\\frac{1}{7}",
		);
		expect(numberTex(3 / 101, { fraction: true })).toBe("0.03");
	});

	it("handles non-finite and huge values", () => {
		expect(numberTex(Number.NaN)).toBe("\\text{NaN}");
		expect(numberTex(Number.POSITIVE_INFINITY)).toBe("\\infty");
		expect(numberTex(Number.NEGATIVE_INFINITY)).toBe("-\\infty");
		expect(numberTex(1.5e25)).toBe("1.5\\times 10^{25}");
		expect(numberTex(-2e30, { fraction: true })).toBe("-2\\times 10^{30}");
	});
});

describe("matrixTex", () => {
	it("builds a bmatrix", () => {
		expect(
			matrixTex([
				[1, -0.5],
				[-0, 2],
			]),
		).toBe("\\begin{bmatrix}1 & -0.5 \\\\ 0 & 2\\end{bmatrix}");
	});

	it("passes options through", () => {
		expect(
			matrixTex(
				[
					[0.5, 1 / 3],
					[1, -1.25],
				],
				{ fraction: true },
			),
		).toBe(
			"\\begin{bmatrix}\\frac{1}{2} & \\frac{1}{3} \\\\ 1 & -\\frac{5}{4}\\end{bmatrix}",
		);
		expect(matrixTex([[Math.PI]], { digits: 2 })).toBe(
			"\\begin{bmatrix}3.14\\end{bmatrix}",
		);
	});

	it("handles an empty matrix and a column", () => {
		expect(matrixTex([])).toBe("\\begin{bmatrix}\\end{bmatrix}");
		expect(matrixTex([[1], [2]])).toBe(
			"\\begin{bmatrix}1 \\\\ 2\\end{bmatrix}",
		);
	});
});
