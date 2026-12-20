/**
 * Text style and layout baking: theme-defaulted text styles and fonts, text
 * blocks and `TextSpec` assembly.
 */

import type { Bounds, Point } from "../geometry/index.js";
import type { Matrix } from "../geometry/transform.js";
import type { ColorSpec } from "../themes/roles.js";
import { resolveColor } from "../themes/roles.js";
import type { Theme } from "../themes/types.js";
import { layoutText } from "./text-layout.js";
import type { ClipRegion, TextFragment, TextSpec, TextStyle } from "./types.js";

/** The font weight text gets when none is given. */
export const DEFAULT_FONT_WEIGHT = 500;

/** A halo's default width, as a fraction of the font size. */
const HALO_WIDTH = 0.25;

/**
 * An outline stroked around a label's glyphs, under their fill: a halo that
 * keeps text readable over a busy background (a heatmap, a map, a dense
 * plot), as matplotlib's `withStroke` path effect and Observable Plot's
 * text `stroke` do.
 *
 * @category Text & numbers
 */
export interface TextHalo {
	/** The halo's colour. Defaults to the theme's background. */
	color?: ColorSpec;
	/**
	 * The outline's full stroke width, in scene units (half of it shows past the glyphs). Defaults
	 * to a quarter of the font size.
	 */
	width?: number;
}

/**
 * The style-affecting subset of `<Text>`'s props — everything `bakeTextStyle` reads.
 *
 * @category Baking
 */
export interface TextStyleInput {
	/** Text colour. Defaults to the theme foreground. */
	fill?: ColorSpec;
	/** Font size. Defaults to the theme's font size. */
	fontSize?: number;
	/** Defaults to the theme's font family. */
	fontFamily?: string;
	/** Defaults to 500. */
	fontWeight?: string | number;
	/** Defaults to false. */
	italic?: boolean;
	/** Defaults to `"center"`. */
	align?: CanvasTextAlign;
	/** Defaults to `"middle"`. */
	baseline?: CanvasTextBaseline;
	/**
	 * Opacity, 0..1.
	 * @default 1
	 */
	opacity?: number;
	/**
	 * Extra spacing between characters.
	 * @default 0
	 */
	letterSpacing?: number;
	/**
	 * A background-coloured outline: `true` for the defaults, or a {@link TextHalo}. Defaults to
	 * none.
	 */
	halo?: boolean | TextHalo;
}

/**
 * The font subset of a {@link TextStyle} — what the metrics oracle measures
 * with — resolved against the theme by {@link bakeTextFont}.
 *
 * @category Baking
 */
export type TextFont = Pick<
	TextStyle,
	"fontSize" | "fontFamily" | "fontWeight" | "italic" | "letterSpacing"
>;

/**
 * The font half of {@link bakeTextStyle}, for producers that only measure:
 * theme defaults filled in, `fontSize`/`letterSpacing` times `unitScale`.
 *
 * @param input - Authored font, in scene units.
 * @param theme - Supplies the default size and family.
 * @param unitScale - Scene units per authored unit. Defaults to 1.
 * @param lengthScale - The space's `lengthScale`: the theme's default size is divided by it.
 * @returns The resolved font.
 *
 * @category Baking
 */
export function bakeTextFont(
	input: Pick<
		TextStyleInput,
		"fontSize" | "fontFamily" | "fontWeight" | "italic" | "letterSpacing"
	>,
	theme: Theme,
	unitScale = 1,
	lengthScale = 1,
): TextFont {
	return {
		fontSize:
			(input.fontSize ?? theme.defaults.fontSize / lengthScale) * unitScale,
		fontFamily: input.fontFamily ?? theme.defaults.fontFamily,
		fontWeight: input.fontWeight ?? DEFAULT_FONT_WEIGHT,
		italic: input.italic ?? false,
		letterSpacing: (input.letterSpacing ?? 0) * unitScale,
	};
}

/**
 * Theme-defaulted text style in scene units, with `fontSize` and
 * `letterSpacing` multiplied by `unitScale` (the enclosing groups' scale).
 *
 * @param input - Authored text style.
 * @param theme - Supplies default colour, size and font.
 * @param unitScale - Scene units per authored unit.
 * @param spaceOpacity - Opacity inherited from enclosing groups.
 * @param lengthScale - The space's `lengthScale`: the theme's default size is divided by it.
 * @returns The scene-space `TextStyle`.
 *
 * @category Baking
 */
export function bakeTextStyle(
	input: TextStyleInput,
	theme: Theme,
	unitScale: number,
	spaceOpacity: number,
	lengthScale = 1,
): TextStyle {
	const style: TextStyle = {
		fill: resolveColor(input.fill ?? theme.palette.foreground, theme),
		...bakeTextFont(input, theme, unitScale, lengthScale),
		align: input.align ?? "center",
		baseline: input.baseline ?? "middle",
		opacity: (input.opacity ?? 1) * spaceOpacity,
	};
	const halo = input.halo;
	if (halo) {
		const own = halo === true ? {} : halo;
		style.halo = {
			color: resolveColor(own.color ?? theme.palette.background, theme),
			width:
				(own.width ??
					(input.fontSize ?? theme.defaults.fontSize / lengthScale) *
						HALO_WIDTH) * unitScale,
		};
	}
	return style;
}

/**
 * The angle a matrix sends a baseline direction to. Producers use it with the
 * groups' matrix (so a rotated group turns its text); the renderer uses it with
 * the view matrix.
 *
 * @param matrix - A scene-space or view matrix.
 * @param rotation - Radians, in the matrix's source space. Defaults to 0.
 * @returns The baseline's angle in the matrix's target space, in radians.
 */
