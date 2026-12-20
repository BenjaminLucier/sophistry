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
export {
	DecimalNumberNode,
	decimalNumber,
	decimalNumberProps,
	integer,
	VariableNode,
	variable,
	variableProps,
} from "./decimal-number.js";
export type {
	FormattedNumber,
	GlyphLayoutOptions,
	GlyphRun,
	GlyphSlot,
	NumberFormat,
	SlotKind,
} from "./digits.js";
export { formatDecimal, layoutGlyphs, MINUS } from "./digits.js";
export {
	boxPolyline,
	leftEdgeOf,
	TextLayoutNode,
} from "./text-layout.js";
export type { BulletedListProps, TitleProps } from "./text-presets.js";
export {
	BulletedListNode,
	bulletedList,
	bulletedListProps,
	TitleNode,
	title,
	titleProps,
} from "./text-presets.js";
