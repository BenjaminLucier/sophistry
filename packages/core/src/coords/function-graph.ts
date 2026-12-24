/**
 * `functionGraph`, `parametricGraph` and `polarGraph`: curves in data
 * coordinates, mapped through the enclosing coordinate system. Curves are
 * sampled in data space, split at discontinuities and jumps, clipped to the
 * plotting area, and styled through the usual shape props.
 */

import type { ColorInput } from "../color/index.js";
import type { Point, Range, Scale } from "../geometry/index.js";
import { polylineToCurvePath } from "../geometry/index.js";
import { derive } from "../reactive/index.js";
import type { CompositeContext, CompositeNode } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { ShapeNode, ShapeProps } from "../scene/shape.js";
import type { Definition, PropsDescriptor, SceneNode } from "../scene/types.js";
import type { DotProps } from "../shapes/dot.js";
import { dot } from "../shapes/dot.js";
import { forwardHandlers, forwardProps, rawProp } from "../shapes/forward.js";
import type { ShapeGeometry } from "../spec/bake.js";
import { flatColor } from "../spec/gradient.js";
import { roles } from "../themes/roles.js";
import type { CoordinateSystem } from "./coords.js";
import { isCartesian, requireCoords } from "./coords.js";
import type { Band, CurveSampling } from "./curve-sampling.js";
import {
	clipBand,
	clipRuns,
	DEFAULT_CLIP_PADDING,
	DEFAULT_JUMP_THRESHOLD,
	DEFAULT_SAMPLES,
	sampleRuns,
	within,
} from "./curve-sampling.js";
import type {
	DataMarker,
	GraphJumpInput,
	GraphMarker,
	GraphPoint,
	Span,
	StepSide,
} from "./function-graph-marks.js";
import {
	breakInputs,
	curveJumpMarkers,
	endMarker,
	filledMarkers,
	holeMarkers,
	plateauRuns,
	pointMarkers,
	stepJumpMarkers,
	stepPlateaus,
} from "./function-graph-marks.js";
import type { OutlineProps } from "./outline-shape.js";
import {
	EMPTY_OUTLINE,
	forwardedShapeProps,
	needsRebuild,
	onlyChild,
	outline,
	SHAPE_KEYS,
} from "./outline-shape.js";
import type { PolarCoordinateSystem } from "./polar-plane.js";

export type { CurveSampling } from "./curve-sampling.js";
export { sampleRuns } from "./curve-sampling.js";
export type { OutlineProps } from "./outline-shape.js";
export {
	EMPTY_OUTLINE,
	forwardedShapeProps,
	needsRebuild,
	onlyChild,
	outline,
	SHAPE_KEYS,
} from "./outline-shape.js";

/** Data runs mapped into scene units. */
function toScene(coords: CoordinateSystem, runs: Point[][]): Point[][] {
	return runs.map((run) => run.map((at) => coords.coordsToPoint(at.x, at.y)));
}

/** Scene-unit runs as an open curve outline, one subpath per run. */
function curveOutline(lines: Point[][]): ShapeGeometry {
	return {
		curvePaths: lines.map((run) => polylineToCurvePath(run, false)),
		closed: false,
	};
}

/**
 * The curve-indexed view of a graph node: where `node.pointAt(direction)` is
 * a point on the bounding box, `pointAt(input)` is the point on the curve.
 * Made by {@link graphHandle}.
 *
 * A shape is indexed by *direction* — `pointAt(UP)` is the top of its box. A
 * graph is indexed by its *input*, and that is overwhelmingly what a scene
 * wants from one, so `pointAt(x)` is the curve point and the box lookup keeps
 * going under `pointOnBounds`. Both are in the scene's units.
 *
 * @category Coordinate systems & graphs
 */
export interface FunctionGraphHandle {
	/** The point on the curve at data input `x` (or `t`, or `θ`), in scene units. */
	pointAt(input: number): Point;
	/** A point on the bounding box — `node.pointAt` under its own name. */
	pointOnBounds(direction: Point): Point | null;
}

type PointOnCurve = (node: SceneNode, input: number) => Point;
const pointOnCurveByDefinition = new WeakMap<object, PointOnCurve>();

