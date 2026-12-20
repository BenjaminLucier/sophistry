/**
 * Lines and arrows. A line's outline is its two endpoints in scene units
 * (no offset), so every arrow is one shape: the shaft and its
 * tips are subpaths of one outline, and a reveal draws the shaft first.
 */

import type {
	CurvePath,
	Point,
	Polyline,
	TipGeometry,
	TipShape,
} from "../geometry/index.js";
import {
	arcBetweenPointsCurvePath,
	arrowHeadAt,
	curvePath,
	measureCurve,
	polylineToCurvePath,
	sliceCurveBetween,
	tangentAtT,
	tipIsClosed,
	tipPolylines,
} from "../geometry/index.js";
import { Invalidate } from "../scene/context.js";
import { mapPoint, mapPoints, routeBetween } from "../scene/positions.js";
import type { ShapeArea } from "../scene/shape.js";
import {
	defineShape,
	type ShapeGeometry,
	type ShapeInstanceable,
	type ShapeProps,
	shapeProps,
} from "../scene/shape.js";
import type { PositionMap, PropsDescriptor } from "../scene/types.js";
import type { PaintSpec } from "../spec/gradient.js";
import type { ColorSpec } from "../themes/roles.js";
import type { Theme } from "../themes/types.js";
import type {
	LineDefinitionProps,
	LineEquation,
	LineThrough,
} from "./line-extent.js";
import {
	definesLine,
	lineExtent,
	mapLine,
	pointAlong,
	resolveLine,
} from "./line-extent.js";

/**
 * The two ends of a straight segment: what arrows and dashed lines take.
 *
 * @category Shapes
 */
export interface SegmentProps extends ShapeProps {
	/** Start point (data units inside an `axes`). */
	from: Point;
	/** End point (data units inside an `axes`). */
	to: Point;
}

/**
 * A straight line: a segment between `from` and `to`, or a line through a
 * point that runs to the edge of the area it is clipped to.
 *
 * @category Shapes
 */
export interface LineProps extends ShapeProps {
	/** Start point (data units inside an `axes`). */
	from?: Point;
	/** End point (data units inside an `axes`). */
	to?: Point;
	/**
	 * Makes the line run on in both directions to the edge of its clip area
	 * (an `axes`' plotting area, a `group` with `clip`, else the visible
	 * stage), instead of between `from` and `to`: one point, with
	 * `direction`, or two points it passes through. Either may be a `Readable`
	 * (a draggable handle's track). Data units inside an `axes`. The shape's
	 * own `x`, `y`, `rotation` and `scale` are not part of the area it runs to.
	 * On a non-linear axis the line is the straight scene line through the
	 * mapped points.
	 */
	through?: LineThrough;
	/**
	 * Where a line through one point heads, as a vector (data units inside an
	 * `axes`, so `{ x: 1, y: 2 }` has slope 2).
	 * @default `{ x: 1, y: 0 }`
	 */
	direction?: Point;
	/**
	 * The line `y = slope * x + intercept` (data units), clipped like
	 * `through`. A vertical line is an `equation`.
	 */
	slope?: number;
	/**
	 * Where the line `y = slope * x + intercept` crosses `x = 0`.
	 * @default 0
	 */
	intercept?: number;
	/** The line `a x + b y = c` (data units), clipped like `through`. */
	equation?: LineEquation;
}

/** `props` with the line it names mapped into scene units, as a point and a direction. */
function lineAt<P extends LineDefinitionProps>(
	props: Readonly<P>,
	map: PositionMap,
): Readonly<P> {
	const named = resolveLine(props);
	const mapped = named ? mapLine(named, map) : null;
	return {
		...props,
		through: mapped?.through,
		direction: mapped?.direction,
		slope: undefined,
		intercept: undefined,
		equation: undefined,
	};
}

