/**
 * Bars channels and keyed join: read both ends, report the layer's extent
 * and join the data by key.
 */

import type { BandScale } from "@sophistry/core/geometry";
import { numericBand } from "../band.js";
import type { DateSink } from "../data/channels.js";
import type { AxisExtent, ChartFrame } from "../frame/types.js";
import type { KeyedData } from "../join.js";
import { layerTransition, transitionColor } from "../join.js";
import type { BarReveal } from "../props.js";
import type { SeriesState } from "../series.js";
import type { BarsProps } from "./bars.js";
import { enterRanksFor } from "./bars-join.js";
import type { BarsState } from "./bars-state.js";
import type { BarSide } from "./side.js";
import { sideOf } from "./side.js";

/** Both ends of the join, the series that colour them, and the axes' bands. */
export interface BarsChannels {
	series: SeriesState;
	keyed: KeyedData;
	own: BarSide<unknown>;
	far: BarSide<unknown> | undefined;
	vertical: boolean;
	mode: BarReveal;
	axesBand: BandScale;
}

/** Read the channels, report the extent and join the data by key. */
export function readBarsChannels(
	state: BarsState,
	props: Readonly<BarsProps<unknown>>,
	frame: ChartFrame | null,
	dates: DateSink | null,
): BarsChannels {
	const { layer } = state;
	const vertical = props.orientation !== "horizontal";
	const layout = props.layout ?? "overlay";

	const series = state.series({
		data: props.data,
		series: props.series,
		overridden: props.color !== undefined || props.colors !== undefined,
		mark: { fill: true },
		dates,
	});
	// The keyed join reads `to`'s series; computed once here for both.
	const keyed = state.keyed({
		data: props.data,
		to: props.to,
		key: props.key,
		series: props.series,
		of: series.of,
		blend: props.blend,
		staging: props.staging,
		chartStages: frame?.join,
		enterStagger: props.enterStagger,
		// Entering bars in `staggerOrder`: by key hash, else in the category
		// order of `to` (first appearance), top-down when horizontal.
		enterRanks: enterRanksFor(props, dates, vertical),
		dates,
	});
	const sideDeps = [
		props.category,
		props.value,
		props.layout,
		props.offset,
		props.order,
		props.base,
		props.subband,
		props.reference,
		dates,
	];
	const own = state.from([props.data, series.of, ...sideDeps], () =>
		sideOf(props, props.data, series.of, dates),
	);
	const far =
		props.to === undefined
			? undefined
			: state.to([props.to, keyed.toOf, ...sideDeps], () =>
					sideOf(props, props.to as readonly unknown[], keyed.toOf, dates),
				);
	const mode = props.reveal ?? (layout === "stack" ? "stack" : "grow");

	/** The value axis's extent for one side. */
	const valueExtent = (side: BarSide<unknown>): AxisExtent => {
		const floating = side.bases;
		// A stack reveals about zero, so zero is in view for it as for bars
		// standing on the baseline.
		return floating
			? { values: side.values.concat(floating), zero: mode === "stack" }
			: { values: side.values, zero: true };
	};
	const bandExtent = { categories: own.categories };
	layer.report({
		...(vertical
			? { x: bandExtent, y: valueExtent(own) }
			: { x: valueExtent(own), y: bandExtent }),
		color: transitionColor(series.extent, far ? keyed.toOf : undefined),
		transition: far
			? layerTransition(keyed, props.staging, {
					...(vertical
						? { x: { categories: far.categories }, y: valueExtent(far) }
						: { x: valueExtent(far), y: { categories: far.categories } }),
				})
			: undefined,
	});

	const axesBand = numericBand(
		[...own.categories, ...(far?.categories ?? [])],
		props.barWidth,
	);
	return { series, keyed, own, far, vertical, mode, axesBand };
}
