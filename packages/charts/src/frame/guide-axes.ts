/**
 * A chart's axes: the primary x and y number lines and band axes (with a
 * kind swap's ghost), the secondary axes' lines, and the origin and halo
 * rules they share. Internal to the frame; not exported from the package
 * entry.
 */

import type {
	AxisOptions,
	CoordinateSystem,
	XAxisPosition,
	YAxisPosition,
} from "@sophistry/core";
import {
	axisFacesFar,
	axisPositionValue,
	crossingValue,
	LEFT,
	numberLine,
	numberLineProps,
	originBlocks,
	originWeight as originWeightOf,
	RIGHT,
	resolveOrigin,
	UP,
	writesOrigin,
	yieldOrigin,
} from "@sophistry/core";
import type { Point, Range, RangeTransition } from "@sophistry/core/geometry";
import { rangeContains, samePoint } from "@sophistry/core/geometry";
import { bandAxis } from "./band-axis.js";
import type { MergedAxisOptions, ResolvedAxis } from "./fit.js";
import { bandWeight } from "./fit.js";
import { majorTicks } from "./guide-grid.js";
import type { GuideWriter } from "./guide-writer.js";
import type { GuideFrame } from "./guides.js";
import { axisRange, numberLineOptions } from "./layout.js";

/** The axis options the guide sections draw from on one update. */
export interface GuideAxes {
	xLineOptions: AxisOptions;
	yLineOptions: AxisOptions;
	y2LineOptions: AxisOptions;
	x2LineOptions: AxisOptions;
	haloOf(
		options: MergedAxisOptions,
		numbers?: boolean,
	): AxisOptions["numberHalo"];
}

/** An axis's opacity faded by `fade` (a kind swap's cross-fade). */
const faded = (own: number | undefined, fade: number) =>
	fade >= 1 ? own : (own ?? 1) * fade;

/** The options for each number line, the origin rule and the halo rule. */
export function resolveGuideAxes(frame: GuideFrame): GuideAxes {
	const { x, y, x2, y2, layout, stage } = frame;
	const { axisZeros } = frame;
	const { xAxisAt, yAxisAt } = frame.coords;
	const xOptions = x.options;
	const yOptions = y.options;

	/**
	 * Whether the plain chart at one end of a kind swap hides the y axis's
	 * "0": both axes continuous, spanning 0 and standing at 0, the x axis
	 * writing its "0".
	 */
	const hidesOriginAt = (xEnd: ResolvedAxis, yEnd: ResolvedAxis): boolean => {
		if (
			xOptions.visible === false ||
			!writesOrigin(xOptions) ||
			xEnd.kind !== "continuous" ||
			yEnd.kind !== "continuous" ||
			!rangeContains(xEnd.range, 0) ||
			!rangeContains(yEnd.range, 0)
		)
			return false;
		const at = (position: XAxisPosition | YAxisPosition, other: Range) =>
			position === "zero"
				? crossingValue(other)
				: axisPositionValue(position, other);
		return (
			at(xOptions.position ?? "zero", yEnd.range) === 0 &&
			at(yOptions.position ?? "zero", xEnd.range) === 0
		);
	};
	/**
	 * `originWeight` mid-swap, so the y axis's "0" fades instead of
	 * popping at the midpoint. When x swaps the two ends' rules mix by the
	 * update stage; when y swaps, its continuous end's rule holds.
	 */
	const swapOriginState = ():
		| { weight: number; share: number; end: "from" | "to" }
		| undefined => {
		const swap = frame.coords.kindSwap;
		if (!swap) return undefined;
		const endOf = (end: "from" | "to") =>
			hidesOriginAt(x.ends?.[end] ?? x.axis, y.ends?.[end] ?? y.axis);
		const from = endOf("from");
		const to = endOf("to");
		if (from === to) return undefined;
		const u = stage((stages) => stages.update);
		if (!(u > 0 && u < 1)) return undefined;
		/** How far the end where the axes cross is in effect. */
		const share = from ? 1 - u : u;
		return { weight: swap.y ? 1 : share, share, end: from ? "from" : "to" };
	};
	const swapping = swapOriginState();
	/**
	 * How strongly the x axis shows a "0" exactly where the y axis's "0"
	 * would be, 0..1; the y axis's own fades by as much.
	 */
	const originWeight =
		swapping?.weight ??
		(xOptions.visible === false
			? 0
			: originWeightOf(
					xOptions,
					() =>
						axisZeros.xSpans &&
						axisZeros.ySpans &&
						xAxisAt === 0 &&
						yAxisAt === 0,
					x.given,
					(given) => majorTicks(x.axis, xOptions, given),
				));
	/** Whether a layer covers the plotting area, so the axes' text gets a halo. */
	const covered = frame.reports.some((report) => report.covers);
	/**
	 * An axis's halo: its own `numberHalo`, else on over a covering layer
	 * (numbers coloured by the axis's `stroke` keep the contrast it chose).
	 */
	const haloOf = (
		options: MergedAxisOptions,
		numbers = false,
	): AxisOptions["numberHalo"] =>
		options.numberHalo ??
		(covered && !(numbers && options.stroke !== undefined) ? true : undefined);
	/** An axis's `numberLine` options with the halo resolved. */
	const haloed = (
		options: AxisOptions,
		from: MergedAxisOptions,
	): AxisOptions => {
		const halo = haloOf(from, true);
		return halo === options.numberHalo
			? options
			: { ...options, numberHalo: halo };
	};
	const xMerged = haloed(numberLineOptions(xOptions), xOptions);
	const xFaced: AxisOptions =
		layout.xFar && xMerged.numberDirection === undefined
			? { ...xMerged, numberDirection: UP }
			: xMerged;
	const yMerged = haloed(numberLineOptions(yOptions), yOptions);
	const yDirection = yMerged.numberDirection ?? (layout.yFar ? RIGHT : LEFT);
	/**
	 * Neither "0" is written where the other axis's line runs through it. Mid-swap, read at the
	 * end where the axes cross and eased in with it, so the hand-over fades.
	 */
	const blocksAt = (xRange: Range, yRange: Range) =>
		originBlocks(xRange, yRange, xFaced.numberDirection, yDirection);
	const originRule = swapping
		? (() => {
				const xEnd = x.ends?.[swapping.end] ?? x.axis;
				const yEnd = y.ends?.[swapping.end] ?? y.axis;
				const blocks = blocksAt(xEnd.range, yEnd.range);
				// A swapping axis writes a "0" only at its continuous end, so its
				// block holds whole; the other's eases in with the crossing end.
				const swap = frame.coords.kindSwap;
				return resolveOrigin(true, originWeight, {
					x: swap?.x ? blocks.x : blocks.x * swapping.share,
					y: swap?.y ? blocks.y : blocks.y * swapping.share,
				});
			})()
		: resolveOrigin(
				axisZeros.xSpans && axisZeros.ySpans && xAxisAt === 0 && yAxisAt === 0,
				originWeight,
				blocksAt(x.range, y.range),
			);
	const yLineOptions: AxisOptions = {
		numberDirection: layout.yFar ? RIGHT : LEFT,
		...yieldOrigin(yMerged, originRule.yYield),
	};
	const xLineOptions: AxisOptions =
		originRule.xYield > 0 ? yieldOrigin(xFaced, originRule.xYield) : xFaced;
	/** The secondary y axis: numbers on the right, facing out. */
	const y2LineOptions: AxisOptions = {
		numberDirection: RIGHT,
		...haloed(numberLineOptions(y2.options), y2.options),
	};
	/** The secondary x axis: numbers above the top edge, facing out. */
	const x2LineOptions: AxisOptions = {
		numberDirection: UP,
		...haloed(numberLineOptions(x2.options), x2.options),
	};
	return {
		xLineOptions,
		yLineOptions,
		y2LineOptions,
		x2LineOptions,
		haloOf,
	};
}

