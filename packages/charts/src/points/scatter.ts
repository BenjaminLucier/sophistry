/**
 * `scatter`: a marker per datum, drawn as one instances node. It is the
 * reference per-datum mark: reads the chart and channels, joins `data` and
 * `to` by key, reports the extent, builds items, and hands them to the
 * batched mark. Data work is cached so a pan only re-projects and a reveal
 * frame only recomputes the reveal.
 */

import type { CompositeContext, SceneNode } from "@sophistry/core";
import { defineComposite, Invalidate } from "@sophistry/core";
import type { BandKey } from "@sophistry/core/geometry";
import type { MarkTransition } from "../batch.js";
import { createBatchedMark } from "../batch.js";
import { chartLayer } from "../context.js";
import type {
	Channel,
	ChannelFn,
	ColorChannel,
	PositionValue,
	Quantity,
} from "../data/channels.js";
import { dateSinkContext } from "../data/channels.js";
import { createKeyedData } from "../join.js";
import type { SymbolName } from "../math/symbol.js";
import type {
	AnyDatum,
	KeyedTransitionProps,
	RevealProps,
	StaggerOrder,
} from "../props.js";
import { keyedTransitionDescriptor, visibilityDescriptor } from "../props.js";
import { createSeries } from "../series.js";
import type { TooltipSpec } from "../tooltip.js";
import { tooltipContext } from "../tooltip.js";
import { keyedMemo } from "../util.js";
import { readScatterChannels } from "./scatter-channels.js";
import type { Marker } from "./scatter-data.js";
import { buildScatterMarkers, markerReveal } from "./scatter-markers.js";
import { renderScatter, tipOf } from "./scatter-render.js";
import type { ScatterState } from "./scatter-state.js";
import { scatterStates } from "./scatter-state.js";
import { createItemHandlers, stableShared } from "./shared.js";
import type { SymbolMarkerProps } from "./symbol-marker.js";
import { symbolMarker } from "./symbol-marker.js";

/**
 * Options for {@link scatter}'s `trail`.
 *
 * @category Charts
 */
export interface ScatterTrailOptions {
	/** How much time the trail spans, in the `time` channel's units. Defaults to all of it. */
	length?: number;
	/**
	 * The trail's opacity, 0..1.
	 * @default 0.45
	 */
	opacity?: number;
	/**
	 * The trail's width.
	 * @default 0.035
	 */
	strokeWidth?: number;
}

/**
 * Props of {@link scatter}.
 *
 * @category Charts
 */
