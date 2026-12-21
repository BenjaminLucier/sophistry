/**
 * `chart`: an `axes` that fits itself to the data drawn inside it. Layers
 * report extents through {@link chartLayer}; the frame fits axes, shares one
 * colour scale and legend, and draws frame, data then legend by `progress`.
 */

import type { ContextKey, SceneNode } from "@sophistry/core";
import {
	createContextKey,
	defineComposite,
	frameContext,
	group,
	Invalidate,
	pointerContext,
} from "@sophistry/core";
import type { Bounds } from "@sophistry/core/geometry";
import type { ChartState, ChartZeros } from "./chart-build.js";
import { build, PRIMARY, states, variantName } from "./chart-build.js";
import { chartLayersContext } from "./context.js";
import type { DateSink } from "./data/channels.js";
import { dateSinkContext } from "./data/channels.js";
import { createChartCoords } from "./frame/coords.js";
import { createAxisFit, createAxisSwap } from "./frame/fit.js";
import { createChartFormats } from "./frame/format.js";
import { createChartGuides } from "./frame/guides.js";
import { createChartKeys } from "./frame/keys.js";
import { createChartLayout } from "./frame/layout.js";
import { createLayerRegistry } from "./frame/registry.js";
import {
	createSteadyReports,
	givenOptions,
	optionsTimeZone,
	sameShape,
	sameStages,
} from "./frame/reports.js";
import type { SecondaryFlags } from "./frame/secondary.js";
import { secondaryFit } from "./frame/secondary.js";
import { tooltipOverlay } from "./frame/tooltip-overlay.js";
import type {
	ChartFrame,
	ChartHandle,
	ChartLayers,
	ChartProps,
} from "./frame/types.js";
import { chartPanel } from "./multiview/chart-group.js";
import { visibilityDescriptor } from "./props.js";
import type { TooltipState } from "./tooltip.js";
import { createTooltipState, tooltipContext } from "./tooltip.js";
import { keyedMemo, shallowEqual, stableValue } from "./util.js";

export type * from "./frame/types.js";

/** The reason a layer report reruns the chart's update. */
const REPORTS: ContextKey<unknown> = createContextKey("chartReports");
/** The reason a channel's first date reruns the chart's update. */
const DATES: ContextKey<unknown> = createContextKey("chartDates");

/**
 * How `secondaryX` and `secondaryY` find their chart's secondary contexts.
 *
 * @internal
 */
export interface SecondaryLift {
	/** The frame (and its coordinates) of `parent` with `axis` mapped through its secondary scale. */
	lift(parent: ChartFrame, axis: "x" | "y"): ChartFrame;
	/** Which secondary axes a frame of this chart maps through. */
	flagsOf(frame: ChartFrame): SecondaryFlags;
}

/**
 * The enclosing chart's secondary lift, or null outside a chart.
 *
 * @internal
 */
export const secondaryLiftContext: ContextKey<SecondaryLift | null> =
	createContextKey<SecondaryLift | null>("chartSecondary", null);

/**
 * A plotting frame that fits its axes to the layers inside it: an `axes`
 * with fitted ranges, categorical axes, grid, title, legend and colour bar.
 * Anything given explicitly (`xRange`, `yRange`, `xAxis.categories`) wins.
 * Children see the coordinate system of `axes`, so core's graphs plot in data space.
 *
 * @example
 * ```ts
 * import { chart, scatter } from "@sophistry/charts";
 *
 * chart.create({
 * 	width: 8,
 * 	height: 4,
 * 	children: [scatter.create({ data: [{ x: 1, y: 4 }], x: "x", y: "y" })],
 * });
 * ```
 *
 * @see https://sophistry.dev/tours/data-story/arrays-to-charts/
 * @category Charts
 */
