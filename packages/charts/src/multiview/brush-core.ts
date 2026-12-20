/**
 * Shared types and constants for the brush and chart-zoom gesture helpers.
 */

import type { Animatable, CoordinateSystem, Readable } from "@sophistry/core";
import type { Point } from "@sophistry/core/geometry";

export type BrushCell = Readable<number> & Animatable<number>;

/**
 * A drag-to-zoom rectangle, in the plot's local scene units: its two
 * corners and which axes it zooms (a thin box zooms only along its length).
 *
 * @category Charts
 */
export interface ChartZoomBox {
	a: Point;
	b: Point;
	x: boolean;
	y: boolean;
}

/** Where the coordinate system comes from: read on every use. */
export type CoordsSource = () => CoordinateSystem;

/** CSS pixels a wheel `deltaMode` of lines or pages is worth, as `panZoom` reads them. */
export const WHEEL_LINE = 16;
export const WHEEL_PAGE = 400;
/** CSS pixels a press may move and still be a tap (the driver's slop). */
export const TAP_SLOP = 8;

/** An axis of a chart, `"x"` or `"y"`. */
export type Axis = "x" | "y";
