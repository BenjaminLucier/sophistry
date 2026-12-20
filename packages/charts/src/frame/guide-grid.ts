/**
 * A chart's grid and zero lines: the major ticks the grid stands on, and
 * the lines where an axis sits at zero. Internal to the frame; not exported
 * from the package entry.
 */

import type {
	CompositeContext,
	CoordinateSystem,
	SceneNode,
	XAxisPosition,
	YAxisPosition,
} from "@sophistry/core";
import {
	fadingTicks,
	GRID_DEFAULTS,
	gridLineNodes,
	line,
	ticksFor,
} from "@sophistry/core";
import type {
	Range,
	RangeTransition,
	WeightedTick,
} from "@sophistry/core/geometry";
import { samePoint } from "@sophistry/core/geometry";
import type { MergedAxisOptions, ResolvedAxis } from "./fit.js";
import type { GuideWriter } from "./guide-writer.js";
import type { GuideFrame } from "./guides.js";
import type { ChartProps } from "./types.js";

type TickMemo = (
	deps: readonly unknown[],
	make: () => WeightedTick[],
) => WeightedTick[];

/**
 * A continuous axis's major ticks: the ones it draws, cross-faded the same
 * way while a range transition runs. The grid stands on them.
 */
export function majorTicks(
	axis: ResolvedAxis,
	options: MergedAxisOptions,
	given: Range | RangeTransition | undefined,
): WeightedTick[] {
	if (axis.kind !== "continuous") return [];
	const source = {
		scale: axis.scale,
		base: axis.base,
		timeZone: axis.timeZone,
		step: options.step,
	};
	return fadingTicks(
		(range) => ticksFor(source, range).majors,
		given,
		axis.range,
	);
}

/** A kind-swapping axis's grid: the continuous end's lines, fading with that end's axis. */
function swapGrid(
	axis: ResolvedAxis,
	ghost: ResolvedAxis,
	fade: number,
	options: MergedAxisOptions,
): WeightedTick[] {
	const [end, weight] =
		axis.kind === "continuous" ? [axis, fade] : [ghost, 1 - fade];
	return majorTicks(end, options, undefined).flatMap((tick) =>
		tick.weight * weight > 0
			? [{ value: tick.value, weight: tick.weight * weight }]
			: [],
	);
}

/** No grid lines. */
const NO_TICKS: WeightedTick[] = [];

/* ------------------------------------------------------------ grid */

/** The x and y grid line nodes, in paint order. */
export function drawGrid(
	ctx: CompositeContext<ChartProps>,
	frame: GuideFrame,
	gridX: TickMemo,
	gridY: TickMemo,
): SceneNode[] {
	const { props: chart, theme, x, y } = frame;
	const { frameProgress } = frame;
	const { coords, ghostX, ghostY, area } = frame.coords;
	const xOptions = x.options;
	const yOptions = y.options;
	const nodes: SceneNode[] = [];

	const gridOn = (axis: "x" | "y") =>
		chart.grid === true || chart.grid === axis;
	const gridXTicks = gridX(
		[gridOn("x"), x.axis, xOptions, x.given, x.swap.ghost, x.swap.fade],
		() => {
			if (!gridOn("x")) return NO_TICKS;
			const ghost = x.swap.ghost;
			if (ghost) return swapGrid(x.axis, ghost, x.swap.fade, xOptions);
			return majorTicks(x.axis, xOptions, x.given);
		},
	);
	const gridYTicks = gridY(
		[gridOn("y"), y.axis, yOptions, y.given, y.swap.ghost, y.swap.fade],
		() => {
			if (!gridOn("y")) return NO_TICKS;
			const ghost = y.swap.ghost;
			if (ghost) return swapGrid(y.axis, ghost, y.swap.fade, yOptions);
			return majorTicks(y.axis, yOptions, y.given);
		},
	);
	/** What the grid lines are placed through: the plot's mapping, or a continuous ghost's. */
	const gridXCoords: CoordinateSystem =
		x.swap.ghost?.kind === "continuous" ? ghostX : coords;
	const gridYCoords: CoordinateSystem =
		y.swap.ghost?.kind === "continuous" ? ghostY : coords;
	const gridStyle = {
		area,
		opacity: GRID_DEFAULTS.opacity,
		stroke: chart.gridColor ?? theme.palette.grid,
		strokeWidth: GRID_DEFAULTS.strokeWidth,
		zIndex: (chart.zIndex ?? 0) + GRID_DEFAULTS.zIndex,
		visible: chart.visible,
		progress: frameProgress,
	};
	for (const node of gridLineNodes(ctx, "gridX", {
		...gridStyle,
		axis: "x",
		ticks: gridXTicks,
		place: (value) => gridXCoords.coordsToPoint(value, 0).x,
	}))
		nodes.push(node);
	for (const node of gridLineNodes(ctx, "gridY", {
		...gridStyle,
		axis: "y",
		ticks: gridYTicks,
		place: (value) => gridYCoords.coordsToPoint(0, value).y,
	}))
		nodes.push(node);
	return nodes;
}

