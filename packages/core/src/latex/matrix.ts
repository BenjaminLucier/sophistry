/**
 * `matrix`: a bracketed matrix, one formula per entry.
 *
 * Each entry is its own `mathTex`, laid out on a grid of fixed column widths
 * and row heights worked out from the entries' text, with brackets drawn as
 * strokes. That costs a little typesetting per entry and buys what one big
 * `bmatrix` formula cannot give: an entry that changes is retypeset on its
 * own and the rest stay put, highlighting an entry, a row or a column is just
 * a `fill`, and the layout never waits for KaTeX. The numbers go through
 * `numberTex`, so `-0` never shows, minus signs are real minus signs and
 * `fraction` prints simple rationals as fractions.
 *
 * Positions are scene units: use it outside a coordinate system.
 */

import type { ColorInput } from "../color/types.js";
import type { MatrixRows } from "../geometry/linear-map.js";
import type { Point } from "../geometry/path/types.js";
import type { NumberTexOptions } from "../geometry/tex-number.js";
import { numberTex } from "../geometry/tex-number.js";
import type { CompositeContext } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { SceneNode } from "../scene/types.js";
import { path } from "../shapes/path.js";
import { mathTex } from "./math-tex.js";

/**
 * Which entries of a {@link matrix} to highlight: a list of rows, columns and
 * single entries, or a function of an entry's row and column.
 *
 * @category Components
 */
export type MatrixHighlight =
	| {
			/** Whole rows, by index from 0. */
			rows?: readonly number[];
			/** Whole columns, by index from 0. */
			columns?: readonly number[];
			/** Single entries as `[row, column]`. */
			entries?: readonly (readonly [row: number, column: number])[];
	  }
	| ((row: number, column: number) => boolean);

/**
 * The brackets of a {@link matrix}.
 *
 * @category Components
 */
export type MatrixBrackets = "square" | "round" | "none";

/**
 * Props for {@link matrix}.
 *
 * @category Components
 */
export interface MatrixProps extends NumberTexOptions {
	/**
	 * The entries, row by row (any size). Bind a `Readable` to follow a matrix
	 * that changes: only the entries whose text changed are typeset again.
	 */
	values: MatrixRows;
	/**
	 * The TeX of an entry, replacing `numberTex`'s (for symbols, units, signs
	 * shown with `+`). `digits` and `fraction` then do not apply.
	 */
	format?: (value: number, row: number, column: number) => string;
	/** Entries to colour with the highlight colour; see {@link MatrixHighlight}. */
	highlight?: MatrixHighlight;
	/** Colour of a highlighted entry. Defaults to the theme's highlight colour. */
	highlightColor?: ColorInput;
	/** Colour of the other entries. Defaults to the theme foreground. */
	color?: ColorInput;
	/**
	 * Entry size: scene units per em.
	 * @default 0.6
	 */
	fontSize?: number;
	/** Centre of the matrix. Defaults to the origin. */
	center?: Point;
	/**
	 * Space between columns, as a multiple of `fontSize`.
	 * @default 0.9
	 */
	columnGap?: number;
	/**
	 * Space between rows, as a multiple of `fontSize`.
	 * @default 0.5
	 */
	rowGap?: number;
	/**
	 * The brackets.
	 * @default "square"
	 */
	brackets?: MatrixBrackets;
	/** Bracket colour. Defaults to the entry colour. */
	bracketColor?: ColorInput;
	/**
	 * Bracket stroke width, in scene units. Defaults to a tenth of `fontSize`.
	 */
	bracketWidth?: number;
	/**
	 * How much of the matrix is drawn, 0..1: the entries and the brackets are
	 * written in together.
	 * @default 1
	 */
	progress?: number;
	/** Opacity, 0..1. */
	opacity?: number;
	/** Paint order; higher draws later. */
	zIndex?: number;
	/** Set to false to hide the matrix. */
	visible?: boolean;
}

/** One entry's place on the grid. */
export interface MatrixCell {
	row: number;
	column: number;
	value: number;
	/** The entry's TeX. */
	tex: string;
	/** Centre, in scene units. */
	x: number;
	y: number;
}

/** Where a {@link matrix} puts its entries and brackets. */
export interface MatrixLayout {
	cells: MatrixCell[];
	/** The matrix's width and height including the brackets' reach. */
	width: number;
	height: number;
	/** Left and right bracket outlines, each an open polyline. */
	brackets: { left: Point[]; right: Point[] } | null;
}

