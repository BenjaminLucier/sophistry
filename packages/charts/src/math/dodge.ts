/**
 * Dodging overlapping marks apart: in data space, sub-bands within a
 * category's band (`dodgeSpan`, grouped bars); in screen space, circles
 * pushed off an axis until they clear each other (`beeswarmOffsets`).
 */

import { clamp01 } from "@sophistry/core/geometry";

/**
 * Sub-band `slot` of `count` within one band, as fractions `[from, to]` of
 * the band, with `padding` of each sub-band left empty.
 *
 * @param padding - Fraction of each sub-band left empty, 0..1. Defaults to 0.1.
 * @category Math & helpers
 */
export function dodgeSpan(
	slot: number,
	count: number,
	padding = 0.1,
): [number, number] {
	const n = Math.max(1, Math.floor(count));
	const pad = Number.isFinite(padding) ? clamp01(padding) : 0;
	return [(slot + pad / 2) / n, (slot + 1 - pad / 2) / n];
}

/** @category Math */
export interface BeeswarmOptions {
	/**
	 * Which side of the axis circles may move to: `"both"` (centred on the
	 * axis), `"positive"` or `"negative"` (standing on a baseline).
	 * @default "both"
	 */
	side?: "both" | "positive" | "negative";
	/** Extra room left between neighbouring circles, in the same units as the radii. @default 0 */
	gap?: number;
}

/**
 * Beeswarm offsets: each circle keeps its position along the axis and moves
 * across it just far enough to clear those placed before it (in ascending
 * order). Deterministic, so it scrubs. Positions and radii share units
 * (scene units).
 *
 * @param positions - Each circle's centre along the axis; non-finite ones get `NaN`.
 * @param radii - One radius for every circle, or one per circle.
 * @returns One offset across the axis per circle.
 * @category Math & helpers
 */
export function beeswarmOffsets(
	positions: readonly number[],
	radii: number | readonly number[],
	options: BeeswarmOptions = {},
): number[] {
	const side = options.side ?? "both";
	const gap = Math.max(0, options.gap ?? 0);
	const radius = (i: number) => {
		const r = typeof radii === "number" ? radii : (radii[i] ?? 0);
		return Number.isFinite(r) ? Math.max(0, r) : 0;
	};
	const offsets = positions.map(() => Number.NaN);
	const order = positions
		.map((_, i) => i)
		.filter((i) => Number.isFinite(positions[i]))
		.sort((a, b) => positions[a] - positions[b] || a - b);
	let maxRadius = 0;
	for (const i of order) maxRadius = Math.max(maxRadius, radius(i));

	const n = order.length;
	const along = Float64Array.from(order, (i) => positions[i]);
	const sizes = Float64Array.from(order, radius);
	const across = new Float64Array(n);
	/** No two circles this far apart touch, whichever comes later. */
	const reach = 2 * maxRadius + gap;
	/**
	 * The near circles by the low end of the offsets they keep the current one
	 * out of. Kept from circle to circle: the order hardly changes, so sorting
	 * it by insertion again costs about one pass.
	 */
	const near = new Int32Array(n);
	let nearCount = 0;
	const low = new Float64Array(n);
	const high = new Float64Array(n);
	/** Those offsets merged into disjoint open intervals, ascending. */
	const mergedLow = new Float64Array(n);
	const mergedHigh = new Float64Array(n);
	let mergedCount = 0;
	let first = 0;

	const allowed = (offset: number) =>
		side === "both" ||
		(side === "positive" ? offset >= -1e-12 : offset <= 1e-12);
	/** Whether no near circle keeps the current one out of `offset`. */
	const free = (offset: number): boolean => {
		let from = 0;
		let to = mergedCount;
		while (from < to) {
			const mid = (from + to) >> 1;
			if (mergedLow[mid] < offset) from = mid + 1;
			else to = mid;
		}
		return from === 0 || offset >= mergedHigh[from - 1];
	};

	for (let own = 0; own < n; own++) {
		const p = along[own];
		const r = sizes[own];
		// Placed circles are in ascending position: drop the ones too far left.
		while (first < own && p - along[first] >= reach) first++;

		let kept = 0;
		for (let slot = 0; slot < nearCount; slot++) {
			const k = near[slot];
			const dx = p - along[k];
			// Out of reach of the largest circle, so of every later one.
			if (dx >= maxRadius + sizes[k] + gap) continue;
			const d = r + sizes[k] + gap;
			// The slack lets a circle touch the one it was placed against.
			const squared = d * d - 1e-9 - dx * dx;
			const half = Math.abs(dx) < d && squared > 0 ? Math.sqrt(squared) : 0;
			low[k] = across[k] - half;
			high[k] = across[k] + half;
			let to = kept++;
			while (to > 0 && low[near[to - 1]] > low[k]) {
				near[to] = near[to - 1];
				to--;
			}
			near[to] = k;
		}
		nearCount = kept;
		mergedCount = 0;
		for (let slot = 0; slot < nearCount; slot++) {
			const k = near[slot];
			if (!(high[k] > low[k])) continue;
			if (mergedCount > 0 && low[k] < mergedHigh[mergedCount - 1]) {
				if (high[k] > mergedHigh[mergedCount - 1])
					mergedHigh[mergedCount - 1] = high[k];
			} else {
				mergedLow[mergedCount] = low[k];
				mergedHigh[mergedCount++] = high[k];
			}
		}

		let best = Number.NaN;
		const consider = (offset: number) => {
			const closer =
				Number.isNaN(best) ||
				Math.abs(offset) < Math.abs(best) - 1e-12 ||
				(Math.abs(Math.abs(offset) - Math.abs(best)) <= 1e-12 && offset > best);
			if (closer && allowed(offset) && free(offset)) best = offset;
		};
		consider(0);
		for (let k = first; k < own; k++) {
			const d = r + sizes[k] + gap;
			const dx = p - along[k];
			if (Math.abs(dx) >= d) continue;
			const dy = Math.sqrt(Math.max(0, d * d - dx * dx));
			consider(across[k] + dy);
			consider(across[k] - dy);
		}
		across[own] = Number.isNaN(best) ? 0 : best;
		offsets[order[own]] = across[own];
		near[nearCount++] = own;
	}
	return offsets;
}