/** `props` with the ends of the line it names, where it meets `areas`. */
function reachTo<P extends LineProps>(
	props: Readonly<P>,
	areas: readonly ShapeArea[],
): Readonly<P> {
	if (!definesLine(props)) return props;
	const named = resolveLine(props);
	const reach = named && areas.length > 0 ? lineExtent(named, areas) : null;
	if (!(named && reach)) {
		const nowhere = named?.through ?? { x: 0, y: 0 };
		return { ...props, from: nowhere, to: nowhere };
	}
	return {
		...props,
		from: pointAlong(named, reach[0]),
		to: pointAlong(named, reach[1]),
	};
}

/** The `positions` hook of a shape whose position props are its two ends. */
function endpointsAt<P extends { from?: Point; to?: Point }>(
	props: Readonly<P>,
	map: PositionMap,
): Readonly<P> {
	return {
		...props,
		from: mapPoint(map, props.from),
		to: mapPoint(map, props.to),
	};
}

/**
 * Maps a line's position props (its ends, or the point and direction it is
 * named by) from the data space of `map` into scene units, for a composite
 * that draws a `line` and takes the same props.
 *
 * @internal
 */
export function mapLineProps<
	P extends LineDefinitionProps & { from?: Point; to?: Point },
>(props: Readonly<P>, map: PositionMap): Readonly<P> {
	return definesLine(props) ? lineAt(props, map) : endpointsAt(props, map);
}

/**
 * The curved route a straight data line takes on non-linear axes, by the
 * mapped props it belongs to (see `routeBetween`).
 */
const routes = new WeakMap<object, Point[]>();

/** Descriptor entries for a segment's two endpoints: outline inputs, per item. */
const endpointProps = {
	from: { invalidates: Invalidate.GEOMETRY, instanceable: true },
	to: { invalidates: Invalidate.GEOMETRY, instanceable: true },
} as const;

/** Descriptor entries for the props that name a line by a point and a direction. */
const lineDefinitionProps = {
	through: { invalidates: Invalidate.GEOMETRY, elements: true },
	direction: { invalidates: Invalidate.GEOMETRY },
	slope: { invalidates: Invalidate.GEOMETRY },
	intercept: { invalidates: Invalidate.GEOMETRY },
	equation: { invalidates: Invalidate.GEOMETRY },
} as const;

/** The straight outline from `from` to `to`, or nothing for a zero-length segment. */
function segmentGeometry(
	from: Point | undefined,
	to: Point | undefined,
): ShapeGeometry {
	// From a point to itself, nothing to draw: a zero-length stroke's round
	// caps would paint a dot (a drop line before it has length).
	return !from || !to || (from.x === to.x && from.y === to.y)
		? { polylines: [], closed: false }
		: {
				closed: false,
				curvePaths: [polylineToCurvePath([from, to], false)],
			};
}

/**
 * A straight segment from `from` to `to`, in scene units.
 *
 * It is an open shape, so `fill` has no effect. For arrowheads use
 * {@link arrow}; for a dashed look use {@link dashedLine} (or the `dash` prop
 * for a pattern you control).
 *
 * @example
 * ```ts
 * import { createScene, line } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const node = scene.root.add(line.create({ from: { x: -1, y: 0 }, to: { x: 1, y: 1 } }));
 * node.set("to", { x: 2, y: 0 });
 * ```
 *
 * @category Shapes
 */
export const line = defineShape<LineProps, ShapeInstanceable | "from" | "to">({
	name: "Line",
	props: { ...shapeProps, ...endpointProps, ...lineDefinitionProps },
	geometry: (props) => {
		const route = routes.get(props);
		return route
			? { closed: false, curvePaths: [polylineToCurvePath(route, false)] }
			: segmentGeometry(props.from, props.to);
	},
	positions: (props, map) => {
		if (definesLine(props)) return lineAt(props, map);
		const mapped = endpointsAt(props, map);
		if (!map.straight && props.from && props.to)
			routes.set(mapped, routeBetween(map, props.from, props.to));
		return mapped;
	},
	extent: reachTo,
});

/**
 * Props shared by everything that can grow a tip.
 *
 * @category Shapes
 */
