/**
 * `polygon3D`: a filled planar polygon through a list of world points, drawn
 * as one flat piece in the camera's depth sort. Unlike a mesh face it is not
 * lit and not culled: it reads the same from both sides, which is what a
 * translucent patch, a cross-section or a region marked on a plane wants.
 */

import type { Point3 } from "../../geometry3d/mat.js";
import { Invalidate } from "../../scene/context.js";
import { normalize3 } from "../mesh-math.js";
import type { ProjectedPoint } from "../project.js";
import { depthZ, projectPoint } from "../project.js";
import type { Shape3DProps } from "../props3d.js";
import { shape3DProps } from "../props3d.js";
import { defineShape3D } from "../shape3d.js";

/** @category Primitives */
export interface Polygon3DProps extends Shape3DProps {
	/**
	 * The corners, in world units, in order around the polygon (either
	 * winding). At least three; they should lie in one plane.
	 */
	points: readonly Point3[];
}

const NO_POINTS: readonly Point3[] = Object.freeze([]);

/** A polygon's world geometry: its corners and the unit normal of their plane. */
export interface PolygonWorld {
	points: readonly Point3[];
	/** Newell's normal, robust to collinear leading corners. */
	normal: Point3;
}

/**
 * The unit normal of a polygon's plane by Newell's method, either
 * orientation. Zero for a degenerate polygon.
 *
 * @internal
 */
export function polygonNormal(points: readonly Point3[]): Point3 {
	let x = 0;
	let y = 0;
	let z = 0;
	for (let i = 0; i < points.length; i++) {
		const a = points[i];
		const b = points[(i + 1) % points.length];
		x += (a.y - b.y) * (a.z + b.z);
		y += (a.z - b.z) * (a.x + b.x);
		z += (a.x - b.x) * (a.y + b.y);
	}
	return normalize3({ x, y, z });
}

/**
 * A filled polygon through `points`, visible from both sides and unlit: its
 * colour is `fill` as given (default the theme accent), so `fillOpacity`
 * makes a clean translucent patch. `stroke` outlines it (none by default).
 * It is one depth-sorted piece, so it must be convex or nearly flat for the
 * sort to order it exactly; a patch lying on a surface wants `depthBias`.
 * A polygon with a corner behind the eye is not drawn. Must be inside a
 * `camera3D`.
 *
 * @example
 * ```ts
 * import { polygon3D } from "@sophistry/core/3d";
 *
 * const patch = polygon3D.create({
 * 	points: [
 * 		{ x: 0, y: 0, z: 0 },
 * 		{ x: 2, y: 0, z: 0 },
 * 		{ x: 2, y: 1, z: 1 },
 * 		{ x: 0, y: 1, z: 1 },
 * 	],
 * 	fill: "tomato",
 * 	fillOpacity: 0.5,
 * });
 * ```
 *
 * @see {@link polyline3D} for the outline alone.
 * @category Primitives
 */
export const polygon3D = defineShape3D<Polygon3DProps, PolygonWorld>({
	name: "Polygon3D",
	props: {
		...shape3DProps,
		fill: { invalidates: Invalidate.UPDATE },
		stroke: { invalidates: Invalidate.UPDATE },
		points: { default: NO_POINTS, invalidates: Invalidate.GEOMETRY },
	},
	world: (props) => {
		const points = props.points ?? NO_POINTS;
		return { points, normal: polygonNormal(points) };
	},
	project: ({ points, normal }, camera, props, theme) => {
		if (points.length < 3) return [];
		const screen: ProjectedPoint[] = [];
		let depthSum = 0;
		for (const point of points) {
			const p = projectPoint(camera, point);
			if (!p) return [];
			screen.push(p);
			depthSum += p.depth;
		}
		return [
			{
				geometry: { polylines: [[...screen, screen[0]]], closed: true },
				z: depthZ(depthSum / screen.length),
				depth: { world: points, screen, normal },
				style: {
					fill: props.fill ?? theme.palette.accent,
					stroke: props.stroke ?? "none",
				},
			},
		];
	},
});
