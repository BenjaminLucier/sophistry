import type { Point } from "../geometry/index.js";
import type { CoordinateSystem } from "./coords.js";

/**
 * Half-width of the tangent's central difference, as a fraction of the x
 * extent. Small enough to be a tangent, large enough that `function` is evaluated at
 * two genuinely different doubles either side of `x`.
 */
const DEFAULT_TANGENT_DX = 1e-4;

/**
 * The scene-unit point on the curve `y = f(x)` — Manim's `input_to_graph_point`.
 *
 * @example
 * ```ts
 * import { createCartesianCoords, inputToGraphPoint } from "@sophistry/core";
 *
 * const coords = createCartesianCoords({
 * 	xRange: [-3, 3],
 * 	yRange: [-2, 2],
 * 	width: 6,
 * 	height: 4,
 * 	center: { x: 0, y: 0 },
 * });
 * const top = inputToGraphPoint(coords, (x) => x * x, 2); // scene point of (2, 4)
 * ```
 *
 * @param coords - The coordinate system (for example `coordsOf(axesNode)`).
 * @param f - The curve, in data coordinates.
 * @param x - The input, in data units.
 * @returns `coords.coordsToPoint(x, f(x))`, in scene units.
 *
 * @category Bounds & hit math
 */
export function inputToGraphPoint(
	coords: CoordinateSystem,
	f: (x: number) => number,
	x: number,
): Point {
	return coords.coordsToPoint(x, f(x));
}

/**
 * The difference quotient over `[x, x + dx]`, in **data** units — the slope a
 * scene means when it writes Δy/Δx on a triangle. Independent of the axes, so
 * it takes no coordinate system.
 *
 * @example
 * ```ts
 * import { slopeOfSecant } from "@sophistry/core";
 *
 * slopeOfSecant((x) => x * x, 1, 0.5); // 2.5
 * ```
 *
 * @param f - The function, in data coordinates.
 * @param x - Left input.
 * @param dx - Step in data units.
 * @returns `(f(x + dx) - f(x)) / dx`, or `NaN` when `dx` is 0.
 *
 * @category Bounds & hit math
 */
export function slopeOfSecant(
	f: (x: number) => number,
	x: number,
	dx: number,
): number {
	return dx === 0 ? Number.NaN : (f(x + dx) - f(x)) / dx;
}

/**
 * The tangent's angle at `x`, in scene units (Manim's `angle_of_tangent`), from
 * a central difference; `NaN` in gives `NaN` out.
 *
 * @example
 * ```ts
 * import { angleOfTangent, createCartesianCoords } from "@sophistry/core";
 *
 * const coords = createCartesianCoords({
 * 	xRange: [-3, 3],
 * 	yRange: [-2, 2],
 * 	width: 6,
 * 	height: 4,
 * 	center: { x: 0, y: 0 },
 * });
 * const angle = angleOfTangent(coords, Math.sin, 0); // π/4 on square axes
 * ```
 *
 * @param coords - The coordinate system the curve is drawn in.
 * @param f - The curve, in data coordinates.
 * @param x - Input at which to take the tangent, in data units.
 * @param dx - Width of the central difference in data units. Defaults to 1e-4 of the x extent.
 * @returns The angle in radians, anticlockwise from scene +x.
 *
 * @category Bounds & hit math
 */
export function angleOfTangent(
	coords: CoordinateSystem,
	f: (x: number) => number,
	x: number,
	dx?: number,
): number {
	const range = coords.xRange();
	const h = dx ?? Math.abs(range[1] - range[0]) * DEFAULT_TANGENT_DX;
	const before = inputToGraphPoint(coords, f, x - h / 2);
	const after = inputToGraphPoint(coords, f, x + h / 2);
	return Math.atan2(after.y - before.y, after.x - before.x);
}
