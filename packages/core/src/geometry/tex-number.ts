/**
 * Number and matrix formatting as TeX source, with one consistent policy for
 * negative zero, minus signs, rounding and simple fractions. Pure and DOM-free.
 */

/**
 * Options for `numberTex` and `matrixTex`.
 *
 * @category Formatting
 */
export interface NumberTexOptions {
	/** Most digits after the decimal point; trailing zeros are dropped. Defaults to 3. */
	digits?: number;
	/** Render simple rationals such as 0.5 as `\frac{1}{2}`. Defaults to `false`. */
	fraction?: boolean;
	/** Largest denominator `fraction` will use. Defaults to 100. */
	maxDenominator?: number;
}

/** The best rational approximation `p/q` with `q <= maxDenominator`, by continued fractions. */
function nearestFraction(
	value: number,
	maxDenominator: number,
): [number, number] {
	let [p0, q0, p1, q1] = [0, 1, 1, 0];
	let remainder = value;
	for (let i = 0; i < 64; i += 1) {
		const whole = Math.floor(remainder);
		const p2 = whole * p1 + p0;
		const q2 = whole * q1 + q0;
		if (q2 > maxDenominator) break;
		[p0, q0, p1, q1] = [p1, q1, p2, q2];
		const fractional = remainder - whole;
		if (fractional < 1e-12) break;
		remainder = 1 / fractional;
	}
	return [p1, q1];
}

/**
 * A number as TeX source.
 *
 * Negative zero and values rounding to zero print as `0`, negatives use `-`, and
 * with `fraction: true` a near-ratio prints as `\frac{p}{q}`. `NaN` prints
 * `\text{NaN}` and infinities `\infty`.
 *
 * @example
 * ```ts
 * import { numberTex } from "@sophistry/core/geometry";
 *
 * numberTex(-0); // "0"
 * numberTex(-1.5); // "-1.5"
 * numberTex(-0.75, { fraction: true }); // "-\\frac{3}{4}"
 * ```
 *
 * @param value - The number.
 * @param options - `digits`, `fraction`, `maxDenominator`.
 * @returns TeX source for use in math mode.
 * @category Formatting
 */
export function numberTex(
	value: number,
	options: NumberTexOptions = {},
): string {
	if (Number.isNaN(value)) return "\\text{NaN}";
	if (!Number.isFinite(value)) return value < 0 ? "-\\infty" : "\\infty";
	const digits = Math.min(20, Math.max(0, Math.floor(options.digits ?? 3)));
	const negative = value < 0;
	const magnitude = Math.abs(value);
	if (options.fraction && magnitude < 1e15) {
		const maxDenominator = Math.max(
			1,
			Math.floor(options.maxDenominator ?? 100),
		);
		const [p, q] = nearestFraction(magnitude, maxDenominator);
		if (q > 1 && Math.abs(magnitude - p / q) <= 1e-9 * Math.max(1, magnitude)) {
			return `${negative ? "-" : ""}\\frac{${p}}{${q}}`;
		}
	}
	let text: string;
	if (magnitude >= 1e21) {
		const [mantissa = "", exponent = "0"] = magnitude
			.toExponential(digits)
			.split("e");
		const trimmed = mantissa.includes(".")
			? mantissa.replace(/\.?0+$/, "")
			: mantissa;
		text = `${trimmed}\\times 10^{${Number(exponent)}}`;
	} else {
		text = magnitude.toFixed(digits);
		if (text.includes(".")) text = text.replace(/\.?0+$/, "");
	}
	return negative && text !== "0" ? `-${text}` : text;
}

/**
 * A matrix as a TeX `bmatrix`, each entry formatted by `numberTex`.
 *
 * @param rows - The entries, row by row.
 * @param options - `digits`, `fraction`, `maxDenominator`, as for `numberTex`.
 * @returns TeX source for use in math mode.
 *
 * @example
 * ```ts
 * import { matrixTex } from "@sophistry/core/geometry";
 *
 * matrixTex([[1, -0.5], [0, 2]]);
 * // "\\begin{bmatrix}1 & -0.5 \\\\ 0 & 2\\end{bmatrix}"
 * ```
 *
 * @category Formatting
 */
export function matrixTex(
	rows: readonly (readonly number[])[],
	options: NumberTexOptions = {},
): string {
	const body = rows
		.map((row) => row.map((value) => numberTex(value, options)).join(" & "))
		.join(" \\\\ ");
	return `\\begin{bmatrix}${body}\\end{bmatrix}`;
}
