import { describe, expect, it } from "vitest";
import {
	erf,
	erfc,
	gamma,
	logGamma,
	normalCdf,
	normalPdf,
	normalQuantile,
} from "./statistics.js";

describe("erf and erfc", () => {
	it("match reference values", () => {
		expect(erf(0)).toBe(0);
		expect(erf(0.5)).toBeCloseTo(0.5204998778130465, 14);
		expect(erf(1)).toBeCloseTo(0.8427007929497149, 14);
		expect(erf(2)).toBeCloseTo(0.9953222650189527, 14);
		expect(erf(3)).toBeCloseTo(0.9999779095030014, 14);
		expect(erf(-1)).toBeCloseTo(-0.8427007929497149, 14);
	});

	it("keeps relative accuracy in the tail", () => {
		expect(erfc(3) / 2.209049699858544e-5).toBeCloseTo(1, 11);
		expect(erfc(5) / 1.5374597944280349e-12).toBeCloseTo(1, 11);
		expect(erfc(10) / 2.088487583762545e-45).toBeCloseTo(1, 11);
		expect(erfc(2.4999) / erfc(2.5001)).toBeGreaterThan(1);
	});

	it("is continuous across the series and fraction switch", () => {
		expect(Math.abs(erf(2.5 - 1e-9) - erf(2.5 + 1e-9))).toBeLessThan(1e-11);
	});

	it("reflects for negatives and saturates", () => {
		expect(erfc(-1)).toBeCloseTo(1.8427007929497148, 14);
		expect(erf(Number.POSITIVE_INFINITY)).toBe(1);
		expect(erf(Number.NEGATIVE_INFINITY)).toBe(-1);
		expect(erfc(Number.POSITIVE_INFINITY)).toBe(0);
		expect(erfc(Number.NEGATIVE_INFINITY)).toBe(2);
		expect(erf(Number.NaN)).toBeNaN();
		expect(erfc(Number.NaN)).toBeNaN();
		expect(erf(0.7) + erfc(0.7)).toBeCloseTo(1, 15);
	});
});

describe("normal distribution", () => {
	it("pdf", () => {
		expect(normalPdf(0)).toBeCloseTo(1 / Math.sqrt(2 * Math.PI), 15);
		expect(normalPdf(1)).toBeCloseTo(0.24197072451914337, 15);
		expect(normalPdf(5, 5, 2)).toBeCloseTo(
			1 / (2 * Math.sqrt(2 * Math.PI)),
			15,
		);
		expect(normalPdf(0, 0, 0)).toBeNaN();
		expect(normalPdf(0, 0, -1)).toBeNaN();
		expect(normalPdf(Number.NaN)).toBeNaN();
		expect(normalPdf(Number.POSITIVE_INFINITY)).toBe(0);
	});

	it("cdf", () => {
		expect(normalCdf(0)).toBe(0.5);
		expect(normalCdf(1.96)).toBeCloseTo(0.975, 3);
		expect(normalCdf(1.96)).toBeCloseTo(0.9750021048517795, 12);
		expect(normalCdf(-1)).toBeCloseTo(0.15865525393145707, 14);
		expect(normalCdf(110, 100, 10)).toBeCloseTo(0.8413447460685429, 14);
		expect(normalCdf(-10) / 7.619853024160527e-24).toBeCloseTo(1, 10);
		expect(normalCdf(Number.POSITIVE_INFINITY)).toBe(1);
		expect(normalCdf(Number.NEGATIVE_INFINITY)).toBe(0);
		expect(normalCdf(0, 0, 0)).toBeNaN();
		expect(normalCdf(Number.NaN)).toBeNaN();
	});

	it("quantile inverts the cdf", () => {
		expect(normalQuantile(0.5)).toBe(0);
		expect(normalQuantile(0.975)).toBeCloseTo(1.959963984540054, 12);
		expect(normalQuantile(0.025)).toBeCloseTo(-1.959963984540054, 12);
		expect(normalQuantile(0.999)).toBeCloseTo(3.090232306167813, 12);
		expect(normalQuantile(1e-10)).toBeCloseTo(-6.361340902404056, 10);
		expect(normalQuantile(0.9, 100, 15)).toBeCloseTo(
			100 + 15 * 1.2815515655446004,
			10,
		);
		for (const p of [1e-12, 1e-6, 0.01, 0.1, 0.3, 0.5, 0.77, 0.99, 1 - 1e-9]) {
			expect(normalCdf(normalQuantile(p))).toBeCloseTo(p, 12);
		}
	});

	it("quantile edge cases", () => {
		expect(normalQuantile(0)).toBe(Number.NEGATIVE_INFINITY);
		expect(normalQuantile(1)).toBe(Number.POSITIVE_INFINITY);
		expect(normalQuantile(-0.1)).toBeNaN();
		expect(normalQuantile(1.1)).toBeNaN();
		expect(normalQuantile(Number.NaN)).toBeNaN();
		expect(normalQuantile(0.5, 0, 0)).toBeNaN();
	});
});