/** Width of a character of an entry, in ems: a coarse measure, enough to space columns. */
function estimateWidth(tex: string): number {
	const fraction = /^(-?)\\frac\{(\d+)\}\{(\d+)\}$/.exec(tex);
	if (fraction) {
		const sign = fraction[1] ? 0.7 : 0;
		return (
			sign + 0.55 * Math.max(fraction[2]?.length ?? 0, fraction[3]?.length ?? 0)
		);
	}
	let width = 0;
	for (const char of tex) {
		if (/\d/.test(char)) width += 0.55;
		else if (char === ".") width += 0.3;
		else if (char === "-") width += 0.7;
		else width += 0.6;
	}
	return width;
}

/** The arc of a round bracket, from the top to the bottom, bulging towards `side`. */
function roundBracket(
	x: number,
	top: number,
	bottom: number,
	side: -1 | 1,
	bulge: number,
): Point[] {
	const points: Point[] = [];
	const steps = 16;
	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		points.push({
			x: x + side * bulge * Math.sin(Math.PI * t),
			y: top + (bottom - top) * t,
		});
	}
	return points;
}

/**
 * The grid of a matrix: each entry's TeX and centre, and the bracket strokes.
 * Columns are as wide as their widest entry and rows as tall as one line (or
 * two when any entry is a fraction); both are measured from the TeX text, so
 * the layout needs no typesetting.
 *
 * @param values - The entries.
 * @param options - The props that shape the layout.
 * @returns The cells and brackets, centred on the origin plus `center`.
 *
 * @example
 * ```ts
 * import { matrixLayout } from "@sophistry/core/latex";
 *
 * const { cells } = matrixLayout([[1, -0.5], [0, 2]], { digits: 2 });
 * // cells[1].tex is "-0.5"
 * ```
 *
 * @category Components
 */
export function matrixLayout(
	values: MatrixRows,
	options: Pick<
		MatrixProps,
		| "digits"
		| "fraction"
		| "maxDenominator"
		| "format"
		| "fontSize"
		| "center"
		| "columnGap"
		| "rowGap"
		| "brackets"
	> = {},
): MatrixLayout {
	const fontSize = options.fontSize ?? 0.6;
	const center = options.center ?? { x: 0, y: 0 };
	const rows = values.length;
	const columns = values.reduce((most, row) => Math.max(most, row.length), 0);
	const tex = values.map((row, r) =>
		Array.from({ length: columns }, (_, c) => {
			const value = row[c] ?? 0;
			return options.format
				? options.format(value, r, c)
				: numberTex(value, options);
		}),
	);
	const stacked = tex.some((row) =>
		row.some((entry) => entry.includes("\\frac")),
	);
	const pitchY = fontSize * ((stacked ? 1.9 : 1.05) + (options.rowGap ?? 0.5));
	const widths = Array.from(
		{ length: columns },
		(_, c) =>
			Math.max(...tex.map((row) => estimateWidth(row[c] ?? "")), 0.5) *
			fontSize,
	);
	const gap = fontSize * (options.columnGap ?? 0.9);
	const total =
		widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, columns - 1);
	const cells: MatrixCell[] = [];
	let left = -total / 2;
	const xs = widths.map((w) => {
		const at = left + w / 2;
		left += w + gap;
		return at;
	});
	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < columns; c++) {
			cells.push({
				row: r,
				column: c,
				value: values[r]?.[c] ?? 0,
				tex: tex[r]?.[c] ?? "",
				x: center.x + (xs[c] ?? 0),
				y: center.y + ((rows - 1) / 2 - r) * pitchY,
			});
		}
	}
	const kind = options.brackets ?? "square";
	const halfHeight =
		(rows * pitchY - fontSize * (options.rowGap ?? 0.5)) / 2 + fontSize * 0.1;
	const reach = total / 2 + fontSize * 0.45;
	const top = center.y + halfHeight;
	const bottom = center.y - halfHeight;
	const arm = fontSize * 0.28;
	let brackets: MatrixLayout["brackets"] = null;
	if (kind === "square") {
		brackets = {
			left: [
				{ x: center.x - reach + arm, y: top },
				{ x: center.x - reach, y: top },
				{ x: center.x - reach, y: bottom },
				{ x: center.x - reach + arm, y: bottom },
			],
			right: [
				{ x: center.x + reach - arm, y: top },
				{ x: center.x + reach, y: top },
				{ x: center.x + reach, y: bottom },
				{ x: center.x + reach - arm, y: bottom },
			],
		};
	} else if (kind === "round") {
		const bulge = fontSize * 0.3;
		brackets = {
			left: roundBracket(center.x - reach + bulge, top, bottom, -1, bulge),
			right: roundBracket(center.x + reach - bulge, top, bottom, 1, bulge),
		};
	}
	return {
		cells,
		width: 2 * reach,
		height: top - bottom,
		brackets,
	};
}

