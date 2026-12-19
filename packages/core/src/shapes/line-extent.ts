/**
 * What a `line` drawn by a point and a direction (rather than by its two
 * ends) is: how the props name the line, how it maps into scene units, and
 * how far it runs inside the area it is clipped to.
 */

import type { Point, Polyline } from "../geometry/index.js";
import type { Readable } from "../reactive/index.js";
import { isReadable } from "../reactive/index.js";
import type { PositionMap } from "../scene/types.js";

/**
 * A point given outright or one that moves (a `Readable`, such as a
 * draggable handle's track).
 *
 * @category Shapes
 */
export type PointSource = Point | Readable<Point>;

/**
 * What a line passes through: one point (with `direction`), or two points it
 * runs through. Each point may be a `Readable`.
 *
 * @category Shapes
 */
export type LineThrough = PointSource | readonly [PointSource, PointSource];

/**
 * The line `a x + b y = c`.
 *
 * @category Shapes
 */
export interface LineEquation {
	a: number;
	b: number;
	c: number;
}

/** The props that name a line by a point and a direction, or by an equation. */
export interface LineDefinitionProps {
	through?: LineThrough;
	direction?: Point;
	slope?: number;
	intercept?: number;
	equation?: LineEquation;
}

/** A line as a point on it and a direction along it. */
export interface PointAndDirection {
	through: Point;
	direction: Point;
}

/** A point source's current point. */
export function pointOf(source: PointSource): Point {
	return isReadable(source) ? (source as Readable<Point>).peek() : source;
}

function isPair(
	through: LineThrough,
): through is readonly [PointSource, PointSource] {
	return Array.isArray(through);
}

/** Whether the props name a line by a point and a direction or an equation. */
export function definesLine(props: Readonly<LineDefinitionProps>): boolean {
	return (
		props.through !== undefined ||
		props.slope !== undefined ||
		props.intercept !== undefined ||
		props.equation !== undefined
	);
}

/**
 * The line the props name, in the units they are written in, or `null` when
 * they name none (or a degenerate one: two equal points, a zero direction,
 * an equation with no `a` and `b`, a non-finite number).
 *
 * `through` wins over `slope`/`intercept`, which win over `equation`.
 */
export function resolveLine(
	props: Readonly<LineDefinitionProps>,
): PointAndDirection | null {
	let found: PointAndDirection | null = null;
	if (props.through !== undefined) {
		if (isPair(props.through)) {
			const from = pointOf(props.through[0]);
			const to = pointOf(props.through[1]);
			found = {
				through: from,
				direction: { x: to.x - from.x, y: to.y - from.y },
			};
		} else {
			found = {
				through: pointOf(props.through),
				direction: props.direction ?? { x: 1, y: 0 },
			};
		}
	} else if (props.slope !== undefined || props.intercept !== undefined) {
		found = {
			through: { x: 0, y: props.intercept ?? 0 },
			direction: { x: 1, y: props.slope ?? 0 },
		};
	} else if (props.equation) {
		const { a, b, c } = props.equation;
		const norm = a * a + b * b;
		found = {
			through: { x: (a * c) / norm, y: (b * c) / norm },
			direction: { x: -b, y: a },
		};
	}
	if (!found) return null;
	const { through, direction } = found;
	const finite =
		Number.isFinite(through.x) &&
		Number.isFinite(through.y) &&
		Number.isFinite(direction.x) &&
		Number.isFinite(direction.y);
	return finite && (direction.x !== 0 || direction.y !== 0) ? found : null;
}

/**
 * `line` with its point and direction mapped through `map` (the data space
 * they are written in), or `null` when it is degenerate there.
 */
export function mapLine(
	line: PointAndDirection,
	map: PositionMap,
): PointAndDirection | null {
	const through = map.toScene(line.through);
	const ahead = map.toScene({
		x: line.through.x + line.direction.x,
		y: line.through.y + line.direction.y,
	});
	const direction = { x: ahead.x - through.x, y: ahead.y - through.y };
	return Number.isFinite(through.x) &&
		Number.isFinite(through.y) &&
		(direction.x !== 0 || direction.y !== 0)
		? { through, direction }
		: null;
}

/**
 * The parameter interval along `through + t * direction` that lies inside
 * `ring` (a closed polygon): from the first crossing of its edges to the
 * last, which is exactly the chord for a convex ring. `null` when the line
 * misses it.
 */
function chordOf(
	line: PointAndDirection,
	ring: Polyline,
): [number, number] | null {
	const { through, direction } = line;
	const length = Math.hypot(direction.x, direction.y);
	let low = Number.POSITIVE_INFINITY;
	let high = Number.NEGATIVE_INFINITY;
	const slack = 1e-9 * Math.max(1, length);
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i] as Point;
		const b = ring[(i + 1) % ring.length] as Point;
		const ex = b.x - a.x;
		const ey = b.y - a.y;
		const denominator = direction.x * ey - direction.y * ex;
		if (denominator === 0) {
			// Parallel to this edge: it counts only when the line runs along it.
			const offset =
				(a.x - through.x) * direction.y - (a.y - through.y) * direction.x;
			if (Math.abs(offset) > slack * Math.hypot(ex, ey)) continue;
			for (const corner of [a, b]) {
				const t =
					((corner.x - through.x) * direction.x +
						(corner.y - through.y) * direction.y) /
					(length * length);
				low = Math.min(low, t);
				high = Math.max(high, t);
			}
			continue;
		}
		const t = ((a.x - through.x) * ey - (a.y - through.y) * ex) / denominator;
		const s =
			((a.x - through.x) * direction.y - (a.y - through.y) * direction.x) /
			denominator;
		if (s < -1e-9 || s > 1 + 1e-9) continue;
		low = Math.min(low, t);
		high = Math.max(high, t);
	}
	return low <= high ? [low, high] : null;
}

/** A region the line is cut to: closed rings, as in a clip. */
export interface LineArea {
	readonly rings: readonly Polyline[];
}

/**
 * Where the line runs inside the regions: the parameter interval
 * `[from, to]` of `through + t * direction` that every region holds (the
 * widest chord of each region's rings, intersected). `null` when the line
 * misses one.
 *
 * @param line - The line, in the regions' units.
 * @param areas - The regions it is cut to; none leaves it unbounded, which is `null` too.
 */
export function lineExtent(
	line: PointAndDirection,
	areas: readonly LineArea[],
): [number, number] | null {
	let low = Number.NEGATIVE_INFINITY;
	let high = Number.POSITIVE_INFINITY;
	for (const area of areas) {
		let regionLow = Number.POSITIVE_INFINITY;
		let regionHigh = Number.NEGATIVE_INFINITY;
		for (const ring of area.rings) {
			const chord = chordOf(line, ring);
			if (!chord) continue;
			regionLow = Math.min(regionLow, chord[0]);
			regionHigh = Math.max(regionHigh, chord[1]);
		}
		low = Math.max(low, regionLow);
		high = Math.min(high, regionHigh);
	}
	return low <= high && Number.isFinite(low) && Number.isFinite(high)
		? [low, high]
		: null;
}

/** The point at parameter `t` of `line`. */
export function pointAlong(line: PointAndDirection, t: number): Point {
	return {
		x: line.through.x + line.direction.x * t,
		y: line.through.y + line.direction.y * t,
	};
}
