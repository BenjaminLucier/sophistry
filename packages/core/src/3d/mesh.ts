/**
 * The shared engine behind the solid 3D primitives and surfaces: culls back
 * faces, projects each face, flat-shades it and draws it as one piece in the
 * camera's depth sort. Style and interaction props go to every face.
 *
 * {@link defineMesh3D} builds a mesh primitive from a `faces(props)` builder:
 * faces and normals are the world stage, and culling, projection and shading
 * are the projection stage.
 */

import { shadeColor } from "../color/ops.js";
import { toCss } from "../color/parse.js";
import type { ColorInput } from "../color/types.js";
import type { Point3 } from "../geometry3d/mat.js";
import { Invalidate } from "../scene/context.js";
import type { Theme } from "../themes/types.js";
import type { Camera3DValue } from "./context.js";
import type { MeshFace, MeshLight } from "./mesh-math.js";
import {
	cross3,
	dot3,
	isFrontFacing,
	negate3,
	normalize3,
	subtract3,
} from "./mesh-math.js";
import type { ProjectedPoint } from "./project.js";
import { depthZ, projectPoint } from "./project.js";
import type { Shape3DProps } from "./props3d.js";
import { shape3DProps } from "./props3d.js";
import type { ProjectedPiece, Shape3DOptions } from "./shape3d.js";
import { defineShape3D } from "./shape3d.js";

export type { MeshFace, MeshLight } from "./mesh-math.js";

const DEFAULT_AMBIENT = 0.35;
const DEFAULT_DIFFUSE = 0.75;
const DEFAULT_LIGHT_DIRECTION: Point3 = { x: -0.4, y: 0.8, z: 0.4 };

/**
 * The props every mesh primitive shares: `Shape3DProps` with `fill` narrowed
 * to a flat colour (a mesh's interior paint is always the per-face flat
 * shading of `fill` under `light`, so a gradient, which has no sensible
 * per-face meaning, doesn't apply). `stroke` still means what it means on
 * any shape: an outline drawn on top of each face's silhouette, `"none"` by
 * default because a stroke on every face would double the rim the shading
 * already darkens where faces meet.
 *
 * @category Primitives
 */
export interface Mesh3DProps extends Omit<Shape3DProps, "fill"> {
	/**
	 * Base colour, flat-shaded per face. Defaults to the theme's accent,
	 * matching every other primitive's default (`sphere3D`, `dot`). Any CSS
	 * colour `parseColor` recognises, or a `Color`.
	 */
	fill?: ColorInput;
	/** Lighting for the flat shading; see {@link MeshLight} for the defaults. */
	light?: MeshLight;
}

/**
 * Props of the open meshes (surfaces and your own faces), whose faces are
 * not the closed skin of a solid.
 *
 * @category Primitives
 */
export interface OpenMesh3DProps extends Mesh3DProps {
	/**
	 * Whether faces seen from behind are drawn too. A back face is lit as if
	 * its normal were flipped, so both sides of a sheet shade like the side the
	 * camera sees. With `false` a face is drawn only from the side its winding
	 * points toward.
	 * @default true
	 */
	doubleSided?: boolean;
}

/** @category Primitives */
export interface MeshFacesProps extends OpenMesh3DProps {
	/** The polygons to draw, as world-space corners in winding order (counter-clockwise seen from outside). */
	faces: MeshFace[];
}

/**
 * Descriptor entries for {@link Mesh3DProps}: `shape3DProps` with `fill`,
 * `stroke` and `light` re-projecting (they set each face's own paint).
 *
 * @category Extending
 */
export const mesh3DProps = Object.freeze({
	...shape3DProps,
	fill: { invalidates: Invalidate.UPDATE },
	stroke: { invalidates: Invalidate.UPDATE },
	light: { invalidates: Invalidate.UPDATE },
});

/**
 * Descriptor entries for {@link OpenMesh3DProps}: `mesh3DProps` plus
 * `doubleSided`, which re-projects.
 *
 * @category Extending
 */
export const openMesh3DProps = Object.freeze({
	...mesh3DProps,
	doubleSided: { default: true, invalidates: Invalidate.UPDATE },
});

/**
 * A face ready to project: its corners and its outward unit normal (from the
 * first three corners), computed once per world rebuild.
 *
 * @category Extending
 */
export interface PreparedFace {
	/** Corners in world units, at least 3, in winding order. */
	points: Point3[];
	/** Unit normal from `(p1 - p0) x (p2 - p0)`. */
	normal: Point3;
}

/** Below this length a normal is rounding error (as in `normalize3`). */
const NO_NORMAL = 1e-9;

/**
 * A face's normal, not normalized: from its first three corners, or, where
 * those span no area, from the widest triangle of the fan about the first. A
 * quad whose corners meet (a surface at its pole) still faces somewhere.
 */
function faceNormal(points: readonly Point3[]): Point3 {
	const from = points[0];
	let widest: Point3 | null = null;
	let length = -1;
	for (let i = 1; i < points.length - 1; i++) {
		const normal = cross3(
			subtract3(points[i], from),
			subtract3(points[i + 1], from),
		);
		const own = Math.hypot(normal.x, normal.y, normal.z);
		if (i === 1 && own > NO_NORMAL) return normal;
		if (widest && !(own > length)) continue;
		widest = normal;
		length = own;
	}
	return widest as Point3;
}

