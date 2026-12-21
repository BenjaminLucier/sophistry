/**
 * A stack plot's data and end geometry: each dataset's stack table, band
 * keys and order, and each transition end's bounds, seam and continuous
 * area runs. Internal to `stackPlot`.
 */

import type { BandKey } from "@sophistry/core/geometry";
import type { Channel, DateSink, PositionValue } from "../data/channels.js";
import {
	channelValues,
	identity,
	indexOf,
	numberValues,
} from "../data/channels.js";
import type { AreaPoint } from "../math/morph.js";
import type { StackOffset, StackOrder } from "../math/stack.js";
import { stackOrder } from "../math/stack.js";
import { stackedBands } from "../math/stackplot.js";
import type { AnyDatum } from "../props.js";
import { groupIndices, WHOLE } from "../series.js";
import { finiteOrZero } from "../util.js";
import type { StackPlotProps } from "./stack-plot.js";

/** A stack's input: x positions, one array of heights per band, each band's key. */
export interface StackTable {
	xs: readonly number[];
	columns: readonly (readonly number[])[];
	keys: readonly BandKey[];
}

/** One end of a stack transition, stacked: each band's bounds over the end's x positions, and the stack's order. */
export interface StackEnd {
	xs: readonly number[];
	bounds: Map<BandKey, { bottom: number[]; top: number[] }>;
	/** Band keys, bottom of the stack first. */
	order: BandKey[];
	/** The stack's foot: the lowest band's lower bound, or the baseline with no bands. */
	floor: readonly number[];
}

/** Wide format: `y` is a list of channels, one per band. */
export function isChannelList<T>(
	y: readonly Channel<T, number>[] | Channel<T, number>,
): y is readonly Channel<T, number>[] {
	return Array.isArray(y);
}

/** Wide format's `series`: the bands' names, one per `y` channel. */
export function isKeyList<T>(
	series: readonly BandKey[] | Channel<T, BandKey>,
): series is readonly BandKey[] {
	return Array.isArray(series);
}

/**
 * One dataset's stack input: shared x positions, one array of heights per band, and each band's
 * key (index in wide format, category in long).
 */
export function tableOf(
	data: readonly unknown[],
	props: StackPlotProps<AnyDatum>,
	dates: DateSink | null,
): StackTable {
	const y = props.y as
		| readonly Channel<unknown, number>[]
		| Channel<unknown, number>;
	const x = props.x as Channel<unknown, PositionValue>;
	if (isChannelList(y)) {
		return {
			xs: numberValues(data, x, indexOf, "x", dates),
			columns: y.map((channel) =>
				numberValues(data, channel, undefined, undefined, dates),
			),
			keys: y.map((_, i): BandKey => i),
		};
	}
	const xs = numberValues(data, x, indexOf, "x", dates);
	const heights = numberValues(data, y, identity, "y", dates);
	const named = props.series as
		| readonly BandKey[]
		| Channel<unknown, BandKey>
		| undefined;
	const of =
		named === undefined || isKeyList(named)
			? undefined
			: channelValues(data, named, undefined, "series", dates);
	const positions = [...new Set(xs.filter(Number.isFinite))].sort(
		(a, b) => a - b,
	);
	const slot = new Map(positions.map((at, i) => [at, i]));
	const keys: BandKey[] = [];
	const columns: number[][] = [];
	for (const [key, indices] of groupIndices(xs.length, of)) {
		const column = positions.map(() => 0);
		for (const i of indices) {
			const at = slot.get(xs[i] as number);
			if (at !== undefined && Number.isFinite(heights[i]))
				column[at] = (column[at] as number) + (heights[i] as number);
		}
		keys.push(key === WHOLE ? 0 : key);
		columns.push(column);
	}
	return { xs: positions, columns, keys };
}

/** A stack's band keys, bottom first, in the order its own heights give. */
export function stackKeys(
	table: StackTable,
	order: StackOrder | undefined,
): BandKey[] {
	const items = table.xs.map((_, i) =>
		table.columns.map((values, s) => ({
			series: s,
			value: finiteOrZero(values[i] as number),
		})),
	);
	return stackOrder(items, table.columns.length, order ?? "appearance").map(
		(s) => table.keys[s] as BandKey,
	);
}

