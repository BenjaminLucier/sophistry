/**
 * The grouped-stat layer plumbing box and violin plots share: reading the
 * series and keyed data, dodging sub-slots, reporting the transition to the
 * frame, joining both ends' states and ordering the stagger. The geometry
 * (placement, state shape, blending) stays with each chart.
 */

import type { ColorSpec, CompositeContext } from "@sophistry/core";
import type { BandKey } from "@sophistry/core/geometry";
import type { ChartLayer } from "../context.js";
import type { Channel, ColorChannel } from "../data/channels.js";
import { colorResolver, dateSinkContext } from "../data/channels.js";
import type { JoinEnd, JoinFrame } from "../join.js";
import {
	type createKeyedData,
	joinFrames,
	layerTransition,
	transitionColor,
} from "../join.js";
import type { JoinStaging } from "../math/join.js";
import { uniqueKeys } from "../math/ordinal.js";
import type { AnyDatum } from "../props.js";
import { type createSeries, dodgeSlotsFor } from "../series.js";
import { ranks } from "../stagger.js";
import type { GroupTransition } from "./groups.js";

/** What a grouped-stat layer keeps between updates. */
export interface StatLayerState {
	layer: ChartLayer;
	keyed: ReturnType<typeof createKeyedData<AnyDatum>>;
	series: ReturnType<typeof createSeries<AnyDatum>>;
}

/** What the shared layer reader reads from a box or violin inner layer's props. */
export interface StatLayerProps {
	data: readonly AnyDatum[];
	groups: readonly (readonly number[])[];
	series?: Channel<AnyDatum, BandKey>;
	color?: ColorChannel<AnyDatum>;
	colors?: readonly ColorSpec[];
	dodge?: boolean;
	stagger: number;
	transition?: GroupTransition<AnyDatum>;
	blend?: number;
	staging?: JoinStaging;
	enterStagger?: number;
}

/** One series/keyed read, with the dodging sub-slots and the frame's chart context. */
export interface StatSeriesRead {
	frame: ReturnType<ChartLayer["frame"]>;
	series: ReturnType<StatLayerState["series"]>;
	keyed: ReturnType<StatLayerState["keyed"]>;
	dodging: ReturnType<typeof dodgeSlotsFor> | undefined;
	toDodging: ReturnType<typeof dodgeSlotsFor> | undefined;
}

/** Reads a grouped-stat layer's series and keyed data, and both ends' dodge slots. */
export function readStatSeries<P>(
	ctx: CompositeContext<P>,
	state: StatLayerState,
	props: StatLayerProps,
): StatSeriesRead {
	const frame = state.layer.frame();
	const dates = ctx.context(dateSinkContext);
	const transition = props.transition;
	const series = state.series({
		data: props.data,
		series: props.series,
		overridden: props.color !== undefined,
		mark: { fill: true },
		dates,
	});
	const keyed = state.keyed({
		data: props.data,
		to: transition?.to,
		key: transition?.key,
		series: props.series,
		of: series.of,
		blend: props.blend,
		staging: props.staging,
		chartStages: frame?.join,
		enterStagger: props.enterStagger,
		dates,
	});
	const dodging =
		props.dodge && series.of
			? dodgeSlotsFor(series.of, series.categories, series.scale)
			: undefined;
	const toDodging =
		props.dodge && keyed.toOf
			? dodgeSlotsFor(keyed.toOf, uniqueKeys(keyed.toOf), series.scale)
			: undefined;
	return { frame, series, keyed, dodging, toDodging };
}

/** A group's place in data units: its centre and half-width along x. */
export interface StatPlace {
	center: number;
	half: number;
}

/** What {@link finishStatFrames} needs besides the read and props. */
export interface StatFramesInput<TStats, TState> {
	stats: readonly (TStats | null)[] | undefined;
	toStats: readonly (TStats | null)[] | undefined;
	places: readonly StatPlace[];
	toPlaces: readonly StatPlace[] | undefined;
	make: (stat: TStats, place: StatPlace, color: string) => TState;
	blend: (a: TState, b: TState, u: number) => TState;
}

/** The joined states, stagger order and reveal progress for one layer update. */
export interface StatFramesRead<TState> {
	frames: Map<BandKey, JoinFrame<TState>>;
	order: readonly number[] | undefined;
	progress: number;
}

/**
 * Reports the layers' transition to the frame, joins both ends' stat states
 * by key, and computes the left-to-right stagger order and reveal progress.
 */
export function finishStatFrames<P, TStats, TState extends { center: number }>(
	ctx: CompositeContext<P>,
	state: StatLayerState,
	props: StatLayerProps,
	read: StatSeriesRead,
	input: StatFramesInput<TStats, TState>,
): StatFramesRead<TState> {
	const { series, keyed } = read;
	const { stats, toStats, places, toPlaces } = input;
	const transition = props.transition;
	const theme = ctx.theme;
	let enters = false;
	let exits = false;
	if (toStats) {
		for (const key of keyed.keys) {
			const fi = keyed.fromIndex(key);
			const ti = keyed.toIndex(key);
			const a = fi >= 0 && !!stats?.[fi];
			const b = ti >= 0 && !!toStats[ti];
			enters ||= b && !a;
			exits ||= a && !b;
		}
	}
	const color = series.extent;
	state.layer.report(
		transition
			? {
					x: { categories: transition.slots.from.categories },
					y: { values: props.groups.flat(), zero: true },
					color: transitionColor(color, keyed.toOf),
					transition: layerTransition(keyed, props.staging, {
						x: { categories: transition.slots.to.categories },
						y: { values: transition.groups.flat(), zero: true },
						enters,
						exits,
					}),
				}
			: { color },
	);
	const palette = colorResolver(
		props.color,
		props.colors ?? theme.palette.series,
		theme.palette.foreground,
		theme,
	);
	const colorOf = (
		data: readonly unknown[],
		of: readonly (BandKey | null | undefined)[] | undefined,
		index: number,
	) => series.colorOf(of?.[index]) ?? palette(data[index], index);
	const stateOf = (end: JoinEnd, index: number): TState | undefined => {
		const own = end === "from" ? stats?.[index] : toStats?.[index];
		const place = end === "from" ? places[index] : toPlaces?.[index];
		if (!own || !place) return undefined;
		const data = end === "from" ? props.data : (transition?.to ?? []);
		const of = end === "from" ? series.of : keyed.toOf;
		return input.make(own, place, colorOf(data, of, index));
	};
	const frames = joinFrames(keyed, stateOf, input.blend);
	const keys = keyed.keys;
	const centers = keys.map((key) => {
		const own = frames.get(key);
		if (own) return own.state.center;
		const fi = keyed.fromIndex(key);
		if (fi >= 0) return places[fi]?.center ?? Number.NaN;
		return toPlaces?.[keyed.toIndex(key)]?.center ?? Number.NaN;
	});
	const order = props.stagger > 0 ? ranks(centers) : undefined;
	const progress = state.layer.progress(undefined) ?? 1;
	return { frames, order, progress };
}