/** A number line's props: every option written (unset ones too), plus the frame's. */
function lineProps(
	frame: GuideFrame,
	writer: GuideWriter,
	options: AxisOptions,
	extra: {
		range: Range | RangeTransition;
		length: number;
		center: Point;
		rotation?: number;
		opacity?: number;
	},
	slot: string,
) {
	const { props: chart, frameProgress } = frame;
	return {
		...numberLineProps({
			tip: chart.tip,
			zIndex: chart.zIndex,
			visible: chart.visible,
			...options,
		}),
		...extra,
		opacity: "opacity" in extra ? extra.opacity : options.opacity,
		center: samePoint(writer.previous(slot, "center"), extra.center),
		rotation: extra.rotation ?? 0,
		progress: frameProgress,
	};
}

/* ------------------------------------------------------------- axes */

/** The primary axes and any kind swap's ghosts, in paint order, kept by role. */
export function drawPrimaryAxes(
	frame: GuideFrame,
	axes: GuideAxes,
	writer: GuideWriter,
): void {
	const { keep } = writer;
	const { props: chart, x, y, layout, stage } = frame;
	const { frameProgress } = frame;
	const { coords, ghostX, ghostY, ghostAt, swapOrigin, origin } = frame.coords;
	const { xAxisAt, yAxisAt } = frame.coords;
	const xOptions = x.options;
	const yOptions = y.options;
	const { haloOf, xLineOptions, yLineOptions } = axes;

	const bandProps = (
		band: NonNullable<ResolvedAxis & { kind: "band" }>["band"],
		options: MergedAxisOptions,
		own: {
			weight?: (key: never) => number;
			coords: CoordinateSystem;
			along: "x" | "y";
			at: number;
			across?: number;
			far: boolean;
			opacity: number;
		},
	) => ({
		band,
		weight: own.weight,
		options,
		halo: haloOf(options),
		coords: own.coords,
		along: own.along,
		at: own.at,
		across: own.across,
		far: own.far,
		opacity: own.opacity,
		progress: frameProgress,
		zIndex: chart.zIndex,
		visible: chart.visible,
	});
	if (xOptions.visible !== false) {
		if (x.axis.kind === "band")
			keep(
				"xAxis",
				bandAxis,
				bandProps(x.axis.band, xOptions, {
					weight: bandWeight(x.fitted, stage),
					coords,
					along: "x",
					at: xAxisAt,
					across: swapOrigin?.y2 ? origin.y : undefined,
					far: layout.xFar,
					opacity: x.swap.fade,
				}),
			);
		else
			keep(
				"xAxis",
				numberLine,
				lineProps(
					frame,
					writer,
					xLineOptions,
					{
						opacity: faded(xLineOptions.opacity, x.swap.fade),
						range: axisRange(x.given, x.range),
						length: layout.plotWidth,
						center: { x: layout.center.x, y: origin.y },
					},
					"xAxis",
				),
			);
		const ghost = x.swap.ghost;
		if (ghost) {
			if (ghost.kind === "band")
				keep(
					"xGhost",
					bandAxis,
					bandProps(ghost.band, xOptions, {
						coords: ghostX,
						along: "x",
						at: ghostAt("x", ghost),
						far: axisFacesFar(xOptions.position ?? "edge"),
						opacity: 1 - x.swap.fade,
					}),
				);
			else
				keep(
					"xGhost",
					numberLine,
					lineProps(
						frame,
						writer,
						xLineOptions,
						{
							opacity: faded(xLineOptions.opacity, 1 - x.swap.fade),
							range: ghost.range,
							length: layout.plotWidth,
							center: {
								x: layout.center.x,
								y: coords.coordsToPoint(0, ghostAt("x", ghost)).y,
							},
						},
						"xGhost",
					),
				);
		}
	}
	if (yOptions.visible !== false) {
		if (y.axis.kind === "band")
			keep(
				"yAxis",
				bandAxis,
				bandProps(y.axis.band, yOptions, {
					weight: bandWeight(y.fitted, stage),
					coords,
					along: "y",
					at: yAxisAt,
					across: swapOrigin?.x2 ? origin.x : undefined,
					far: layout.yFar,
					opacity: y.swap.fade,
				}),
			);
		else
			keep(
				"yAxis",
				numberLine,
				lineProps(
					frame,
					writer,
					yLineOptions,
					{
						opacity: faded(yLineOptions.opacity, y.swap.fade),
						range: axisRange(y.given, y.range),
						length: layout.plotHeight,
						center: { x: origin.x, y: layout.center.y },
						rotation: Math.PI / 2,
					},
					"yAxis",
				),
			);
		const ghost = y.swap.ghost;
		if (ghost) {
			if (ghost.kind === "band")
				keep(
					"yGhost",
					bandAxis,
					bandProps(ghost.band, yOptions, {
						coords: ghostY,
						along: "y",
						at: ghostAt("y", ghost),
						far: axisFacesFar(yOptions.position ?? "edge"),
						opacity: 1 - y.swap.fade,
					}),
				);
			else
				keep(
					"yGhost",
					numberLine,
					lineProps(
						frame,
						writer,
						yLineOptions,
						{
							opacity: faded(yLineOptions.opacity, 1 - y.swap.fade),
							range: ghost.range,
							length: layout.plotHeight,
							center: {
								x: coords.coordsToPoint(ghostAt("y", ghost), 0).x,
								y: layout.center.y,
							},
							rotation: Math.PI / 2,
						},
						"yGhost",
					),
				);
		}
	}
}

