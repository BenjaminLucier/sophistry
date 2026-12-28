/**
 * The style pass of an instances layer: per-item fills, strokes, widths,
 * dashes, dash offsets and alphas, baked into one layer style.
 */

import { toCss, tryParseColor } from "../color/parse.js";
import type { Color } from "../color/types.js";
import type { PaintSpec } from "../spec/gradient.js";
import { isGradientSpec } from "../spec/gradient.js";
import type { StrokeStyle } from "../spec/types.js";
import type { ColorSpec } from "../themes/roles.js";
import { resolveColor } from "../themes/roles.js";
import type { Theme } from "../themes/types.js";
import { bakeLayerStyle } from "./baked-style.js";
import type { InstanceLayerInput } from "./instance-marks.js";
import type { ItemPropsLoader, Placed } from "./instance-placement.js";
import type { ShapeProps } from "./shape.js";

/** An item's style inputs, resolved. */
interface ItemStyle {
	fill: string;
	fillOpacity: number;
	stroke: PaintSpec;
	strokeWidth: number;
	opacity: number;
	/** Dash pattern in the item's own units, or undefined for solid. */
	dash: readonly number[] | undefined;
	/** Offset into the dash, in the item's own units. */
	dashOffset: number;
}

/** The style pass's results. */
export interface Styled {
	style: StrokeStyle;
	fills: readonly string[] | string;
	strokes: readonly string[] | null;
	strokeWidths: Float32Array | null;
	dashes: readonly (readonly number[] | null)[] | null;
	dashOffsets: Float32Array | null;
	alphas: Float32Array | null;
}

/**
 * Resolves and bakes the items' style from the bank's current values and
 * the placement's pen scales.
 *
 * @internal
 */
export function restyle(
	input: InstanceLayerInput,
	placed: Placed,
	load: ItemPropsLoader,
): Styled {
	const { bank, theme, space, hidden, name } = input;
	const count = bank.size;
	const styleProps = input.shape.styleProps;
	const items: ItemStyle[] = new Array(count);
	let source0: Readonly<ShapeProps> | null = null;
	for (let slot = 0; slot < count; slot++) {
		const props = load(bank, slot, bank.channels) as Readonly<ShapeProps>;
		const source = styleProps ? styleProps(props, theme) : props;
		if (slot === 0) source0 = styleProps ? source : { ...source };
		items[slot] = itemStyle(source, theme, name, space.lengthScale);
	}
	const first = items[0] as ItemStyle;
	const base = source0 as Readonly<ShapeProps>;
	if (base.strokeAlong !== undefined) {
		throw new Error(
			`instances: ${name} items cannot use strokeAlong; give each item a stroke colour instead.`,
		);
	}

	// Which values differ between items.
	// Without any visible stroke, per-item stroke colours and widths draw
	// nothing: leave them out, so the layer stays splat-able.
	const anyStroke = items.some(
		(item) => item.stroke !== "none" && item.strokeWidth > 0,
	);
	let fillsDiffer = false;
	let fillOpacitiesDiffer = false;
	let strokesDiffer = false;
	let opacitiesDiffer = hidden !== null;
	let widthsDiffer = false;
	let dashesDiffer = false;
	let offsetsDiffer = false;
	const penScales = placed.penScales;
	const width0 = first.strokeWidth * (penScales[0] ?? 1);
	const offset0 = first.dashOffset * (penScales[0] ?? 1);
	for (let slot = 1; slot < count; slot++) {
		const item = items[slot] as ItemStyle;
		if (item.fill !== first.fill) fillsDiffer = true;
		if (item.fillOpacity !== first.fillOpacity) fillOpacitiesDiffer = true;
		if (item.stroke !== first.stroke) strokesDiffer = true;
		if (item.opacity !== first.opacity) opacitiesDiffer = true;
		if (item.strokeWidth * (penScales[slot] as number) !== width0)
			widthsDiffer = true;
		if (
			!sameDash(item.dash, first.dash) ||
			(item.dash && penScales[slot] !== penScales[0])
		)
			dashesDiffer = true;
		if (item.dashOffset * (penScales[slot] as number) !== offset0)
			offsetsDiffer = true;
	}

	let fills: readonly string[] | string = first.fill;
	if (fillOpacitiesDiffer) {
		fills = items.map((item) => withAlpha(item.fill, item.fillOpacity));
	} else if (fillsDiffer) fills = items.map((item) => item.fill);

	let strokes: string[] | null = null;
	if (strokesDiffer && anyStroke) {
		strokes = items.map((item) => {
			if (typeof item.stroke !== "string") {
				throw new Error(
					`instances: ${name} items cannot stroke with different gradients; use colours per item, or one shared gradient.`,
				);
			}
			return item.stroke;
		});
	}

	let strokeWidths: Float32Array | null = null;
	let widest = width0;
	if (widthsDiffer && anyStroke) {
		strokeWidths = new Float32Array(count);
		for (let slot = 0; slot < count; slot++) {
			const width =
				(items[slot] as ItemStyle).strokeWidth * (penScales[slot] as number);
			strokeWidths[slot] = width;
			if (width > widest) widest = width;
		}
	}

	// Dashes scale with each item's pen, like a shape node's.
	let dashes: (readonly number[] | null)[] | null = null;
	if (dashesDiffer && anyStroke) {
		dashes = items.map((item, slot) => {
			const scale = penScales[slot] as number;
			return item.dash ? item.dash.map((length) => length * scale) : null;
		});
	}

	// Offsets too, and only where some item is dashed (a solid stroke has
	// none to shift).
	let dashOffsets: Float32Array | null = null;
	if (
		offsetsDiffer &&
		anyStroke &&
		items.some((item) => item.dash && item.dash.length > 0)
	) {
		dashOffsets = new Float32Array(count);
		for (let slot = 0; slot < count; slot++) {
			dashOffsets[slot] =
				(items[slot] as ItemStyle).dashOffset * (penScales[slot] as number);
		}
	}

	let alphas: Float32Array | null = null;
	if (opacitiesDiffer) {
		alphas = new Float32Array(count);
		for (let slot = 0; slot < count; slot++) {
			alphas[slot] = hidden?.[slot] ? 0 : (items[slot] as ItemStyle).opacity;
		}
	}

	const bounds = placed.bounds;
	const style = bakeLayerStyle(
		{
			stroke: strokes ? "none" : first.stroke,
			strokeWidth: first.strokeWidth,
			fill: undefined,
			opacity: alphas ? 1 : first.opacity,
			fillOpacity: fillOpacitiesDiffer ? 1 : first.fillOpacity,
			strokeOpacity: base.strokeOpacity,
			dash: first.dash as number[] | undefined,
			dashOffset: base.dashOffset,
			lineCap: base.lineCap,
			lineJoin: base.lineJoin,
		},
		theme,
		{
			bounds,
			scale: penScales[0] ?? 1,
			opacity: space.opacity,
			lengthScale: space.lengthScale,
		},
	);
	// Per-item strokes override the shared paint; the widest width keeps
	// every reader that pads by `style.strokeWidth` conservative.
	if (strokes)
		style.stroke = strokes.find((stroke) => stroke !== "none") ?? "none";
	if (strokeWidths) style.strokeWidth = widest;
	return { style, fills, strokes, strokeWidths, dashes, dashOffsets, alphas };
}

