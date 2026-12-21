/**
 * Rich text content model: styled spans, inline scene nodes, inherited text
 * style context and plain-text flattening.
 */

import type { ColorSpec } from "../themes/roles.js";
import { createContextKey } from "./context.js";
import type { ContextKey, SceneNode } from "./types.js";

/**
 * A run of text with its own style. Anything it leaves out comes from the
 * text node's props.
 *
 * @category Text & numbers
 */
export interface TextSpan {
	text: string;
	/** Font size in the node's units. */
	fontSize?: number;
	color?: ColorSpec;
	fontFamily?: string;
	fontWeight?: string | number;
	italic?: boolean;
	letterSpacing?: number;
	/** Multiplied with the node's opacity. */
	opacity?: number;
	/** A line under the run, in its colour. */
	underline?: boolean;
	/** A line through the run, in its colour. */
	strikethrough?: boolean;
	/** A colour behind the run. */
	highlight?: ColorSpec;
}

/**
 * A scene node set into a line of text like one wide glyph: a formula in a
 * sentence, a dot in a legend. It keeps scene units (scaled with the text's
 * group), lines break around it as around a word, and its line grows to hold
 * it. The text owns it: dropped from the text, it is disposed.
 *
 * @category Text & numbers
 */
export interface TextInline {
	inline: SceneNode;
	/**
	 * How far above the node's bottom edge the text's baseline crosses it,
	 * in the node's units. Omitted, the node is centred on the text, a
	 * little above the baseline.
	 */
	baseline?: number;
}

/**
 * What a text node draws: a string, or strings, {@link TextSpan}s and
 * {@link TextInline} nodes in reading order. `"\n"` starts a new line.
 *
 * @category Text & numbers
 */
export type RichText = string | readonly (string | TextSpan | TextInline)[];

/** Where an inline node is centred when it gives no baseline, in ems above the baseline. */
export const INLINE_MIDDLE = 0.3;

export function isInline(
	part: string | TextSpan | TextInline,
): part is TextInline {
	return typeof part !== "string" && "inline" in part;
}

/**
 * Text style a container hands down to the text inside it (a box's text
 * properties). A text node's own props win; what it leaves unset comes from
 * here, then from the theme.
 *
 * @category Text & numbers
 */
export interface InheritedTextStyle {
	color?: ColorSpec;
	fontSize?: number;
	fontFamily?: string;
	fontWeight?: string | number;
	italic?: boolean;
	letterSpacing?: number;
	lineHeight?: number;
	textAlign?: CanvasTextAlign;
	underline?: boolean;
	strikethrough?: boolean;
}

/**
 * The {@link InheritedTextStyle} for a subtree, or null where nothing hands
 * one down.
 *
 * @category Text & numbers
 */
export const textStyleContext: ContextKey<InheritedTextStyle | null> =
	createContextKey<InheritedTextStyle | null>("textStyle", null);

/** Every run's text together. */
export function plainText(content: RichText): string {
	if (typeof content === "string") return content;
	return content
		.map((part) =>
			typeof part === "string" ? part : isInline(part) ? "" : part.text,
		)
		.join("");
}
