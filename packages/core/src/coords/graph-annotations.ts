/**
 * Graph annotations (Manim's `CoordinateSystem` graph methods) as composites:
 * area under a curve, Riemann rectangles, drop lines, secants and tangents.
 * Each takes `function` in data coordinates and reads the enclosing `axes`.
 */

import type { Point, Range } from "../geometry/index.js";
import { clamp } from "../geometry/lerp.js";
import { wholeCount } from "../geometry/shapes.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { ShapeProps } from "../scene/shape.js";
import type { SceneNode } from "../scene/types.js";
import { forwardProps, shapeKeysWithout } from "../shapes/forward.js";
import { path } from "../shapes/path.js";
import { type ColorSpec, roles } from "../themes/roles.js";
import type { CoordinateSystem } from "./coords.js";
import { requireCoords } from "./coords.js";
import { DEFAULT_SAMPLES, sampleRuns } from "./curve-sampling.js";
import { forwardedShapeProps, needsRebuild } from "./outline-shape.js";
import {
	defaulted,
	forwardHandlersToChildren,
	underAxes,
} from "./plot-helpers.js";

export {
	angleOfTangent,
	inputToGraphPoint,
	slopeOfSecant,
} from "./graph-math.js";
export type {
	LineToGraphProps,
	SecantSlopeGroupProps,
} from "./line-annotations.js";
export {
	horizontalLineToGraph,
	secantSlopeGroup,
	verticalLineToGraph,
} from "./line-annotations.js";
export {
	defaulted,
	forwardHandlersToChildren,
	underAxes,
} from "./plot-helpers.js";

const DEFAULT_RECT_COUNT = 6;
const DEFAULT_AREA_FILL_OPACITY = 0.3;
const DEFAULT_RECT_FILL_OPACITY = 0.45;
const DEFAULT_RECT_STROKE_WIDTH = 0.02;

function clampToRange(range: Range, value: number): number {
	return clamp(
		value,
		Math.min(range[0], range[1]),
		Math.max(range[0], range[1]),
	);
}

/** A ring closed the way the renderer's reveal wants: first point repeated. */
function ring(points: Point[]): Point[] {
	if (points.length === 0) return points;
	return [...points, { ...(points[0] as Point) }];
}

/** Whether two sets of rings hold the same points. */
function sameRings(a: readonly Point[][], b: readonly Point[][]): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) {
		const left = a[i] as Point[];
		const right = b[i] as Point[];
		if (left.length !== right.length) return false;
		for (let j = 0; j < left.length; j++) {
			const p = left[j] as Point;
			const q = right[j] as Point;
			if (p.x !== q.x || p.y !== q.y) return false;
		}
	}
	return true;
}

/**
 * Props for {@link areaUnderGraph}. Style props apply to the filled region.
 *
 * @category Coordinate systems & graphs
 */
export interface AreaUnderGraphProps extends ShapeProps {
	/**
	 * Opacity of the fill alone, 0..1, on top of `opacity`.
	 * @default 0.3
	 */
	fillOpacity?: number;
	/** The curve, in data coordinates. */
	function: (x: number) => number;
	/** The other boundary — Manim's `bounded_graph`. Defaults to the x axis. */
	bounded?: (x: number) => number;
	/** The region's `[left, right]` edges in data units. Defaults to the axes' `xRange`. */
	domain?: Range;
	/**
	 * Evaluations of `function` across the domain.
	 * @default 160
	 */
	samples?: number;
	/** Inputs where `function` breaks; the region is split there rather than bridged. */
	discontinuities?: number[];
}

const AREA_DEFAULTED = ["zIndex", "fill", "fillOpacity", "stroke"] as const;

/** One ring per continuous run of the curve, closed against the lower boundary. */
function areaRings(
	props: Readonly<AreaUnderGraphProps>,
	coords: CoordinateSystem,
): Point[][] {
	const yRange = coords.yRange();
	const domain = props.domain ?? coords.xRange();
	const baseline = coords.crossing().y;
	const lower = (x: number): number => {
		if (!props.bounded) return baseline;
		const y = props.bounded(x);
		return Number.isFinite(y) ? clampToRange(yRange, y) : baseline;
	};

	const runs = sampleRuns(
		coords,
		// Clamped before sampling, so a curve that leaves the y range runs along its
		// edge rather than being cut off where it crosses.
		(x) => {
			const y = props.function(x);
			return { x, y: Number.isFinite(y) ? clampToRange(yRange, y) : y };
		},
		domain[0],
		domain[1],
		{
			samples: props.samples ?? DEFAULT_SAMPLES,
			discontinuities: props.discontinuities,
		},
	);

	return runs.map((run) =>
		ring([
			...run,
			...run.map((at) => ({ x: at.x, y: lower(at.x) })).reverse(),
		]).map((at) => coords.coordsToPoint(at.x, at.y)),
	);
}

