/**
 * Special functions and the normal distribution: `erf`, `erfc`, `gamma`,
 * `logGamma`, and the normal density, distribution and quantile. Pure and
 * DOM-free; accurate to roughly 1e-14 relative error over their usual range.
 */

const SQRT_PI = Math.sqrt(Math.PI);
const SQRT_2 = Math.SQRT2;
const SQRT_TAU = Math.sqrt(2 * Math.PI);

/** Where `erfc` switches from the power series to the continued fraction. */
const ERFC_SERIES_LIMIT = 2.5;

/** `erf(x)` for `0 <= x < ERFC_SERIES_LIMIT`, by the all-positive series in `e^(-x^2)`. */
function erfSeries(x: number): number {
	const x2 = x * x;
	let term = x;
	let sum = x;
	for (let n = 1; n < 300; n += 1) {
		term *= (2 * x2) / (2 * n + 1);
		sum += term;
		if (term < sum * 1e-17) break;
	}
	return (2 / SQRT_PI) * Math.exp(-x2) * sum;
}

/** `erfc(x)` for `x >= ERFC_SERIES_LIMIT`, by the continued fraction. */
function erfcFraction(x: number): number {
	let tail = x;
	for (let k = 120; k >= 1; k -= 1) tail = x + k / 2 / tail;
	return Math.exp(-x * x) / (SQRT_PI * tail);
}

/**
 * The error function, `2/sqrt(pi) * integral of e^(-t^2) from 0 to x`.
 * Odd, with limits -1 and 1; `NaN` gives `NaN`.
 *
 * @param x - Any number.
 * @returns A value in -1..1.
 *
 * @example
 * ```ts
 * import { erf } from "@sophistry/core/geometry";
 *
 * erf(1); // 0.8427007929497149
 * ```
 *
 * @category Statistics
 */
export function erf(x: number): number {
	if (Number.isNaN(x)) return Number.NaN;
	const ax = Math.abs(x);
	const value = ax < ERFC_SERIES_LIMIT ? erfSeries(ax) : 1 - erfcFraction(ax);
	return x < 0 ? -value : value;
}

/**
 * The complementary error function, `1 - erf(x)`, computed without the
 * cancellation that subtracting would cause for large `x`, so the upper tail
 * keeps its relative accuracy. `NaN` gives `NaN`.
 *
 * @param x - Any number.
 * @returns A value in 0..2.
 *
 * @example
 * ```ts
 * import { erfc } from "@sophistry/core/geometry";
 *
 * erfc(5); // 1.5374597944280347e-12
 * ```
 *
 * @category Statistics
 */
export function erfc(x: number): number {
	if (Number.isNaN(x)) return Number.NaN;
	const ax = Math.abs(x);
	const upper = ax < ERFC_SERIES_LIMIT ? 1 - erfSeries(ax) : erfcFraction(ax);
	return x < 0 ? 2 - upper : upper;
}

/**
 * The normal probability density.
 *
 * @param x - The point.
 * @param mean - Centre of the distribution. Defaults to 0.
 * @param sd - Standard deviation; must be positive (otherwise `NaN`). Defaults to 1.
 * @returns The density at `x`.
 *
 * @example
 * ```ts
 * import { normalPdf } from "@sophistry/core/geometry";
 *
 * normalPdf(0); // 0.3989422804014327
 * ```
 *
 * @category Statistics
 */
export function normalPdf(x: number, mean = 0, sd = 1): number {
	if (!(sd > 0)) return Number.NaN;
	const z = (x - mean) / sd;
	return Math.exp(-0.5 * z * z) / (sd * SQRT_TAU);
}

/**
 * The normal cumulative distribution: the probability of a draw at or below
 * `x`. Accurate in both tails.
 *
 * @param x - The point.
 * @param mean - Centre of the distribution. Defaults to 0.
 * @param sd - Standard deviation; must be positive (otherwise `NaN`). Defaults to 1.
 * @returns A probability in 0..1.
 *
 * @example
 * ```ts
 * import { normalCdf } from "@sophistry/core/geometry";
 *
 * normalCdf(1.96); // 0.9750021048517795
 * ```
 *
 * @category Statistics
 */
export function normalCdf(x: number, mean = 0, sd = 1): number {
	if (!(sd > 0)) return Number.NaN;
	return 0.5 * erfc(-(x - mean) / (sd * SQRT_2));
}

const ACKLAM_A = [
	-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
	1.38357751867269e2, -3.066479806614716e1, 2.506628277459239,
] as const;
const ACKLAM_B = [
	-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
	6.680131188771972e1, -1.328068155288572e1,
] as const;
const ACKLAM_C = [
	-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
	-2.549732539343734, 4.374664141464968, 2.938163982698783,
] as const;
const ACKLAM_D = [
	7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996,
	3.754408661907416,
] as const;

function horner(coefficients: readonly number[], x: number): number {
	let value = 0;
	for (const c of coefficients) value = value * x + c;
	return value;
}