/**
 * The {@link FunctionGraphHandle} of a `functionGraph`, `parametricGraph` or
 * `polarGraph` node. It reads the node's current function and coordinate
 * system on every call.
 *
 * @example
 * ```ts
 * import { axes, createScene, functionGraph, graphHandle } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const axesNode = scene.add(
 * 	axes.create({ xRange: [-3, 3, 1], yRange: [-2, 2, 1], width: 6, height: 4 }),
 * );
 * const parabola = axesNode.add(functionGraph.create({ function: (x) => x * x }));
 * const top = graphHandle(parabola).pointAt(2); // scene point of (2, 4)
 * ```
 *
 * @param node - A graph node.
 * @returns Its handle.
 * @throws For a node that is not one of the three graphs.
 * @category Coordinate systems & graphs
 */
export function graphHandle(node: SceneNode): FunctionGraphHandle {
	const pointOnCurve = pointOnCurveByDefinition.get(node.definition);
	if (!pointOnCurve) {
		throw new TypeError(`graphHandle: ${node.type} is not a graph.`);
	}
	return {
		pointAt: (input) => pointOnCurve(node, input),
		pointOnBounds: (direction) => node.pointAt(direction),
	};
}

/** The props of a graph node, read raw (`get` would apply descriptor defaults). */
function propsOf<P>(node: SceneNode): P {
	return (node as unknown as { props: P }).props;
}

const samplingProps: PropsDescriptor<CurveSampling> = Object.freeze({
	samples: { default: DEFAULT_SAMPLES, invalidates: Invalidate.UPDATE },
	discontinuities: { invalidates: Invalidate.UPDATE },
	jumpThreshold: {
		default: DEFAULT_JUMP_THRESHOLD,
		invalidates: Invalidate.UPDATE,
	},
	clip: { default: true, invalidates: Invalidate.UPDATE },
	clipPadding: {
		default: DEFAULT_CLIP_PADDING,
		invalidates: Invalidate.UPDATE,
	},
});

/**
 * Builds one graph: a composite drawing one {@link outline}, re-sampled by
 * `geometry` whenever a non-style prop or the coordinate system changes.
 */
function graphComposite<P extends ShapeProps>(
	name: string,
	props: PropsDescriptor<P>,
	geometry: (props: Readonly<P>, coords: CoordinateSystem) => ShapeGeometry,
	pointOnCurve: (
		props: Readonly<P>,
		coords: CoordinateSystem,
		input: number,
	) => Point,
): Definition<P, CompositeNode<P>> {
	const definition = defineComposite<P>({
		name,
		props,
		setup: (ctx) => {
			const curve = outline.create({
				outline: geometry(ctx.props, requireCoords(ctx, name)),
			});
			forwardProps(ctx, curve, SHAPE_KEYS);
			return [curve];
		},
		update: (changed, ctx) => {
			const curve = onlyChild<ShapeNode<OutlineProps>>(ctx);
			forwardHandlers(changed, ctx, curve);
			if (needsRebuild(changed)) {
				curve.set("outline", geometry(ctx.props, requireCoords(ctx, name)));
			}
			return undefined;
		},
	});
	pointOnCurveByDefinition.set(definition, (node, input) =>
		pointOnCurve(propsOf<P>(node), requireCoords(node, name), input),
	);
	return definition;
}

/** Marker dot radius, in scene units. */
const DEFAULT_MARKER_RADIUS = 0.07;
/** Ring width of an open marker, in scene units. */
const DEFAULT_MARKER_STROKE_WIDTH = 0.035;
/** A highlight is this many times as wide as the curve it covers, unless it says. */
const HIGHLIGHT_WIDTH_FACTOR = 1.8;
/** Samples a highlight always gets, however short. */
const MIN_HIGHLIGHT_SAMPLES = 8;
/** Shape props a highlight and the markers follow the graph in. */
const OVERLAY_KEYS = ["opacity", "zIndex", "visible"] as const;

/**
 * A stretch of a function graph drawn over the curve, thicker or in another
 * colour.
 *
 * @category Coordinate systems & graphs
 */