export const chart = defineComposite<ChartProps>({
	name: "Chart",
	props: {
		width: { default: 8, invalidates: Invalidate.UPDATE },
		height: { default: 4, invalidates: Invalidate.UPDATE },
		center: { invalidates: Invalidate.UPDATE },
		autosize: { invalidates: Invalidate.UPDATE },
		xRange: { invalidates: Invalidate.UPDATE },
		yRange: { invalidates: Invalidate.UPDATE },
		axis: { invalidates: Invalidate.UPDATE },
		xAxis: { invalidates: Invalidate.UPDATE },
		yAxis: { invalidates: Invalidate.UPDATE },
		y2Range: { invalidates: Invalidate.UPDATE },
		y2Axis: { invalidates: Invalidate.UPDATE },
		y2Label: { invalidates: Invalidate.UPDATE },
		x2Range: { invalidates: Invalidate.UPDATE },
		x2Axis: { invalidates: Invalidate.UPDATE },
		x2Label: { invalidates: Invalidate.UPDATE },
		tip: { invalidates: Invalidate.UPDATE },
		xLabel: { invalidates: Invalidate.UPDATE },
		yLabel: { invalidates: Invalidate.UPDATE },
		axisLabelFontSize: { invalidates: Invalidate.UPDATE },
		grid: { invalidates: Invalidate.UPDATE },
		gridColor: { invalidates: Invalidate.UPDATE },
		title: { invalidates: Invalidate.UPDATE },
		titleFontSize: { invalidates: Invalidate.UPDATE },
		subtitle: { invalidates: Invalidate.UPDATE },
		subtitleFontSize: { invalidates: Invalidate.UPDATE },
		color: { invalidates: Invalidate.UPDATE },
		legend: { invalidates: Invalidate.UPDATE },
		legendTitle: { invalidates: Invalidate.UPDATE },
		legendFontSize: { invalidates: Invalidate.UPDATE },
		sizeLegend: { invalidates: Invalidate.UPDATE },
		scales: { invalidates: Invalidate.UPDATE },
		colorbar: { invalidates: Invalidate.UPDATE },
		colorbarLabel: { invalidates: Invalidate.UPDATE },
		progress: { default: 1, invalidates: Invalidate.UPDATE },
		reveal: { invalidates: Invalidate.UPDATE },
		clip: { invalidates: Invalidate.UPDATE },
		tooltip: { invalidates: Invalidate.UPDATE },
		...visibilityDescriptor,
		children: { kind: "children", invalidates: Invalidate.NONE },
	},
	setup: (ctx) => {
		const sweepGroup = group.create({});
		const clipGroup = group.create({});
		clipGroup.add(sweepGroup);
		const state: ChartState = {
			registry: createLayerRegistry(() => ctx.invalidate(REPORTS)),
			panel: chartPanel(ctx),
			steady: createSteadyReports(),
			tooltip: undefined as unknown as TooltipState,
			tooltipConfig: undefined,
			dates: new Set(),
			clipGroup,
			sweepGroup,
			overlay: undefined as unknown as SceneNode,
			options: { x: keyedMemo(), y: keyedMemo() },
			given: {
				x: keyedMemo(),
				y: keyedMemo(),
				x2: keyedMemo(),
				y2: keyedMemo(),
			},
			shape: stableValue(sameShape),
			join: stableValue(sameStages),
			xFit: createAxisFit({
				pick: (r) => r.x,
				pickTo: (t) => t.x,
				vertical: false,
			}),
			yFit: createAxisFit({
				pick: (r) => r.y,
				pickTo: (t) => t.y,
				vertical: true,
			}),
			x2Fit: secondaryFit("x"),
			y2Fit: secondaryFit("y"),
			xSwap: createAxisSwap(),
			ySwap: createAxisSwap(),
			bands: stableValue<{ x: boolean; y: boolean }>(shallowEqual),
			zeros: stableValue<ChartZeros>(shallowEqual),
			keys: createChartKeys(),
			layout: createChartLayout(),
			coords: createChartCoords(),
			formats: createChartFormats(),
			formatMemo: new Map(),
			marginMemo: keyedMemo(),
			guides: createChartGuides(),
			frames: new Map(),
			current: new Map(),
			flags: new WeakMap(),
			sweep: stableValue<Bounds | undefined>(
				(a, b) => a === b || (!!a && !!b && shallowEqual(a, b)),
			),
			handle: null,
		};
		state.tooltip = createTooltipState(() => state.tooltipConfig);
		state.overlay = tooltipOverlay.create({
			state: state.tooltip,
			active: state.tooltip.active,
			pointsVersion: state.tooltip.pointsVersion,
			...(ctx.context(pointerContext)
				? { pointer: ctx.context(pointerContext) }
				: {}),
			view: ctx.context(frameContext),
		} as never);
		states.set(ctx.node, state);
		const sink: DateSink = {
			note(axis) {
				if (state.dates.has(axis)) return;
				state.dates.add(axis);
				ctx.invalidate(DATES);
			},
			// From the props, not the merged options: those wait on the
			// reports, which are what read the channels asking.
			timeZone: (axis) => optionsTimeZone(givenOptions(ctx.props, axis)),
		};
		const lift: SecondaryLift = {
			lift(parent, axis) {
				const own = state.flags.get(parent) ?? PRIMARY;
				const flags = {
					x2: own.x2 || axis === "x",
					y2: own.y2 || axis === "y",
				};
				return state.current.get(variantName(flags)) ?? parent;
			},
			flagsOf: (frame) => state.flags.get(frame) ?? PRIMARY,
		};
		ctx.provide(chartLayersContext, state.registry as ChartLayers);
		ctx.provide(tooltipContext, state.tooltip);
		ctx.provide(dateSinkContext, sink);
		ctx.provide(secondaryLiftContext, lift);
		return build(ctx);
	},
	update: (_changed, ctx) => build(ctx),
});

/**
 * A chart node's handle: its coordinate system,
 * band scales and colours, as of its last update. Brings the node up to date
 * first, so it works right after `create`.
 *
 * @param node - A node made by {@link chart}.
 * @returns The handle, or null for a node that is not a chart.
 * @category Charts
 */
export function chartHandle(node: SceneNode): ChartHandle | null {
	(node as { refresh?(): void }).refresh?.();
	return states.get(node)?.handle ?? null;
}
