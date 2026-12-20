/**
 * Labels: numbers as scene objects (`decimalNumber`, `integer`, `variable`,
 * with the formatting and glyph layout under them) and text presets
 * (`bulletedList`, `title`). `text` and `defineText` live with the text node
 * kind in `scene/text.ts`.
 */

export type {
	DecimalNumberProps,
	DigitSlot,
	DigitStyle,
	IntegerProps,
	VariableProps,
} from "./decimal-number.js";
export { decimalNumber, integer, variable } from "./decimal-number.js";
export type {
	FormattedNumber,
	GlyphRun,
	GlyphSlot,
	NumberFormat,
} from "./digits.js";
export { formatDecimal, layoutGlyphs, MINUS } from "./digits.js";
export {
	boxPolyline,
	leftEdgeOf,
	TextLayoutNode,
} from "./text-layout.js";
export type { BulletedListProps, TitleProps } from "./text-presets.js";
export { bulletedList, title, titleProps } from "./text-presets.js";
