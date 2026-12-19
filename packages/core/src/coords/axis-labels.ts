/**
 * Axis-label helpers shared by `numberLine`, `axes` and the charts: the
 * anchored label that sits beside a point, an axis's number formatter, and
 * the room its numbers take. Internal — not in the barrel.
 */

import type {
	Bounds,
	Matrix,
	Point,
	Range,
	RangeTransition,
} from "../geometry/index.js";
import {
	applyToPoint,
	axisTicks,
	invert,
	isRangeTransition,
	resolveScale,
	resolveTickFormatter,
	type TickFormatterSpec,
	tickFormatters,
	tickStep,
} from "../geometry/index.js";
import type { TextHalo } from "../scene/text.js";
import type { SceneNode } from "../scene/types.js";
import { anchorFacing } from "../spec/anchor.js";
import type { Vec2 } from "../spec/layout.js";
import { measureLabel } from "../spec/metrics.js";
import type { ColorSpec } from "../themes/roles.js";
import type { NumberLineProps } from "./number-line.js";

/** Half-length of a major tick — it straddles the line, as Manim's does. */
export const DEFAULT_TICK_SIZE = 0.1;
export const DEFAULT_NUMBER_GAP = 0.14;
export const DEFAULT_NUMBER_FONT_SIZE = 0.3;

/** What decides how an axis writes its numbers. */
export type NumberFormatOptions = Pick<
	NumberLineProps,
	"scale" | "base" | "timeZone" | "step" | "tickFormat"
>;

/**
 * What a tick formatter may return: the number's text, or a scene node (a
 * `mathTex`) the axis places beside the tick.
 *
 * @category Coordinate systems & graphs
 */
export type TickLabel = string | SceneNode;

/**
 * A tick formatter whose labels may be scene nodes. A built-in name or a
 * format string only ever gives text.
 *
 * @category Coordinate systems & graphs
 */
export type TickLabelFormatter = (
	value: number,
	decimalPlaces?: number,
) => TickLabel;

/**
 * An axis's formatter at range `at`, whose labels may be nodes: a format
 * string's precision follows the tick step there (`formatSpecifier`).
 * Calling it with a node-making formatter makes a new node every time.
 */
export function axisLabelFormatter(
	options: NumberFormatOptions,
	at: Range,
): TickLabelFormatter {
	const span = Math.abs(at[1] - at[0]);
	const step = tickStep(at, { step: options.step });
	return resolveTickFormatter(
		options.tickFormat as TickFormatterSpec | undefined,
		resolveScale(options.scale, at, options.base, options.timeZone)
			.tickFormat ?? tickFormatters.plain,
		{
			scale: options.scale,
			timeZone: options.timeZone,
			range: at,
			count: span > 0 && step > 0 ? Math.round(span / step) : undefined,
		},
	) as TickLabelFormatter;
}

/**
 * An axis's text formatter at range `at`: a format string's precision
 * follows the tick step there (`formatSpecifier`). A formatter that makes a
 * node writes nothing here (the node is discarded): the text is for
 * measuring and tooltips.
 *
 * Internal — not in the barrel; `chart` writes its tooltips' values with it.
 */
export function axisFormatter(options: NumberFormatOptions, at: Range) {
	const format = axisLabelFormatter(options, at);
	return (value: number, decimalPlaces?: number): string => {
		const label = format(value, decimalPlaces);
		if (typeof label === "string") return label;
		label.dispose();
		return "";
	};
}

/**
 * The options {@link measureAxisNumbers} reads: the ones that decide which
 * numbers an axis writes and how.
 */
export type AxisNumberOptions = NumberFormatOptions &
	Pick<
		NumberLineProps,
		| "numbers"
		| "numbersToInclude"
		| "numbersToExclude"
		| "decimalPlaces"
		| "numberFontSize"
		| "numberGap"
		| "tickSize"
	>;

/** The metrics style axis numbers are measured in: the label defaults. */
export function numberStyle(fontSize: number, fontFamily: string) {
	return {
		fontSize,
		fontFamily,
		fontWeight: 500,
		italic: false,
		letterSpacing: 0,
	};
}