export interface GraphHighlight {
	/** Start of the stretch, in data units. */
	from: number;
	/** End of the stretch, in data units. Clamped to the graph's domain. */
	to: number;
	/** Colour. Defaults to the theme's highlight colour. */
	stroke?: ColorInput;
	/** Width in scene units. Defaults to 1.8 times the curve's. */
	strokeWidth?: number;
}

/**
 * Props for {@link functionGraph}: the shape style props, the {@link CurveSampling} controls, and the function.
 *
 * @category Coordinate systems & graphs
 */
export interface FunctionGraphProps extends ShapeProps, CurveSampling {
	/** `y = f(x)` in data coordinates. May return `NaN`/`±Infinity`; those samples break the curve. */
	function: (x: number) => number;
	/**
	 * The input range `[from, to]` in data coordinates. Defaults to the axes' own
	 * `xRange`. Give it a `track()` (or `derive`) of `[a, t]` to reveal the
	 * curve as `t` moves; `from > to` plots right to left.
	 */
	domain?: Range;
	/**
	 * Inputs where the function has a removable discontinuity. The curve breaks
	 * there exactly (the point itself is never evaluated) and an open dot marks
	 * the value the curve approaches.
	 */
	holes?: number[];
	/** Dots at data points, filled unless the entry says `open`. Dots outside the domain are not drawn. */
	points?: GraphPoint[];
	/** Inputs that get a filled dot on the curve, at `f(x)`. */
	filled?: number[];
	/**
	 * The dot at each end of the domain, at the curve's value (the limit when
	 * the function is not defined there). Absent draws none.
	 */
	ends?: { start?: GraphMarker; end?: GraphMarker };
	/**
	 * Jumps. The curve breaks exactly at each input and the left and right
	 * limits get a dot (`left` defaults to `"open"`, `right` to `"closed"`). In
	 * step mode these are the staircase's joins to mark, and `true` marks every
	 * join where the level changes.
	 */
	jumps?: boolean | GraphJumpInput[];
	/**
	 * Draw a staircase instead of a smooth curve: the function is evaluated
	 * only at the step edges and held in between, so the corners are exact.
	 * `"after"` holds `f(edge)` up to the next edge (a CDF, a floor), `"before"`
	 * holds `f(next edge)` back to the previous one (a ceiling), `"center"`
	 * holds `f(breakpoint)` between the midpoints to the neighbouring
	 * breakpoints. Holes and `discontinuities` do not apply to a staircase.
	 */
	step?: StepSide;
	/** The inputs a staircase steps at. Defaults to every multiple of `stepWidth`. */
	breaks?: number[];
	/**
	 * Spacing of the default breakpoints in step mode, anchored at 0.
	 * @default 1
	 */
	stepWidth?: number;
	/**
	 * Join a staircase's plateaus with vertical risers. `false` leaves them apart,
	 * for a plot that marks the jumps with dots.
	 * @default true
	 */
	risers?: boolean;
	/**
	 * A stretch of the curve drawn over it, thicker or in the highlight colour.
	 * Bind a `Readable` to move or grow it.
	 */
	highlight?: GraphHighlight;
	/**
	 * Radius of the marker dots, in scene units.
	 * @default 0.07
	 */
	markerRadius?: number;
	/**
	 * Ring width of the open marker dots, in scene units.
	 * @default 0.035
	 */
	markerStrokeWidth?: number;
}

/** The domain as `[from, to]`, in the direction it was given. */
function domainOf(
	props: Readonly<FunctionGraphProps>,
	coords: CoordinateSystem,
): [number, number] {
	const [from, to] = props.domain ?? coords.xRange();
	return [from, to];
}

function bandOf(
	props: Readonly<FunctionGraphProps>,
	coords: CoordinateSystem,
): Band | null {
	return props.clip === false
		? null
		: clipBand(coords, props.clipPadding ?? DEFAULT_CLIP_PADDING);
}

function stepOptions(props: Readonly<FunctionGraphProps>, side: StepSide) {
	return {
		side,
		breaks: props.breaks,
		width: props.stepWidth,
		risers: props.risers !== false,
	};
}

function spanOf(from: number, to: number): Span {
	return { low: Math.min(from, to), high: Math.max(from, to) };
}

