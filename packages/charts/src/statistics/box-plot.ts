/**
 * `boxPlot`: a box-and-whisker plot, its own chart with one box per group.
 * Reads groups, lays them out on a band x axis and fits a value y axis.
 * Draws whiskers, boxes and medians as one path batch and outliers as one
 * instances node; reveals and keyed transitions are geometry.
 */

import type { CompositeContext, SceneNode } from "@sophistry/core";
import { type ColorSpec, defineComposite, Invalidate } from "@sophistry/core";
import type { BandKey, Point, Range } from "@sophistry/core/geometry";
import { chart } from "../chart.js";
import type { Channel, ColorChannel } from "../data/channels.js";
import type { ChartProps, ChartYAxisOptions } from "../frame/types.js";
import type { AnyDatum, StaggerProps, TransitionProps } from "../props.js";
/** Box width as a fraction of the slot pitch. */
import { transitionDescriptor, visibilityDescriptor } from "../props.js";
import { shallowEqual } from "../util.js";
import type { BoxesProps } from "./box-layer.js";
import { boxPlotBoxes, DEFAULT_WHISKER_SCALE } from "./box-layer.js";
import {
	categoryName,
	createGroupData,
	presetChartProps,
	updateChanged,
} from "./groups.js";

const DEFAULT_BOX_WIDTH = 0.6;
const DEFAULT_NAME_FONT_SIZE = 0.28;

/**
 * Props of {@link boxPlot}. `values` is required unless `data` is
 * `number[][]`.
 *
 * @category Charts
 */
export interface BoxPlotProps<T = unknown>
	extends TransitionProps<T>,
		StaggerProps {
	/** One box per datum, each holding (or yielding via `values`) one group's raw sample. */
	data: readonly T[];
	/**
	 * The group's raw sample, in data units. Defaults to the datum when `data` is `number[][]`;
	 * required otherwise. Non-finite entries are dropped.
	 */
	values?: Channel<T, readonly number[]>;
	/** The name drawn under each box. With a `series`, boxes sharing a name share its slot. */
	label?: Channel<T, string>;
	/**
	 * The series each box belongs to: colours boxes through the chart's colour scale and legend;
	 * with a `label`, boxes sharing a name stand side by side in its slot. `color` wins.
	 */
	series?: Channel<T, BandKey>;
	/**
	 * The legend for `series`: `"right"`, `"top"`, or `false`. As `chart`'s `legend`. Defaults to
	 * `"right"` with a series.
	 */
	legend?: boolean | "right" | "top";
	/** `[min, max, step?]` in data units. Omitted, fitted to every group's data (including 0). */
	yRange?: Range;
	/** Width of the plotting area. */
	width: number;
	/** Height of the plotting area. */
	height: number;
	/** Centre of the plotting area. Defaults to the origin. */
	center?: Point;
	/**
	 * Box width as a fraction of the slot pitch.
	 * @default 0.6
	 */
	boxWidth?: number;
	/**
	 * Tukey fence multiplier: how many IQRs past the box a whisker may reach before a point is an
	 * outlier.
	 * @default 1.5
	 */
	whiskerScale?: number;
	/**
	 * One colour for every box, or `(d, i) => colour`. Wins over `colors` and `series` (whose
	 * legend then goes).
	 */
	color?: ColorChannel<T>;
	/**
	 * Colours cycled across the boxes by index, or across the `series` categories. Defaults to the
	 * theme's categorical colours.
	 */
	colors?: readonly ColorSpec[];
	/**
	 * Fill opacity, 0..1.
	 * @default 0.75
	 */
	fillOpacity?: number;
	/**
	 * The value axis: `false` hides it; an object styles it and sets its ticks.
	 * @default true
	 */
	yAxis?: boolean | ChartYAxisOptions;
	/**
	 * Whether to draw the line the boxes stand on.
	 * @default true
	 */
	baseline?: boolean;
	/**
	 * Font size of the box labels.
	 * @default 0.28
	 */
	labelFontSize?: number;
	/**
	 * Reveal, 0..1: the frame first, then each box opens out of its median, its whiskers reach out,
	 * and its outliers fade in.
	 * @default 1
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	progress?: number;
	/**
	 * Fraction of the boxes' reveal spent staggering box after box, left to right, 0..0.95.
	 * @default 0
	 */
	stagger?: number;
	/**
	 * The data to transition to, groups matched by `label` and `series` (else by place): statistics
	 * move to their new values, outliers move with the box, new groups open from their median and
	 * removed ones close. See {@link TransitionProps}.
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	to?: readonly T[];
	/** Paint order; higher draws later. */
	zIndex?: number;
	visible?: boolean;
	/** Drawn inside the chart's coordinate context. */
	children?: readonly SceneNode[];
}

/* ----------------------------------------------------------------- preset */