/**
 * How much room an axis's numbers take beside the line, in scene units: the
 * widest number's width and the font's line height, plus the gap the axis
 * leaves before them (`tickSize + numberGap`), as `gap`. Measured over the
 * range's majors — both ends of a transition, so the room doesn't change as
 * it runs. Nothing is thinned, so this is an upper bound. `{ 0, 0, 0 }`
 * when the axis writes no numbers.
 *
 * Internal — not in the barrel; `chart` lays its guides out with it.
 */
export function measureAxisNumbers(
	options: AxisNumberOptions,
	range: Range | RangeTransition,
	fontFamily: string,
): { width: number; height: number; gap: number } {
	if (options.numbers === false) return { width: 0, height: 0, gap: 0 };
	const fontSize = options.numberFontSize ?? DEFAULT_NUMBER_FONT_SIZE;
	const style = numberStyle(fontSize, fontFamily);
	let width = 0;
	const ends = isRangeTransition(range) ? [range.from, range.to] : [range];
	for (const at of ends) {
		const format = axisFormatter(options, at);
		const values =
			options.numbersToInclude ??
			axisTicks(
				resolveScale(options.scale, at, options.base, options.timeZone),
				at,
				{
					step: options.step,
					minorTickCount: 0,
				},
			).majors;
		for (const value of values) {
			if (options.numbersToExclude?.includes(value)) continue;
			width = Math.max(
				width,
				measureLabel(format(value, options.decimalPlaces), style).width,
			);
		}
	}
	if (width === 0) return { width: 0, height: 0, gap: 0 };
	return {
		width,
		height: fontSize * 1.2,
		gap:
			(options.tickSize ?? DEFAULT_TICK_SIZE) +
			(options.numberGap ?? DEFAULT_NUMBER_GAP),
	};
}

/**
 * A box measured in scene-root units (what a handle's `bounds()` reports),
 * brought back into the units of the space whose `matrix` is given.
 *
 * Corner-mapped, so under a rotated space the result is the box's bounding box.
 *
 * @internal Exported for tests.
 */
export function toLocalBounds(
	box: Bounds | null | undefined,
	matrix: Matrix,
): Bounds | null | undefined {
	if (!box) return box;
	const inverse = invert(matrix);
	const a = applyToPoint(inverse, { x: box.minX, y: box.minY });
	const b = applyToPoint(inverse, { x: box.maxX, y: box.maxY });
	return {
		minX: Math.min(a.x, b.x),
		minY: Math.min(a.y, b.y),
		maxX: Math.max(a.x, b.x),
		maxY: Math.max(a.y, b.y),
	};
}

/** What an anchored label needs. */
export interface AnchoredLabelOptions {
	text: string;
	/** The point to sit beside, in the enclosing space's units. */
	at: Point;
	direction: Vec2;
	gap: number;
	fontSize: number;
	color: ColorSpec;
	zIndex?: number;
	opacity?: number;
	progress?: number;
	/** An outline around the glyphs; see `TextNodeProps.halo`. */
	halo?: boolean | TextHalo;
}

/**
 * The `text` position props that put a label beside `at`: its box point
 * facing `at` (`anchor`) on `at`, pushed off along `direction` by `gap`
 * (`offset`).
 *
 * Internal: deliberately not in the barrel.
 */
export function besideLabelProps(at: Point, direction: Vec2, gap: number) {
	return {
		x: at.x,
		y: at.y,
		anchor: anchorFacing(direction),
		offset: { x: direction.x * gap, y: direction.y * gap },
	};
}

/**
 * The `text` props of a label that sits beside a point: the box point facing
 * the point (`anchor`) on the point, pushed off along `direction` by `gap`
 * (`offset`). A string and a node placed with the same anchor and offset (see
 * `labelSlot`) stand in the same place.
 *
 * Internal: deliberately not in the barrel; `axes` reuses it for its end
 * labels, `polarPlane` for its azimuths.
 */
export function anchoredLabelProps(options: AnchoredLabelOptions) {
	return {
		text: options.text,
		...besideLabelProps(options.at, options.direction, options.gap),
		fontSize: options.fontSize,
		color: options.color,
		zIndex: options.zIndex,
		opacity: options.opacity,
		progress: options.progress,
		halo: options.halo,
	};
}
