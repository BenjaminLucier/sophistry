/**
 * `polyline3D`: a stroked path through a list of world points. Like
 * `curve3D` and `line3D` it projects through `projectCurve`, so it gets
 * near-plane clipping, perspective-scaled width, `progress`, handles and
 * interaction the same way.
 */

import type { Point3 } from "../../geometry3d/mat.js";
import { Invalidate } from "../../scene/context.js";
import { shape3DProps } from "../props3d.js";
import { defineShape3D } from "../shape3d.js";
import { type Curve3DProps, projectCurve } from "./curve3d.js";

/** @category Primitives */
export interface Polyline3DProps
	extends Omit<Curve3DProps, "function" | "samples"> {
	/** The corners, in world units, joined in order by straight segments. */
	points: readonly Point3[];
	/**
	 * Whether the last point joins back to the first.
	 * @default false
	 */
	closed?: boolean;
}

const DEFAULT_WORLD_WIDTH = 0.04;
const NO_POINTS: readonly Point3[] = Object.freeze([]);

/**
 * A straight-segment path through `points`, optionally closed. Never filled
 * (see {@link polygon3D} for that).
 *
 * Thickness is `worldWidth` (world units, perspective-scaled), not
 * `strokeWidth`. The parts of the path behind the camera are clipped away.
 * Must be inside a `camera3D`.
 *
 * @example
 * ```ts
 * import { polyline3D } from "@sophistry/core/3d";
 *
 * const path = polyline3D.create({
 * 	points: [
 * 		{ x: 0, y: 0, z: 0 },
 * 		{ x: 1, y: 0, z: 0 },
 * 		{ x: 1, y: 1, z: 0 },
 * 		{ x: 1, y: 1, z: 1 },
 * 	],
 * });
 * ```
 *
 * @see {@link curve3D} for a parametric curve.
 * @category Primitives
 */
export const polyline3D = defineShape3D<Polyline3DProps, readonly Point3[]>({
	name: "Polyline3D",
	props: {
		...shape3DProps,
		stroke: { invalidates: Invalidate.UPDATE },
		points: { default: NO_POINTS, invalidates: Invalidate.GEOMETRY },
		closed: { default: false, invalidates: Invalidate.GEOMETRY },
		worldWidth: {
			default: DEFAULT_WORLD_WIDTH,
			invalidates: Invalidate.UPDATE,
		},
	},
	world: (props) => {
		const points = props.points ?? NO_POINTS;
		return props.closed && points.length > 2 ? [...points, points[0]] : points;
	},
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