/** An item's style inputs with the shape node's defaults. */
function itemStyle(
	source: Readonly<ShapeProps>,
	theme: Theme,
	name: string,
	lengthScale: number,
): ItemStyle {
	const fill = source.fill;
	if (fill !== undefined && isGradientSpec(fill)) {
		throw new Error(
			`instances: ${name} items cannot be filled with a gradient; give them colours (or use separate nodes).`,
		);
	}
	const stroke = source.stroke ?? theme.palette.foreground;
	return {
		fill: fill === undefined ? "none" : resolveColor(fill as ColorSpec, theme),
		fillOpacity: source.fillOpacity ?? 1,
		stroke: isGradientSpec(stroke)
			? stroke
			: resolveColor(stroke as ColorSpec, theme),
		strokeWidth: source.strokeWidth ?? theme.defaults.strokeWidth / lengthScale,
		opacity: source.opacity ?? 1,
		dash: source.dash,
		dashOffset: source.dashOffset ?? 0,
	};
}

/** Parsed fills, for folding a per-item fill opacity into them. */
const parsedFills = new Map<string, Color | null>();

/** `fill` with its alpha multiplied by `alpha`; `"none"` stays. */
function withAlpha(fill: string, alpha: number): string {
	if (alpha === 1 || fill === "none" || fill === "") return fill;
	let color = parsedFills.get(fill);
	if (color === undefined) {
		color = tryParseColor(fill);
		if (parsedFills.size > 4096) parsedFills.clear();
		parsedFills.set(fill, color);
	}
	if (!color) return fill;
	return toCss({ r: color.r, g: color.g, b: color.b, a: color.a * alpha });
}

/** Whether two dash patterns are the same (by content). */
function sameDash(
	a: readonly number[] | undefined,
	b: readonly number[] | undefined,
): boolean {
	if (a === b) return true;
	if (!a || !b || a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}
