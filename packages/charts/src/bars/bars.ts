/**
 * `bars`: bars on a categorical axis, one per datum, drawn as one instances
 * node of `rect`s with value labels in a keyed list. Supports keyed
 * transitions, axis-kind swaps, and geometry reveals.
 */

import type { ColorSpec, CompositeContext, SceneNode } from "@sophistry/core";
import { defineComposite, Invalidate } from "@sophistry/core";
import type { BandKey, Bounds } from "@sophistry/core/geometry";
import type { MarkTransition } from "../batch.js";
import { chartLayer } from "../context.js";
import type { Channel, ColorChannel } from "../data/channels.js";
import { dateSinkContext } from "../data/channels.js";
import { createKeyedData } from "../join.js";
import type { StackOffset } from "../math/stack.js";
import type {
	AnyDatum,
	BarReveal,
	KeyedTransitionProps,
	RevealProps,
} from "../props.js";
import {
	revealDescriptor,
	transitionDescriptor,
	visibilityDescriptor,
} from "../props.js";
import { createSeries } from "../series.js";
import type { TooltipSpec } from "../tooltip.js";
import { tooltipContext } from "../tooltip.js";
import { keyedMemo } from "../util.js";
import type { BarLabelOptions } from "./bar-labels.js";
import { readBarsChannels } from "./bars-channels.js";
import { createBarGeometry } from "./bars-geometry.js";
import { buildBarItems } from "./bars-items.js";
import { renderBars } from "./bars-render.js";
import type { BarsState } from "./bars-state.js";
import { createBarRects, states } from "./bars-state.js";
import type { BarSide } from "./side.js";
import type { StackOptions } from "./transforms.js";

/**
 * What {@link barsHandle} hands back.
 *
 * @category Charts
 */
export interface BarsHandle {
	/** How many bars there are — `data.length`. */
	count(): number;
	/**
	 * One bar's full-height box in scene units, or null if the index is out of range, its value is not
	 * finite, or its category is not on the axis.
	 */
	barBounds(index: number): Bounds | null;
}

/**
 * Props of {@link bars}: `value` is required unless `data` is `number[]`.
 *
 * @category Charts
 */