/** The curve over `[from, to]` (a stretch of the domain), in data coordinates. */
function graphRuns(
	props: Readonly<FunctionGraphProps>,
	coords: CoordinateSystem,
	from: number,
	to: number,
	samples: number,
): Point[][] {
	const f = props.function;
	if (props.step) {
		const plateaus = stepPlateaus(
			f,
			spanOf(from, to),
			stepOptions(props, props.step),
		);
		const runs = clipRuns(
			bandOf(props, coords),
			plateauRuns(plateaus, props.risers !== false),
		);
		return from <= to ? runs : runs.map((run) => run.toReversed()).toReversed();
	}
	const jumps = Array.isArray(props.jumps) ? props.jumps : undefined;
	const breaks = [
		...(props.discontinuities ?? []),
		...breakInputs(props.holes, jumps),
	];
	// On a log or symlog axis the samples are spread evenly along the axis, not
	// along x, so every decade gets its share.
	const scale = isCartesian(coords) ? coords.xScale() : undefined;
	const lower = scale?.toUnit(from);
	const upper = scale?.toUnit(to);
	const warped =
		scale !== undefined &&
		!isLinearScale(scale) &&
		Number.isFinite(lower) &&
		Number.isFinite(upper);
	return sampleRuns(
		coords,
		warped
			? (u) => {
					const x = scale.fromUnit(u);
					return { x, y: f(x) };
				}
			: (x) => ({ x, y: f(x) }),
		warped ? (lower as number) : from,
		warped ? (upper as number) : to,
		{
			samples,
			discontinuities: warped
				? breaks.map((x) => scale.toUnit(x)).filter(Number.isFinite)
				: breaks,
			jumpThreshold: props.jumpThreshold,
			clip: props.clip,
			clipPadding: props.clipPadding,
		},
	);
}

/** Whether `scale` is a straight line from the data range to 0..1 (probed, as a scale is opaque). */
function isLinearScale(scale: Scale): boolean {
	return [0.25, 0.5, 0.75].every(
		(t) =>
			Math.abs(
				scale.toUnit(scale.fromUnit(0) * (1 - t) + scale.fromUnit(1) * t) - t,
			) < 1e-9,
	);
}

/** Every dot of the graph, in data coordinates. */
function graphMarkers(
	props: Readonly<FunctionGraphProps>,
	coords: CoordinateSystem,
): DataMarker[] {
	const f = props.function;
	const [from, to] = domainOf(props, coords);
	const span = spanOf(from, to);
	const markers: DataMarker[] = [];
	if (props.step) {
		const plateaus = stepPlateaus(f, span, stepOptions(props, props.step));
		markers.push(...stepJumpMarkers(plateaus, props.jumps, props.step, span));
		const first = plateaus[0];
		const last = plateaus[plateaus.length - 1];
		const [startPlateau, endPlateau] =
			from <= to ? [first, last] : [last, first];
		const level = (plateau: typeof first | undefined, x: number) =>
			plateau && Number.isFinite(plateau.level)
				? [{ at: { x, y: plateau.level }, open: false }]
				: [];
		const withKind = (kind: GraphMarker | undefined, dots: DataMarker[]) =>
			kind === undefined || kind === "none"
				? []
				: dots.map((dot) => ({ ...dot, open: kind === "open" }));
		markers.push(
			...withKind(props.ends?.start, level(startPlateau, from)),
			...withKind(props.ends?.end, level(endPlateau, to)),
		);
	} else {
		markers.push(
			...holeMarkers(f, props.holes, span),
			...curveJumpMarkers(
				f,
				Array.isArray(props.jumps) ? props.jumps : undefined,
				span,
			),
			...filledMarkers(f, props.filled, span),
			...endMarker(
				f,
				props.ends?.start,
				from,
				from <= to ? "right" : "left",
				span,
			),
			...endMarker(f, props.ends?.end, to, from <= to ? "left" : "right", span),
		);
	}
	markers.push(...pointMarkers(props.points, span));
	const band = bandOf(props, coords);
	return band ? markers.filter((marker) => within(band, marker.at)) : markers;
}

