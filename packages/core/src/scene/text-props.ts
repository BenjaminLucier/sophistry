/**
 * Text node props and definition options: the shared prop vocabulary, its
 * descriptor and the contract for `defineText` definitions.
 */

import type { Point } from "../geometry/index.js";
import type { InteractionProps } from "../interact/types.js";
import type { KeepInside, TextAnchor, TextOffset } from "../spec/anchor.js";
import type { TextHalo } from "../spec/bake.js";
import type { Placement } from "../spec/layout.js";
import type { ColorSpec } from "../themes/roles.js";
import type { LengthUnit } from "./context.js";
import { Invalidate } from "./context.js";
import { interactionProps } from "./interaction-props.js";
import type { RichText } from "./text-content.js";
import type { PropsDescriptor } from "./types.js";

/**
 * Props every text node accepts, besides what gives it its string.
 *
 * @category Text & numbers
 */
export interface TextProps extends InteractionProps {
	/**
	 * Where a placement function put this text: the one prop a `Placement`
	 * fits, and how captions take part in layout. Adds to `x`/`y`.
	 */
	place?: Placement;
	/**
	 * Anchor x: scene units, or a data x inside `axes`, `numberPlane` and
	 * `complexPlane`.
	 * @default 0
	 */
	x?: number;
	/**
	 * Anchor y: scene units (up is positive on a y-up stage), or a data y inside
	 * `axes`, `numberPlane` and `complexPlane`.
	 * @default 0
	 */
	y?: number;
	/**
	 * The position as one point, which wins over `x`/`y` and can be bound to a
	 * `Readable` point (`at={dot.center}`). Like `x`/`y`, a data point inside
	 * an `axes`; `offset` and `keepInside` padding stay in scene units.
	 */
	at?: Point;
	/**
	 * Which point of the text's box sits on the position (`at`, or `x`/`y`):
	 * `"left"` puts the middle of the left edge there, so the text extends to
	 * the right. One of `"center"`, `"left"`, `"right"`, `"top"`, `"bottom"`,
	 * `"top-left"`, `"top-right"`, `"bottom-left"`, `"bottom-right"`. Replaces
	 * `align` and `baseline`. Without it, `align` and `baseline` place the
	 * text. The box of a line is as tall as its font size, whatever its
	 * letters, so a new string keeps its baseline.
	 */
	anchor?: TextAnchor;
	/**
	 * How far the text stands off its position: a number is a gap in scene
	 * units, away from the position along the side the anchor names (with
	 * `anchor: "left"` the text moves right); a vector `{ x, y }` is a
	 * displacement as given.
	 */
	offset?: TextOffset;
	/**
	 * Shifts the text back inside the stage, or inside its nearest clip area,
	 * when its box, or an accent above it, would run past an edge. `true`, or
	 * `{ padding }` to leave room at the edge. Text larger than the area is centred on it.
	 */
	keepInside?: boolean | KeepInside;
	/** Font size in scene units (not pixels). Defaults to the theme's font size. */
	fontSize?: number;
	/**
	 * Text colour: a CSS string or a `Color` such as `BLUE`. Defaults to the
	 * theme foreground. Text takes a single `color`, not `fill`/`stroke`.
	 */
	color?: ColorSpec;
	/** CSS font family. Defaults to the theme's. */
	fontFamily?: string;
	/**
	 * CSS font weight.
	 * @default 500
	 */
	fontWeight?: string | number;
	/**
	 * Italic text.
	 * @default false
	 */
	italic?: boolean;
	/**
	 * Horizontal alignment of the text relative to the anchor.
	 * @default `"center"`
	 */
	align?: CanvasTextAlign;
	/**
	 * Vertical alignment of the text relative to the anchor.
	 * @default `"middle"`
	 */
	baseline?: CanvasTextBaseline;
	/** Radians, about the anchor; positive is counter-clockwise on a y-up stage. */
	rotation?: number;
	/**
	 * Extra space between characters.
	 * @default 0
	 */
	letterSpacing?: number;
	/**
	 * What the text's sizes (`fontSize`, `letterSpacing`, `width`) are
	 * measured in: `"scene"` for scene units, `"px"` for design pixels (a
	 * scene is 1920 wide). Its `x`/`y` stay in the parent's units. Omitted,
	 * the text uses its surroundings' unit.
	 */
	lengthUnit?: LengthUnit;
	/**
	 * Wrap lines at this width, in the node's units. Omitted, only newlines
	 * break. `align` places the block on the anchor and each line within it.
	 */
	width?: number;
	/**
	 * Where lines sit within a multi-line block. Defaults to `align`, so a
	 * left-anchored block is left-aligned; a centred block of left-aligned
	 * lines takes `align: "center", textAlign: "left"`.
	 */
	textAlign?: CanvasTextAlign;
	/**
	 * Line height, as a multiple of the largest font size on each line.
	 * @default 1.3
	 */
	lineHeight?: number;
	/** A line under the text, in its colour. */
	underline?: boolean;
	/** A line through the text, in its colour. */
	strikethrough?: boolean;
	/**
	 * Opacity 0..1, multiplied with enclosing groups.
	 * @default 1
	 */
	opacity?: number;
	/**
	 * An outline in the background colour around the glyphs, so the text
	 * reads over whatever is under it: `true` for the defaults, or a
	 * {@link TextHalo}. Defaults to none.
	 */
	halo?: boolean | TextHalo;
	/**
	 * Left-to-right reveal, 0..1: written glyph by glyph, each glyph fading in
	 * whole, since Canvas2D can't trim a glyph outline (and a glyph cut
	 * partway would read as another letter).
	 */
	progress?: number;
	/**
	 * Paint order; higher draws later.
	 * @default 0
	 */
	zIndex?: number;
	/**
	 * `false` hides the text.
	 * @default true
	 */
	visible?: boolean;
}