/**
 * One end stacked with each band's heights scaled by `scale(key)`, in the order its unscaled
 * heights give, so a shrinking band never reorders the stack.
 */
export function stackEnd(
	table: StackTable,
	scale: (key: BandKey) => number,
	options: { baseline: number; offset: StackOffset; order?: StackOrder },
): StackEnd {
	const items = table.xs.map((_, i) =>
		table.columns.map((values, s) => ({
			series: s,
			value: finiteOrZero(values[i] as number),
		})),
	);
	const order = stackOrder(
		items,
		table.columns.length,
		options.order ?? "appearance",
	);
	const columns = table.columns.map((values, s) => {
		const factor = scale(table.keys[s] as BandKey);
		return factor === 1 ? values : values.map((v) => finiteOrZero(v) * factor);
	});
	const stacked = stackedBands(table.xs, columns, {
		baseline: options.baseline,
		offset: options.offset,
		order,
	});
	const bounds = new Map<BandKey, { bottom: number[]; top: number[] }>();
	stacked.forEach((band, s) => {
		bounds.set(table.keys[s] as BandKey, {
			bottom: band.bottom,
			top: band.top,
		});
	});
	const keys = order.map((s) => table.keys[s] as BandKey);
	const lowest = keys.length > 0 ? bounds.get(keys[0] as BandKey) : undefined;
	const foot = options.offset === "zero" ? options.baseline : 0;
	return {
		xs: table.xs,
		bounds,
		order: keys,
		floor: lowest ? lowest.bottom : table.xs.map(() => foot),
	};
}

/**
 * Both ends' stack orders merged, bottom first, keeping each end's order where they agree; leaving
 * bands sit below arriving ones, and `from` wins disagreements.
 */
export function mergeOrders(
	from: readonly BandKey[],
	to: readonly BandKey[],
): BandKey[] {
	const inFrom = new Set(from);
	const inTo = new Set(to);
	const seen = new Set<BandKey>();
	const out: BandKey[] = [];
	const push = (key: BandKey) => {
		seen.add(key);
		out.push(key);
	};
	let i = 0;
	let j = 0;
	while (i < from.length || j < to.length) {
		const a = from[i] as BandKey;
		const b = to[j] as BandKey;
		if (i < from.length && seen.has(a)) i++;
		else if (j < to.length && seen.has(b)) j++;
		else if (i < from.length && !inTo.has(a)) {
			push(a);
			i++;
		} else if (j < to.length && !inFrom.has(b)) {
			push(b);
			j++;
		} else if (i < from.length) {
			push(a);
			i++;
		} else {
			push(b);
			j++;
		}
	}
	return out;
}

/**
 * Every band of `order` at one end: its own bounds, or for a band the end lacks, zero thickness at
 * its seam.
 */
export function boundsAlong(
	end: StackEnd,
	order: readonly BandKey[],
): Map<BandKey, { bottom: readonly number[]; top: readonly number[] }> {
	const out = new Map<
		BandKey,
		{ bottom: readonly number[]; top: readonly number[] }
	>();
	let seam = end.floor;
	for (const key of order) {
		const own = end.bounds.get(key);
		if (own) {
			out.set(key, own);
			seam = own.top;
		} else out.set(key, { bottom: seam, top: seam });
	}
	return out;
}

/** A band's continuous runs as areas, split where x is non-finite (as `fillBetweenRings` splits them). */
export function areaRuns(
	xs: readonly number[],
	band: { bottom: readonly number[]; top: readonly number[] },
): AreaPoint[][] {
	const runs: AreaPoint[][] = [];
	let run: AreaPoint[] = [];
	xs.forEach((x, i) => {
		const y1 = band.top[i] as number;
		const y2 = band.bottom[i] as number;
		if (Number.isFinite(x) && Number.isFinite(y1) && Number.isFinite(y2))
			run.push({ x, y1, y2 });
		else {
			if (run.length > 1) runs.push(run);
			run = [];
		}
	});
	if (run.length > 1) runs.push(run);
	return runs;
}
