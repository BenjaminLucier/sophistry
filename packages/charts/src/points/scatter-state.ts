/**
 * Scatter defaults and the state kept between updates: the layer, the
 * batched marker node, the keyed join, the series and each memoised reader.
 */

import type { SceneNode } from "@sophistry/core";
import type { BandKey } from "@sophistry/core/geometry";
import type { createBatchedMark } from "../batch.js";
import type { ChartLayer } from "../context.js";
import type { ChannelFn } from "../data/channels.js";
import type { ChartFrame } from "../frame/types.js";
import type { createKeyedData } from "../join.js";
import type { AnyDatum } from "../props.js";
import type { createSeries } from "../series.js";
import type { TooltipState } from "../tooltip.js";
import type { keyedMemo } from "../util.js";
import type { ScatterProps } from "./scatter.js";
import type { Marker, Side, Timeline } from "./scatter-data.js";
import type { createItemHandlers } from "./shared.js";
import type { SymbolMarkerProps } from "./symbol-marker.js";

export const DEFAULT_RADIUS = 0.09;
/** The radius range the `size` channel maps onto by default, in scene units. */
export const DEFAULT_SIZE_RANGE: readonly [number, number] = [0, 0.35];
export const DEFAULT_TRAIL_OPACITY = 0.45;
export const DEFAULT_TRAIL_WIDTH = 0.035;

/**
 * The markers a frame draws (those present), with their positions in data
 * units as typed arrays, ready to project. The markers themselves are the
 * batched node's items: its channels read each one's drawn state.
 */
export interface DrawnMarkers {
	list: Marker[];
	xs: Float64Array;
	ys: Float64Array;
	/** Whether any marker carries its own scene position (an axis is changing kind). */
	placed: boolean;
}

/** What the channels read beyond the marker: this frame's centres and reveal. */
export interface MarkerFrame {
	/** Projected centres of the drawn markers, two numbers per marker. */
	centers: Float64Array;
	/** The layer's reveal 0..1. */
	progress: number;
	/** With a stagger: each key's rank, the key count and the stagger. */
	rankOf: Map<BandKey, number> | undefined;
	total: number;
	stagger: number;
}

/** What a scatter keeps between updates. */
export interface ScatterState {
	layer: ChartLayer;
	tooltip: TooltipState | null;
	keyed: ReturnType<typeof createKeyedData<AnyDatum>>;
	series: ReturnType<typeof createSeries<AnyDatum>>;
	toSeries: ReturnType<typeof createSeries<AnyDatum>>;
	dots: ReturnType<
		typeof createBatchedMark<
			Marker,
			SymbolMarkerProps,
			SceneNode<SymbolMarkerProps>,
			keyof SymbolMarkerProps
		>
	>;
	trail: SceneNode | null;
	sides: {
		from: ReturnType<typeof keyedMemo<Side>>;
		to: ReturnType<typeof keyedMemo<Side>>;
	};
	radii: {
		from: ReturnType<typeof keyedMemo<number[] | undefined>>;
		to: ReturnType<typeof keyedMemo<number[] | undefined>>;
	};
	radiusOf: ReturnType<typeof keyedMemo<ChannelFn<unknown, number>>>;
	colorOf: ReturnType<typeof keyedMemo<ChannelFn<unknown, string> | undefined>>;
	timeline: ReturnType<typeof keyedMemo<Timeline | undefined>>;
	markers: ReturnType<typeof keyedMemo<Marker[]>>;
	ranks: ReturnType<typeof keyedMemo<number[] | undefined>>;
	drawn: ReturnType<typeof keyedMemo<DrawnMarkers>>;
	/** The channels' inputs on the current frame. */
	frame: MarkerFrame;
	/** What the last items array was made from: kept while all are unchanged. */
	lastItems: {
		drawn: DrawnMarkers;
		coords: unknown;
		progress: number;
		rankOf: Map<BandKey, number> | undefined;
		stagger: number;
		items: readonly Marker[];
	} | null;
	rankOf: ReturnType<typeof keyedMemo<Map<BandKey, number> | undefined>>;
	/** The chart report and what it was made from, so an unchanged one is the same object. */
	report: ReturnType<typeof keyedMemo<Parameters<ChartLayer["report"]>[0]>>;
	shared: (next: Record<string, unknown>) => Record<string, unknown>;
	handlers: ReturnType<typeof createItemHandlers>;
	/** The current frame's chart and props, for the handlers. */
	current: {
		props: ScatterProps<AnyDatum>;
		frame: ChartFrame | null;
	};
	owner: object;
}

export const scatterStates = new WeakMap<object, ScatterState>();
