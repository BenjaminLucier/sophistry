/**
 * Scatter keyed-join helpers: cached drawn index lists per side and entering
 * marker stagger orders, stable while their inputs are.
 */

import type { BandKey } from "@sophistry/core/geometry";
import type { StaggerOrder } from "../props.js";
import { orderRanks } from "../stagger.js";
import type { Side } from "./scatter-data.js";

/** An end's drawn indices (finite positions), cached on the side. */
const drawnCache = new WeakMap<Side, number[]>();
export function drawnIndices(side: Side, drawnOf: (side: Side) => number[]) {
	let out = drawnCache.get(side);
	if (!out) {
		out = drawnOf(side);
		drawnCache.set(side, out);
	}
	return out;
}

/**
 * The `drawn` function the keyed join reads both ends through: stable while
 * the sides are, so the join's per-end caches hold.
 */
const drawnFns = new WeakMap<
	object,
	{
		from: Side;
		to: Side | undefined;
		fn: (data: readonly unknown[]) => number[];
	}
>();
export function drawnFor(
	state: object,
	from: Side,
	to: Side | undefined,
	drawnOf: (side: Side) => number[],
) {
	const last = drawnFns.get(state);
	if (last && last.from === from && last.to === to) return last.fn;
	const fn = (data: readonly unknown[]) =>
		data === from.data
			? drawnIndices(from, drawnOf)
			: to && data === to.data
				? drawnIndices(to, drawnOf)
				: [];
	drawnFns.set(state, { from, to, fn });
	return fn;
}

/** Entering markers' stagger order, as the keyed join takes it: cached on its inputs, so the join's rank cache can hold. */
export type EnterRanks = (
	entering: readonly BandKey[],
	join: unknown,
	toIndex: (key: BandKey) => number,
) => number[];
const enterRankFns = new WeakMap<Side, Map<string, EnterRanks>>();
const NO_SIDE: Side = {
	data: [],
	xs: [],
	ys: [],
	sizes: undefined,
	sizeMax: undefined,
};
export function enterRanksFor(
	order: StaggerOrder | undefined,
	to: Side | undefined,
): EnterRanks {
	const side = to ?? NO_SIDE;
	const name = order === "random" ? "random" : "position";
	let byOrder = enterRankFns.get(side);
	if (!byOrder) {
		byOrder = new Map();
		enterRankFns.set(side, byOrder);
	}
	let fn = byOrder.get(name);
	if (!fn) {
		fn = (entering, _join, toIndex) =>
			orderRanks(entering, order, (key) => {
				const at = toIndex(key);
				return at >= 0 ? (side.xs[at] ?? Number.NaN) : Number.NaN;
			});
		byOrder.set(name, fn);
	}
	return fn;
}
