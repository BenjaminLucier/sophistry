/**
 * `matrixImage`: a matrix drawn as a heat map, one coloured cell per entry,
 * optionally with each entry's value written in it. A `cellGrid` underneath;
 * the labels are bound to one derived view of the props, so a matrix that
 * changes recolours and rewrites its cells in place.
 */

import type { ColorInput } from "../color/index.js";
import { parseColor } from "../color/parse.js";
import type { MatrixRows, Point } from "../geometry/index.js";
import { derive, track } from "../reactive/index.js";
import type { CompositeContext } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import { text } from "../scene/text.js";
import type { SceneNode } from "../scene/types.js";
import type { ColorRampSpec } from "../spec/colorRampProp.js";
import { resolveColorRamp } from "../spec/colorRampProp.js";
import type { Theme } from "../themes/types.js";
import type { CellGridProps } from "./cell-grid.js";
import { cellGrid } from "./cell-grid.js";

const MINUS = "−";

/**
 * A number as plain text for a cell: rounded to `digits` places, trailing
 * zeros dropped, a true minus sign, and no `-0`.
 *
 * @param value - The number.
 * @param digits - Most digits after the decimal point.
 * @returns The text, `"0"` for anything that rounds to zero.
 *
 * @example
 * ```ts
 * import { formatEntry } from "@sophistry/core";
 *
 * formatEntry(-0.004, 2); // "0"
 * formatEntry(-1.5, 2); // "−1.5"
 * ```
 *
 * @category Formatting
 */
export function formatEntry(value: number, digits = 2): string {
	if (Number.isNaN(value)) return "NaN";
	if (!Number.isFinite(value)) return value < 0 ? `${MINUS}∞` : "∞";
	const rounded = value.toFixed(Math.max(0, digits));
	const trimmed = rounded.includes(".")
		? rounded.replace(/0+$/, "").replace(/\.$/, "")
		: rounded;
	if (/^-?0$/.test(trimmed)) return "0";
	return trimmed.replace("-", MINUS);
}

/**
 * Props for {@link matrixImage}.
 *
 * @category Shapes
 */
export interface MatrixImageProps {
	/**
	 * The entries, row by row (any size). Bind a `Readable` to follow a
	 * matrix that changes; cells recolour in place.
	 */
	values: MatrixRows;
	/**
	 * How a value becomes a colour: a colormap name (`"viridis"`, `"rdbu"`,
	 * ...), a list of colour stops, or a function of `0..1`. Defaults to the
	 * theme's sequential ramp.
	 */
	colorMap?: ColorRampSpec;
	/**
	 * The values that take the ends of the ramp; entries beyond saturate.
	 * Defaults to the smallest and largest entry.
	 */
	clamp?: readonly [number, number];
	/**
	 * Write each entry's value in its cell.
	 * @default false
	 */
	labels?: boolean;
	/**
	 * Digits after the decimal point in a label.
	 * @default 2
	 */
	digits?: number;
	/** The label of an entry, replacing the default number formatting. */
	format?: (value: number, row: number, column: number) => string;
	/**
	 * Label size in scene units. Defaults to a third of the cell.
	 */
	fontSize?: number;
	/** Centre of the image. Defaults to the origin. */
	center?: Point;
	/**
	 * Side of one square cell.
	 * @default 1
	 */
	cellSize?: number;
	/**
	 * Space between cells.
	 * @default 0.05
	 */
	gap?: number;
	/** Cell outline colour. Defaults to none. */
	stroke?: ColorInput;
	/**
	 * Cell outline width.
	 * @default 0
	 */
	strokeWidth?: number;
	/**
	 * Corner radius of each cell.
	 * @default 0
	 */
	cornerRadius?: number;
	/** Cells to emphasise (the theme highlight): a predicate, or `[row, column]` pairs. */
	lit?: CellGridProps["lit"];
	/**
	 * Opacity of the whole image, 0..1.
	 * @default 1
	 */
	opacity?: number;
	/** Paint order; higher draws later. */
	zIndex?: number;
	/** Set to false to hide the image. */
	visible?: boolean;
}

/** The domain of the ramp: `clamp`, else the entries' range (widened when they are all equal). */
export function matrixImageDomain(
	values: MatrixRows,
	clamp?: readonly [number, number],
): [number, number] {
	if (clamp)
		return [Math.min(clamp[0], clamp[1]), Math.max(clamp[0], clamp[1])];
	let low = Number.POSITIVE_INFINITY;
	let high = Number.NEGATIVE_INFINITY;
	for (const row of values) {
		for (const value of row) {
			if (!Number.isFinite(value)) continue;
			if (value < low) low = value;
			if (value > high) high = value;
		}
	}
	if (low > high) return [0, 1];
	return [low, high];
}