export interface TippedProps {
	/** Tip outline. `"vee"` (the default) is the original two-stroke head. */
	tipShape?: TipShape;
	/**
	 * Which end carries the tip: `"end"` (at `to`, the default), `"start"` (at
	 * `from`), or `"both"`.
	 */
	tipAt?: "end" | "start" | "both";
	/**
	 * Tip extent.
	 * @default 0.28
	 */
	tipLength?: number;
	/** Colour for a closed tip. Defaults to the stroke, so it reads solid. */
	tipFill?: ColorSpec;
}

/** The tip extent every arrow uses when `tipLength` is unset. */
export const DEFAULT_TIP_LENGTH = 0.28;

/**
 * One tip, aimed in `direction` (radians) at `tip`.
 *
 * `"vee"` goes through `arrowHeadAt` rather than the tip vocabulary so it
 * keeps honouring `tipAngle`, which the shape-agnostic tips don't
 * take. Both branches only ever needed a bearing, never an actual tail
 * point: `arrowHeadAt`/`tipPolylines` are why this takes `direction` rather
 * than a `tail: Point` a caller would have to invent (a curved arrow has no
 * real tail point to offer; it has a tangent).
 *
 * @param shape - The tip outline.
 * @param tip - Where the tip's point sits, in scene units.
 * @param direction - The bearing it aims along, in radians.
 * @param length - The tip's extent.
 * @param spread - Half-angle of a `"vee"` tip, in radians; ignored otherwise.
 * @returns The tip's polylines and curve paths, and whether it is closed.
 *
 * @category Shapes
 */
export function tipGeometryAt(
	shape: TipShape,
	tip: Point,
	direction: number,
	length: number,
	spread?: number,
): TipGeometry {
	if (shape === "vee") {
		// Two strokes out of the point, so a reveal grows both barbs from it at once once the
		// shaft is drawn. With round joins and caps they paint as the one vee did.
		const [left, point, right] = arrowHeadAt(
			tip,
			direction,
			length,
			spread,
		) as [Point, Point, Point];
		const barbs: Polyline[] = [
			[point, left],
			[{ ...point }, right],
		];
		return {
			polylines: barbs,
			closed: false,
			curvePaths: barbs.map((barb) => polylineToCurvePath(barb, false)),
		};
	}
	return tipPolylines(shape, tip, direction, length);
}

/**
 * Bearing from `tail` to `tip`, in radians: what a straight shaft's tip aims along.
 *
 * @category Shapes
 */
export function bearingTo(tail: Point, tip: Point): number {
	return Math.atan2(tip.y - tail.y, tip.x - tail.x);
}

/**
 * The paint a closed tip is filled with: `tipFill`, then `fill`, then the
 * stroke, then the theme foreground, so a triangle reads as solid without
 * every scene having to say so. Open tips keep `fill` as given: `fill` on an
 * unclosed shape is ignored by the renderer anyway.
 *
 * @param props - The tipped shape's paints.
 * @param closed - Whether the tip outline is closed.
 * @param theme - The active theme.
 * @returns The fill to bake.
 *
 * @category Shapes
 */
export function tipFillOf(
	props: Readonly<ShapeProps & TippedProps>,
	closed: boolean,
	theme: Theme,
): PaintSpec | undefined {
	if (!closed) return props.fill;
	return (
		props.tipFill ?? props.fill ?? props.stroke ?? theme.palette.foreground
	);
}

/** `props` with a closed tip's fill filled in (see {@link tipFillOf}). */
function withTipFill(
	props: Readonly<ShapeProps & TippedProps>,
	theme: Theme,
): Readonly<ShapeProps> {
	if (!tipIsClosed(props.tipShape ?? "vee")) return props;
	return { ...props, fill: tipFillOf(props, true, theme) };
}