/* ------------------------------------------------------- zero lines */

/**
 * The x and y zero lines, in paint order, kept by role.
 */
export function drawZeroLines(frame: GuideFrame, writer: GuideWriter): void {
	const { keep, previous } = writer;
	const { props: chart, theme, layout } = frame;
	const { axisZeros, axisBands, frameProgress } = frame;
	const { xAxisAt, yAxisAt, area, coords } = frame.coords;
	const xOptions = frame.x.options;
	const yOptions = frame.y.options;

	/**
	 * A zero line along one continuous axis: where the other axis would
	 * stand at the crossing. Off when that axis is drawn there already,
	 * hidden, or a band axis without its line; an other axis at "zero"
	 * decides it from the options alone.
	 */
	const zeroLineOn = (
		axis: "x" | "y",
		options: MergedAxisOptions,
		other: MergedAxisOptions,
		otherBand: boolean,
		otherPosition: XAxisPosition | YAxisPosition,
		otherAt: number,
	): boolean => {
		if (options.zeroLine === false) return false;
		const otherDrawn =
			other.visible !== false && !(otherBand && other.line === false);
		if (otherDrawn && otherPosition === "zero") return false;
		if (!(axis === "x" ? axisZeros.xSpans : axisZeros.ySpans)) return false;
		if (otherDrawn && otherAt === 0) return false;
		if (options.zeroLine === true) return true;
		return otherDrawn && (axis === "x" ? axisZeros.xFrom : axisZeros.yFrom);
	};
	/** Styled as the axis line it stands in for. */
	const zeroLine = (moved: MergedAxisOptions) => ({
		stroke:
			typeof moved.stroke === "string"
				? moved.stroke
				: theme.palette.foreground,
		strokeWidth: moved.strokeWidth,
		zIndex: chart.zIndex,
		visible: chart.visible,
		progress: frameProgress,
	});
	const zero = coords.coordsToPoint(0, 0);
	if (
		zeroLineOn("x", xOptions, yOptions, axisBands.y, layout.yPosition, yAxisAt)
	)
		keep("zeroX", line, {
			...zeroLine(yOptions),
			from: samePoint(previous("zeroX", "from"), {
				x: zero.x,
				y: area.minY,
			}),
			to: samePoint(previous("zeroX", "to"), { x: zero.x, y: area.maxY }),
		});
	if (
		zeroLineOn("y", yOptions, xOptions, axisBands.x, layout.xPosition, xAxisAt)
	)
		keep("zeroY", line, {
			...zeroLine(xOptions),
			from: samePoint(previous("zeroY", "from"), {
				x: area.minX,
				y: zero.y,
			}),
			to: samePoint(previous("zeroY", "to"), { x: area.maxX, y: zero.y }),
		});
}
