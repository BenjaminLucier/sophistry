/**
 * `radarChart`: one polygon per series on evenly spaced axes, over a grid of
 * rings and spokes, with axis names outside. Series polygon runs use path
 * batches with per-run and per-series sweep clips; grid rings and spokes
 * are `polygon` / `line` nodes and names are `text` nodes.
 */

import type { ColorSpec, CompositeContext, SceneNode } from "@sophistry/core";
import {
	DEFAULT_FONT_WEIGHT,
	defineComposite,
	Invalidate,
	measureLabel,
	phaseProgress,
} from "@sophistry/core";
import type { BandKey, ClosedCurveKind, Point } from "@sophistry/core/geometry";
import { chartLayer } from "../context.js";
import type {
	Channel,
	ColorChannel,
	RequiredUnless,
} from "../data/channels.js";
import { dateSinkContext } from "../data/channels.js";
import { createKeyedData, layerTransition, transitionColor } from "../join.js";
import { keyedJoin } from "../math/join.js";
import type { RadarAxisFrame } from "../math/radar.js";
import { assertRadarShape, radarAxisFrames } from "../math/radar.js";
import type {
	AnyDatum,
	KeyedTransitionProps,
	RadialReveal,
	RevealProps,
	StaggerOrder,
} from "../props.js";
import {
	revealDescriptor,
	transitionDescriptor,
	visibilityDescriptor,
} from "../props.js";
import { createSeries } from "../series.js";
import { orderRanks } from "../stagger.js";
import { maxOf, mix, shallowEqual } from "../util.js";
import { axisKeysOf, groupsOf, hashSlotsOf, sameAxes } from "./radar-data.js";
import { drawRadarGrid } from "./radar-grid.js";
import { drawRadarLabels } from "./radar-labels.js";
import { drawRadarSeries } from "./radar-series.js";
import type { RadarState } from "./radar-state.js";
import { LINE_REFERENCE, states } from "./radar-state.js";
import { createFarScale } from "./shared.js";

/** @category Charts */
export interface RadarChartBaseProps<T>
	extends KeyedTransitionProps<T>,
		RevealProps {
	/** One polygon per datum (a series), all read against the same axes and `maxValue`. */
	data: readonly T[];
	/**
	 * The series' value on each axis, one entry per axis. Defaults to the datum when `data` is
	 * `number[][]`; required otherwise.
	 */
	axisValues?: Channel<T, readonly number[]>;
	/**
	 * One name per axis, drawn outside the rings; when given, every non-empty group must have
	 * exactly that many values or the chart throws. `false` draws no names; `true` draws them even
	 * when only `toAxisLabels` names the axes.
	 */
	axisLabels?: boolean | readonly string[];
	/** Centre of the chart. Defaults to the origin. */
	center?: Point;
	/**
	 * Radius a value of `maxValue` reaches.
	 * @default 1
	 */
	radius?: number;
	/**
	 * The value that reaches `radius`. Pin it to keep the scale fixed as `data` changes. Defaults
	 * to the greatest value across every series.
	 */
	maxValue?: number;
	/**
	 * Angle of the first axis, in radians from +x. The default is 12 o'clock.
	 * @default Math.PI / 2
	 */
	startAngle?: number;
	/**
	 * Whether axes run clockwise.
	 * @default true
	 */
	clockwise?: boolean;
	/**
	 * The category of each polygon: colours polygons through the chart's shared colour scale and
	 * legend. `color` and `colors` win.
	 */
	series?: Channel<T, BandKey>;
	/**
	 * Each polygon's identity across data changes and transitions. See {@link
	 * KeyedTransitionProps}. Defaults to the datum's place within its `series`, else its index.
	 */
	key?: Channel<T, BandKey>;
	/** One colour for every series, or `(d, i) => colour`. Wins over `colors` and `series`. */
	color?: ColorChannel<T>;
	/**
	 * Colours cycled across the series by index. Wins over `series`. Defaults to the `series`
	 * colours, else the theme's categorical colours.
	 */
	colors?: readonly ColorSpec[];
	/**
	 * Fill opacity of each polygon.
	 * @default 0.25
	 */
	fillOpacity?: number;
	/**
	 * Outline width of each polygon.
	 * @default 0.02
	 */
	strokeWidth?: number;
	/**
	 * Number of concentric grid rings under the data.
	 * @default 4
	 */
	gridRings?: number;
	/**
	 * Whether to draw the grid rings and spokes.
	 * @default true
	 */
	grid?: boolean;
	/**
	 * Axis name font size.
	 * @default 0.28
	 */
	labelFontSize?: number;
	/**
	 * Space between the outer ring and each axis name, which is anchored by its side facing the
	 * chart.
	 * @default 0.12
	 */
	labelGap?: number;
	/** Colour of the grid rings and spokes. Defaults to the theme's grid colour. */
	gridColor?: ColorSpec;
	/**
	 * Reveal, 0..1: grid and names first, then the series, which grow out of the centre
	 * (`reveal="grow"`) or are uncovered by a clockwise sweep (`"sweep"`).
	 * @default 1
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	progress?: number;
	/**
	 * How `progress` reveals the series: `"grow"` out from the centre, `"sweep"` round the turn.
	 * @default "grow"
	 */
	reveal?: RadialReveal;
	/**
	 * How each polygon runs between vertices: `"linear"` straight edges or `"catmull-rom"` a smooth
	 * closed spline. The grid stays polygonal.
	 * @default "linear"
	 */
	curve?: ClosedCurveKind;
	/**
	 * Fraction of the series' reveal spent staggering polygon after polygon in data order, 0..0.95.
	 * @default 0
	 */
	stagger?: number;
	/**
	 * The data to transition to, matched to `data` by `key`: each vertex moves along its axis to
	 * its new value. Axes are joined by name (`axisLabels`/`toAxisLabels`), else by position; axes
	 * that come and go fold in and out. See {@link KeyedTransitionProps}.
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	to?: readonly T[];
	/** `to`'s axis names, one per value of each `to` group. Defaults to `axisLabels`. */
	toAxisLabels?: readonly string[];
	/** Paint order. */
	zIndex?: number;
	/** Set to false to hide the chart. */
	visible?: boolean;
}

