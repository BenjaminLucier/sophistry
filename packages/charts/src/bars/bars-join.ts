/**
 * Bars keyed-join helpers: entering-bar stagger orders read from `to`'s
 * categories.
 */

import type { BandKey } from "@sophistry/core/geometry";
import type { DateSink } from "../data/channels.js";
import { indexOf, resolveChannel } from "../data/channels.js";
import type { KeyedDataSpec } from "../join.js";
import type { AnyDatum } from "../props.js";
import { orderRanks } from "../stagger.js";
import type { BarsProps } from "./bars.js";

/** Entering bars in `staggerOrder`: by key hash, else in the category order of `to` (first appearance), top-down when horizontal. */
export function enterRanksFor(
	props: Readonly<BarsProps<unknown>>,
	dates: DateSink | null,
	vertical: boolean,
): KeyedDataSpec<AnyDatum>["enterRanks"] {
	return (entering, _joined, toIndex) => {
		// Read here: the join asks before `to`'s side is built.
		const readCategory = resolveChannel<unknown, BandKey>(
			props.category,
			indexOf,
			"category",
			dates,
		);
		const categories = (props.to ?? []).map(
			(d, i) => readCategory(d, i) as BandKey,
		);
		const slot = new Map<BandKey, number>();
		for (const category of categories)
			if (!slot.has(category)) slot.set(category, slot.size);
		const last = slot.size - 1;
		return orderRanks(entering, props.staggerOrder, (key) => {
			const index = toIndex(key);
			const at = index < 0 ? undefined : slot.get(categories[index] as BandKey);
			if (at === undefined) return Number.NaN;
			return vertical ? at : last - at;
		});
	};
}
