/**
 * Stroke and fill style baking: theme-defaulted stroke, fill and dash in scene
 * units, with gradients resolved against the shape's paint frame.
 */

import type { ColorSpec } from "../themes/roles.js";
import { resolveColor } from "../themes/roles.js";
import type { Theme } from "../themes/types.js";
import type { PaintFrame, PaintSpec } from "./gradient.js";
import { isGradientSpec, resolvePaint } from "./gradient.js";
import type { AlongStroke, Paint, StrokeStyle } from "./types.js";

/**
 * `ShapeProps.strokeAlong` as authored: a colour list (spent across the whole
 * node), or a list with an explicit `scope`. Colours may be strings or `Color`s;
 * baking resolves them to the CSS strings of {@link AlongStroke}.
 *
 * @category Baking
 */
export type StrokeAlongInput = readonly ColorSpec[] | AlongStrokeInput;

/**
 * The object form of {@link StrokeAlongInput}.
 *
 * @category Baking
 */
export interface AlongStrokeInput {
	/** Colours, spent in order along the curve. */
	colors: readonly ColorSpec[];
	/** See {@link AlongStroke.scope}. */
	scope: AlongStroke["scope"];
}

/**
 * The style-affecting subset of `ShapeProps` — everything `bakeStrokeStyle` reads.
 *
 * @category Baking
 */
export interface StrokeStyleInput {
	/** Outline colour or gradient. Defaults to the theme foreground. */
	stroke?: PaintSpec;
	/** Outline width. Defaults to the theme's stroke width. */
	strokeWidth?: number;
	/** Fill colour or gradient. No fill when omitted. */
	fill?: PaintSpec;
	/** Per-arc-length colours; see `ShapeProps.strokeAlong`. */
	strokeAlong?: StrokeAlongInput;
	/**
	 * Opacity, 0..1.
	 * @default 1
	 */
	opacity?: number;
	/**
	 * Fill opacity, 0..1.
	 * @default 1
	 */
	fillOpacity?: number;
	/**
	 * Stroke opacity, 0..1, on top of `opacity`.
	 * @default 1
	 */
	strokeOpacity?: number;
	/** Dash pattern in scene units. */
	dash?: number[];
	/**
	 * Dash offset.
	 * @default 0
	 */
	dashOffset?: number;
	/** Defaults to `"round"`. */
	lineCap?: CanvasLineCap;
	/** Defaults to `"round"`. */
	lineJoin?: CanvasLineJoin;
}

/**
 * Theme-defaulted stroke style, in scene units. `strokeWidth`, `dash` and
 * `dashOffset` are multiplied by `penScale`: normally the groups' scale, or
 * `space.penScale()` where the pen is pinned (`<LinearTransform>`).
 *
 * @param input - Authored style props.
 * @param theme - Supplies default stroke colour and width.
 * @param penScale - Scene units per authored unit, used for widths and dashes.
 * @param spaceOpacity - Opacity inherited from enclosing groups, multiplied into `opacity`.
 * @param paintFrame - Thunk building the gradient frame, called only if a gradient is present.
 * @param lengthScale - The space's `lengthScale`: the theme's default width, a scene value, is divided by it.
 * @returns The scene-space style.
 *
 * @category Baking
 */
export function bakeStrokeStyle(
	input: StrokeStyleInput,
	theme: Theme,
	penScale: number,
	spaceOpacity: number,
	paintFrame: () => PaintFrame,
	lengthScale = 1,
): StrokeStyle {
	let frame: PaintFrame | null = null;
	const resolve = (paint: PaintSpec | undefined): Paint | null => {
		if (paint === undefined) return null;
		if (!isGradientSpec(paint)) return resolveColor(paint, theme);
		if (!frame) frame = paintFrame();
		return resolvePaint(paint, frame);
	};

	const paint = (color: ColorSpec): string => resolveColor(color, theme);
	const along = input.strokeAlong;
	const alongStroke = (): AlongStroke | null => {
		if (!along) return null;
		if (Array.isArray(along))
			return { colors: along.map(paint), scope: "shape" };
		const spec = along as AlongStrokeInput;
		return { colors: spec.colors.map(paint), scope: spec.scope };
	};
	return {
		stroke: resolve(input.stroke) ?? theme.palette.foreground,
		strokeWidth:
			(input.strokeWidth ?? theme.defaults.strokeWidth / lengthScale) *
			penScale,
		fill: resolve(input.fill),
		along: alongStroke(),
		opacity: (input.opacity ?? 1) * spaceOpacity,
		fillOpacity: input.fillOpacity ?? 1,
		// Present only when set, so a plain style stays the same object shape.
		...(input.strokeOpacity !== undefined && input.strokeOpacity !== 1
			? { strokeOpacity: input.strokeOpacity }
			: {}),
		lineCap: input.lineCap ?? "round",
		lineJoin: input.lineJoin ?? "round",
		dash: input.dash ? input.dash.map((d) => d * penScale) : null,
		dashOffset: (input.dashOffset ?? 0) * penScale,
	};
}
