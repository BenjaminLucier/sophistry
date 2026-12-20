/**
 * Shape-node style and outline helpers: gradient paint frames, scaled
 * styles and the cached local outline object.
 */

import type { CurvePath, Matrix, Point, Polyline } from "../geometry/index.js";
import type { ShapeGeometry } from "../spec/bake.js";
import {
	type bakeCurvePaths,
	type bakePolylines,
	flattenCurves,
} from "../spec/bake.js";
import type { PaintSpec } from "../spec/gradient.js";
import { isGradientSpec } from "../spec/gradient.js";
import type { ClipRegion, ShapeSpec, StrokeStyle } from "../spec/types.js";

/** A gradient whose endpoints are scene coordinates rather than fractions of the shape's box. */
export function sceneGradient(paint: PaintSpec | undefined): boolean {
	return paint !== undefined && isGradientSpec(paint) && paint.units !== "bbox";
}

/** `style` with its lengths in scene units for a matrix of this scale. */
export function scaleStyle(style: StrokeStyle, scale: number): StrokeStyle {
	if (scale === 1) return style;
	return {
		...style,
		strokeWidth: style.strokeWidth * scale,
		dash: style.dash ? style.dash.map((d) => d * scale) : null,
		dashOffset: style.dashOffset * scale,
	};
}

/** Whether a style paints with a gradient (whose endpoints depend on the frame). */
export function hasGradient(style: StrokeStyle): boolean {
	return (
		(typeof style.stroke !== "string" && style.stroke !== null) ||
		(typeof style.fill !== "string" && style.fill !== null)
	);
}

/** Last inputs and result of a shape's local TRS. */
export interface LocalTransformCache {
	shape: ShapeGeometry;
	x: number | undefined;
	y: number | undefined;
	rotation: number | undefined;
	scale: number | undefined;
	origin: Point | undefined;
	placeX: number;
	placeY: number;
	offsetX: number | undefined;
	offsetY: number | undefined;
	matrix: Matrix | null;
}

/** Last inputs and result of the composed matrix. */
export interface MatrixCache {
	space: Matrix;
	local: Matrix | null;
	matrix: Matrix;
}

/** Last inputs and result of the scaled style. */
export interface ScaledStyleCache {
	base: StrokeStyle;
	scale: number;
	style: StrokeStyle;
}

/** Last inputs and result of the resolved write-on. */
export interface WriteCache {
	source: ShapeGeometry["write"];
	scale: number;
	write: ShapeSpec["write"];
}

/** Last inputs and result of the spec. */
export interface SpecCache {
	shape: ShapeGeometry;
	style: StrokeStyle;
	matrix: Matrix;
	write: ShapeSpec["write"];
	progress: number;
	zIndex: number | undefined;
	clip: readonly ClipRegion[] | undefined;
	transformed: boolean;
	spec: ShapeSpec;
}

/** Caches of the baked-geometry path, which most shapes never take. */
export interface BakedCaches {
	sceneStyle: (
		base: StrokeStyle,
		matrix: Matrix,
		scale: number,
		opacity: number,
		shape: ShapeGeometry,
	) => StrokeStyle;
	lines: typeof bakePolylines;
	curves: typeof bakeCurvePaths;
}

/**
 * A spec's `local`: the outline as authored plus the matrix. `polylines` is a
 * getter on the class, so a curve outline is flattened only when something
 * reads it (a hover, a focus ring), and building one per frame costs a plain
 * allocation: an object literal with a getter is defined through the
 * runtime, about twenty times slower, and every animated shape makes one
 * per frame.
 */
export class LocalOutline {
	readonly curvePaths: CurvePath[] | undefined;
	readonly transform: Matrix;
	private readonly outline: Polyline[] | undefined;

	constructor(
		outline: Polyline[] | undefined,
		curvePaths: CurvePath[] | undefined,
		transform: Matrix,
	) {
		this.outline = outline;
		this.curvePaths = curvePaths;
		this.transform = transform;
	}

	get polylines(): Polyline[] {
		return this.outline ?? flattenCurves(this.curvePaths ?? []);
	}
}
