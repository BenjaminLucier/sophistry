/**
 * Circles and their overlaps: where two circles cross, the area they share,
 * and how far apart to put them to share a given area. Pure and DOM-free.
 */

import type { Point } from "./path/types.js";

/**
 * A circle by its centre and radius.
 *
 * @category Value types
 */
export interface Circle {
	/** The centre. */
	center: Point;
	/** The radius, in the same units as the centre. */
	radius: number;
}

/**
 * The points where two circles' outlines cross: none when they are apart,
 * nested or concentric, one when they touch, two when they cross. The points
 * come left then right of the direction from `a`'s centre to `b`'s.
 *
 * @example
 * ```ts
 * import { circleIntersection } from "@sophistry/core/geometry";
 *
 * circleIntersection(
 * 	{ center: { x: 0, y: 0 }, radius: 1 },
 * 	{ center: { x: 1, y: 0 }, radius: 1 },
 * ); // [{ x: 0.5, y: 0.866... }, { x: 0.5, y: -0.866... }]
 * ```
 *
 * @param a - The first circle.
 * @param b - The second circle.
 * @returns Zero, one or two points.
 * @category Shapes
 */
export function circleIntersection(a: Circle, b: Circle): Point[] {
	const dx = b.center.x - a.center.x;
	const dy = b.center.y - a.center.y;
	const d = Math.hypot(dx, dy);
	const r1 = a.radius;
	const r2 = b.radius;
	const tolerance = 1e-12 * Math.max(1, r1, r2, d);
	if (d <= tolerance) return [];
	if (d > r1 + r2 + tolerance) return [];
	if (d < Math.abs(r1 - r2) - tolerance) return [];
	const along = (d * d + r1 * r1 - r2 * r2) / (2 * d);
	const half = Math.sqrt(Math.max(0, r1 * r1 - along * along));
	const ux = dx / d;
	const uy = dy / d;
	const base = { x: a.center.x + along * ux, y: a.center.y + along * uy };
	// A sliver narrower than the square root of rounding noise is a touch.
	if (half <= 1e-6 * Math.max(r1, r2, d)) return [base];
	return [
		{ x: base.x - half * uy, y: base.y + half * ux },
		{ x: base.x + half * uy, y: base.y - half * ux },
	];
}

/**
 * The area two circles share, from their radii and the distance between their
 * centres: zero when apart, the smaller disc's area when one lies inside the
 * other.
 *
 * @example
 * ```ts
 * import { lensArea } from "@sophistry/core/geometry";
 *
 * lensArea(1, 1, 0); // Math.PI
 * lensArea(1, 1, 2); // 0
 * ```
 *
 * @param r1 - The first radius.
 * @param r2 - The second radius.
 * @param d - The distance between the centres.
 * @returns The overlap's area.
 * @category Shapes
 */
export function lensArea(r1: number, r2: number, d: number): number {
	if (!(r1 > 0) || !(r2 > 0)) return 0;
	const distance = Math.max(0, d);
	if (distance >= r1 + r2) return 0;
	if (distance <= Math.abs(r1 - r2)) return Math.PI * Math.min(r1, r2) ** 2;
	const clampCos = (value: number) => Math.min(1, Math.max(-1, value));
	const alpha = Math.acos(
		clampCos((distance * distance + r1 * r1 - r2 * r2) / (2 * distance * r1)),
	);
	const beta = Math.acos(
		clampCos((distance * distance + r2 * r2 - r1 * r1) / (2 * distance * r2)),
	);
	const kite =
		0.5 *
		Math.sqrt(
			Math.max(
				0,
				(-distance + r1 + r2) *
					(distance + r1 - r2) *
					(distance - r1 + r2) *
					(distance + r1 + r2),
			),
		);
	return r1 * r1 * alpha + r2 * r2 * beta - kite;
}

/**
 * The distance between two circles' centres at which they share `area`, found
 * by bisection on {@link lensArea}, which falls steadily as the circles part.
 * An area at least the smaller disc's gives the distance at which it just fits
 * inside (`|r1 - r2|`); an area of zero or less gives the distance at which they
 * just touch (`r1 + r2`).
 *
 * @param r1 - The first radius.
 * @param r2 - The second radius.
 * @param area - The overlap to reach.
 * @returns The centre distance.
 * @category Shapes
 */
export function lensDistance(r1: number, r2: number, area: number): number {
	const near = Math.abs(r1 - r2);
	const far = r1 + r2;
	if (!(area > 0)) return far;
	if (area >= Math.PI * Math.min(r1, r2) ** 2) return near;
	let low = near;
	let high = far;
	for (let step = 0; step < 200 && high - low > 1e-15 * far; step++) {
		const mid = (low + high) / 2;
		if (lensArea(r1, r2, mid) > area) low = mid;
		else high = mid;
	}
	return (low + high) / 2;
}
