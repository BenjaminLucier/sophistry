/**
 * Numerical integration: adaptive Simpson's rule on a finite interval.
 * Pure and DOM-free.
 */

/**
 * Options for `integrate`.
 *
 * @category Numerics
 */
export interface IntegrateOptions {
	/** Absolute error tolerance for the whole integral. Defaults to `1e-10`. */
	tolerance?: number;
	/** Deepest bisection of any panel (a panel is at most `(b - a) / 2^maxDepth` wide). Defaults to 40. */
	maxDepth?: number;
	/** Panels the interval is cut into before adapting, so a feature that lines up with the first few probes is not missed. Defaults to 8. */
	panels?: number;
}

function simpson(fa: number, fm: number, fb: number, width: number): number {
	return (width / 6) * (fa + 4 * fm + fb);
}

function refine(
	f: (x: number) => number,
	a: number,
	b: number,
	fa: number,
	fm: number,
	fb: number,
	whole: number,
	tolerance: number,
	depth: number,
): number {
	const m = (a + b) / 2;
	const lm = (a + m) / 2;
	const rm = (m + b) / 2;
	const flm = f(lm);
	const frm = f(rm);
	const left = simpson(fa, flm, fm, m - a);
	const right = simpson(fm, frm, fb, b - m);
	const delta = left + right - whole;
	if (!Number.isFinite(delta)) return Number.NaN;
	if (depth <= 0 || Math.abs(delta) <= 15 * tolerance) {
		// Richardson extrapolation: the error of the two-panel estimate is delta / 15.
		return left + right + delta / 15;
	}
	return (
		refine(f, a, m, fa, flm, fm, left, tolerance / 2, depth - 1) +
		refine(f, m, b, fm, frm, fb, right, tolerance / 2, depth - 1)
	);
}

/**
 * The definite integral of `f` from `a` to `b` by adaptive Simpson's rule.
 *
 * Reversed bounds give the negated integral (`integrate(f, b, a) === -integrate(f, a, b)`),
 * and equal bounds give 0. Both bounds must be finite: an infinite or `NaN`
 * bound returns `NaN` (substitute a variable to integrate over an infinite
 * range). If `f` returns a non-finite value at any probe the result is `NaN`,
 * so an integrable singularity at an endpoint is not supported; integrate up to
 * it from a little inside.
 *
 * @param f - The integrand.
 * @param a - Lower limit.
 * @param b - Upper limit; may be below `a`.
 * @param options - `tolerance`, `maxDepth` and `panels`.
 * @returns The integral, or `NaN` for a non-finite bound or integrand value.
 *
 * @example
 * ```ts
 * import { integrate } from "@sophistry/core/geometry";
 *
 * const area = integrate(Math.sin, 0, Math.PI); // 2
 * ```
 *
 * @category Numerics
 */
export function integrate(
	f: (x: number) => number,
	a: number,
	b: number,
	options: IntegrateOptions = {},
): number {
	if (!Number.isFinite(a) || !Number.isFinite(b)) return Number.NaN;
	if (a === b) return 0;
	if (a > b) return -integrate(f, b, a, options);
	const tolerance = Math.max(options.tolerance ?? 1e-10, Number.MIN_VALUE);
	const maxDepth = Math.max(0, Math.floor(options.maxDepth ?? 40));
	const panels = Math.max(1, Math.floor(options.panels ?? 8));
	const width = (b - a) / panels;
	let total = 0;
	let left = a;
	let fLeft = f(left);
	for (let i = 0; i < panels; i += 1) {
		const right = i === panels - 1 ? b : a + (i + 1) * width;
		const mid = (left + right) / 2;
		const fMid = f(mid);
		const fRight = f(right);
		const whole = simpson(fLeft, fMid, fRight, right - left);
		total += refine(
			f,
			left,
			right,
			fLeft,
			fMid,
			fRight,
			whole,
			tolerance / panels,
			maxDepth,
		);
		left = right;
		fLeft = fRight;
	}
	return total;
}