/**
 * Props of {@link radarChart}: `axisValues` is required unless `data` is `number[][]`.
 *
 * @category Charts
 */
export type RadarChartProps<T> = RadarChartBaseProps<T> &
	RequiredUnless<T, readonly number[], "axisValues">;

function draw(ctx: CompositeContext<RadarChartProps<AnyDatum>>): SceneNode[] {
	const state = states.get(ctx.node) as RadarState;
	const props = ctx.props;
	const theme = ctx.theme;
	const { layer } = state;
	const frame = layer.frame();
	const dates = ctx.context(dateSinkContext);

	/** Each series' per-axis values, read once per data/channel change. */
	const groups = state.groups(props.data, props.axisValues);
	/** `data`'s axis names, when `axisLabels` lists them. */
	const axisNames = Array.isArray(props.axisLabels)
		? (props.axisLabels as readonly string[])
		: undefined;
	const toLabels = props.toAxisLabels ?? axisNames;
	const toGroups =
		props.to === undefined
			? undefined
			: state.toGroups(props.to, props.axisValues);
	if (toGroups) assertRadarShape(toGroups, toLabels);
	assertRadarShape(groups, axisNames);
	const named = axisNames !== undefined;
	const fromAxisKeys = state.fromAxisKeys(axisKeysOf(named, axisNames, groups));
	const toAxisKeys = state.toAxisKeys(
		toGroups === undefined ? undefined : axisKeysOf(named, toLabels, toGroups),
	);
	/** The two ends' axes matched by key, while a transition runs. */
	const axisJoin = state.axisJoin(fromAxisKeys, toAxisKeys);

	const series = state.series({
		data: props.data,
		series: props.series,
		overridden: props.color !== undefined || props.colors !== undefined,
		mark: { fill: true },
		dates,
	});
	// Polygons by `key`, else by place in series, else by index; without
	// `to`, `data`'s alone. Axes that come and go stage the transition too.
	const keyed = state.keyed({
		data: props.data,
		to: props.to,
		key: props.key,
		series: props.series,
		of: series.of,
		blend: props.blend,
		staging: props.staging,
		chartStages: frame?.join,
		more: axisJoin && { enters: axisJoin.enters, exits: axisJoin.exits },
		enterStagger: props.enterStagger,
		// Entering polygons in `staggerOrder`: `to`'s order, or by key hash.
		enterRanks: state.enterRanks(props.staggerOrder),
		dates,
	});
	const hashSlots = state.hashSlots(
		props.staggerOrder,
		keyed.fromSlots,
		keyed.toSlots,
	);

	// The value that reaches `radius`: given, else each end's greatest,
	// blended with the update.
	let maxValue = props.maxValue;
	if (maxValue === undefined) {
		const own = maxOf(groups.flat(), 0);
		maxValue =
			toGroups === undefined
				? own
				: mix(own, maxOf(toGroups.flat(), 0), keyed.update);
	}

	const cx = props.center?.x ?? 0;
	const cy = props.center?.y ?? 0;
	const radius = props.radius ?? 1;
	const startAngle = props.startAngle;
	const clockwise = props.clockwise;
	const toScene = (vertex: Point): Point => ({
		x: cx + vertex.x * radius,
		y: cy + vertex.y * radius,
	});

	// Every axis of either end on this frame, in drawing order; compared by
	// value so a stage that moves no axis rebuilds nothing.
	const axes = state.axes(
		radarAxisFrames(fromAxisKeys, keyed.active ? toAxisKeys : undefined, {
			startAngle,
			clockwise,
			exit: keyed.exit,
			update: keyed.update,
			enter: keyed.enter,
		}),
	);
	const axisByKey = new Map(axes.map((axis) => [axis.key, axis]));
	/** Every axis key to keep a spoke and a name for. */
	const axisKeys = axisJoin?.keys ?? fromAxisKeys;
	/** Whether there are axes enough for a polygon: the spokes and names wait for one, as the rings do. */
	const drawable = axes.filter((axis) => axis.weight > 0).length >= 3;

	// No axes to fit: the report is the series, for a frame's legend (both
	// ends' while a transition runs), and the transition, for its staging.
	layer.report({
		color: transitionColor(series.extent, keyed.toOf),
		transition: layerTransition(keyed, props.staging, {}),
	});
	/** Where an axis meets the outer ring, in scene units. */
	const outerPoint = (axis: RadarAxisFrame | undefined) =>
		axis
			? toScene({ x: Math.cos(axis.angle), y: Math.sin(axis.angle) })
			: { x: cx, y: cy };
	const gridColor = props.gridColor ?? theme.palette.grid;
	const progress = layer.progress(props.progress) ?? 1;
	/** Grid and labels: the frame half of `progress`; the series take the other half. */
	const framePhase = phaseProgress(progress, 0, 2);
	const dataPhase = phaseProgress(progress, 1, 2);
	const growing = props.reveal !== "sweep";
	/** Whether the series come in one after another (`stagger`). */
	const staggering = (props.stagger ?? 0) > 0;
	const children: SceneNode[] = [];
	children.push(
		...drawRadarGrid(ctx, props, {
			axes,
			axisByKey,
			axisKeys,
			drawable,
			cx,
			cy,
			toScene,
			outerPoint,
			gridColor,
			framePhase,
		}),
	);
	children.push(
		...drawRadarSeries(ctx, state, props, {
			theme,
			groups,
			toGroups,
			axisJoin,
			series,
			keyed,
			hashSlots,
			axes,
			maxValue,
			cx,
			cy,
			radius,
			toScene,
			inChart: frame !== null,
			dataPhase,
			growing,
			staggering,
		}),
	);
	children.push(
		...drawRadarLabels(ctx, state, props, {
			theme,
			axisByKey,
			axisKeys,
			drawable,
			outerPoint,
			framePhase,
			named,
			axisNames,
			toLabels,
			update: keyed.update,
		}),
	);
	return children;
}