/** The stretch of the domain a highlight covers, or null when it covers none. */
function highlightSpan(
	props: Readonly<FunctionGraphProps>,
	coords: CoordinateSystem,
): Span | null {
	const highlight = props.highlight;
	if (!highlight) return null;
	const domain = spanOf(...domainOf(props, coords));
	const low = Math.max(domain.low, Math.min(highlight.from, highlight.to));
	const high = Math.min(domain.high, Math.max(highlight.from, highlight.to));
	return low < high ? { low, high } : null;
}

/** The curve's outline, in scene units. */
function graphOutline(
	props: Readonly<FunctionGraphProps>,
	coords: CoordinateSystem,
): ShapeGeometry {
	const [from, to] = domainOf(props, coords);
	return curveOutline(
		toScene(
			coords,
			graphRuns(
				props,
				coords,
				from,
				to,
				Math.max(2, Math.round(props.samples ?? DEFAULT_SAMPLES)),
			),
		),
	);
}

/** The highlight's outline, in scene units; empty when it covers no stretch. */
function highlightOutline(
	props: Readonly<FunctionGraphProps>,
	coords: CoordinateSystem,
): ShapeGeometry {
	const stretch = highlightSpan(props, coords);
	if (!stretch) return EMPTY_OUTLINE;
	const [from, to] = domainOf(props, coords);
	const whole = Math.abs(to - from);
	const samples = Math.max(2, Math.round(props.samples ?? DEFAULT_SAMPLES));
	const share = whole === 0 ? 1 : (stretch.high - stretch.low) / whole;
	return curveOutline(
		toScene(
			coords,
			graphRuns(
				props,
				coords,
				stretch.low,
				stretch.high,
				Math.max(MIN_HIGHLIGHT_SAMPLES, Math.ceil(samples * share)),
			),
		),
	);
}

/** The level of the staircase at `x`, or `f(x)` outside its domain. */
function stepValue(
	props: Readonly<FunctionGraphProps>,
	coords: CoordinateSystem,
	side: StepSide,
	x: number,
): number {
	const span = spanOf(...domainOf(props, coords));
	const plateaus = stepPlateaus(props.function, span, stepOptions(props, side));
	const plateau =
		plateaus.find((candidate) => x >= candidate.from && x < candidate.to) ??
		(x === span.high ? plateaus[plateaus.length - 1] : undefined);
	return plateau ? plateau.level : props.function(x);
}

function buildFunctionGraph(
	ctx: CompositeContext<FunctionGraphProps>,
): SceneNode[] {
	const coords = requireCoords(ctx, "FunctionGraph");
	const props = ctx.props;
	const theme = ctx.theme;

	const [curve] = ctx.list("curve", ["curve"], {
		create: () => {
			const node = outline.create({});
			forwardProps(ctx, node, SHAPE_KEYS);
			return node;
		},
	});
	curve.set("outline", graphOutline(props, coords));

	// Bound, so recolouring the curve recolours its marks without re-sampling.
	const strokeOf = rawProp(ctx, "stroke");
	const widthOf = rawProp(ctx, "strokeWidth");
	const base = derive(strokeOf, (paint) =>
		flatColor(paint, theme.palette.foreground, theme),
	);
	const highlight = ctx.list(
		"highlight",
		props.highlight ? ["highlight"] : [],
		{
			create: () => {
				const node = outline.create({});
				forwardProps(ctx, node, OVERLAY_KEYS);
				return node;
			},
		},
	);
	for (const node of highlight) {
		node.set("outline", highlightOutline(props, coords));
		node.update({
			stroke: props.highlight?.stroke ?? roles.highlight,
			strokeWidth:
				props.highlight?.strokeWidth ??
				derive(
					widthOf,
					(width) =>
						(width ?? theme.defaults.strokeWidth) * HIGHLIGHT_WIDTH_FACTOR,
				),
		});
	}

	const style = (node: SceneNode<DotProps>, marker: DataMarker) => {
		node.update({
			center: coords.coordsToPoint(marker.at.x, marker.at.y),
			radius: props.markerRadius ?? DEFAULT_MARKER_RADIUS,
			color: marker.open ? theme.palette.background : base,
			stroke: base,
			strokeWidth: marker.open
				? (props.markerStrokeWidth ?? DEFAULT_MARKER_STROKE_WIDTH)
				: 0,
		});
	};
	const dots = ctx.list("marker", graphMarkers(props, coords), {
		key: (_marker, index) => index,
		create: (marker) => {
			const node = dot.create({});
			forwardProps(ctx, node, OVERLAY_KEYS);
			style(node, marker);
			return node;
		},
		update: style,
	});
	return [curve, ...highlight, ...dots];
}

