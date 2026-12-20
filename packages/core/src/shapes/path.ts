/**
 * The general-purpose shapes: `path` (SVG path data, or polylines/curves you
 * own and animate) and `plot` (a sampled parametric function).
 */

import type { CurvePath, Polyline } from "../geometry/index.js";
import {
	pathDataToCurvePath,
	plotPolyline,
	polylineToCurvePath,
} from "../geometry/index.js";
import { Invalidate } from "../scene/context.js";
import { mapCurvePath, routePolyline } from "../scene/positions.js";
import {
	defineShape,
	type ShapeInstanceable,
	type ShapeProps,
	shapeProps,
} from "../scene/shape.js";

/** @category Shapes */
export interface PathProps extends ShapeProps {
	/**
	 * SVG path data. Ignored when `points` or `curvePoints` is given. Inside an
	 * `axes` its coordinates are data units.
	 */
	pathData?: string;
	/**
	 * Explicit polyline geometry: what `morph()` drives. Ignored when
	 * `curvePoints` is given; ignores `pathData`.
	 */
	points?: Polyline | Polyline[];
	/**
	 * Explicit curve geometry: the native-curve sibling of `points`, what
	 * `morphCurve()` drives. Every intermediate frame stays an exact bezier
	 * (control points lerp directly) rather than a resampled polyline, so
	 * prefer this over `points` when animating curve-native shapes
	 * (`cubicBezier`/`quadraticBezier`/curved `pathData`). Takes precedence
	 * over `points` and `pathData` when given.
	 */
	curvePoints?: CurvePath | CurvePath[];
	/**
	 * Treat the path as closed, so it can be filled. Defaults to false for
	 * `points`/`curvePoints`, and for `pathData` to whether any subpath ends in `Z`.
	 */
	closed?: boolean;
}

function normalize(points: Polyline | Polyline[]): Polyline[] {
	if (points.length === 0) return [];
	return Array.isArray(points[0])
		? (points as Polyline[])
		: [points as Polyline];
}

function normalizeCurves(curves: CurvePath | CurvePath[]): CurvePath[] {
	return Array.isArray(curves) ? curves : [curves];
}

/**
 * The general-purpose shape: raw SVG path data, or a polyline/curve you own and
 * animate.
 *
 * Geometry comes from the first of `curvePoints`, `points`, `pathData` given, in
 * scene units with y up. `morph()` writes to an `Animatable<Polyline>` bound as
 * `points`; `morphCurve()` writes to an `Animatable<CurvePath>` bound as
 * `curvePoints`.
 *
 * @see {@link plot}
 * @category Shapes
 */
export const path = defineShape<PathProps, ShapeInstanceable>({
	name: "Path",
	props: {
		...shapeProps,
		pathData: { invalidates: Invalidate.GEOMETRY },
		points: { invalidates: Invalidate.GEOMETRY },
		curvePoints: { invalidates: Invalidate.GEOMETRY },
		closed: { invalidates: Invalidate.GEOMETRY },
	},
	positions: (props, map) => {
		if (props.curvePoints) {
			return {
				...props,
				curvePoints: normalizeCurves(props.curvePoints).map((curve) =>
					mapCurvePath(map, curve),
				),
			};
		}
		if (props.points) {
			return {
				...props,
				points: normalize(props.points).map((points) =>
					routePolyline(map, points, props.closed ?? false),
				),
			};
		}
		if (!props.pathData) return props;
		const curves = pathDataToCurvePath(props.pathData);
		return {
			...props,
			pathData: undefined,
			closed: props.closed ?? curves.some((curve) => curve.closed),
			curvePoints: curves.map((curve) => mapCurvePath(map, curve)),
		};
	},
	geometry: (props) => {
		if (props.curvePoints) {
			const curves = normalizeCurves(props.curvePoints);
			return {
				closed: props.closed ?? false,
				curvePaths: curves,
			};
		}
		if (props.points) {
			return {
				polylines: normalize(props.points),
				closed: props.closed ?? false,
			};
		}
		if (!props.pathData) return { polylines: [], closed: false };
		const curves = pathDataToCurvePath(props.pathData);
		return {
			closed: props.closed ?? curves.some((curve) => curve.closed),
			curvePaths: curves,
		};
	},
});

/** @category Shapes */
export interface PlotProps extends ShapeProps {
	/** Sampled over `domain`; return a point in scene units. */
	function: (t: number) => { x: number; y: number };
	/** The parameter's `[start, end]` domain: where sampling starts and ends. */
	domain: [number, number];
	/**
	 * Number of samples taken.
	 * @default 160
	 */
	samples?: number;
}

/**
 * Samples a parametric function into an open path: graphs, spirals, trajectories.
 *
 * `function(t)` maps a parameter in `domain` to a point in scene units; for
 * `y = g(x)` return `{ x: t, y: g(t) }`. The curve is resampled when `function`,
 * `domain` or `samples` is written.
 *
 * @see {@link path}
 * @category Shapes
 */
export const plot = defineShape<PlotProps, ShapeInstanceable | "samples">({
	name: "Plot",
	props: {
		...shapeProps,
		function: { invalidates: Invalidate.GEOMETRY },
		domain: { invalidates: Invalidate.GEOMETRY },
		samples: {
			default: 160,
			invalidates: Invalidate.GEOMETRY,
			instanceable: true,
		},
	},
	geometry: (props) => {
		const polyline = plotPolyline(
			props.function,
			props.domain[0],
			props.domain[1],
			props.samples ?? 160,
		);
		return {
			curvePaths: [polylineToCurvePath(polyline, false)],
			closed: false,
		};
	},
});
