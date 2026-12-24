/**
 * The interpolator registry (`resolveInterpolator`): what "halfway between"
 * means for numbers, points, colours, matrices, polylines and curve paths, as
 * a `Name | Function` resolved like easings. Entries accept progress outside
 * 0..1; colours clamp to valid CSS, everything else extrapolates linearly.
 */

import { interpolate as d3Interpolate } from "d3-interpolate";
import type { ColorSpace } from "../color/index.js";
import { colorInterpolator, toCss } from "../color/index.js";
import type { CurvePath, Point, Polyline } from "../geometry/index.js";
import { lerpCurvePath, lerpPolyline } from "../geometry/lerp.js";
import { createResolver } from "../geometry/resolver.js";
import type { Matrix } from "../geometry/transform.js";
import { lerpMatrix } from "../geometry/transform.js";
import type { Point3 } from "../geometry3d/mat.js";
import type { Interpolator } from "./interpolate.js";
import { lerp, lerpPoint, lerpPoint3 } from "./interpolate.js";

/** Linear between two numbers. */
const numberInterpolator: Interpolator<number> = (a, b) => (t) => lerp(a, b, t);

/**
 * Names of the built-in interpolators in {@link interpolators}.
 *
 * @category Tracks & clocks
 */
export type InterpolatorName =
	"number" | "point" | "point3" | "color" | "matrix" | "polyline" | "curvePath";

/**
 * Lerps a `Point` — `x`/`y` independently, same as `lerpPoint`.
 *
 * @category Interpolators
 */
export const pointInterpolator: Interpolator<Point> = (a, b) => (t) =>
	lerpPoint(a, b, t);

/**
 * Lerps a `Point3` — `x`/`y`/`z` independently, same as `lerpPoint3`.
 *
 * @category Interpolators
 */
export const point3Interpolator: Interpolator<Point3> = (a, b) => (t) =>
	lerpPoint3(a, b, t);

/**
 * Lerps a `Matrix` component-wise — the straight line between two affine
 * transforms, not a decomposed rotate/scale/translate blend. Thin wrapper
 * around `geometry/transform.ts`'s `lerpMatrix`, the canonical
 * implementation (`lerp`/`lerpPoint`/`lerpPoint3` live in `geometry/` for the
 * same reason — see `geometry/lerp.ts`'s module doc — and `geometry/
 * transform.ts` is where a `Matrix` itself is defined, so its own lerp
 * belongs beside it rather than reimplemented here); this file just gives it
 * the `Interpolator<Matrix>` shape the registry below expects. See
 * `lerpMatrix`'s own doc for the well-known artefact that comes with a
 * component-wise blend: blending through more than a right-angle rotation
 * visibly squashes the plane flat at the midpoint. That is a property of the
 * straight line between two matrices, not a bug in either function.
 *
 * @category Interpolators
 */
export const matrixInterpolator: Interpolator<Matrix> = (from, to) => (t) =>
	lerpMatrix(from, to, t);

/**
 * Lerps two *already-matched* polylines vertex-for-vertex; throws when the
 * vertex counts differ. The body is `geometry/lerp.ts`'s `lerpPolyline`, so
 * `geometry/morph.ts` shares it without importing up into `tween/`.
 *
 * @category Interpolators
 */
export const polylineInterpolator: Interpolator<Polyline> = lerpPolyline;

/**
 * Lerps two *already-matched* `CurvePath`s control-point-for-control-point;
 * throws when the segment counts differ. The body is `geometry/lerp.ts`'s
 * `lerpCurvePath` (see there for how `closed` snaps).
 *
 * @category Interpolators
 */
export const curvePathInterpolator: Interpolator<CurvePath> = lerpCurvePath;

/**
 * Builds a CSS-string interpolator over `color/`'s `colorInterpolator`,
 * for a given colour space. `"rgb"` is the default; `"oklch"` is the
 * perceptually-uniform space worth reaching for deliberately — see
 * `color/convert.ts`'s module doc for why a blue→yellow ramp through RGB
 * dips through a muddy grey-brown at its midpoint and OKLCH doesn't.
 *
 * Progress outside 0..1 extrapolates in the chosen space and the result is
 * clamped to a displayable colour (channels 0..255, alpha 0..1), so a spring
 * overshooting through a colour stays valid CSS.
 *
 * Not auto-detected from bare strings by `detectInterpolator`/`auto` below —
 * see that function's doc for why guessing "this string is a colour" from
 * shape alone is the wrong default.
 *
 * @category Interpolators
 */
export function cssColorInterpolator(
	colorSpace: ColorSpace = "rgb",
): Interpolator<string> {
	// Endpoints are parsed/converted once per (a, b), when the sampler is built
	// — not once per frame, which is what calling `mixColor` here would do.
	return (a, b) => {
		const lerp = colorInterpolator(a, b, { colorSpace });
		return (t) => toCss(lerp(t));
	};
}

/**
 * The frozen map of built-in interpolators `resolveInterpolator` looks names up in. Custom ones are passed as functions.
 *
 * @category Tracks & clocks
 */
export const interpolators: Readonly<{
	number: Interpolator<number>;
	point: Interpolator<Point>;
	point3: Interpolator<Point3>;
	color: Interpolator<string>;
	matrix: Interpolator<Matrix>;
	polyline: Interpolator<Polyline>;
	curvePath: Interpolator<CurvePath>;
}> = Object.freeze({
	number: numberInterpolator,
	point: pointInterpolator,
	point3: point3Interpolator,
	color: cssColorInterpolator(),
	matrix: matrixInterpolator,
	polyline: polylineInterpolator,
	curvePath: curvePathInterpolator,
});