export interface BarsProps<T = unknown>
	extends KeyedTransitionProps<T>,
		RevealProps {
	/** One bar per datum. */
	data: readonly T[];
	/** The bar's category: which band it stands in. Defaults to the datum's index. */
	category?: Channel<T, BandKey>;
	/**
	 * The bar's value, in data units. Defaults to the datum itself when `data` is `number[]`; required
	 * otherwise. Non-finite values leave the band empty.
	 */
	value?: Channel<T, number>;
	/**
	 * `"vertical"` stands bars on a categorical x axis; `"horizontal"` lays them along a categorical y
	 * axis.
	 * @default "vertical"
	 */
	orientation?: "vertical" | "horizontal";
	/**
	 * The series each bar belongs to: colours the bars through the chart's shared colour scale and
	 * legend, and is what `layout` stacks or dodges.
	 */
	series?: Channel<T, BandKey>;
	/**
	 * Each bar's identity across data changes and transitions. See {@link KeyedTransitionProps}.
	 * Defaults to the datum's place within its `series`, else its index.
	 */
	key?: Channel<T, BandKey>;
	/**
	 * How bars sharing a category are arranged: `"overlay"` each fills its band (or `subband`) from
	 * its `base`; `"stack"` end to end by series (negative values stack down; replaces `base`);
	 * `"dodge"` side by side, one sub-band per series (replaces `subband`). Without a `series`, bars
	 * are told apart by their order.
	 * @default "overlay"
	 */
	layout?: "overlay" | "stack" | "dodge";
	/**
	 * With `layout="stack"`: `"zero"` or `"normalize"` (shares of the total). See {@link StackOffset}.
	 * @default "zero"
	 */
	offset?: StackOffset;
	/**
	 * With `layout="stack"`: which series sits at the bottom: `"appearance"`, `"reverse"`, `"sum"`,
	 * `"insideOut"`, or the series keys bottom to top.
	 * @default "appearance"
	 */
	order?: StackOptions<T>["order"];
	/** One colour for every bar, or `(d, i) => colour`. Wins over `colors` and `series`. */
	color?: ColorChannel<T>;
	/**
	 * Colours cycled across the bars by index. Wins over `series`. Defaults to the theme's
	 * categorical colours.
	 */
	colors?: readonly ColorSpec[];
	/**
	 * Inside a core `axes`, where categories are positions in data units: the width of a bar's
	 * band, in data units. Defaults to 0.6 of the smallest gap between categories (0.6 for one).
	 * A chart's band axis sets the width itself.
	 */
	barWidth?: number;
	/**
	 * Fill opacity, 0..1.
	 * @default 0.75
	 */
	fillOpacity?: number;
	/** Outline width. */
	strokeWidth?: number;
	/**
	 * Where each bar starts, in data units, for floating bars (Gantt spans, waterfall steps). Omitted,
	 * bars start at the baseline and the chart keeps zero in view.
	 */
	base?: Channel<T, number>;
	/**
	 * A second value per bar, in data units, drawn as an outline of the bar it would have been:
	 * the same band and foot, ending at this value. For before and after comparisons: the bars show
	 * the new figure and the outline the old. It follows the bar's reveal, `to` blends and
	 * transitions. Not drawn for a non-finite value, or while an axis changes kind. Not meaningful
	 * with `layout="stack"`, where a bar's foot moves.
	 */
	reference?: Channel<T, number>;
	/**
	 * Whether the `reference` outline is drawn `"behind"` its bar (seen through the bar's fill) or
	 * `"over"` it.
	 * @default "behind"
	 */
	referencePlacement?: "behind" | "over";
	/**
	 * Colour of the `reference` outlines. Defaults to the bar's own colour.
	 */
	referenceColor?: ColorSpec;
	/**
	 * Width of the `reference` outlines, in scene units.
	 * @default 0.03
	 */
	referenceStrokeWidth?: number;
	/**
	 * The part `[from, to]` of the category's band the bar fills, as fractions (what {@link dodge}
	 * writes). Omitted, the bar fills its band.
	 */
	subband?: Channel<T, readonly [number, number]>;
	/**
	 * How `progress` reveals the bars: `"grow"` out of their foot, `"stack"` the whole stack scaled
	 * about zero together, `"fade"` in at full length. With no zero on the value axis (log or
	 * truncated), bars fade. Defaults to `"grow"` (`"stack"` under `layout="stack"`).
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	reveal?: BarReveal;
	/**
	 * Value labels: `true` writes each bar's number past its end, a channel writes your own text, and
	 * {@link BarLabelOptions} places and formats them.
	 * @default false
	 */
	labels?: boolean | Channel<T, string> | BarLabelOptions<T>;
	/**
	 * Font size of `labels`.
	 * @default 0.24
	 */
	labelFontSize?: number;
	/**
	 * Reveal, 0..1: every bar grows out of its baseline (or `base`).
	 * @default 1
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	progress?: number;
	/**
	 * Fraction of the reveal spent staggering bar after bar, in category order, 0..0.95.
	 * @default 0
	 */
	stagger?: number;
	/**
	 * Fraction of a transition's enter stage spent staggering entering bars, in `staggerOrder`. See
	 * {@link TransitionProps}.
	 * @default 0
	 */
	enterStagger?: number;
	/**
	 * The data to transition to, matched to `data` by `key`: bars slide to their new band and value;
	 * new ones grow from their foot, removed ones shrink into it. See {@link KeyedTransitionProps}.
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	to?: readonly T[];
	/**
	 * Hover tooltip: `true` for a row per channel (`category`, `series`, `value`), or a template,
	 * function or options. See {@link TooltipSpec}.
	 */
	tooltip?: TooltipSpec<T>;
	/**
	 * How bars move when `data` changes (outside a `to` blend): a tween or a
	 * spring in the node's tween bank; new bars grow out of their foot,
	 * removed ones shrink into it. Omitted, data changes are instant.
	 */
	transition?: MarkTransition;
	/**
	 * Paint order; higher draws later. The bars paint at `zIndex + UNDER_AXES_Z_INDEX` (above the
	 * grid, under the axis they stand on), their labels at `zIndex`.
	 * @default 0
	 */
	zIndex?: number;
	visible?: boolean;
}

/**
 * A `bars` node's handle: the bar count and each
 * bar's full-height box as of its last update.
 *
 * @param node - A node made by {@link bars}.
 * @returns The handle, or null for a node that is not a `bars`.
 * @category Charts
 */
export function barsHandle(node: SceneNode): BarsHandle | null {
	return states.get(node)?.handle ?? null;
}

