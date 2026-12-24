/**
 * What a mark draws for a value its axis has no place for: a log axis has
 * none for zero or below. Such a value is a gap, and an interval whose low
 * end has no place runs from the low end of the axis. Internal.
 */

import type { CoordinateSystem } from "@sophistry/core";
import type { Point } from "@sophistry/core/geometry";
import type { Mapper } from "./end-space.js";

/** Whether a mapped point is somewhere on the plane. */
export function isPlaced(at: Point): boolean {
	return Number.isFinite(at.x) && Number.isFinite(at.y);
}

/** Whether `axis` has a place for `value`. */
export function hasPlace(
	system: Pick<CoordinateSystem, "coordsToPoint">,
	axis: "x" | "y",
	value: number,
): boolean {
	return Number.isFinite(
		axis === "x"
			? system.coordsToPoint(value, 0).x
			: system.coordsToPoint(0, value).y,
	);
}

/** `value`, or the low end of `axis` for a finite one the axis has no place for. */
export function floorAt(system: Mapper, axis: "x" | "y", value: number) {
	if (!Number.isFinite(value) || hasPlace(system, axis, value)) return value;
	return system.crossing?.()[axis] ?? value;
}

/**
 * The part of the interval between `a` and `b` that `axis` can show, in the
 * order given: an end without a place moves to the axis's low end. Null when
 * the axis has no place for either end.
 */
export function placedSpan(
	system: Mapper,
	axis: "x" | "y",
	a: number,
	b: number,
): [number, number] | null {
	const first = hasPlace(system, axis, a);
	const second = hasPlace(system, axis, b);
	if (first && second) return [a, b];
	if (first) return [a, Math.min(a, floorAt(system, axis, b))];
	if (second) return [Math.min(b, floorAt(system, axis, a)), b];
	return null;
}

/** `system` with the low end of an axis standing in for the finite values it has no place for. */
export function floored(system: Mapper): Mapper {
	return {
		...(system.scene ? { scene: system.scene } : {}),
		...(system.crossing
			? { crossing: () => system.crossing?.() as Point }
			: {}),
		coordsToPoint: (x, y = 0) => {
			const at = system.coordsToPoint(x, y);
			if (isPlaced(at)) return at;
			return system.coordsToPoint(
				floorAt(system, "x", x),
				floorAt(system, "y", y),
			);
		},
	};
}

/** Whether both axes have a place for values at and below zero, so for every finite one (no log axis). */
export function placesAll(system: Mapper): boolean {
	return (
		isPlaced(system.coordsToPoint(0, 0)) &&
		isPlaced(system.coordsToPoint(-1, -1))
	);
}
