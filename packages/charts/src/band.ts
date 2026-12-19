/**
 * Where a value sits on an axis that may be categorical, and whether a value
 * axis has a zero for a mark to grow from. Pure; internal to the charts.
 */

import type { BandKey, BandScale, Range } from "@sophistry/core/geometry";

/**
 * Where `value` sits along an axis, in data units: a category's band centre
 * on a band axis (a number is looked up as a category first, then taken as
 * a slot coordinate), otherwise the number itself.
 *
 * @returns The position, or undefined when there is none.
 */
export function positionOf(
	band: BandScale | undefined,
	value: BandKey | null | undefined,
): number | undefined {
	if (value === null || value === undefined) return undefined;
	if (band && band.index(value) >= 0) return band.center(value);
	return typeof value === "number" && Number.isFinite(value)
		? value
		: undefined;
}

/**
 * The extent of a category's band, `[start, end]` in data units, or undefined
 * when there is no band axis or the category is not on it.
 */
export function bandSpan(
	band: BandScale | undefined,
	value: BandKey | null | undefined,
): [number, number] | undefined {
	if (!band || value === null || value === undefined) return undefined;
	const start = band.start(value);
	return start === undefined ? undefined : [start, start + band.bandwidth];
}

/** Whether a value axis's range contains 0 for a mark to grow from; marks on axes without one fade in instead. */
export function growsFromZero(range: Readonly<Range>): boolean {
	return Math.min(range[0], range[1]) <= 0 && Math.max(range[0], range[1]) >= 0;
}

/**
 * A band scale over numeric categories that are positions in data units:
 * category `k` is centred at `k` and its band is `width` wide, so bars inside
 * a core `axes` stand where their values are. Categories that are not finite
 * numbers are not on it.
 *
 * @param keys - The categories (every one may repeat).
 * @param width - A band's width in data units. Defaults to 0.6 of the smallest gap between distinct categories (0.6 when there is one).
 */
export function numericBand(
	keys: readonly BandKey[],
	width?: number,
): BandScale<BandKey> {
	const positions = [
		...new Set(
			keys.filter(
				(key): key is number => typeof key === "number" && Number.isFinite(key),
			),
		),
	].sort((a, b) => a - b);
	let gap = Number.POSITIVE_INFINITY;
	for (let i = 1; i < positions.length; i++)
		gap = Math.min(
			gap,
			(positions[i] as number) - (positions[i - 1] as number),
		);
	const bandwidth =
		width !== undefined && Number.isFinite(width) && width > 0
			? width
			: (Number.isFinite(gap) ? gap : 1) * 0.6;
	const slots = new Map(positions.map((key, i) => [key, i]));
	const first = positions[0] ?? 0;
	const last = positions[positions.length - 1] ?? 0;
	const centre = (key: BandKey) =>
		typeof key === "number" && slots.has(key) ? key : undefined;
	return {
		domain: positions,
		range: [first - bandwidth, last + bandwidth, bandwidth],
		bandwidth,
		index: (key) => (typeof key === "number" ? (slots.get(key) ?? -1) : -1),
		start: (key) => {
			const at = centre(key);
			return at === undefined ? undefined : at - bandwidth / 2;
		},
		center: centre,
	};
}