/**
 * The normal quantile function, the inverse of `normalCdf`: the `x` with
 * `normalCdf(x, mean, sd) = p`. Uses Acklam's rational approximation refined
 * by one Halley step, which brings it to near machine precision.
 *
 * @param p - A probability. 0 gives `-Infinity` and 1 gives `Infinity`; outside
 *   0..1 or `NaN` gives `NaN`.
 * @param mean - Centre of the distribution. Defaults to 0.
 * @param sd - Standard deviation; must be positive (otherwise `NaN`). Defaults to 1.
 * @returns The `p`-quantile.
 *
 * @example
 * ```ts
 * import { normalQuantile } from "@sophistry/core/geometry";
 *
 * normalQuantile(0.975); // 1.959963984540054
 * ```
 *
 * @category Statistics
 */
export function normalQuantile(p: number, mean = 0, sd = 1): number {
	if (!(sd > 0) || !(p >= 0 && p <= 1)) return Number.NaN;
	if (p === 0) return Number.NEGATIVE_INFINITY;
	if (p === 1) return Number.POSITIVE_INFINITY;
	const split = 0.02425;
	let z: number;
	if (p < split) {
		const q = Math.sqrt(-2 * Math.log(p));
		z = horner(ACKLAM_C, q) / (horner(ACKLAM_D, q) * q + 1);
	} else if (p > 1 - split) {
		const q = Math.sqrt(-2 * Math.log(1 - p));
		z = -horner(ACKLAM_C, q) / (horner(ACKLAM_D, q) * q + 1);
	} else {
		const q = p - 0.5;
		const r = q * q;
		z = (horner(ACKLAM_A, r) * q) / (horner(ACKLAM_B, r) * r + 1);
	}
	// One Halley step against the exact CDF.
	const error = 0.5 * erfc(-z / SQRT_2) - p;
	const u = error * SQRT_TAU * Math.exp((z * z) / 2);
	z -= u / (1 + (z * u) / 2);
	return mean + sd * z;
}

const LANCZOS = [
	0.99999999999980993, 676.5203681218851, -1259.1392167224028,
	771.32342877765313, -176.61502916214059, 12.507343278686905,
	-0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
] as const;
const LANCZOS_G = 7;

/** The Lanczos sum and shifted argument for `x >= 0.5`. */
function lanczos(x: number): { sum: number; t: number } {
	const z = x - 1;
	let sum = LANCZOS[0];
	for (let i = 1; i < LANCZOS.length; i += 1)
		sum += (LANCZOS[i] as number) / (z + i);
	return { sum, t: z + LANCZOS_G + 0.5 };
}

/**
 * The gamma function, which extends the factorial: `gamma(n) = (n - 1)!`.
 * Exact for integers up to 171 (as far as a double holds them), Lanczos
 * elsewhere, with the reflection formula for negative arguments.
 *
 * @param x - Any number. Zero and the negative integers are poles and give
 *   `NaN`; arguments above about 171.6 overflow to `Infinity`.
 * @returns `gamma(x)`.
 *
 * @example
 * ```ts
 * import { gamma } from "@sophistry/core/geometry";
 *
 * gamma(5); // 24
 * gamma(0.5); // Math.sqrt(Math.PI)
 * ```
 *
 * @category Statistics
 */
export function gamma(x: number): number {
	if (Number.isNaN(x) || x === Number.NEGATIVE_INFINITY) return Number.NaN;
	if (x === Number.POSITIVE_INFINITY) return x;
	if (Number.isInteger(x)) {
		if (x <= 0) return Number.NaN;
		if (x > 171) return Number.POSITIVE_INFINITY;
		let product = 1;
		for (let k = 2; k < x; k += 1) product *= k;
		return product;
	}
	if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
	const { sum, t } = lanczos(x);
	// Split the power so t^(x - 1/2) does not overflow before the result does.
	const half = t ** ((x - 0.5) / 2);
	return SQRT_TAU * half * (Math.exp(-t) * half) * sum;
}

/**
 * The natural log of `abs(gamma(x))`, which stays finite long after `gamma`
 * overflows. Use it for binomial coefficients and other large factorial
 * ratios.
 *
 * @param x - Any number. Zero and the negative integers are poles and give
 *   `Infinity`; `NaN` gives `NaN`.
 * @returns `ln(abs(gamma(x)))`.
 *
 * @example
 * ```ts
 * import { logGamma } from "@sophistry/core/geometry";
 *
 * logGamma(101); // ln(100!) = 363.7393755555635
 * ```
 *
 * @category Statistics
 */
export function logGamma(x: number): number {
	if (Number.isNaN(x) || x === Number.NEGATIVE_INFINITY) return Number.NaN;
	if (x === Number.POSITIVE_INFINITY) return x;
	if (x === 1 || x === 2) return 0;
	if (Number.isInteger(x) && x <= 0) return Number.POSITIVE_INFINITY;
	if (x < 0.5) {
		return (
			Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - logGamma(1 - x)
		);
	}
	const { sum, t } = lanczos(x);
	return Math.log(SQRT_TAU) + (x - 0.5) * Math.log(t) - t + Math.log(sum);
}