export interface ScatterProps<T = unknown>
	extends KeyedTransitionProps<T>,
		RevealProps {
	/** One marker per datum; data with a non-finite `x` or `y` are skipped. */
	data: readonly T[];
	/** X position, in data units (a `Date` reads as epoch ms). Defaults to the index when `data` is `number[]`. */
	x?: Channel<T, PositionValue>;
	/** Y position, in data units. Defaults to the datum when `data` is `number[]`. */
	y?: Channel<T, PositionValue>;
	/**
	 * Marker radius in scene units, constant or per marker. To size markers by a data value, use
	 * `size`.
	 * @default 0.09
	 */
	radius?: Quantity<T>;
	/**
	 * Size by value (a bubble chart): radius by a square-root scale from zero, so a marker's area
	 * is proportional to its value. Wins over `radius`. Inside a `chart`, sized layers share one
	 * scale unless `scales: { size: "independent" }`.
	 */
	size?: Channel<T, number>;
	/**
	 * With `size`: the radii a value of 0 and a value of `sizeMaxValue` get.
	 * @default [0, 0.35]
	 */
	sizeRange?: readonly [min: number, max: number];
	/**
	 * With `size`: the value that reaches `sizeRange[1]`. Pin it to compare sizes across charts or
	 * across a transition. Defaults to the greatest `size` in the chart's sized layers.
	 */
	sizeMaxValue?: number;
	/** The category of each marker: colours markers through the chart's shared colour scale and legend. `color` wins. */
	series?: Channel<T, BandKey>;
	/** Marker fill, constant or `(d, i) => colour`. Defaults to the `series` colour, else the theme's first series colour. */
	color?: ColorChannel<T>;
	/**
	 * Marker shape, constant or per marker: `"circle"`, `"square"`, `"diamond"`, `"triangle"`,
	 * `"cross"` or `"star"`, each with the area of a circle of the same `radius`.
	 * @default "circle"
	 */
	symbol?: SymbolName | ChannelFn<T, SymbolName>;
	/** The order `stagger` (and `enterStagger`) reveals markers in. @default "position" */
	staggerOrder?: StaggerOrder;
	/** Hover tooltip: `true` for a row per channel (`x`, `y`, `series`, `size`), or a template, function or options. */
	tooltip?: TooltipSpec<T>;
	/**
	 * Time as an encoding (a Gapminder chart): each datum is one moment of the thing its `key` (or
	 * `series`) names, and one marker per key is drawn at the moment `at`, interpolated between
	 * keyframes. The axes fit every moment. `to` is ignored.
	 */
	time?: Channel<T, number>;
	/** With `time`: the moment to draw. Defaults to the last moment in the data. */
	at?: number;
	/**
	 * With `time`: how long a key takes to grow in before its first moment and shrink away after
	 * its last, in `time` units. 0 shows it only between them. Defaults to half the shortest step
	 * between moments.
	 */
	timeFade?: number;
	/** With `time`: draw the path each marker has travelled up to `at`, behind the markers. */
	trail?: boolean | ScatterTrailOptions;
	/**
	 * How markers move when `data` changes (outside a `to` blend): a tween
	 * or a spring in the node's tween bank; new markers grow in, removed ones
	 * shrink away. Omitted, data changes are instant.
	 */
	transition?: MarkTransition;
	/** Marker outline. @default "none" */
	stroke?: string;
	/** Outline width. */
	strokeWidth?: number;
	/** Opacity 0..1. @default 1 */
	opacity?: number;
	/** Fill opacity 0..1, on top of `opacity`. @default 1 */
	fillOpacity?: number;
	/** Reveal 0..1: each marker traces its outline, its fill coming up with it (staggered with `stagger`). @default 1 */
	progress?: number;
	/** Paint order. */
	zIndex?: number;
	/** Set to false to hide the markers. */
	visible?: boolean;
}

function draw(ctx: CompositeContext<ScatterProps<AnyDatum>>): SceneNode[] {
	const state = scatterStates.get(ctx.node) as ScatterState;
	const props = ctx.props;
	const layer = state.layer;
	const frame = layer.frame();
	const coords = layer.coords();
	if (!coords)
		throw new Error("Scatter must be placed inside a chart or axes.");
	const dates = ctx.context(dateSinkContext);
	const theme = ctx.theme;
	state.current = { props, frame };

	const channels = readScatterChannels(state, props, frame, dates);
	const marks = buildScatterMarkers(
		state,
		props,
		frame,
		coords,
		channels,
		theme,
	);
	return renderScatter(state, props, frame, coords, channels, marks);
}

/**
 * A scatter plot or bubble chart: one marker per datum at `(x, y)`, sized
 * and coloured by value or constant. Drawn as one instances node: hover and
 * tooltips resolve per marker (`event.key` is the datum's key), the layer is
 * one tab stop whose markers the arrow keys walk, and `transition` tweens or
 * springs markers to new data. `to` + `blend` is the seekable keyed
 * transition; `time` + `at` plays the data back through time.
 *
 * @example
 * ```ts
 * import { chart, scatter } from "@sophistry/charts";
 * chart.create({
 * 	width: 8,
 * 	height: 4,
 * 	children: [scatter.create({ data: [{ gdp: 15, life: 76 }], x: "gdp", y: "life" })],
 * });
 * ```
 *
 * @see https://sophistry.dev/reference/charts/
 * @category Charts
 */
