/**
 * Bars side reader: turns one dataset into categories, values, bases,
 * sub-bands, stacks and totals, in data units.
 */

import type { BandKey } from "@sophistry/core/geometry";
import type { DateSink } from "../data/channels.js";
import {
	identity,
	indexOf,
	numberValues,
	resolveChannel,
} from "../data/channels.js";
import type { StackTotal } from "../math/barLabels.js";
import { stackTotals } from "../math/barLabels.js";
import type { Category } from "../series.js";
import type { BarsProps } from "./bars.js";
import type { StackOptions } from "./transforms.js";
import { dodge, stack } from "./transforms.js";

/** One dataset's bars, in data units, one entry per datum. */
export interface BarSide<T> {
	data: readonly T[];
	categories: BandKey[];
	/** Each bar's own value (a stacked segment's, not where it ends). */
	own: number[];
	/** Where each bar ends. */
	values: number[];
	/** Where each bar starts, when not at the baseline. */
	bases: number[] | undefined;
	subbands: (readonly [number, number])[] | undefined;
	/** Each bar's `reference` value; NaN where there is none. Undefined without a `reference`. */
	references: number[] | undefined;
	series: readonly Category[] | undefined;
	stacked: boolean;
	/** Whether the stack is of shares (`offset="normalize"`). */
	normalized: boolean;
	/** Each stacked bar's side of its stack's total. */
	totals: (StackTotal | undefined)[] | undefined;
}

/** Everything a bar needs from its dataset, in data units, one entry per datum. */
export function sideOf(
	props: Readonly<BarsProps<unknown>>,
	data: readonly unknown[],
	of: readonly Category[] | undefined,
	dates: DateSink | null,
): BarSide<unknown> {
	const layout = props.layout ?? "overlay";
	const read = resolveChannel<unknown, BandKey>(
		props.category,
		indexOf,
		"category",
		dates,
	);
	const categories = data.map((d, i) => read(d, i) as BandKey);
	const own = numberValues(data, props.value, identity, "value", dates);
	/**
	 * What tells apart the bars sharing a category under a layout: their
	 * series, else their order among that category's bars.
	 */
	const groups = (): readonly unknown[] => {
		if (of) return of;
		const seen = new Map<BandKey, number>();
		return categories.map((key) => {
			const n = seen.get(key) ?? 0;
			seen.set(key, n + 1);
			return n;
		});
	};
	const stacked =
		layout === "stack"
			? (() => {
					const z = groups();
					return stack(data, {
						x: (_, i) => categories[i] as BandKey,
						y: (_, i) => own[i] as number,
						z: (_, i) => z[i] as BandKey,
						offset: props.offset,
						order: props.order as StackOptions<unknown>["order"],
					});
				})()
			: undefined;
	const dodged =
		layout === "dodge"
			? (() => {
					const z = groups();
					return dodge(data, {
						x: (_, i) => categories[i] as BandKey,
						y: () => 0,
						z: (_, i) => z[i] as BandKey,
					}).map((row) => row.subband);
				})()
			: undefined;
	const values = stacked?.map((row) => row.y2) ?? own;
	const bases = stacked
		? stacked.map((row) => row.y1)
		: props.base === undefined
			? undefined
			: numberValues(data, props.base, undefined, "base", dates);
	let subbands: (readonly [number, number])[] | undefined = dodged;
	if (!subbands) {
		const sub = resolveChannel(props.subband, undefined, "subband");
		subbands = sub
			? data.map((d, i) => sub(d, i) as readonly [number, number])
			: undefined;
	}
	const references =
		props.reference === undefined
			? undefined
			: numberValues(data, props.reference, undefined, "reference", dates);
	return {
		data,
		categories,
		own,
		references,
		values,
		bases,
		subbands,
		series: of,
		stacked: !!stacked,
		normalized: !!stacked && props.offset === "normalize",
		totals: stacked ? stackTotals(categories, own, values) : undefined,
	};
}
