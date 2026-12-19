/**
 * Helpers for definitions that declare which of their props are positions
 * (`defineShape`'s and `defineComposite`'s `positions` option): inside a data
 * space such as an `axes`, those props are data coordinates and are passed
 * through the space's {@link PositionMap}; every length stays in scene units.
 */

import type { CurvePath, Point } from "../geometry/index.js";
import type { PositionMap } from "./types.js";

/** `point` mapped to scene units, or `undefined` when unset. */
export function mapPoint(
	map: PositionMap,
	point: Point | undefined,
): Point | undefined {
	return point === undefined ? undefined : map.toScene(point);
}

/** Every point of `points` mapped to scene units. */
export function mapPoints(map: PositionMap, points: readonly Point[]): Point[] {
	return points.map((point) => map.toScene(point));
}

/** How many samples a straight data segment is cut into on a curved axis. */
const ROUTE_STEPS = 48;

/**
 * How many samples a whole polyline may add on a curved axis: a long polyline gets fewer cuts per
 * segment (its vertices are already dense), so the cost stays bounded by its length.
 */
const ROUTE_BUDGET = 2048;

/**
 * The scene-unit points of the straight data segment from `from` to `to`:
 * just the two ends when straight data segments stay straight in the
 * space, else the segment sampled and mapped so it curves with the axes (a
 * line that is straight in data units bends on a log axis).
 */
export function routeBetween(
	map: PositionMap,
	from: Point,
	to: Point,
	steps = ROUTE_STEPS,
): Point[] {
	if (map.straight) return [map.toScene(from), map.toScene(to)];
	const route: Point[] = [];
	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		route.push(
			map.toScene({
				x: from.x + (to.x - from.x) * t,
				y: from.y + (to.y - from.y) * t,
			}),
		);
	}
	return route;
}

/**
 * A polyline's vertices with each straight segment {@link routeBetween}-ed:
 * the vertices themselves when straight stays straight.
 */
export function routePolyline(
	map: PositionMap,
	points: readonly Point[],
	closed: boolean,
): Point[] {
	if (map.straight || points.length < 2) return mapPoints(map, points);
	const out: Point[] = [];
	const last = closed ? points.length : points.length - 1;
	const steps = Math.max(
		1,
		Math.min(ROUTE_STEPS, Math.floor(ROUTE_BUDGET / last)),
	);
	for (let i = 0; i < last; i++) {
		const segment = routeBetween(
			map,
			points[i] as Point,
			points[(i + 1) % points.length] as Point,
			steps,
		);
		// Each segment's start is the previous one's end.
		for (let j = i === 0 ? 0 : 1; j < segment.length; j++) {
			out.push(segment[j] as Point);
		}
	}
	return closed ? out.slice(0, -1) : out;
}

/**
 * The `positions` hook of a shape whose only position is its `center`.
 *
 * @internal
 */
export function centerAt<P extends { center?: Point }>(
	props: Readonly<P>,
	map: PositionMap,
): Readonly<P> {
	return props.center === undefined
		? props
		: { ...props, center: map.toScene(props.center) };
}

/** `curve` with every point mapped to scene units (straight data lines are not resampled). */
export function mapCurvePath(map: PositionMap, curve: CurvePath): CurvePath {
	return {
		start: map.toScene(curve.start),
		closed: curve.closed,
		segments: curve.segments.map((segment) => ({
			c1: map.toScene(segment.c1),
			c2: map.toScene(segment.c2),
			to: map.toScene(segment.to),
		})),
	};
}
