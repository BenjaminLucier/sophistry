/**
 * Straight lines. A line's outline is its two endpoints in scene units
 * (no offset).
 */

import type { Point } from "../geometry/index.js";
import { polylineToCurvePath } from "../geometry/index.js";
import { Invalidate } from "../scene/context.js";
import { mapPoint, routeBetween } from "../scene/positions.js";
import type { ShapeArea } from "../scene/shape.js";
import {
	defineShape,
	type ShapeGeometry,
	type ShapeInstanceable,
	type ShapeProps,
	shapeProps,
} from "../scene/shape.js";
import type { PositionMap, PropsDescriptor } from "../scene/types.js";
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
export function endpointsAt<P extends { from?: Point; to?: Point }>(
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
export const endpointProps = {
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

/** @category Shapes */
export interface DashedLineProps extends SegmentProps {
	/**
	 * How each dash ends. Flat by default, so the dashes keep their length.
	 * @default "butt"
	 */
	lineCap?: CanvasLineCap;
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
