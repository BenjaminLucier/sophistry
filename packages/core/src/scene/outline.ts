/**
 * Shared outline measurements for the batch nodes: a shape outline's flattened
 * lines, its box centre and its reach (largest distance from the origin,
 * including Bézier control points, which enclose the curve).
 */

import { boundsOf, centerOf } from "../geometry/bounds.js";
import type { CurvePath, Point, Polyline } from "../geometry/index.js";

/** What an outline measures, relative to the origin. */
export interface OutlineMeasure {
	/** Whether any flattened line has a point. */
	hasPoints: boolean;
	/** Centre of the flattened box, or the origin when there are no points. */
	center: Point;
	/** Largest distance of any point (or curve control point) from the origin. */
	reach: number;
}

/** Measures flattened lines and optional exact curves. */
export function measureOutline(
	lines: readonly Polyline[],
	curvePaths: readonly CurvePath[] | null | undefined,
): OutlineMeasure {
	let reach2 = 0;
	const take = (p: Point) => {
		const r2 = p.x * p.x + p.y * p.y;
		if (r2 > reach2) reach2 = r2;
	};
	let hasPoints = false;
	for (const line of lines) {
		if (line.length > 0) hasPoints = true;
		for (const p of line) take(p);
	}
	if (curvePaths) {
		// Control points enclose a Bézier, so their reach holds the curve.
		for (const path of curvePaths) {
			take(path.start);
			for (const segment of path.segments) {
				take(segment.c1);
				take(segment.c2);
				take(segment.to);
			}
		}
	}
	return {
		hasPoints,
		center: hasPoints
			? centerOf(boundsOf(lines as Polyline[]))
			: { x: 0, y: 0 },
		reach: Math.sqrt(reach2),
	};
}
