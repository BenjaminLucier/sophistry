/**
 * The bake step: authored geometry to scene-unit spec data. Folds a shape's
 * local transform onto the enclosing `<Group>`/`<LinearTransform>` chain, maps
 * polylines, curves and gradient frames through it, and resolves
 * theme-defaulted stroke and text styles.
 */

import type { Point } from "../geometry/index.js";
import type { Matrix } from "../geometry/transform.js";
import { scaleFactorOf } from "../geometry/transform.js";
import type { Theme } from "../themes/types.js";
import type { ShapeGeometry } from "./bake-shape.js";
import {
	bakeCurvePaths,
	bakeLocalTransform,
	bakeMatrix,
	bakePaintFrame,
	bakePolylines,
	bakeShapeSpec,
	derivePolylines,
	resolveWrite,
} from "./bake-shape.js";
import { bakeStrokeStyle, type StrokeStyleInput } from "./bake-style.js";
import type { ClipRegion, ShapeSpec } from "./types.js";

export * from "./bake-shape.js";
export * from "./bake-style.js";
export * from "./bake-text.js";

/**
 * A snapshot of the ambient space `bake()` needs — the non-reactive counterpart of `SceneSpaceValue`.
 *
 * @category Baking
 */
export interface BakeSpace {
	/** Local units → scene units, accumulated through every enclosing `<Group>`. No camera. */
	matrix: Matrix;
	/** Overrides `scaleFactorOf(matrix)` for stroke/dash conversion — see `SceneSpaceValue.penScale`. */
	penScale?: number;
	/** Opacity inherited from enclosing groups, 0..1. */
	opacity: number;
	/** Clip regions from enclosing `<Group clip>`s, in scene units. Omitted: none. */
	clip?: readonly ClipRegion[];
	/** Design pixels per local unit for enclosing `lengthUnit` groups. Defaults to 1. */
	lengthScale?: number;
}

/**
 * The transform inputs to {@link bake}: a shape's local TRS plus a resolved `place` offset.
 *
 * @category Baking
 */
export interface BakeTransform {
	/** Translation in scene units. */
	x?: number;
	/** Translation in scene units. */
	y?: number;
	/** Radians, anticlockwise (y up). */
	rotation?: number;
	/** Uniform scale factor. */
	scale?: number;
	/** Pivot. Defaults to the centre of the shape's box. */
	origin?: Point;
	/** A resolved `Placement` delta (`readDelta(props.place)`), already unwrapped — `bake()` takes no `Placement` itself, since unwrapping one is the job via `scene/core/internal.ts`. */
	place?: Point;
}

/**
 * The whole bake pipeline, composed and run once without reactivity:
 * `bakeLocalTransform`, `bakeMatrix`, `bakePolylines`/`bakeCurvePaths`,
 * `bakeStrokeStyle`, `bakeShapeSpec`. `ShapeNode` runs the same steps as
 * separate memos; this is for tests and non-reactive producers.
 *
 * @param geometry - Shape geometry.
 * @param space - The ambient transform and opacity; see {@link BakeSpace}.
 * @param style - Authored stroke and fill style.
 * @param theme - Supplies style defaults.
 * @param options - Node `id`, `zIndex`, `progress` (0..1, default 1), `visible`, and the local transform.
 * @returns The scene-space spec, or null when hidden or fully unrevealed with no fill.
 *
 * @category Baking
 */
export function bake(
	geometry: ShapeGeometry,
	space: BakeSpace,
	style: StrokeStyleInput,
	theme: Theme,
	options: {
		id: number;
		zIndex?: number;
		progress?: number;
		visible?: boolean;
	} & BakeTransform,
): ShapeSpec | null {
	if (options.visible === false) return null;

	const flat = derivePolylines(geometry);
	const placeDelta = options.place ?? { x: 0, y: 0 };
	const local = bakeLocalTransform(
		{
			x: options.x,
			y: options.y,
			rotation: options.rotation,
			scale: options.scale,
			origin: options.origin,
		},
		placeDelta,
		() => flat,
		geometry.offset,
	);
	const matrix = bakeMatrix(space.matrix, local);
	const polylines = bakePolylines(flat, matrix);
	const curvePaths = bakeCurvePaths(geometry.curvePaths, matrix);
	const penScale = space.penScale ?? scaleFactorOf(matrix);
	const resolvedStyle = bakeStrokeStyle(
		style,
		theme,
		penScale,
		space.opacity,
		() => bakePaintFrame(flat, matrix),
		space.lengthScale,
	);

	const progress = options.progress ?? 1;
	if (progress <= 0 && (resolvedStyle.fillOpacity <= 0 || !resolvedStyle.fill))
		return null;

	return bakeShapeSpec({
		id: options.id,
		zIndex: options.zIndex,
		polylines,
		closed: geometry.closed,
		fillFrom: geometry.fillFrom,
		fillRings: geometry.fillRings,
		write: resolveWrite(geometry.write, penScale),
		curvePaths,
		style: resolvedStyle,
		progress: Math.min(1, Math.max(0, progress)),
		clip: space.clip,
	});
}