const interpolatorResolver = createResolver<Interpolator<unknown>>(
	"interpolator",
	interpolators as unknown as Record<string, Interpolator<unknown>>,
);

/**
 * A name is sugar for a function — `resolveEasing`, for interpolators.
 * Returns `undefined` for `undefined` input rather than a fallback, because
 * the caller (`tween()`, `driveTrack`) already has its own fallback (`auto`)
 * and a fixed default here would just be a second, shadowing one.
 *
 * @category Interpolators
 */
export function resolveInterpolator<T>(
	spec: Interpolator<T> | InterpolatorName | undefined,
): Interpolator<T> | undefined {
	if (spec === undefined) return undefined;
	return interpolatorResolver.resolve(
		spec as Interpolator<unknown> | string,
	) as unknown as Interpolator<T>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNum(value: unknown): value is number {
	return typeof value === "number";
}

function isPoint3(value: unknown): value is Point3 {
	return (
		isPlainObject(value) && isNum(value.x) && isNum(value.y) && isNum(value.z)
	);
}

function isPoint(value: unknown): value is Point {
	return (
		isPlainObject(value) && isNum(value.x) && isNum(value.y) && !("z" in value)
	);
}

function isMatrix(value: unknown): value is Matrix {
	return (
		isPlainObject(value) &&
		isNum(value.a) &&
		isNum(value.b) &&
		isNum(value.c) &&
		isNum(value.d) &&
		isNum(value.e) &&
		isNum(value.f)
	);
}

function isCurvePath(value: unknown): value is CurvePath {
	return (
		isPlainObject(value) &&
		isPlainObject(value.start) &&
		Array.isArray(value.segments) &&
		typeof value.closed === "boolean"
	);
}

function isPolyline(value: unknown): value is Polyline {
	return (
		Array.isArray(value) &&
		value.every((p) => isPlainObject(p) && isNum(p.x) && isNum(p.y))
	);
}

/**
 * Shape-detects `a`/`b` and returns the matching registry interpolator, or
 * `undefined` if nothing fits — the "first" half of `auto`'s two-stage
 * dispatch (registry, then d3's structural fallback).
 *
 * Deliberately does **not** try to detect colour strings. Every CSS colour
 * is also just a string, and every arbitrary string that happens to parse
 * (`d3-color` is lenient) is not a colour a caller meant to blend through a
 * particular space — routing every string through `cssColorInterpolator`'s
 * `rgba(...)` output would also silently change the format `auto`
 * produces for the plain hex/`rgb()` case (d3's own colour
 * detection, not this registry's). Colour space is a deliberate choice, not
 * a shape to be inferred — pick it explicitly via `colorTo`'s `colorSpace` option
 * or `resolveInterpolator("color")`.
 *
 * @category Interpolators
 */
export function detectInterpolator<T>(a: T, b: T): Interpolator<T> | undefined {
	if (typeof a === "number" && typeof b === "number") {
		return numberInterpolator as unknown as Interpolator<T>;
	}
	if (isPoint3(a) && isPoint3(b)) {
		return point3Interpolator as unknown as Interpolator<T>;
	}
	if (isMatrix(a) && isMatrix(b)) {
		return matrixInterpolator as unknown as Interpolator<T>;
	}
	if (isCurvePath(a) && isCurvePath(b)) {
		return curvePathInterpolator as unknown as Interpolator<T>;
	}
	if (isPoint(a) && isPoint(b)) {
		return pointInterpolator as unknown as Interpolator<T>;
	}
	if (isPolyline(a) && isPolyline(b)) {
		return polylineInterpolator as unknown as Interpolator<T>;
	}
	return undefined;
}

/**
 * d3's structural interpolator — numbers, colours, arrays, objects. The
 * fallback `auto` reaches for once the registry above has nothing to offer.
 *
 * d3 builds each object, array or date once and mutates it on every sample. A
 * track compares by identity, so the same object written again would look like
 * no change, and a value read earlier would change under its reader; every
 * sample is therefore copied, at every depth.
 */
function structuralInterpolator<T>(a: T, b: T): (t: number) => T {
	// d3's overloads are written per input kind; ours is deliberately generic.
	const structural = d3Interpolate as (
		a: unknown,
		b: unknown,
	) => (t: number) => unknown;
	const sample = structural(a, b);
	return ((t: number) => {
		return copySample(sample(t));
	}) as (t: number) => T;
}

/** A deep copy of what d3 returns: primitives, dates, typed arrays, arrays and plain objects. */
function copySample(value: unknown): unknown {
	if (typeof value !== "object" || value === null) return value;
	if (Array.isArray(value)) return value.map(copySample);
	if (value instanceof Date) return new Date(value);
	if (ArrayBuffer.isView(value)) return (value as Float64Array).slice();
	const copy: Record<string, unknown> = {};
	for (const [key, entry] of Object.entries(value))
		copy[key] = copySample(entry);
	return copy;
}

/**
 * `tween()`'s default interpolator: dispatches through the registry first
 * (a `Point` gets `lerpPoint`, a `Matrix` gets a real affine blend, and so
 * on), and falls back to d3's structural interpolator — each sample
 * a fresh copy — for anything the registry doesn't recognise
 * (plain numeric arrays, ad hoc objects, colour strings).
 *
 * @category Tracks & clocks
 */
export function auto<T>(a: T, b: T): (t: number) => T {
	const detected = detectInterpolator(a, b);
	if (detected) return detected(a, b);
	return structuralInterpolator(a, b);
}
