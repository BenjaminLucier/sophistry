/**
 * Radar data helpers: reading each series' per-axis values, axis keys and
 * stagger ranks, and blending two polygons across a transition.
 */

import type { BandKey } from "@sophistry/core/geometry";
import type { Channel } from "../data/channels.js";
import { identity, resolveChannel } from "../data/channels.js";
import { datumKeys } from "../math/ordinal.js";
import type { RadarAxisFrame } from "../math/radar.js";
import { blendCss } from "../mix.js";
import type { StaggerOrder } from "../props.js";
import { hashRanks } from "../stagger.js";
import { clampNonNegative, mix, shallowEqual } from "../util.js";

/** A polygon in data units: its value on each axis and its colour. */
export interface PolygonState {
	/** Without a transition, the group as given; with one, one value per axis of the axis join (`undefined` where that end lacks the axis). */
	values: readonly (number | undefined)[];
	color: string;
}

/**
 * Two polygons blended at `u`: each axis's value in data units, the colour
 * in OKLCH. A value only one end has (an axis coming or going) is that
 * end's; the axis's fold does the rest.
 */
export function blendPolygon(
	a: PolygonState,
	b: PolygonState,
	u: number,
): PolygonState {
	return {
		values: a.values.map((p, i) => {
			const q = b.values[i];
			if (p === undefined) return q;
			if (q === undefined) return p;
			return mix(clampNonNegative(p), clampNonNegative(q), u);
		}),
		color: blendCss(a.color, b.color, u),
	};
}

/** Two frames' axes, compared by value. */
export function sameAxes(
	a: readonly RadarAxisFrame[],
	b: readonly RadarAxisFrame[],
): boolean {
	return (
		a === b ||
		(a.length === b.length && a.every((axis, i) => shallowEqual(axis, b[i])))
	);
}

/** Reads each series' per-axis values. */
export function groupsOf(
	data: readonly unknown[],
	channel: unknown,
): (readonly number[])[] {
	const read = resolveChannel<unknown, readonly number[]>(
		channel as Channel<unknown, readonly number[]> | undefined,
		identity,
		"axisValues",
	);
	return data.map((d, i) => read(d, i) ?? []);
}

/** One end's axis keys: names (repeats told apart) when `data` names its axes, else positions. */
export function axisKeysOf(
	named: boolean,
	labels: readonly string[] | undefined,
	all: readonly (readonly number[])[],
): BandKey[] {
	if (named && labels !== undefined)
		return datumKeys(labels.length, (i) => labels[i]);
	const count = labels?.length ?? all[0]?.length ?? 0;
	return Array.from({ length: count }, (_, i) => i);
}

/** With `staggerOrder="random"`: each end's series ranked by a hash of their keys. */
export function hashSlotsOf(
	order: StaggerOrder | undefined,
	fromSlots: Map<BandKey, number>,
	toSlots: Map<BandKey, number> | undefined,
) {
	if (order !== "random") return undefined;
	const of = (slots: Map<BandKey, number>) => {
		const keys = [...slots.keys()];
		const rank = hashRanks(keys);
		return new Map(keys.map((key, i) => [key, rank[i] as number]));
	};
	return { from: of(fromSlots), to: toSlots ? of(toSlots) : undefined };
}