describe("gamma", () => {
	it("is the factorial on integers", () => {
		expect(gamma(1)).toBe(1);
		expect(gamma(2)).toBe(1);
		expect(gamma(5)).toBe(24);
		expect(gamma(11)).toBe(3628800);
		expect(gamma(171)).toBeCloseTo(7.257415615307994e306, -293);
	});

	it("matches half-integer and fractional values", () => {
		expect(gamma(0.5)).toBeCloseTo(Math.sqrt(Math.PI), 13);
		expect(gamma(1.5)).toBeCloseTo(Math.sqrt(Math.PI) / 2, 13);
		expect(gamma(2.5)).toBeCloseTo(1.329340388179137, 13);
		expect(gamma(-0.5)).toBeCloseTo(-2 * Math.sqrt(Math.PI), 13);
		expect(gamma(-1.5)).toBeCloseTo((4 * Math.sqrt(Math.PI)) / 3, 13);
		expect(gamma(0.1)).toBeCloseTo(9.513507698668732, 12);
		expect(gamma(100.5) / (99.5 * gamma(99.5))).toBeCloseTo(1, 12);
	});

	it("handles poles, overflow and non-finite input", () => {
		expect(gamma(0)).toBeNaN();
		expect(gamma(-3)).toBeNaN();
		expect(gamma(172)).toBe(Number.POSITIVE_INFINITY);
		expect(gamma(171.5)).toBeLessThan(Number.POSITIVE_INFINITY);
		expect(gamma(172.5)).toBe(Number.POSITIVE_INFINITY);
		expect(gamma(Number.NaN)).toBeNaN();
		expect(gamma(Number.NEGATIVE_INFINITY)).toBeNaN();
		expect(gamma(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
	});
});

describe("logGamma", () => {
	it("matches known values", () => {
		expect(logGamma(1)).toBe(0);
		expect(logGamma(2)).toBe(0);
		expect(logGamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 13);
		expect(logGamma(5)).toBeCloseTo(Math.log(24), 13);
		expect(logGamma(101)).toBeCloseTo(363.7393755555635, 10);
		expect(logGamma(1000)).toBeCloseTo(5905.220423209181, 8);
		expect(logGamma(-0.5)).toBeCloseTo(Math.log(2 * Math.sqrt(Math.PI)), 13);
	});

	it("agrees with gamma", () => {
		for (const x of [0.3, 1.7, 4.2, 20.5, 100]) {
			expect(logGamma(x)).toBeCloseTo(Math.log(gamma(x)), 10);
		}
	});

	it("handles poles and non-finite input", () => {
		expect(logGamma(0)).toBe(Number.POSITIVE_INFINITY);
		expect(logGamma(-2)).toBe(Number.POSITIVE_INFINITY);
		expect(logGamma(Number.NaN)).toBeNaN();
		expect(logGamma(Number.NEGATIVE_INFINITY)).toBeNaN();
		expect(logGamma(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
	});
});
