/**
 * `rightAngle3D`: the small square that marks a right angle between two
 * directions at a point. Its world geometry is the three corners of the
 * square's open side, drawn through `curve3D`'s `projectCurve`.
 */

import type { Point3 } from "../../geometry3d/mat.js";
import { Invalidate } from "../../scene/context.js";
import { normalize3 } from "../mesh-math.js";
import { shape3DProps } from "../props3d.js";
import { defineShape3D } from "../shape3d.js";
import { type Curve3DProps, projectCurve } from "./curve3d.js";

/** @category Primitives */
export interface RightAngle3DProps
	extends Omit<Curve3DProps, "function" | "samples"> {
	/**
	 * Stroke thickness, in **world** units, as `curve3D`'s `worldWidth`.
	 * @default 0.03
	 */
	worldWidth?: number;
	/** The corner the angle sits at, in world units. */
	at: Point3;
	/** Direction of the first leg (a direction, not a position; normalized internally). */
	u: Point3;
	/** Direction of the second leg (normalized internally). Should be perpendicular to `u`. */
	v: Point3;
	/**
	 * Side length of the marker, in world units.
	 * @default 0.3
	 */
	size?: number;
}

const DEFAULT_SIZE = 0.3;
const DEFAULT_WORLD_WIDTH = 0.03;

/**
 * The marker's three corners: `size` along `u`, the far corner of the square
 * they span with `v`, and `size` along `v`. Empty when either direction has
 * no length.
 *
 * @internal
 */
export function rightAngleCorners(
	at: Point3,
	u: Point3,
	v: Point3,
	size: number,
): Point3[] {
	if (Math.hypot(u.x, u.y, u.z) < 1e-9 || Math.hypot(v.x, v.y, v.z) < 1e-9) {
		return [];
	}
	const a = normalize3(u);
	const b = normalize3(v);
	const along = (s: Point3, t: number): Point3 => ({
		x: at.x + s.x * t,
		y: at.y + s.y * t,
		z: at.z + s.z * t,
	});
	return [
		along(a, size),
		{
			x: at.x + (a.x + b.x) * size,
			y: at.y + (a.y + b.y) * size,
			z: at.z + (a.z + b.z) * size,
		},
		along(b, size),
	];
}

/**
 * A right-angle marker at `at` between directions `u` and `v`: two segments
 * forming the open sides of a square of side `size`, the way a textbook marks
 * a perpendicular. Stroked like a `line3D`; thickness is `worldWidth`.
 * Must be inside a `camera3D`.
 *
 * @example
 * ```ts
 * import { rightAngle3D } from "@sophistry/core";
 *
 * const corner = rightAngle3D.create({
 * 	at: { x: 1, y: 0, z: 0 },
 * 	u: { x: -1, y: 0, z: 0 },
 * 	v: { x: 0, y: 1, z: 0 },
 * });
 * ```
 *
 * @see {@link line3D}
 * @category 3D
 */
export const rightAngle3D = defineShape3D<RightAngle3DProps, Point3[]>({
	name: "RightAngle3D",
	props: {
		...shape3DProps,
		stroke: { invalidates: Invalidate.UPDATE },
		at: { invalidates: Invalidate.GEOMETRY },
		u: { invalidates: Invalidate.GEOMETRY },
		v: { invalidates: Invalidate.GEOMETRY },
		size: { default: DEFAULT_SIZE, invalidates: Invalidate.GEOMETRY },
		worldWidth: {
			default: DEFAULT_WORLD_WIDTH,
			invalidates: Invalidate.UPDATE,
		},
	},
	world: (props) =>
		props.at && props.u && props.v
			? rightAngleCorners(
					props.at,
					props.u,
					props.v,
					props.size ?? DEFAULT_SIZE,
				)
			: [],
	project: (points, camera, props, theme) =>
		projectCurve(
			points,
			camera,
			{
				stroke: props.stroke,
				worldWidth: props.worldWidth ?? DEFAULT_WORLD_WIDTH,
			},
			theme,
		),
});