/** The secondary y axis's line, kept by role. */
export function drawSecondaryYAxis(
	frame: GuideFrame,
	axes: GuideAxes,
	writer: GuideWriter,
): void {
	const { y2, layout } = frame;
	const { area } = frame.coords;
	if (y2.has && y2.options.visible !== false)
		writer.keep(
			"y2Axis",
			numberLine,
			lineProps(
				frame,
				writer,
				axes.y2LineOptions,
				{
					range: axisRange(y2.given, y2.range),
					length: layout.plotHeight,
					center: { x: area.maxX, y: layout.center.y },
					rotation: Math.PI / 2,
				},
				"y2Axis",
			),
		);
}

/** The secondary x axis's line, kept by role. */
export function drawSecondaryXAxis(
	frame: GuideFrame,
	axes: GuideAxes,
	writer: GuideWriter,
): void {
	const { x2, layout } = frame;
	const { area } = frame.coords;
	if (x2.has && x2.options.visible !== false)
		writer.keep(
			"x2Axis",
			numberLine,
			lineProps(
				frame,
				writer,
				axes.x2LineOptions,
				{
					range: axisRange(x2.given, x2.range),
					length: layout.plotWidth,
					center: { x: layout.center.x, y: area.maxY },
				},
				"x2Axis",
			),
		);
}