export function textRotation(matrix: Matrix, rotation = 0): number {
	const x = Math.cos(rotation);
	const y = Math.sin(rotation);
	const angle = Math.atan2(
		matrix.b * x + matrix.d * y,
		matrix.a * x + matrix.c * y,
	);
	// `|| 0` folds -0 (an identity matrix at rotation 0) to 0.
	return angle || 0;
}

/**
 * One styled run of a text block, its style already baked.
 *
 * @category Baking
 */
export interface TextBlockRun {
	text: string;
	style: TextStyle;
	underline?: boolean;
	strikethrough?: boolean;
	/** A CSS colour behind the run. */
	highlight?: string;
}

/**
 * Room for something inline in a text block, in scene units: its width and
 * how far it reaches above and below the baseline.
 *
 * @category Baking
 */
export interface TextBlockInline {
	inline: { width: number; ascent: number; descent: number };
}

/**
 * Where a block put an inline run: the index of its run, and its left end
 * on the baseline, from the anchor (y up).
 *
 * @category Baking
 */
export interface PlacedInline {
	run: number;
	at: { x: number; y: number };
}

/**
 * Lays out runs into a block anchored the way one line of text is: `align`
 * places the block across the anchor (and each line within the block),
 * `baseline` places it vertically, `"alphabetic"` putting the first line's
 * baseline on the anchor.
 *
 * @param runs - The runs, in scene units.
 * @param options - Wrap width (scene units), line height multiple, align and baseline.
 * @returns The fragments and the block's box, relative to the anchor, y up on screen.
 *
 * @category Baking
 */
export function bakeTextBlock(
	runs: readonly (TextBlockRun | TextBlockInline)[],
	options: {
		width?: number;
		lineHeight?: number;
		/** Pixels per scene unit, the size the text is measured at. */
		pixelsPerUnit?: number;
		align: CanvasTextAlign;
		/** Where lines sit within the block. Defaults to `align`. */
		textAlign?: CanvasTextAlign;
		baseline: CanvasTextBaseline;
	},
): { fragments: TextFragment[]; box: Bounds; inlines: PlacedInline[] } {
	const layout = layoutText(
		runs.map((run) =>
			"inline" in run ? run : { text: run.text, font: run.style },
		),
		{
			width: options.width,
			lineHeight: options.lineHeight,
			align: options.textAlign ?? options.align,
			pixelsPerUnit: options.pixelsPerUnit,
		},
	);
	const { width, height } = layout;
	const left =
		options.align === "left" || options.align === "start"
			? 0
			: options.align === "right" || options.align === "end"
				? -width
				: -width / 2;
	let top: number;
	switch (options.baseline) {
		case "top":
		case "hanging":
			top = 0;
			break;
		case "middle":
			top = height / 2;
			break;
		case "bottom":
		case "ideographic":
			top = height;
			break;
		default:
			top = layout.firstBaseline;
	}
	const fragments: TextFragment[] = [];
	const inlines: PlacedInline[] = [];
	for (const laid of layout.fragments) {
		const placed = runs[laid.run];
		if (placed && "inline" in placed) {
			inlines.push({
				run: laid.run,
				at: { x: left + laid.x, y: top - laid.baseline },
			});
			continue;
		}
		const run = placed as TextBlockRun;
		const fragment: TextFragment = {
			text: laid.text,
			offset: { x: left + laid.x, y: top - laid.baseline },
			style: { ...run.style, align: "left", baseline: "alphabetic" },
			width: laid.width,
		};
		if (run.underline) fragment.underline = true;
		if (run.strikethrough) fragment.strikethrough = true;
		if (run.highlight) fragment.highlight = run.highlight;
		fragments.push(fragment);
	}
	return {
		fragments,
		box: { minX: left, minY: top - height, maxX: left + width, maxY: top },
		inlines,
	};
}

/**
 * Assembles a `TextSpec`, or `null` when there is nothing to draw (empty text,
 * `progress <= 0`). `at` is already in scene units.
 *
 * @param options - Id, text, scene-unit anchor `at`, `rotation` (radians), baked `style`, and optional `zIndex`/`progress`.
 * @returns The spec, or null when there is nothing to draw.
 *
 * @category Baking
 */
export function bakeTextSpec(options: {
	id: number;
	zIndex?: number;
	text: string;
	at: Point;
	/** Radians, in the space of `matrix`. */
	rotation?: number;
	/** The ambient local-to-scene (group chain) matrix; folded into the rotation. Omitted: used as is. */
	matrix?: Matrix;
	style: TextStyle;
	progress?: number;
	/** The enclosing clip regions (`SceneSpaceValue.clip`), if any. */
	clip?: readonly ClipRegion[];
	/** A laid-out block from {@link bakeTextBlock}, for rich or wrapped text. */
	block?: { fragments: readonly TextFragment[]; box: Bounds };
}): TextSpec | null {
	if (!options.text) return null;
	const progress = options.progress ?? 1;
	if (progress <= 0) return null;
	return {
		kind: "text",
		id: options.id,
		zIndex: options.zIndex ?? 0,
		text: options.text,
		at: options.at,
		rotation: options.matrix
			? textRotation(options.matrix, options.rotation)
			: (options.rotation ?? 0),
		style: options.style,
		progress: Math.min(1, progress),
		...(options.clip ? { clip: options.clip } : {}),
		...(options.block
			? { fragments: options.block.fragments, box: options.block.box }
			: {}),
	};
}
