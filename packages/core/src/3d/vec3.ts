/**
 * Plain `{ x, y, z }` vector helpers: the pure maths every 3D scene
 * eventually hand-writes. Each returns a new vector and never mutates its
 * arguments. Re-exported by the `@sophistry/core/geometry` entry, which pulls in
 * no scene or camera code.
 */

import type { Point3 } from "../geometry3d/mat.js";
import { cross3, dot3, negate3, normalize3, subtract3 } from "./mesh-math.js";

export { cross3, dot3, negate3, normalize3, subtract3 };

/**
 * Component-wise `a + b`, returning a new vector.
 *
 * @category Math & helpers
 */
export function add3(a: Point3, b: Point3): Point3 {
	return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

/**
 * `v` multiplied by the number `factor`, returning a new vector.
 *
 * @category Math & helpers
 */
export function scale3(v: Point3, factor: number): Point3 {
	return { x: v.x * factor, y: v.y * factor, z: v.z * factor };
}

/**
 * The Euclidean length of `v`.
 *
 * @category Math & helpers
 */
export function length3(v: Point3): number {
	return Math.hypot(v.x, v.y, v.z);
}