/**
 * The filled region between a curve and the x axis, or between two curves with
 * `bounded` (Manim's `get_area`). Each continuous run of the curve is its own
 * ring; the region is clamped to the y range. Must be inside a coordinate system.
 * `progress` sweeps the area in.
 *
 * @example
 * ```ts
 * import { areaUnderGraph, axes, createScene } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const axesNode = scene.add(
 * 	axes.create({ xRange: [-3, 3, 1], yRange: [-2, 2, 1], width: 6, height: 4 }),
 * );
 * axesNode.add(areaUnderGraph.create({ function: (x) => x * x, domain: [0, 1] }));
 * ```
 *
 * @see {@link riemannRectangles}
 * @category Coordinates and plots
 */
export const areaUnderGraph = defineComposite<AreaUnderGraphProps>({
	name: "AreaUnderGraph",
	props: {
		...forwardedShapeProps,
		fill: { invalidates: Invalidate.UPDATE },
		fillOpacity: {
			default: DEFAULT_AREA_FILL_OPACITY,
			invalidates: Invalidate.NONE,
		},
		stroke: { default: "none", invalidates: Invalidate.NONE },
		function: { invalidates: Invalidate.UPDATE },
		bounded: { invalidates: Invalidate.UPDATE },
		domain: { invalidates: Invalidate.UPDATE },
		samples: { default: DEFAULT_SAMPLES, invalidates: Invalidate.UPDATE },
		discontinuities: { invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => {
		const region = path.create({
			points: areaRings(ctx.props, requireCoords(ctx, "AreaUnderGraph")),
			closed: true,
			// Under the axes it fills against, as any area does.
			zIndex: underAxes(ctx),
			fill: ctx.props.fill ?? roles.series(0),
			fillOpacity: defaulted(
				ctx,
				"fillOpacity",
				(value) => value ?? DEFAULT_AREA_FILL_OPACITY,
			),
			stroke: defaulted(ctx, "stroke", (value) => value ?? "none"),
		});
		forwardProps(ctx, region, shapeKeysWithout(AREA_DEFAULTED));
		return [region];
	},
	update: (changed, ctx) => {
		forwardHandlersToChildren(changed, ctx);
		if (!needsRebuild(changed)) return undefined;
		const region = ctx.node.children[0] as SceneNode<
			ShapeProps & { points?: Point[][] }
		>;
		region.update({
			points: areaRings(ctx.props, requireCoords(ctx, "AreaUnderGraph")),
			fill: ctx.props.fill ?? roles.series(0),
		});
		return undefined;
	},
});

/**
 * Props for {@link riemannRectangles}. Style props apply to the rectangles.
 *
 * @category Coordinate systems & graphs
 */
export interface RiemannRectanglesProps extends ShapeProps {
	/**
	 * Opacity of the fill alone, 0..1, on top of `opacity`.
	 * @default 0.45
	 */
	fillOpacity?: number;
	/** The function, in data coordinates. */
	function: (x: number) => number;
	/** The summed `[left, right]` interval in data units. Defaults to the axes' `xRange`. */
	domain?: Range;
	/** Rectangle width in data units. Ignored when `count` is given. */
	dx?: number;
	/**
	 * Rectangle count (rounded, minimum 1), which is usually the thing a scene animates. Defaults
	 * to 6 when neither `count` nor `dx` is given.
	 */
	count?: number;
	/** Where in each interval `function` is read. Defaults to the left endpoint. */
	sample?: "left" | "right" | "midpoint";
	/** Fill for rectangles below the axis. Defaults to `fill`. */
	negativeFill?: ColorSpec;
}

/** The rectangles above and below the baseline, as rings in scene units. */
function riemannBars(
	props: Readonly<RiemannRectanglesProps>,
	coords: CoordinateSystem,
): { positive: Point[][]; negative: Point[][]; barWidth: number } {
	const yRange = coords.yRange();
	const baseline = coords.crossing().y;
	const [from, to] = props.domain ?? coords.xRange();
	const span = to - from;

	const count = wholeCount(
		Math.round(
			props.count ??
				(props.dx ? Math.abs(span / props.dx) : DEFAULT_RECT_COUNT),
		),
	);
	const width = span / count;
	const where = props.sample ?? "left";

	const positive: Point[][] = [];
	const negative: Point[][] = [];
	for (let i = 0; i < count; i++) {
		const left = from + width * i;
		const right = left + width;
		const at =
			where === "right"
				? right
				: where === "midpoint"
					? left + width / 2
					: left;
		const value = props.function(at);
		if (!Number.isFinite(value)) continue;
		const top = clampToRange(yRange, value);
		if (top === baseline) continue;

		const corners = [
			coords.coordsToPoint(left, baseline),
			coords.coordsToPoint(right, baseline),
			coords.coordsToPoint(right, top),
			coords.coordsToPoint(left, top),
		];
		(top > baseline ? positive : negative).push(ring(corners));
	}
	const barWidth = Math.hypot(
		coords.coordsToPoint(from + width, baseline).x -
			coords.coordsToPoint(from, baseline).x,
		coords.coordsToPoint(from + width, baseline).y -
			coords.coordsToPoint(from, baseline).y,
	);
	return { positive, negative, barWidth };
}

/** A rectangle's outline never takes more than this fraction of its width. */
const MAX_STROKE_SHARE = 1 / 6;

/**
 * The outline width the rectangles are drawn with: the one asked for, thinned
 * when the rectangles are narrow. Neighbours share an edge, so at a high
 * count strokes overlap and a stripe pattern replaces the fill.
 */
function riemannStroke(
	props: Readonly<RiemannRectanglesProps>,
	barWidth: number,
): number {
	const asked = props.strokeWidth ?? DEFAULT_RECT_STROKE_WIDTH;
	return Math.min(asked, barWidth * MAX_STROKE_SHARE);
}

const RIEMANN_DEFAULTED = [
	"zIndex",
	"fill",
	"fillOpacity",
	"strokeWidth",
] as const;

/**
 * The Riemann sum as rectangles (Manim's `get_riemann_rectangles`), from the
 * axis to `function` either way, so negative ones hang down (`negativeFill`
 * colours them). Positives and negatives are one node each, so a `progress`
 * reveal draws all positive rectangles first.
 *
 * @example
 * ```ts
 * import { axes, createScene, riemannRectangles } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const axesNode = scene.add(
 * 	axes.create({ xRange: [-3, 3, 1], yRange: [-2, 2, 1], width: 6, height: 4 }),
 * );
 * const sum = axesNode.add(riemannRectangles.create({ function: Math.sin, count: 8 }));
 * sum.set("count", 32);
 * ```
 *
 * @see {@link areaUnderGraph}
 * @category Coordinates and plots
 */
export const riemannRectangles = defineComposite<RiemannRectanglesProps>({
	name: "RiemannRectangles",
	props: {
		...forwardedShapeProps,
		fill: { invalidates: Invalidate.UPDATE },
		fillOpacity: {
			default: DEFAULT_RECT_FILL_OPACITY,
			invalidates: Invalidate.NONE,
		},
		strokeWidth: {
			default: DEFAULT_RECT_STROKE_WIDTH,
			invalidates: Invalidate.UPDATE,
		},
		function: { invalidates: Invalidate.UPDATE },
		domain: { invalidates: Invalidate.UPDATE },
		dx: { invalidates: Invalidate.UPDATE },
		count: { invalidates: Invalidate.UPDATE },
		sample: { default: "left", invalidates: Invalidate.UPDATE },
		negativeFill: { invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => {
		const bars = riemannBars(
			ctx.props,
			requireCoords(ctx, "RiemannRectangles"),
		);
		const fill = ctx.props.fill ?? roles.series(0);
		const side = (points: Point[][], sideFill: unknown) => {
			const node = path.create({
				points,
				closed: true,
				zIndex: underAxes(ctx),
				fill: sideFill as ShapeProps["fill"],
				fillOpacity: defaulted(
					ctx,
					"fillOpacity",
					(value) => value ?? DEFAULT_RECT_FILL_OPACITY,
				),
				strokeWidth: riemannStroke(ctx.props, bars.barWidth),
			});
			forwardProps(ctx, node, shapeKeysWithout(RIEMANN_DEFAULTED));
			return node;
		};
		return [
			side(bars.positive, fill),
			side(bars.negative, ctx.props.negativeFill ?? fill),
		];
	},
	update: (changed, ctx) => {
		forwardHandlersToChildren(changed, ctx);
		if (!needsRebuild(changed)) return undefined;
		const bars = riemannBars(
			ctx.props,
			requireCoords(ctx, "RiemannRectangles"),
		);
		const fill = ctx.props.fill ?? roles.series(0);
		const [positive, negative] = ctx.node.children as SceneNode<
			ShapeProps & { points?: Point[][] }
		>[];
		// Each side is gated on its own contents: an update that leaves one
		// side as it was (an empty `negative` for a curve above the baseline,
		// say) must not hand that side's path a new outline.
		const place = (
			node: SceneNode<ShapeProps & { points?: Point[][] }> | undefined,
			points: Point[][],
			sideFill: ShapeProps["fill"],
		) => {
			if (!node) return;
			const previous = node.get("points");
			if (!previous || !sameRings(previous, points)) node.set("points", points);
			node.set("fill", sideFill);
			node.set("strokeWidth", riemannStroke(ctx.props, bars.barWidth));
		};
		place(positive, bars.positive, fill);
		place(negative, bars.negative, ctx.props.negativeFill ?? fill);
		return undefined;
	},
});