/**
 * A radar (spider) chart: one polygon per series, its values on evenly spaced
 * axes around a full turn, over a grid of rings and spokes. Draws in scene
 * units; needs at least 3 axes. Pass `maxValue` when the data can change, so
 * the scale stays fixed. The polygons are one path batch.
 *
 * @example
 * ```ts
 * import { radarChart } from "@sophistry/charts";
 *
 * radarChart.create({
 * 	data: [{ team: "a", v: [3, 4, 5, 2] }, { team: "b", v: [4, 2, 3, 5] }],
 * 	axisValues: "v", series: "team", axisLabels: ["Speed", "Power", "Range", "Cost"],
 * });
 * ```
 *
 * @see https://sophistry.dev/reference/charts/
 * @category Charts
 */
export const radarChart = defineComposite<RadarChartProps<AnyDatum>>({
	name: "RadarChart",
	props: {
		data: { default: [], invalidates: Invalidate.UPDATE },
		axisValues: { invalidates: Invalidate.UPDATE },
		axisLabels: { invalidates: Invalidate.UPDATE },
		center: { invalidates: Invalidate.UPDATE },
		radius: { invalidates: Invalidate.UPDATE },
		maxValue: { invalidates: Invalidate.UPDATE },
		startAngle: { invalidates: Invalidate.UPDATE },
		clockwise: { invalidates: Invalidate.UPDATE },
		series: { invalidates: Invalidate.UPDATE },
		key: { invalidates: Invalidate.UPDATE },
		color: { invalidates: Invalidate.UPDATE },
		colors: { invalidates: Invalidate.UPDATE },
		fillOpacity: { invalidates: Invalidate.UPDATE },
		strokeWidth: { invalidates: Invalidate.UPDATE },
		gridRings: { invalidates: Invalidate.UPDATE },
		grid: { invalidates: Invalidate.UPDATE },
		labelFontSize: { invalidates: Invalidate.UPDATE },
		labelGap: { invalidates: Invalidate.UPDATE },
		gridColor: { invalidates: Invalidate.UPDATE },
		progress: { default: 1, invalidates: Invalidate.UPDATE },
		reveal: { invalidates: Invalidate.UPDATE },
		curve: { invalidates: Invalidate.UPDATE },
		...revealDescriptor,
		...transitionDescriptor,
		toAxisLabels: { invalidates: Invalidate.UPDATE },
		...visibilityDescriptor,
	},
	setup: (ctx) => {
		const layer = chartLayer(ctx);
		let fromKeys: BandKey[] | undefined;
		let toKeys: BandKey[] | undefined;
		let axes: RadarAxisFrame[] | undefined;
		const state: RadarState = {
			layer,
			keyed: createKeyedData<AnyDatum>(),
			series: createSeries<AnyDatum>(layer),
			farScale: createFarScale(),
			runs: new WeakMap(),
			wedges: new Map(),
			groups: ctx.memo(groupsOf),
			toGroups: ctx.memo(groupsOf),
			// Each end's axis keys, kept while equal by value, so the axis
			// join (memoised on them) is read once per end.
			fromAxisKeys: (keys) => {
				if (!fromKeys || !shallowEqual(fromKeys, keys)) fromKeys = keys;
				return fromKeys;
			},
			toAxisKeys: (keys) => {
				if (keys === undefined) {
					toKeys = undefined;
					return undefined;
				}
				if (!toKeys || !shallowEqual(toKeys, keys)) toKeys = keys;
				return toKeys;
			},
			axisJoin: ctx.memo(
				(from: readonly BandKey[], to: readonly BandKey[] | undefined) =>
					to === undefined ? undefined : keyedJoin(from, to),
			),
			axes: (next) => {
				if (!axes || !sameAxes(axes, next)) axes = next;
				return axes;
			},
			hashSlots: ctx.memo(hashSlotsOf),
			lineHeight: ctx.memo((fontSize: number, fontFamily: string) => {
				const { ascent, descent } = measureLabel(LINE_REFERENCE, {
					fontSize,
					fontFamily,
					fontWeight: DEFAULT_FONT_WEIGHT,
					italic: false,
					letterSpacing: 0,
				});
				return ascent + descent;
			}),
			widths: new Map(),
			widthsFont: "",
			enterRanks: ctx.memo(
				(order: StaggerOrder | undefined) => (entering: readonly BandKey[]) =>
					orderRanks(entering, order, (_key, i) => i),
			),
		};
		states.set(ctx.node, state);
		return draw(ctx);
	},
	update: (_changed, ctx) => draw(ctx),
});