/** @category Shapes */
export interface ArrowProps extends SegmentProps, TippedProps {
	/** Half-angle of a `"vee"` tip, in radians. Only used when `tipShape` is `"vee"`; otherwise the library default applies. */
	tipAngle?: number;
	/**
	 * How far the shaft turns between its ends, in radians: 0 is straight, and
	 * the shaft is a circular arc, so `Math.PI / 2` is a quarter-turn. Positive
	 * bows to the left of the direction of travel (as seen on a y-up stage),
	 * negative to the right. Two arrows between the same pair of points, one
	 * each way, bow to opposite sides with the same `bend`, so they do not
	 * overlap. The tip follows the arc's tangent. Ignored when `via` is set.
	 * @default 0
	 */
	bend?: number;
	/**
	 * Points the shaft passes through between `from` and `to`, joined by a
	 * smooth curve (a centripetal Catmull-Rom spline). Routes an edge around
	 * what lies between its ends. Overrides `bend`.
	 */
	via?: readonly Point[];
	/**
	 * Gap, in scene units, left clear at the ends of the arrow: one number for
	 * both, or `[start, end]`. The shaft and its tips are shortened to fit, so
	 * an arrow between two dots stops short of each instead of running into
	 * it. A gap longer than the arrow draws nothing.
	 * @default 0
	 */
	buff?: number | readonly [start: number, end: number];
	/**
	 * Largest share of the (buffed) shaft one tip may take, so a short arrow
	 * keeps a proportional head instead of being all tip: the tip is
	 * `min(tipLength, maxTipFraction * shaft length)`. With a tip at both ends
	 * it is capped at one half so the two never overlap.
	 * @default 1/3
	 */
	maxTipFraction?: number;
}

/** Where a tip sits on a shaft's end, and the outward bearing it aims along. */
interface ShaftEnd {
	point: Point;
	direction: number;
}

/** A shaft: its path, and its two ends as tips see them. */
interface Shaft {
	path: CurvePath;
	/** Arc length of the shaft, in scene units. */
	length: number;
	end(atStart: boolean): ShaftEnd;
}

/** A straight shaft from `from` to `to`. */
function straightShaft(from: Point, to: Point): Shaft {
	return {
		path: polylineToCurvePath([from, to], false),
		length: Math.hypot(to.x - from.x, to.y - from.y),
		end: (atStart) =>
			atStart
				? { point: from, direction: bearingTo(to, from) }
				: { point: to, direction: bearingTo(from, to) },
	};
}

/**
 * Point and outward-facing bearing at one end of `curve`, from its exact
 * tangent (`tangentAtT`).
 *
 * `atStart` faces *backwards*, away from the curve's own direction of
 * travel: a tip at the tail of a shaft points off the far end, the same
 * convention `tipGeometryAt`'s straight-line callers use via `bearingTo`.
 *
 * @param curve - The shaft.
 * @param atStart - Which end.
 * @returns The end point and the bearing a tip there aims along.
 *
 * @category Shapes
 */
export function curveEndBearing(
	curve: CurvePath,
	atStart: boolean,
): { point: Point; direction: number } {
	const tangent = tangentAtT(measureCurve(curve), atStart ? 0 : 1);
	const direction = atStart
		? Math.atan2(-tangent.y, -tangent.x)
		: Math.atan2(tangent.y, tangent.x);
	const point = atStart
		? curve.start
		: (curve.segments[curve.segments.length - 1]?.to ?? curve.start);
	return { point, direction };
}

/** An `arcBetweenPoints` shaft, tips aligned to its tangent. */
function arcShaft(from: Point, to: Point, angle: number): Shaft {
	const path = arcBetweenPointsCurvePath(from, to, angle);
	const length =
		Math.hypot(to.x - from.x, to.y - from.y) === 0
			? 0
			: measureCurve(path).total;
	return { path, length, end: (atStart) => curveEndBearing(path, atStart) };
}

/** A smooth shaft through `points`, tips aligned to its tangent. */
function splineShaft(points: readonly Point[]): Shaft {
	const path = curvePath(points, "catmull-rom");
	const length = measureCurve(path).total;
	return { path, length, end: (atStart) => curveEndBearing(path, atStart) };
}

/** The shaft of `arrow` and `doubleArrow`: through `via`, bent, or straight. */
function shaftOf(props: Readonly<ArrowProps>): Shaft {
	if (props.via && props.via.length > 0) {
		return splineShaft([props.from, ...props.via, props.to]);
	}
	// Positive `bend` bows left of travel; an arc's own positive turn bows right.
	return props.bend
		? arcShaft(props.from, props.to, -props.bend)
		: straightShaft(props.from, props.to);
}