function draw(ctx: CompositeContext<BarsProps<AnyDatum>>): SceneNode[] {
	const state = states.get(ctx.node) as BarsState;
	const props = ctx.props as Readonly<BarsProps<unknown>>;
	const { layer } = state;
	const frame = layer.frame();
	const coords = layer.coords();
	if (!coords) throw new Error("Bars must be placed inside a chart or axes.");
	const dates = ctx.context(dateSinkContext);
	const tooltip = ctx.context(tooltipContext);
	const theme = ctx.theme;

	const channels = readBarsChannels(state, props, frame, dates);
	const plot = layer.plot(
		channels.vertical ? { x: channels.axesBand } : { y: channels.axesBand },
	);
	if (!plot) throw new Error("Bars must be placed inside a chart or axes.");
	const geometry = createBarGeometry(
		plot,
		coords,
		channels.mode,
		channels.vertical,
		channels.own,
	);
	state.boxFor = (index) => {
		const bar = geometry.barOf(channels.own, index);
		return bar && geometry.band
			? geometry.boxOf(bar, geometry.band.bandwidth)
			: null;
	};
	const progress = layer.progress(props.progress) ?? 1;
	const marks = buildBarItems(
		props,
		channels,
		geometry,
		coords,
		theme,
		progress,
	);
	return renderBars(
		ctx,
		state,
		props,
		plot,
		tooltip,
		channels.keyed,
		marks,
		progress,
	);
}

/**
 * Bars on a categorical axis, inside a `chart` (or numeric positions inside
 * a core `axes`, see `barWidth`): the one bar mark behind grouped, stacked,
 * normalized, diverging and floating bar charts. Give it `series` and
 * `layout` (or {@link stack} / {@link dodge} output) for multi-series bars;
 * `to` + `blend` is the seekable keyed transition.
 *
 * @example
 * ```ts
 * import { bars, chart } from "@sophistry/charts";
 * chart.create({
 * 	width: 8,
 * 	height: 4,
 * 	children: [bars.create({
 * 		data: [{ q: "Q1", r: "n", v: 3 }],
 * 		category: "q", value: "v", series: "r", layout: "stack",
 * 	})],
 * });
 * ```
 * @see https://sophistry.dev/reference/charts/
 * @category Charts
 */
export const bars = defineComposite<BarsProps<AnyDatum>>({
	name: "Bars",
	props: {
		data: { default: [], invalidates: Invalidate.UPDATE },
		category: { invalidates: Invalidate.UPDATE },
		value: { invalidates: Invalidate.UPDATE },
		orientation: { invalidates: Invalidate.UPDATE },
		barWidth: { invalidates: Invalidate.UPDATE },
		series: { invalidates: Invalidate.UPDATE },
		key: { invalidates: Invalidate.UPDATE },
		layout: { invalidates: Invalidate.UPDATE },
		offset: { invalidates: Invalidate.UPDATE },
		order: { invalidates: Invalidate.UPDATE },
		color: { invalidates: Invalidate.UPDATE },
		colors: { invalidates: Invalidate.UPDATE },
		fillOpacity: { invalidates: Invalidate.UPDATE },
		strokeWidth: { invalidates: Invalidate.UPDATE },
		base: { invalidates: Invalidate.UPDATE },
		subband: { invalidates: Invalidate.UPDATE },
		reference: { invalidates: Invalidate.UPDATE },
		referencePlacement: { invalidates: Invalidate.UPDATE },
		referenceColor: { invalidates: Invalidate.UPDATE },
		referenceStrokeWidth: { invalidates: Invalidate.UPDATE },
		reveal: { invalidates: Invalidate.UPDATE },
		labels: { invalidates: Invalidate.UPDATE },
		labelFontSize: { invalidates: Invalidate.UPDATE },
		progress: { default: 1, invalidates: Invalidate.UPDATE },
		...revealDescriptor,
		...transitionDescriptor,
		tooltip: { invalidates: Invalidate.UPDATE },
		transition: { invalidates: Invalidate.UPDATE },
		...visibilityDescriptor,
	},
	setup: (ctx) => {
		const layer = chartLayer(ctx);
		const state: BarsState = {
			layer,
			keyed: createKeyedData<AnyDatum>(),
			series: createSeries<AnyDatum>(layer),
			from: keyedMemo<BarSide<unknown>>(),
			to: keyedMemo<BarSide<unknown>>(),
			rects: createBarRects(),
			handle: {
				count: () => ctx.props.data.length,
				barBounds: (index) => state.boxFor(index),
			},
			outlines: undefined,
			boxFor: () => null,
		};
		states.set(ctx.node, state);
		return draw(ctx);
	},
	update: (_changed, ctx) => draw(ctx),
});