export const scatter = defineComposite<ScatterProps<AnyDatum>>({
	name: "Scatter",
	props: {
		data: { default: [], invalidates: Invalidate.UPDATE },
		x: { invalidates: Invalidate.UPDATE },
		y: { invalidates: Invalidate.UPDATE },
		radius: { invalidates: Invalidate.UPDATE },
		size: { invalidates: Invalidate.UPDATE },
		sizeRange: { invalidates: Invalidate.UPDATE },
		sizeMaxValue: { invalidates: Invalidate.UPDATE },
		series: { invalidates: Invalidate.UPDATE },
		color: { invalidates: Invalidate.UPDATE },
		symbol: { invalidates: Invalidate.UPDATE },
		...keyedTransitionDescriptor,
		stagger: { invalidates: Invalidate.UPDATE },
		staggerOrder: { invalidates: Invalidate.UPDATE },
		tooltip: { invalidates: Invalidate.UPDATE },
		time: { invalidates: Invalidate.UPDATE },
		at: { invalidates: Invalidate.UPDATE },
		timeFade: { invalidates: Invalidate.UPDATE },
		trail: { invalidates: Invalidate.UPDATE },
		transition: { invalidates: Invalidate.UPDATE },
		stroke: { invalidates: Invalidate.UPDATE },
		strokeWidth: { invalidates: Invalidate.UPDATE },
		opacity: { invalidates: Invalidate.UPDATE },
		fillOpacity: { invalidates: Invalidate.UPDATE },
		progress: { default: 1, invalidates: Invalidate.UPDATE },
		...visibilityDescriptor,
	},
	setup: (ctx) => {
		const layer = chartLayer(ctx);
		const tooltip = ctx.context(tooltipContext);
		const owner = {};
		const state: ScatterState = {
			layer,
			tooltip,
			owner,
			keyed: createKeyedData<AnyDatum>(),
			series: createSeries<AnyDatum>(layer),
			toSeries: createSeries<AnyDatum>(layer),
			dots: createBatchedMark<
				Marker,
				SymbolMarkerProps,
				SceneNode<SymbolMarkerProps>,
				keyof SymbolMarkerProps
			>(symbolMarker as never, {
				channels: {
					// The items are the drawn markers; the centre and the reveal
					// come from the frame (`index` is the marker's slot).
					center: (_, index) => {
						const centers = state.frame.centers;
						return {
							x: centers[2 * index] as number,
							y: centers[2 * index + 1] as number,
						};
					},
					radius: (own) =>
						own.presence >= 1
							? own.radius
							: own.radius * Math.max(0, own.presence),
					fill: (own) => own.fill,
					symbol: (own) => own.symbol,
					progress: (own) => markerReveal(state.frame, own),
				},
				enter: { radius: 0 },
				exit: { radius: 0 },
			}),
			trail: null,
			sides: { from: keyedMemo(), to: keyedMemo() },
			radii: { from: keyedMemo(), to: keyedMemo() },
			radiusOf: keyedMemo(),
			colorOf: keyedMemo(),
			timeline: keyedMemo(),
			markers: keyedMemo(),
			ranks: keyedMemo(),
			drawn: keyedMemo(),
			frame: {
				centers: new Float64Array(0),
				progress: 1,
				rankOf: undefined,
				total: 0,
				stagger: 0,
			},
			lastItems: null,
			rankOf: keyedMemo(),
			report: keyedMemo(),
			shared: stableShared(),
			handlers: () => ({}),
			current: { props: ctx.props, frame: null },
		};
		state.handlers = createItemHandlers(
			tooltip,
			(item) => {
				const own = state.dots.itemAt(item);
				return own ? tipOf(state, own) : undefined;
			},
			(item) => {
				const slot = state.dots.itemAt(item)?.slot;
				if (slot === undefined) return undefined;
				const centers = state.frame.centers;
				return {
					x: centers[2 * slot] as number,
					y: centers[2 * slot + 1] as number,
				};
			},
		);
		ctx.onDispose(() => tooltip?.offerPoints(owner, null));
		scatterStates.set(ctx.node, state);
		return draw(ctx);
	},
	update: (_changed, ctx) => draw(ctx),
});