/** The share of the shaft a tip may take unless `maxTipFraction` says otherwise. */
const DEFAULT_MAX_TIP_FRACTION = 1 / 3;

/** `buff` as the gap at the start and at the end, never negative. */
function buffs(buff: ArrowProps["buff"]): [number, number] {
	const [start, end] =
		typeof buff === "number" ? [buff, buff] : (buff ?? [0, 0]);
	return [Math.max(0, start), Math.max(0, end)];
}

/** `shaft` with `start` and `end` scene units trimmed off its two ends. */
function trimmedShaft(shaft: Shaft, start: number, end: number): Shaft {
	if (start === 0 && end === 0) return shaft;
	const length = shaft.length - start - end;
	if (!(length > 0) || !(shaft.length > 0)) {
		return { path: shaft.path, length: 0, end: shaft.end };
	}
	const path = sliceCurveBetween(
		measureCurve(shaft.path),
		start / shaft.length,
		1 - end / shaft.length,
	);
	return { path, length, end: (atStart) => curveEndBearing(path, atStart) };
}

/**
 * The one arrow outline: `shaft` with a tip on `ends` (`"both"` adds the end
 * tip, then the start's). The shaft draws first and never fills
 * (`fillFrom: 1`), and a closed tip gets a fill (see `tipFillOf`). Every
 * arrow definition is a preset of this.
 */
function tippedShaft(
	props: Readonly<
		ShapeProps &
			TippedProps & {
				tipAngle?: number;
				buff?: ArrowProps["buff"];
				maxTipFraction?: number;
			}
	>,
	whole: Shaft,
	ends: "start" | "end" | "both",
): ShapeGeometry {
	const [gapStart, gapEnd] = buffs(props.buff);
	const shaft = trimmedShaft(whole, gapStart, gapEnd);
	const shape = props.tipShape ?? "vee";
	// A shaft with no length has no direction: it draws nothing, not a stray head.
	if (!(shaft.length > 0)) return { closed: false, curvePaths: [] };
	const share = Math.min(
		props.maxTipFraction ?? DEFAULT_MAX_TIP_FRACTION,
		ends === "both" ? 0.5 : 1,
	);
	const length = Math.min(
		props.tipLength ?? DEFAULT_TIP_LENGTH,
		shaft.length * share,
	);
	const tip = (atStart: boolean) => {
		const { point, direction } = shaft.end(atStart);
		return tipGeometryAt(shape, point, direction, length, props.tipAngle);
	};
	const heads =
		ends === "both" ? [tip(false), tip(true)] : [tip(ends === "start")];
	return {
		closed: (heads[0] as TipGeometry).closed,
		curvePaths: [shaft.path, ...heads.flatMap((head) => head.curvePaths)],
		// The shaft is structure, not area: see `ShapeGeometry.fillFrom`.
		fillFrom: 1,
	};
}

/** Descriptor entries for the tip props (`TippedProps` plus `tipAngle`). */
const tipProps = {
	// Closedness decides the default fill too, so it restyles as well.
	tipShape: {
		default: "vee",
		invalidates: Invalidate.GEOMETRY | Invalidate.STYLE,
	},
	tipAt: { default: "end", invalidates: Invalidate.GEOMETRY },
	tipLength: {
		default: DEFAULT_TIP_LENGTH,
		invalidates: Invalidate.GEOMETRY,
		instanceable: true,
	},
	tipFill: { invalidates: Invalidate.STYLE, instanceable: true },
	tipAngle: { invalidates: Invalidate.GEOMETRY, instanceable: true },
	buff: { default: 0, invalidates: Invalidate.GEOMETRY },
	maxTipFraction: {
		default: DEFAULT_MAX_TIP_FRACTION,
		invalidates: Invalidate.GEOMETRY,
	},
} as const;

/** Descriptor entries for the shaft's route: `bend` and `via`. */
const routeProps = {
	bend: { default: 0, invalidates: Invalidate.GEOMETRY, instanceable: true },
	via: { invalidates: Invalidate.GEOMETRY },
} as const;