/** Whether `highlight` covers the entry. */
export function isHighlighted(
	highlight: MatrixHighlight | undefined,
	row: number,
	column: number,
): boolean {
	if (!highlight) return false;
	if (typeof highlight === "function") return highlight(row, column);
	return (
		highlight.rows?.includes(row) === true ||
		highlight.columns?.includes(column) === true ||
		highlight.entries?.some(([r, c]) => r === row && c === column) === true
	);
}

const DEFAULT_FONT_SIZE = 0.6;

function build(ctx: CompositeContext<MatrixProps>): SceneNode[] {
	const props = ctx.props;
	const layout = matrixLayout(props.values, props);
	const fontSize = props.fontSize ?? DEFAULT_FONT_SIZE;
	const theme = ctx.theme;
	const color = props.color ?? theme.palette.foreground;
	const lit = props.highlightColor ?? theme.palette.highlight;
	const common = {
		opacity: props.opacity,
		zIndex: props.zIndex,
		visible: props.visible,
	};
	const entryProps = (cell: MatrixCell) => ({
		tex: cell.tex,
		x: cell.x,
		y: cell.y,
		fontSize,
		displayMode: false,
		fill: isHighlighted(props.highlight, cell.row, cell.column) ? lit : color,
		progress: props.progress,
		...common,
	});
	const entries = ctx.list("entries", layout.cells, {
		key: (cell) => `${cell.row},${cell.column}`,
		create: (cell) => mathTex.create(entryProps(cell)),
		update: (node, cell) => node.update(entryProps(cell) as never),
	});
	const strokes = layout.brackets
		? [layout.brackets.left, layout.brackets.right]
		: [];
	const bracketProps = (points: Point[]) => ({
		points,
		stroke: props.bracketColor ?? color,
		strokeWidth: props.bracketWidth ?? fontSize * 0.1,
		lineCap: "square" as const,
		progress: props.progress,
		...common,
	});
	const brackets = ctx.list("brackets", strokes, {
		key: (_points, index) => index,
		create: (points) => path.create(bracketProps(points)),
		update: (node, points) => node.update(bracketProps(points) as never),
	});
	return [...brackets, ...entries];
}

/**
 * A bracketed matrix of numbers as typeset formulas. `values` is rows of
 * numbers (or a `Readable` of them); `digits` rounds, `fraction` prints simple
 * rationals as fractions; `highlight` colours entries, rows or columns with
 * the theme highlight. Changing `values` retypesets only the entries that
 * changed text.
 *
 * It is built from one `mathTex` per entry rather than one big formula: see
 * the module notes for why.
 *
 * @example
 * ```ts
 * import { createScene } from "@sophistry/core";
 * import { matrix } from "@sophistry/core/latex";
 *
 * const scene = createScene({ host: document.body });
 * scene.add(
 * 	matrix.create({
 * 		values: [
 * 			[1, 0.5],
 * 			[0, 1],
 * 		],
 * 		fraction: true,
 * 		highlight: { columns: [1] },
 * 	}),
 * );
 * ```
 *
 * @see {@link matrixLayout}
 * @category Text and formulas
 */
export const matrix = defineComposite<MatrixProps>({
	name: "Matrix",
	props: {
		values: { invalidates: Invalidate.UPDATE },
		format: { invalidates: Invalidate.UPDATE },
		digits: { invalidates: Invalidate.UPDATE },
		fraction: { invalidates: Invalidate.UPDATE },
		maxDenominator: { invalidates: Invalidate.UPDATE },
		highlight: { invalidates: Invalidate.UPDATE },
		highlightColor: { invalidates: Invalidate.UPDATE },
		color: { invalidates: Invalidate.UPDATE },
		fontSize: { default: DEFAULT_FONT_SIZE, invalidates: Invalidate.UPDATE },
		center: { invalidates: Invalidate.UPDATE },
		columnGap: { default: 0.9, invalidates: Invalidate.UPDATE },
		rowGap: { default: 0.5, invalidates: Invalidate.UPDATE },
		brackets: { default: "square", invalidates: Invalidate.UPDATE },
		bracketColor: { invalidates: Invalidate.UPDATE },
		bracketWidth: { invalidates: Invalidate.UPDATE },
		progress: { default: 1, invalidates: Invalidate.UPDATE },
		opacity: { invalidates: Invalidate.UPDATE },
		zIndex: { invalidates: Invalidate.UPDATE },
		visible: { default: true, invalidates: Invalidate.UPDATE },
	},
	setup: build,
	update: (_changed, ctx) => build(ctx),
});