/**
 * `y = f(x)` over a data-space domain, with open and closed dots, jumps,
 * staircases and highlighted stretches. Must sit inside an `axes`,
 * `numberPlane` or `numberLine`; the domain defaults to its `xRange` and using
 * it elsewhere throws. Style props are the usual shape props.
 *
 * @example
 * ```ts
 * import { axes, createScene, functionGraph } from "@sophistry/core";
 * const scene = createScene({ host: document.body });
 * const plot = scene.add(axes.create({ xRange: [-3, 3, 1], yRange: [-2, 2, 1], width: 6, height: 4 }));
 * plot.add(functionGraph.create({ function: (x) => Math.sin(x) }));
 * ```
 *
 * @see {@link parametricGraph} for curves defined by a parameter.
 * @see {@link areaUnderGraph} and {@link tangent} for annotations that
 * take the same `function`.
 * @category Coordinates and plots
 */
export const functionGraph: Definition<
	FunctionGraphProps,
	CompositeNode<FunctionGraphProps>
> = defineComposite<FunctionGraphProps>({
	name: "FunctionGraph",
	props: {
		...forwardedShapeProps,
		...samplingProps,
		function: { invalidates: Invalidate.UPDATE },
		domain: { invalidates: Invalidate.UPDATE },
		holes: { invalidates: Invalidate.UPDATE },
		points: { invalidates: Invalidate.UPDATE },
		filled: { invalidates: Invalidate.UPDATE },
		ends: { invalidates: Invalidate.UPDATE },
		jumps: { invalidates: Invalidate.UPDATE },
		step: { invalidates: Invalidate.UPDATE },
		breaks: { invalidates: Invalidate.UPDATE },
		stepWidth: { invalidates: Invalidate.UPDATE },
		risers: { invalidates: Invalidate.UPDATE },
		highlight: { invalidates: Invalidate.UPDATE },
		markerRadius: {
			default: DEFAULT_MARKER_RADIUS,
			invalidates: Invalidate.UPDATE,
		},
		markerStrokeWidth: {
			default: DEFAULT_MARKER_STROKE_WIDTH,
			invalidates: Invalidate.UPDATE,
		},
	},
	setup: buildFunctionGraph,
	update: (changed, ctx) => {
		const [curve] = ctx.node.children;
		if (curve) forwardHandlers(changed, ctx, curve);
		return needsRebuild(changed) ? buildFunctionGraph(ctx) : undefined;
	},
});
pointOnCurveByDefinition.set(functionGraph, (node, x) => {
	const props = propsOf<FunctionGraphProps>(node);
	const coords = requireCoords(node, "FunctionGraph");
	const y = props.step
		? stepValue(props, coords, props.step, x)
		: props.function(x);
	return coords.coordsToPoint(x, y);
});

/**
 * Props for {@link parametricGraph}.
 *
 * @category Coordinate systems & graphs
 */
export interface ParametricGraphProps extends ShapeProps, CurveSampling {
	/** `t ↦ (x, y)`, returning a point in data coordinates (not scene units). */
	function: (t: number) => Point;
	/** The parameter's `[start, end]` domain. */
	domain: Range;
}

/**
 * `plot` in data space — Manim's `axes.plot_parametric_curve`. `domain` is
 * required; clipping applies to both axes, so a curve can leave the plotting
 * area sideways. Sampled and split like `functionGraph`.
 *
 * @example
 * ```ts
 * import { axes, createScene, parametricGraph } from "@sophistry/core";
 * const scene = createScene({ host: document.body });
 * const axis = axes.create({ xRange: [-3, 3, 1], yRange: [-2, 2, 1], width: 6, height: 4 });
 * axis.add(parametricGraph.create({
 * 	function: (t) => ({ x: Math.cos(3 * t), y: Math.sin(2 * t) }),
 * 	domain: [0, 2 * Math.PI],
 * }));
 * scene.add(axis);
 * ```
 *
 * @see {@link functionGraph} for `y = f(x)`.
 * @category Coordinates and plots
 */