/** The `positions` hook of an arrow: both ends and every waypoint are positions. */
function arrowPositions<P extends ArrowProps>(
	props: Readonly<P>,
	map: PositionMap,
): Readonly<P> {
	const mapped = endpointsAt(props, map);
	return props.via ? { ...mapped, via: mapPoints(map, props.via) } : mapped;
}

/** The props an arrow lets `instances()` drive per item. */
type ArrowInstanceable =
	| ShapeInstanceable
	| "from"
	| "to"
	| "tipLength"
	| "tipFill"
	| "tipAngle"
	| "bend";

/**
 * A line from `from` to `to` with a tip at the `to` end (see `tipAt`).
 *
 * Shaft and head are separate subpaths in one node, so a `draw()` reveal
 * draws the shaft first and the head last, as you'd draw it. Choose the head
 * outline with `tipShape`; closed tips are filled with `tipFill`, falling
 * back to `fill`, then the stroke colour.
 *
 * @example
 * ```ts
 * import { arrow, createScene } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.root.add(
 * 	arrow.create({ from: { x: 0, y: 0 }, to: { x: 2, y: 1 }, tipShape: "triangle" }),
 * );
 * scene.root.add(arrow.create({ from: { x: 0, y: -1 }, to: { x: 2, y: -1 }, bend: 0.5 }));
 * ```
 *
 * Give it a `bend` to curve the shaft, so two arrows between the same pair of
 * points (one each way) do not overlap; `via` routes it through waypoints.
 *
 * @see {@link vector}
 * @see {@link doubleArrow}
 * @see {@link arrowLoop}
 *
 * @category Shapes
 */
export const arrow = defineShape<ArrowProps, ArrowInstanceable>({
	name: "Arrow",
	positions: arrowPositions,
	props: { ...shapeProps, ...endpointProps, ...tipProps, ...routeProps },
	geometry: (props) => tippedShaft(props, shaftOf(props), props.tipAt ?? "end"),
	styleProps: withTipFill,
});

/** @category Shapes */
export type DoubleArrowProps = Omit<ArrowProps, "tipAt">;

const { tipAt: _tipAt, ...tipPropsWithoutTipAt } = tipProps;

/**
 * An arrow pointing both ways: an {@link arrow} preset with `tipAt: "both"`.
 * The shaft still draws before either tip.
 *
 * @example
 * ```ts
 * import { createScene, doubleArrow } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.root.add(doubleArrow.create({ from: { x: -1, y: 0 }, to: { x: 1, y: 0 } }));
 * ```
 *
 * @see {@link arrow}
 *
 * @category Shapes
 */
export const doubleArrow = defineShape<DoubleArrowProps, ArrowInstanceable>({
	name: "DoubleArrow",
	positions: arrowPositions,
	props: {
		...shapeProps,
		...endpointProps,
		...tipPropsWithoutTipAt,
		...routeProps,
	},
	geometry: (props) => tippedShaft(props, shaftOf(props), "both"),
	styleProps: withTipFill,
});

/** @category Shapes */
export interface VectorProps extends Omit<ArrowProps, "from" | "bend" | "via"> {
	/** Tail of the vector. Defaults to the origin, which is the whole point. */
	from?: Point;
}

/**
 * An arrow from the origin to `to`: Manim's `Vector`.
 *
 * @example
 * ```ts
 * import { createScene, vector } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.root.add(vector.create({ to: { x: 1, y: 2 } }));
 * ```
 *
 * @category Shapes
 */
export const vector = defineShape<
	VectorProps,
	Exclude<ArrowInstanceable, "bend">
>({
	name: "Vector",
	// The tail defaults to the data origin.
	positions: (props, map) =>
		endpointsAt({ ...props, from: props.from ?? { x: 0, y: 0 } }, map),
	props: {
		...shapeProps,
		...endpointProps,
		from: {
			default: { x: 0, y: 0 },
			invalidates: Invalidate.GEOMETRY,
			instanceable: true,
		},
		...tipProps,
	},
	geometry: (props) =>
		tippedShaft(
			props as ArrowProps,
			straightShaft(props.from ?? { x: 0, y: 0 }, props.to),
			props.tipAt ?? "end",
		),
	styleProps: withTipFill,
});