/**
 * The world stage of a mesh: drops faces with fewer than three corners and
 * computes each face's normal (from the first three corners that span an area).
 *
 * @param faces - World-space faces in winding order.
 * @returns The faces with their normals.
 * @category Extending
 */
export function prepareFaces(faces: readonly MeshFace[]): PreparedFace[] {
	const out: PreparedFace[] = [];
	for (const face of faces) {
		const points = face.points;
		if (points.length < 3) continue;
		out.push({ points, normal: normalize3(faceNormal(points)) });
	}
	return out;
}

/**
 * The projection stage of a mesh: culls back faces, projects the rest and
 * shades each by `fill` under `light`. One piece per drawn face, each its own
 * depth item.
 *
 * @param faces - From {@link prepareFaces}.
 * @param camera - The camera to project through.
 * @param props - The mesh's paint and light.
 * @param theme - For the default `fill`.
 * @param doubleSidedDefault - Whether back faces are drawn when `props` has no `doubleSided`.
 * @returns The pieces.
 * @category Extending
 */
export function projectFaces(
	faces: readonly PreparedFace[],
	camera: Camera3DValue,
	props: Readonly<Mesh3DProps & { doubleSided?: boolean }>,
	theme: Theme,
	doubleSidedDefault = false,
): ProjectedPiece[] {
	const doubleSided = props.doubleSided ?? doubleSidedDefault;
	const ambient = props.light?.ambient ?? DEFAULT_AMBIENT;
	const diffuse = props.light?.diffuse ?? DEFAULT_DIFFUSE;
	const lightDir = normalize3(
		props.light?.direction ?? DEFAULT_LIGHT_DIRECTION,
	);
	const base = props.fill ?? theme.palette.accent;
	const stroke = props.stroke ?? "none";
	const eye = camera.ensure().eye;

	const out: ProjectedPiece[] = [];
	for (const face of faces) {
		const { points } = face;
		let normal = face.normal;
		// Cull before projection: faces are wound counter-clockwise from outside.
		if (!isFrontFacing(normal, eye, points[0])) {
			// Flip a back face unless edge-on or one-sided.
			if (!doubleSided || !isFrontFacing(negate3(normal), eye, points[0])) {
				continue;
			}
			normal = negate3(normal);
		}

		const screen: ProjectedPoint[] = [];
		let behind = false;
		for (const point of points) {
			const p = projectPoint(camera, point);
			if (!p) {
				behind = true;
				break;
			}
			screen.push(p);
		}
		// A corner behind the eye skips the whole face; polygon clipping is not done.
		if (behind) continue;

		const intensity = ambient + diffuse * Math.max(0, dot3(normal, lightDir));

		let depthSum = 0;
		for (const p of screen) depthSum += p.depth;

		out.push({
			geometry: { polylines: [[...screen, screen[0]]], closed: true },
			z: depthZ(depthSum / screen.length),
			depth: { world: points, screen, normal },
			style: { fill: toCss(shadeColor(base, intensity)), stroke },
		});
	}
	return out;
}

/**
 * Options for {@link defineMesh3D}.
 *
 * @category Extending
 */
export interface Mesh3DOptions<
	P extends Mesh3DProps & { doubleSided?: boolean },
> {
	/** PascalCase display and codegen name. */
	name: string;
	/** One entry per prop: `...mesh3DProps` plus the face inputs (`Invalidate.GEOMETRY`). */
	props: Shape3DOptions<P, readonly PreparedFace[]>["props"];
	/** The world-space faces, wound counter-clockwise seen from outside. */
	faces: (props: Readonly<P>) => readonly MeshFace[];
	/**
	 * Whether back faces are drawn when the props carry no `doubleSided`
	 * (open meshes expose the prop; closed solids never draw their inside).
	 * @default false
	 */
	doubleSided?: boolean;
}

/**
 * Makes a flat-shaded mesh primitive from a face builder: `meshFaces`,
 * `prism3D`, `cylinder3D` and the polyhedra are all this.
 *
 * @param options - See {@link Mesh3DOptions}.
 * @returns The definition.
 * @category Extending
 */
export function defineMesh3D<P extends Mesh3DProps & { doubleSided?: boolean }>(
	options: Mesh3DOptions<P>,
) {
	const doubleSided = options.doubleSided ?? false;
	return defineShape3D<P, readonly PreparedFace[]>({
		name: options.name,
		props: options.props,
		world: (props) => prepareFaces(options.faces(props)),
		project: (faces, camera, props, theme) =>
			projectFaces(faces, camera, props, theme, doubleSided),
	});
}

const NO_FACES: MeshFace[] = [];

/**
 * Draws world-space polygons as flat-shaded faces: the engine under the solids
 * and surfaces, usable for your own mesh. Faces are drawn from both sides by
 * default, or only from the counter-clockwise side with `doubleSided: false`,
 * and take part in the camera's depth sort; intersecting faces are not split.
 * An explicit `zIndex` takes the mesh out of the sort.
 *
 * @example
 * ```ts
 * import { meshFaces } from "@sophistry/core";
 *
 * const triangle = meshFaces.create({
 * 	faces: [{ points: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }] }],
 * 	fill: "tomato",
 * });
 * ```
 *
 * @see {@link MeshFace}
 * @category 3D
 */
export const meshFaces = defineMesh3D<MeshFacesProps>({
	name: "MeshFaces",
	doubleSided: true,
	props: {
		...openMesh3DProps,
		faces: { default: NO_FACES, invalidates: Invalidate.GEOMETRY },
	},
	faces: (props) => props.faces ?? NO_FACES,
});
