/**
 * Gesture arithmetic behind `rangeBrush` and `chartZoom`: brush drags and
 * wheel resizes, and zoom, pan and box zoom over a chart's coordinate
 * system and range tracks. Components wire these to pointer, wheel and keys.
 *
 * The coordinate system is read through a getter on every gesture step: a
 * chart publishes a new one whenever its ranges change, so a gesture never
 * holds on to a stale one.
 */

export type { BrushCell, ChartZoomBox } from "./brush-core.js";
export { WHEEL_LINE, WHEEL_PAGE } from "./brush-core.js";
export type { BrushAxis } from "./brush-range.js";
export {
	boxBrushDrags,
	brushDrags,
	brushWheel,
} from "./brush-range.js";
export { chartZoomActions, chartZoomDrag } from "./brush-zoom.js";