/** WCAG relative luminance of a colour, 0..1. */
function luminance(input: ColorInput): number {
	const { r, g, b } = parseColor(input);
	const linear = (channel: number) => {
		const c = channel / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** Everything the cells read, computed once per change of props or theme. */
interface View {
	rows: number;
	columns: number;
	labels: boolean;
	fontSize: number;
	fill(row: number, column: number): string;
	label(row: number, column: number): string;
	ink(row: number, column: number): string;
}

function viewOf(props: Readonly<MatrixImageProps>, theme: Theme): View {
	const values = props.values;
	const rows = values.length;
	const columns = values.reduce((most, row) => Math.max(most, row.length), 0);
	const ramp = resolveColorRamp(props.colorMap, () => theme.palette.ramp);
	const [low, high] = matrixImageDomain(values, props.clamp);
	const span = high - low;
	const entry = (row: number, column: number) => values[row]?.[column] ?? 0;
	const fill = (row: number, column: number) => {
		const t = span > 0 ? (entry(row, column) - low) / span : 0.5;
		return ramp(Math.min(1, Math.max(0, Number.isNaN(t) ? 0 : t)));
	};
	const light = luminance(theme.palette.foreground);
	const dark = luminance(theme.palette.background);
	const ink = (row: number, column: number) => {
		const ground = luminance(fill(row, column));
		return Math.abs(light - ground) >= Math.abs(dark - ground)
			? theme.palette.foreground
			: theme.palette.background;
	};
	const digits = props.digits ?? 2;
	return {
		rows,
		columns,
		labels: props.labels === true,
		fontSize: props.fontSize ?? (props.cellSize ?? 1) / 3,
		fill,
		label: (row, column) =>
			props.format
				? props.format(entry(row, column), row, column)
				: formatEntry(entry(row, column), digits),
		ink,
	};
}

interface ImageState {
	view: ReturnType<typeof track<View>>;
	grid: ReturnType<typeof cellGrid.create>;
	labelCell: (row: number, column: number) => SceneNode;
}

const states = new WeakMap<object, ImageState>();

function gridProps(
	props: Readonly<MatrixImageProps>,
	view: View,
	state: Pick<ImageState, "labelCell">,
) {
	return {
		rows: view.rows,
		columns: view.columns,
		center: props.center,
		cellSize: props.cellSize ?? 1,
		gap: props.gap ?? 0.05,
		fill: view.fill,
		stroke: props.stroke,
		strokeWidth: props.strokeWidth ?? 0,
		cornerRadius: props.cornerRadius ?? 0,
		lit: props.lit,
		litFill: undefined,
		opacity: props.opacity ?? 1,
		zIndex: props.zIndex ?? 0,
		visible: props.visible !== false,
		cell: view.labels ? state.labelCell : undefined,
	};
}

function build(ctx: CompositeContext<MatrixImageProps>): SceneNode[] {
	const view = viewOf(ctx.props, ctx.theme);
	let state = states.get(ctx.node);
	if (!state) {
		const track$ = track(view);
		const labelCell = (row: number, column: number) =>
			text.create({
				text: derive(track$, (v) => v.label(row, column)),
				color: derive(track$, (v) => v.ink(row, column)),
				fontSize: derive(track$, (v) => v.fontSize),
			});
		const partial = { labelCell };
		state = {
			view: track$,
			labelCell,
			grid: cellGrid.create(gridProps(ctx.props, view, partial)),
		};
		states.set(ctx.node, state);
		return [state.grid];
	}
	state.view.set(view);
	state.grid.update(gridProps(ctx.props, view, state) as never);
	return [state.grid];
}

/**
 * A matrix as a heat map: a grid with one cell per entry, coloured by value
 * through `colorMap` between the smallest and largest entry (or `clamp`), and
 * optionally labelled with the number. The labels pick the theme's foreground
 * or background colour, whichever reads better on the cell.
 *
 * @example
 * ```ts
 * import { createScene, matrixImage } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.add(
 * 	matrixImage.create({
 * 		values: [
 * 			[1, 0.5, 0],
 * 			[0.5, 1, 0.5],
 * 			[0, 0.5, 1],
 * 		],
 * 		colorMap: "viridis",
 * 		clamp: [0, 1],
 * 		labels: true,
 * 	}),
 * );
 * ```
 *
 * @see {@link cellGrid}
 * @category Shapes
 */
export const matrixImage = defineComposite<MatrixImageProps>({
	name: "MatrixImage",
	props: {
		values: { invalidates: Invalidate.UPDATE },
		colorMap: { invalidates: Invalidate.UPDATE },
		clamp: { invalidates: Invalidate.UPDATE },
		labels: { default: false, invalidates: Invalidate.UPDATE },
		digits: { default: 2, invalidates: Invalidate.UPDATE },
		format: { invalidates: Invalidate.UPDATE },
		fontSize: { invalidates: Invalidate.UPDATE },
		center: { invalidates: Invalidate.UPDATE },
		cellSize: { default: 1, invalidates: Invalidate.UPDATE },
		gap: { default: 0.05, invalidates: Invalidate.UPDATE },
		stroke: { invalidates: Invalidate.UPDATE },
		strokeWidth: { default: 0, invalidates: Invalidate.UPDATE },
		cornerRadius: { default: 0, invalidates: Invalidate.UPDATE },
		lit: { invalidates: Invalidate.UPDATE },
		opacity: { default: 1, invalidates: Invalidate.UPDATE },
		zIndex: { default: 0, invalidates: Invalidate.UPDATE },
		visible: { default: true, invalidates: Invalidate.UPDATE },
	},
	setup: build,
	update: (_changed, ctx) => build(ctx),
});