/** @category Shapes */
export interface ArrowLoopProps extends ShapeProps, TippedProps {
	/** Centre of the node the loop leaves and returns to. */
	center: Point;
	/**
	 * Radius of a round node. Give `width` and `height` instead for a box.
	 * @default 0.25
	 */
	radius?: number;
	/** Width of a box node; with `height`, replaces `radius`. */
	width?: number;
	/** Height of a box node; with `width`, replaces `radius`. */
	height?: number;
	/**
	 * Where the loop sits around the node: a bearing in radians, 0 along +x, so
	 * `Math.PI / 2` is above (on a y-up stage).
	 * @default Math.PI / 2
	 */
	direction?: number;
	/**
	 * Radius of the loop's own circle, in scene units.
	 * @default 0.3
	 */
	loopRadius?: number;
	/**
	 * Half the angle, seen from the centre, between where the loop leaves the
	 * node and where it returns.
	 * @default 0.45
	 */
	spread?: number;
	/** Half-angle of a `"vee"` tip, in radians. */
	tipAngle?: number;
}

const DEFAULT_LOOP_RADIUS = 0.3;
const DEFAULT_LOOP_SPREAD = 0.45;
const DEFAULT_LOOP_NODE_RADIUS = 0.25;

/** The point of a round or box node's outline at `bearing` from its centre. */
function outlineAt(props: Readonly<ArrowLoopProps>, bearing: number): Point {
	const { center } = props;
	const cos = Math.cos(bearing);
	const sin = Math.sin(bearing);
	let reach = props.radius ?? DEFAULT_LOOP_NODE_RADIUS;
	if (props.width !== undefined && props.height !== undefined) {
		reach = Math.min(
			Math.abs(cos) < 1e-9
				? Number.POSITIVE_INFINITY
				: props.width / 2 / Math.abs(cos),
			Math.abs(sin) < 1e-9
				? Number.POSITIVE_INFINITY
				: props.height / 2 / Math.abs(sin),
		);
	}
	return { x: center.x + cos * reach, y: center.y + sin * reach };
}

/**
 * The loop's shaft: the major arc of a circle of `loopRadius` through the two
 * points where it meets the node, bulging away from it.
 */
function loopShaft(props: Readonly<ArrowLoopProps>): Shaft {
	const direction = props.direction ?? Math.PI / 2;
	const spread = props.spread ?? DEFAULT_LOOP_SPREAD;
	const from = outlineAt(props, direction - spread);
	const to = outlineAt(props, direction + spread);
	const chord = Math.hypot(to.x - from.x, to.y - from.y);
	const loopRadius = Math.max(
		props.loopRadius ?? DEFAULT_LOOP_RADIUS,
		chord / 2,
	);
	const turn =
		2 * Math.PI - 2 * Math.asin(Math.min(1, chord / (2 * loopRadius)));
	return arcShaft(from, to, turn);
}

/**
 * A self-loop: an arrow that leaves a node, circles outside it and comes back
 * in with a tip, for a state that transitions to itself.
 *
 * Give the node's `center` and `radius` (or `width` and `height` for a box),
 * the `direction` the loop sits in and its `loopRadius`. Two loops on one node
 * take different directions.
 *
 * @example
 * ```ts
 * import { arrowLoop, createScene } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.root.add(arrowLoop.create({ center: { x: 0, y: 0 }, radius: 0.3 }));
 * ```
 *
 * @see {@link arrow}
 *
 * @category Shapes
 */
export const arrowLoop = defineShape<
	ArrowLoopProps,
	ShapeInstanceable | "tipLength" | "tipFill" | "tipAngle"
