/**
 * `fitCamera`: where to put a perspective camera so a 3D bounding box fills
 * the view. Pure maths over the camera's field of view and the frame's shape,
 * shared by `Camera3DNode.fitTo` and usable on its own.
 */

import type { Point3 } from "@sophistry/core/internal";
import { normalize3, subtract3 } from "./mesh-math.js";

/**
 * An axis-aligned box in world units.
 *
 * @category Camera
 */
export interface Bounds3 {
	/** The corner with the smallest `x`, `y` and `z`. */
	min: Point3;
	/** The corner with the largest `x`, `y` and `z`. */
	max: Point3;
}

/**
 * Options for {@link fitCamera}.
 *
 * @category Camera
 */
export interface FitCameraOptions {
	/**
	 * Direction from the box's centre toward the camera (need not be unit
	 * length). Must not be zero.
	 * @default `{ x: 6, y: 4, z: 8 }`
	 */
	direction?: Point3;
	/**
	 * Vertical field of view, in degrees.
	 * @default 50
	 */
	fov?: number;
	/**
	 * Width over height of the frame the camera draws into.
	 * @default 16 / 9
	 */
	aspect?: number;
	/**
	 * The camera's `zoom`: a larger zoom needs a larger distance to keep the
	 * box in view.
	 * @default 1
	 */
	zoom?: number;
	/**
	 * Free space around the box, as a fraction of its bounding sphere's radius.
	 * @default 0.1
	 */
	padding?: number;
}

/**
 * The `eye` and `target` that frame `bounds`: the target is the box's centre
 * and the eye sits along `direction` from it, far enough back that the box's
 * bounding sphere fits the narrower of the frame's two view angles (so the
 * box is fully visible whichever way it is turned).
 *
 * @param bounds - The box to frame.
 * @param options - See {@link FitCameraOptions}.
 * @returns The camera position and what it looks at.
 * @category Camera
 */
export function fitCamera(
	bounds: Bounds3,
	options: FitCameraOptions = {},
): { eye: Point3; target: Point3 } {
	const target: Point3 = {
		x: (bounds.min.x + bounds.max.x) / 2,
		y: (bounds.min.y + bounds.max.y) / 2,
		z: (bounds.min.z + bounds.max.z) / 2,
	};
	const radius = Math.max(
		1e-9,
		Math.hypot(
			bounds.max.x - bounds.min.x,
			bounds.max.y - bounds.min.y,
			bounds.max.z - bounds.min.z,
		) / 2,
	);
	const direction = normalize3(options.direction ?? { x: 6, y: 4, z: 8 });
	const halfVertical = Math.tan(((options.fov ?? 50) * Math.PI) / 360);
	const halfHorizontal = halfVertical * (options.aspect ?? 16 / 9);
	// The view angle that limits: a zoom of `z` narrows the visible half-extent
	// at any depth to `1 / z` of what the field of view gives.
	const half = Math.min(halfVertical, halfHorizontal) / (options.zoom ?? 1);
	const angle = Math.atan(half);
	const distance = (radius * (1 + (options.padding ?? 0.1))) / Math.sin(angle);
	return {
		eye: {
			x: target.x + direction.x * distance,
			y: target.y + direction.y * distance,
			z: target.z + direction.z * distance,
		},
		target,
	};
}

/**
 * The direction from `target` to `eye`, or `fallback` when they coincide.
 *
 * @internal
 */
export function directionBetween(
	eye: Point3,
	target: Point3,
	fallback: Point3,
): Point3 {
	const d = subtract3(eye, target);
	return Math.hypot(d.x, d.y, d.z) > 1e-9 ? d : fallback;
}