export const parametricGraph = graphComposite<ParametricGraphProps>(
	"ParametricGraph",
	{
		...forwardedShapeProps,
		...samplingProps,
		function: { invalidates: Invalidate.UPDATE },
		domain: { invalidates: Invalidate.UPDATE },
	},
	(props, coords) =>
		curveOutline(
			toScene(
				coords,
				sampleRuns(
					coords,
					props.function,
					props.domain[0],
					props.domain[1],
					props,
				),
			),
		),
	(props, coords, t) => {
		const point = props.function(t);
		return coords.coordsToPoint(point.x, point.y);
	},
);

/** One sample a degree over a full turn: a rose's petals stay round. */
const DEFAULT_POLAR_SAMPLES = 360;

/** One full turn. */
const DEFAULT_POLAR_DOMAIN: Range = [0, 2 * Math.PI];

/** The system as a polar one (a `polarPlane`'s), when it places polar coordinates. */
function polarOf(coords: CoordinateSystem): PolarCoordinateSystem | undefined {
	return "polarToPoint" in coords
		? (coords as PolarCoordinateSystem)
		: undefined;
}

/**
 * Props for {@link polarGraph}.
 *
 * @category Coordinate systems & graphs
 */
export interface PolarGraphProps extends ShapeProps, CurveSampling {
	/**
	 * Evaluations across the whole domain (sampling is by input, not by screen distance).
	 * @default 360
	 */
	samples?: number;
	/** `r = f(θ)`, with `θ` in **radians**. A negative `r` plots on the opposite side of the pole, as in Manim. */
	function: (theta: number) => number;
	/**
	 * The angle's `[start, end]` domain, in radians.
	 * @default [0, 2 * Math.PI]
	 */
	domain?: Range;
}

/** `(r cos θ, r sin θ)` for `r = f(θ)`: the curve in the axes' data space. */
function polarPoint(props: Readonly<PolarGraphProps>, theta: number): Point {
	const radius = props.function(theta);
	return { x: radius * Math.cos(theta), y: radius * Math.sin(theta) };
}

/**
 * `r = f(θ)` — Manim's `PolarPlane.plot_polar_graph`. Inside a `polarPlane`
 * the curve lands where `polarToPoint` puts `(r, θ)`; inside an `axes` or
 * `numberPlane` it is `(r cos θ, r sin θ)`. Sampled, split and clipped like
 * `parametricGraph`; `samples` defaults to 360.
 *
 * @example
 * ```ts
 * import { createScene, polarGraph, polarPlane } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const plane = scene.add(polarPlane.create({ size: 6, maxRadius: 1 }));
 * plane.add(polarGraph.create({ function: (theta) => Math.cos(3 * theta) }));
 * ```
 *
 * @see {@link polarPlane} for the grid it is usually drawn on.
 * @category Coordinates and plots
 */
export const polarGraph = graphComposite<PolarGraphProps>(
	"PolarGraph",
	{
		...forwardedShapeProps,
		...samplingProps,
		samples: { default: DEFAULT_POLAR_SAMPLES, invalidates: Invalidate.UPDATE },
		function: { invalidates: Invalidate.UPDATE },
		domain: {
			default: DEFAULT_POLAR_DOMAIN,
			invalidates: Invalidate.UPDATE,
		},
	},
	(props, coords) =>
		curveOutline(
			toScene(
				coords,
				sampleRuns(
					coords,
					(theta) => polarPoint(props, theta),
					(props.domain ?? DEFAULT_POLAR_DOMAIN)[0],
					(props.domain ?? DEFAULT_POLAR_DOMAIN)[1],
					{
						samples: props.samples ?? DEFAULT_POLAR_SAMPLES,
						discontinuities: props.discontinuities,
						jumpThreshold: props.jumpThreshold,
						clip: props.clip,
						clipPadding: props.clipPadding,
					},
				),
			),
		),
	(props, coords, theta) => {
		const polar = polarOf(coords);
		if (polar) return polar.polarToPoint(props.function(theta), theta);
		const point = polarPoint(props, theta);
		return coords.coordsToPoint(point.x, point.y);
	},
);
