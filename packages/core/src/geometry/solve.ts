/**
 * Root finding on an interval: every solution of `f(x) = target`, found by
 * sampling, Brent's method inside each sign change, and a minimum-of-`|f - target|`
 * search for tangencies. Pure and DOM-free.
 */

/**
 * Options for `solve` and `crossings`.
 *
 * @category Numerics
 */
export interface SolveOptions {
	/** Equally spaced probes across the interval. Roots closer together than one probe step can be missed. Defaults to 512. */
	samples?: number;
	/** Absolute accuracy in `x` of a crossing. Defaults to `1e-12`. */
	tolerance?: number;
	/**
	 * How close `|f(x) - target|` must get for a touch without crossing to count
	 * as a root (scaled by `max(1, |target|)`). Defaults to `1e-9`. Zero turns
	 * tangency detection off.
	 */
	tangentTolerance?: number;
	/** Brent iterations per bracket. Defaults to 200. */
	maxIterations?: number;
}

interface Root {
	x: number;
	crossing: boolean;
}

function brent(
	g: (x: number) => number,
	lo: number,
	hi: number,
	gLo: number,
	gHi: number,
	tolerance: number,
	maxIterations: number,
): number {
	let a = lo;
	let b = hi;
	let fa = gLo;
	let fb = gHi;
	let c = a;
	let fc = fa;
	let d = b - a;
	let e = d;
	for (let i = 0; i < maxIterations; i += 1) {
		if ((fb > 0 && fc > 0) || (fb < 0 && fc < 0)) {
			c = a;
			fc = fa;
			d = b - a;
			e = d;
		}
		if (Math.abs(fc) < Math.abs(fb)) {
			a = b;
			b = c;
			c = a;
			fa = fb;
			fb = fc;
			fc = fa;
		}
		const tol = 2 * Number.EPSILON * Math.abs(b) + tolerance / 2;
		const m = (c - b) / 2;
		if (Math.abs(m) <= tol || fb === 0) return b;
		if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
			const s = fb / fa;
			let p: number;
			let q: number;
			if (a === c) {
				p = 2 * m * s;
				q = 1 - s;
			} else {
				const qa = fa / fc;
				const r = fb / fc;
				p = s * (2 * m * qa * (qa - r) - (b - a) * (r - 1));
				q = (qa - 1) * (r - 1) * (s - 1);
			}
			if (p > 0) q = -q;
			p = Math.abs(p);
			if (2 * p < Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))) {
				e = d;
				d = p / q;
			} else {
				d = m;
				e = m;
			}
		} else {
			d = m;
			e = m;
		}
		a = b;
		fa = fb;
		b += Math.abs(d) > tol ? d : m > 0 ? tol : -tol;
		fb = g(b);
	}
	return b;
}

/** Golden-section minimum of `|g|` on `[lo, hi]`. */
function minimise(g: (x: number) => number, lo: number, hi: number): number {
	const invPhi = (Math.sqrt(5) - 1) / 2;
	let a = lo;
	let b = hi;
	let c = b - invPhi * (b - a);
	let d = a + invPhi * (b - a);
	let fc = Math.abs(g(c));
	let fd = Math.abs(g(d));
	for (
		let i = 0;
		i < 200 && Math.abs(b - a) > 1e-15 * Math.max(1, Math.abs(a));
		i += 1
	) {
		if (fc < fd) {
			b = d;
			d = c;
			fd = fc;
			c = b - invPhi * (b - a);
			fc = Math.abs(g(c));
		} else {
			a = c;
			c = d;
			fc = fd;
			d = a + invPhi * (b - a);
			fd = Math.abs(g(d));
		}
	}
	return (a + b) / 2;
}

