/**
 * Scatter channels and keyed join: read both ends, report the layer's extent
 * and join the data by key.
 */

import type { BandKey } from "@sophistry/core/geometry";
import type { DateSink } from "../data/channels.js";
import type { ChartFrame, SizeExtent } from "../frame/types.js";
import type { KeyedData } from "../join.js";
import { layerTransition, transitionColor } from "../join.js";
import type { SymbolName } from "../math/symbol.js";
import type { AnyDatum } from "../props.js";
import type { SeriesState } from "../series.js";
import type { ScatterProps } from "./scatter.js";
import type { Side, Timeline } from "./scatter-data.js";
import { readSide, readTimeline } from "./scatter-data.js";
import { drawnFor, drawnIndices, enterRanksFor } from "./scatter-join.js";
import { DEFAULT_SIZE_RANGE, type ScatterState } from "./scatter-state.js";

/** Both ends of the join, the series that colour them, the joined keys and the time line. */
export interface ScatterChannels {
	from: Side;
	to: Side | undefined;
	series: SeriesState;
	toSeries: SeriesState | undefined;
	keyed: KeyedData;
	timeline: Timeline | undefined;
}

/** Read the channels, report the extent and join the data by key. */
export function readScatterChannels(
	state: ScatterState,
	props: ScatterProps<AnyDatum>,
	frame: ChartFrame | null,
	dates: DateSink | null,
): ScatterChannels {
	const timed = props.time !== undefined;
	const from = state.sides.from(
		[props.data, props.x, props.y, props.size, props.sizeMaxValue, dates],
		() => readSide(props, props.data, dates),
	);
	// With `time`, `to` is ignored: the moments are the transition.
	const toData = timed ? undefined : props.to;
	const to = toData
		? state.sides.to(
				[toData, props.x, props.y, props.size, props.sizeMaxValue, dates],
				() => readSide(props, toData, dates),
			)
		: undefined;
	const colorOverride = props.color !== undefined;
	const symbolName: SymbolName =
		typeof props.symbol === "string" ? props.symbol : "circle";
	/** The indices an end draws: those with a finite position. */
	const drawnOf = (side: Side) => {
		const out: number[] = [];
		for (let i = 0; i < side.data.length; i++)
			if (Number.isFinite(side.xs[i]) && Number.isFinite(side.ys[i]))
				out.push(i);
		return out;
	};
	const series = state.series({
		data: props.data,
		series: props.series,
		overridden: colorOverride,
		mark: { symbol: symbolName },
		counted: timed ? undefined : drawnIndices(from, drawnOf),
		dates,
	});
	const toSeries = toData
		? state.toSeries({
				data: toData,
				series: props.series,
				overridden: colorOverride,
				mark: { symbol: symbolName },
				counted: to ? drawnIndices(to, drawnOf) : undefined,
				dates,
			})
		: undefined;
	const keyed = state.keyed({
		data: props.data,
		to: toData,
		key: props.key,
		series: props.series,
		of: series.of,
		drawn: drawnFor(state, from, to, drawnOf),
		blend: props.blend,
		staging: props.staging,
		chartStages: frame?.join,
		enterStagger: props.enterStagger,
		// Entering markers in `staggerOrder`: by key hash, else left to right
		// where they land.
		enterRanks: enterRanksFor(props.staggerOrder, to),
		dates,
	});

	/* ------------------------------------------------------- the report */

	/** With `size`: the scale for the frame's size key, each end's maximum (a pinned `sizeMaxValue` is both). */
	const sizeOf = (
		own: number | undefined,
		far: number | undefined,
	): SizeExtent | undefined =>
		own === undefined
			? undefined
			: {
					maxValue: own,
					range: props.sizeRange ?? DEFAULT_SIZE_RANGE,
					label: typeof props.size === "string" ? props.size : undefined,
					to: far === undefined || far === own ? undefined : far,
					...(props.sizeMaxValue !== undefined ? { pinned: true } : {}),
				};
	// Made again only when an input changed: a pan or a reveal reports the
	// same object, which the chart skips without re-reading the values.
	const report = state.report(
		[
			from,
			to,
			// The colour extent by value (`series.extent` is a new object per frame).
			series.scaled,
			series.categories,
			symbolName,
			toSeries?.categories,
			props.sizeRange,
			props.size,
			props.sizeMaxValue,
			keyed.active,
			keyed.t,
			keyed.flags.enters,
			keyed.flags.exits,
			props.staging,
		],
		() => ({
			x: { values: from.xs },
			y: { values: from.ys },
			color: transitionColor(
				series.extent,
				toSeries ? (toSeries.categories as BandKey[]) : undefined,
			),
			size: sizeOf(from.sizeMax, to?.sizeMax),
			transition: layerTransition(keyed, props.staging, {
				x: to ? { values: to.xs } : undefined,
				y: to ? { values: to.ys } : undefined,
			}),
		}),
	);
	state.layer.report(report);

	const timeline = state.timeline(
		[timed, props.data, from, props.time, props.key, props.series, dates],
		() => readTimeline(props, from, dates),
	);

	return { from, to, series, toSeries, keyed, timeline };
}