>({
	name: "ArrowLoop",
	positions: (props, map) => ({
		...props,
		center: map.toScene(props.center),
	}),
	props: {
		...shapeProps,
		...tipProps,
		center: { invalidates: Invalidate.GEOMETRY },
		radius: {
			default: DEFAULT_LOOP_NODE_RADIUS,
			invalidates: Invalidate.GEOMETRY,
		},
		width: { invalidates: Invalidate.GEOMETRY },
		height: { invalidates: Invalidate.GEOMETRY },
		direction: { default: Math.PI / 2, invalidates: Invalidate.GEOMETRY },
		loopRadius: {
			default: DEFAULT_LOOP_RADIUS,
			invalidates: Invalidate.GEOMETRY,
		},
		spread: { default: DEFAULT_LOOP_SPREAD, invalidates: Invalidate.GEOMETRY },
	},
	geometry: (props) => tippedShaft(props, loopShaft(props), "end"),
	styleProps: withTipFill,
});

/** @category Shapes */
export interface DashedLineProps extends SegmentProps {
	/** Fraction of the line covered by ink, as in Manim. Clamped to 0.01..0.99; defaults to 0.5. */
	dashRatio?: number;
	/** Dash count. Derived from `dashLength` and the line's own length if absent. */
	dashCount?: number;
	/**
	 * Target dash length, used only to choose `dashCount`.
	 * @default 0.16
	 */
	dashLength?: number;
}

/**
 * The dash pattern of a {@link dashedLine}: a whole number of dashes fitted
 * to the line, starting and ending on ink.
 *
 * @param props - The line's endpoints and dash props.
 * @returns `[ink, gap]` in scene units.
 *
 * @category Shapes
 */
export function dashedLinePattern(props: Readonly<DashedLineProps>): number[] {
	const length = Math.hypot(
		props.to.x - props.from.x,
		props.to.y - props.from.y,
	);
	const ratio = Math.min(0.99, Math.max(0.01, props.dashRatio ?? 0.5));
	const count = Math.max(
		1,
		Math.round(
			props.dashCount ?? length / ((props.dashLength ?? 0.16) / ratio),
		),
	);
	const ink = (length * ratio) / count;
	// The gaps sit *between* dashes, so there is one fewer of them: that is
	// what makes the line end on ink rather than trailing off mid-gap.
	const gap = count > 1 ? (length * (1 - ratio)) / (count - 1) : 0;
	return [ink, gap];
}

const dashedLineProps: PropsDescriptor<
	DashedLineProps,
	ShapeInstanceable | "from" | "to" | "dashRatio" | "dashCount" | "dashLength"
> = {
	...shapeProps,
	// The endpoints set the line's length, which the dash pattern is fitted to.
	from: {
		invalidates: Invalidate.GEOMETRY | Invalidate.STYLE,
		instanceable: true,
	},
	to: {
		invalidates: Invalidate.GEOMETRY | Invalidate.STYLE,
		instanceable: true,
	},
	lineCap: { default: "butt", invalidates: Invalidate.STYLE },
	dashRatio: {
		default: 0.5,
		invalidates: Invalidate.STYLE,
		instanceable: true,
	},
	dashCount: { invalidates: Invalidate.STYLE, instanceable: true },
	dashLength: {
		default: 0.16,
		invalidates: Invalidate.STYLE,
		instanceable: true,
	},
};

/**
 * Manim's `DashedLine`: a whole number of dashes fitted to the line, starting
 * and ending on ink.
 *
 * The generic `dash` style prop stays what it is: a raw canvas dash array you
 * control (here it is replaced by the fitted pattern). This one derives the
 * array from the line's own length, which is the bit you can't express with
 * a fixed pattern. `lineCap` defaults to `"butt"` here so dashes keep their
 * exact length.
 *
 * @example
 * ```ts
 * import { createScene, dashedLine } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.root.add(dashedLine.create({ from: { x: -2, y: 0 }, to: { x: 2, y: 0 }, dashCount: 8 }));
 * ```
 *
 * @category Shapes
 */
export const dashedLine = defineShape<
	DashedLineProps,
	ShapeInstanceable | "from" | "to" | "dashRatio" | "dashCount" | "dashLength"
>({
	name: "DashedLine",
	positions: endpointsAt,
	props: dashedLineProps,
	geometry: (props) => segmentGeometry(props.from, props.to),
	styleProps: (props) => ({
		...props,
		dash: dashedLinePattern(props),
		lineCap: props.lineCap ?? "butt",
	}),
});