/**
 * Descriptor entries for every {@link TextProps} key.
 *
 * @category Text & numbers
 */
export const textProps: PropsDescriptor<TextProps> = Object.freeze({
	...interactionProps,
	place: { invalidates: Invalidate.TRANSFORM },
	x: { default: 0, invalidates: Invalidate.TRANSFORM },
	y: { default: 0, invalidates: Invalidate.TRANSFORM },
	at: { invalidates: Invalidate.TRANSFORM },
	anchor: { invalidates: Invalidate.STYLE | Invalidate.TRANSFORM },
	offset: { invalidates: Invalidate.TRANSFORM },
	keepInside: { invalidates: Invalidate.TRANSFORM },
	rotation: {
		default: 0,
		invalidates: Invalidate.TRANSFORM,
	},
	fontSize: { invalidates: Invalidate.STYLE },
	color: { invalidates: Invalidate.STYLE },
	fontFamily: { invalidates: Invalidate.STYLE },
	fontWeight: { default: 500, invalidates: Invalidate.STYLE },
	italic: { default: false, invalidates: Invalidate.STYLE },
	align: { default: "center", invalidates: Invalidate.STYLE },
	baseline: { default: "middle", invalidates: Invalidate.STYLE },
	letterSpacing: {
		default: 0,
		invalidates: Invalidate.STYLE,
	},
	lengthUnit: { invalidates: Invalidate.STYLE },
	width: { invalidates: Invalidate.GEOMETRY },
	textAlign: { invalidates: Invalidate.GEOMETRY },
	lineHeight: { default: 1.3, invalidates: Invalidate.GEOMETRY },
	opacity: { default: 1, invalidates: Invalidate.STYLE },
	halo: { invalidates: Invalidate.STYLE },
	underline: { invalidates: Invalidate.GEOMETRY },
	strikethrough: { invalidates: Invalidate.GEOMETRY },
	progress: { default: 1, invalidates: Invalidate.SPEC },
	zIndex: { default: 0, invalidates: Invalidate.SPEC },
	visible: { default: true, invalidates: Invalidate.SPEC },
});

/**
 * Options for {@link defineText}.
 *
 * @typeParam P - The text node's props.
 *
 * @category Text & numbers
 */
export interface TextOptions<P extends TextProps> {
	/** PascalCase display and codegen name (`"Text"`). */
	name: string;
	/** One entry per prop: `...textProps` plus the definition's own. */
	props: PropsDescriptor<P>;
	/**
	 * What to draw, from the props it reads: a string, or strings and spans
	 * ({@link RichText}); empty draws nothing. Reruns when a prop
	 * invalidating `Invalidate.GEOMETRY` changes.
	 */
	text: (props: Readonly<P>) => RichText;
}

/** @category Text & numbers */
export interface TextNodeProps extends TextProps {
	/** What to draw: a string, or strings and spans. Empty draws nothing. */
	text: RichText;
}