function findRoots(
	f: (x: number) => number,
	target: number,
	range: readonly [number, number],
	options: SolveOptions,
	withTangents: boolean,
): Root[] {
	const [first, second] = range;
	if (
		!Number.isFinite(first) ||
		!Number.isFinite(second) ||
		Number.isNaN(target)
	)
		return [];
	const lo = Math.min(first, second);
	const hi = Math.max(first, second);
	const g = (x: number) => f(x) - target;
	if (lo === hi) return g(lo) === 0 ? [{ x: lo, crossing: false }] : [];
	const samples = Math.max(2, Math.floor(options.samples ?? 512));
	const tolerance = options.tolerance ?? 1e-12;
	const tangentTolerance =
		(options.tangentTolerance ?? 1e-9) * Math.max(1, Math.abs(target));
	const maxIterations = options.maxIterations ?? 200;
	const step = (hi - lo) / samples;
	const xs: number[] = [];
	const gs: number[] = [];
	for (let i = 0; i <= samples; i += 1) {
		const x = i === samples ? hi : lo + i * step;
		xs.push(x);
		gs.push(g(x));
	}
	const roots: Root[] = [];
	for (let i = 0; i <= samples; i += 1) {
		const here = gs[i] as number;
		if (here === 0) {
			const before = i > 0 ? (gs[i - 1] as number) : Number.NaN;
			const after = i < samples ? (gs[i + 1] as number) : Number.NaN;
			roots.push({ x: xs[i] as number, crossing: before * after < 0 });
			continue;
		}
		if (i < samples) {
			const next = gs[i + 1] as number;
			if (here * next < 0) {
				const x = brent(
					g,
					xs[i] as number,
					xs[i + 1] as number,
					here,
					next,
					tolerance,
					maxIterations,
				);
				roots.push({ x, crossing: true });
				continue;
			}
		}
		if (withTangents && tangentTolerance > 0 && i > 0 && i < samples) {
			const before = gs[i - 1] as number;
			const after = gs[i + 1] as number;
			const sameSide =
				(before > 0 && here > 0 && after > 0) ||
				(before < 0 && here < 0 && after < 0);
			if (!sameSide) continue;
			const mag = Math.abs(here);
			if (mag <= Math.abs(before) && mag < Math.abs(after)) {
				const x = minimise(g, xs[i - 1] as number, xs[i + 1] as number);
				const value = g(x);
				if (Math.abs(value) <= tangentTolerance)
					roots.push({ x, crossing: false });
			}
		}
	}
	roots.sort((p, q) => p.x - q.x);
	const merged: Root[] = [];
	const merge = Math.max(tolerance * 4, step * 1e-6);
	for (const root of roots) {
		const last = merged[merged.length - 1];
		if (last && root.x - last.x <= merge) {
			last.crossing = last.crossing || root.crossing;
		} else {
			merged.push(root);
		}
	}
	return merged;
}

/**
 * Every solution of `f(x) = target` in a closed interval, ascending.
 *
 * The interval is sampled, each sign change of `f - target` is bracketed and
 * refined with Brent's method, samples that land exactly on the target are
 * roots, and a local minimum of `|f - target|` that dips to within
 * `tangentTolerance` without changing sign is reported as a tangency (so
 * `x * x = 0` finds `0`). A tangent root is accurate to roughly the square
 * root of machine precision (more loosely for higher-order contact), not to
 * `tolerance`. Roots closer together than one sample step, or a pair of roots
 * inside a single step, can be missed: raise `samples` for a busy function.
 * Non-finite samples are skipped, and a non-finite range or `NaN` target
 * returns `[]`. The bounds may be given in either order.
 *
 * @param f - The function.
 * @param target - The value to solve for.
 * @param range - `[lo, hi]`, the interval to search (finite).
 * @param options - `samples`, `tolerance`, `tangentTolerance`, `maxIterations`.
 * @returns The roots, sorted ascending, each reported once.
 *
 * @example
 * ```ts
 * import { solve } from "@sophistry/core/geometry";
 *
 * solve((x) => x * x, 4, [-5, 5]); // [-2, 2]
 * solve((x) => x * x, 0, [-1, 1]); // [~0], a tangency
 * ```
 *
 * @category Numerics
 */
export function solve(
	f: (x: number) => number,
	target: number,
	range: readonly [number, number],
	options: SolveOptions = {},
): number[] {
	return findRoots(f, target, range, options, true).map((root) => root.x);
}

/**
 * The solutions of `f(x) = target` where `f - target` changes sign, ascending.
 * A tangency (touching the target without crossing) is not reported, and a
 * root exactly at an end of the interval is not a crossing because nothing is
 * seen on its far side. Same sampling caveats as `solve`.
 *
 * @param f - The function.
 * @param target - The value to cross.
 * @param range - `[lo, hi]`, the interval to search (finite).
 * @param options - `samples`, `tolerance`, `maxIterations`.
 * @returns The crossing points, sorted ascending.
 *
 * @example
 * ```ts
 * import { crossings } from "@sophistry/core/geometry";
 *
 * crossings((x) => x * x, 0, [-1, 1]); // [], it only touches
 * crossings((x) => x * x * x, 0, [-1, 1]); // [~0]
 * ```
 *
 * @category Numerics
 */
export function crossings(
	f: (x: number) => number,
	target: number,
	range: readonly [number, number],
	options: Omit<SolveOptions, "tangentTolerance"> = {},
): number[] {
	return findRoots(f, target, range, options, false)
		.filter((root) => root.crossing)
		.map((root) => root.x);
}