/** What the preset keeps between updates. */
interface BoxPlotState {
	read: ReturnType<typeof createGroupData<AnyDatum>>;
	latest: ReturnType<ReturnType<typeof createGroupData<AnyDatum>>> | null;
	categoryLabel: (key: BandKey, index: number) => string;
	boxes: SceneNode<BoxesProps<AnyDatum>>;
	plot: SceneNode<ChartProps>;
	lastChart: Partial<ChartProps> | undefined;
	lastLayer: Partial<BoxesProps<AnyDatum>> | undefined;
	children: readonly SceneNode[];
}

const presetStates = new WeakMap<object, BoxPlotState>();

function drawPreset(
	ctx: CompositeContext<BoxPlotProps<AnyDatum>>,
): SceneNode[] {
	const state = presetStates.get(ctx.node) as BoxPlotState;
	const props = ctx.props;
	const read = state.read(props);
	state.latest = read;
	state.lastLayer = updateChanged(
		state.boxes,
		{
			data: props.data,
			groups: read.groups,
			slots: read.ends?.from.of ?? read.slots.of,
			dodge: read.ends?.dodge ?? read.slots.named,
			series: props.series,
			stagger: props.stagger ?? 0,
			whiskerScale: props.whiskerScale ?? DEFAULT_WHISKER_SCALE,
			color: props.color,
			colors: props.colors,
			fillOpacity: props.fillOpacity,
			zIndex: props.zIndex,
			visible: props.visible,
			transition: read.transition,
			blend: props.blend,
			staging: props.staging,
			enterStagger: props.enterStagger,
		},
		state.lastLayer,
		Object.is,
	);
	state.lastChart = updateChanged(
		state.plot,
		presetChartProps(props, read, {
			padding: 1 - (props.boxWidth ?? DEFAULT_BOX_WIDTH),
			numberFontSize: props.labelFontSize ?? DEFAULT_NAME_FONT_SIZE,
			line: props.baseline !== false,
			categoryLabel: state.categoryLabel,
		}),
		state.lastChart,
	);
	const children = [state.boxes, ...ctx.children];
	if (!shallowEqual(children, state.children)) {
		state.children = children;
		state.plot.set("children", children as never);
	}
	return [state.plot];
}

/**
 * A box-and-whisker plot: one box per group over the quartiles with the
 * median marked, whiskers to the furthest points within `whiskerScale` IQRs,
 * and outliers as dots. It is its own plot, sized by `width`/`height`; don't
 * put it inside an `axes` or `chart`. Boxes, whiskers and medians draw as one
 * path batch, outliers as one instances node. See {@link boxplotStats} for
 * the statistics alone.
 *
 * @example
 * ```ts
 * import { boxPlot } from "@sophistry/charts";
 *
 * boxPlot.create({
 * 	data: [{ arm: "control", scores: [3, 4, 4, 5, 6, 7, 12] }],
 * 	values: "scores", label: "arm", width: 6, height: 4,
 * });
 * ```
 * @see https://sophistry.dev/reference/charts/
 * @category Charts
 */
export const boxPlot = defineComposite<BoxPlotProps<AnyDatum>>({
	name: "BoxPlot",
	props: {
		data: { default: [], invalidates: Invalidate.UPDATE },
		values: { invalidates: Invalidate.UPDATE },
		label: { invalidates: Invalidate.UPDATE },
		series: { invalidates: Invalidate.UPDATE },
		legend: { invalidates: Invalidate.UPDATE },
		yRange: { invalidates: Invalidate.UPDATE },
		width: { default: 8, invalidates: Invalidate.UPDATE },
		height: { default: 4, invalidates: Invalidate.UPDATE },
		center: { invalidates: Invalidate.UPDATE },
		boxWidth: { invalidates: Invalidate.UPDATE },
		whiskerScale: { invalidates: Invalidate.UPDATE },
		color: { invalidates: Invalidate.UPDATE },
		colors: { invalidates: Invalidate.UPDATE },
		fillOpacity: { invalidates: Invalidate.UPDATE },
		yAxis: { invalidates: Invalidate.UPDATE },
		baseline: { invalidates: Invalidate.UPDATE },
		labelFontSize: { invalidates: Invalidate.UPDATE },
		progress: { default: 1, invalidates: Invalidate.UPDATE },
		stagger: { invalidates: Invalidate.UPDATE },
		...transitionDescriptor,
		...visibilityDescriptor,
		children: { kind: "children", invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => {
		const state: BoxPlotState = {
			read: createGroupData<AnyDatum>(),
			latest: null,
			categoryLabel: (key, index) =>
				state.latest ? categoryName(state.latest, key, index) : String(key),
			boxes: boxPlotBoxes.create({} as never),
			plot: chart.create({ width: 8, height: 4 }),
			lastChart: undefined,
			lastLayer: undefined,
			children: [],
		};
		presetStates.set(ctx.node, state);
		return drawPreset(ctx);
	},
	update: (_changed, ctx) => drawPreset(ctx),
});
