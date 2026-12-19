/**
 * `cellGrid`: a grid of cells, one batched node, that a learner can tap to pick (two dice's 36
 * outcomes, the squares of a joint table, seats in a room). One tab stop: the arrow keys walk the
 * cells by row and column, Enter or Space taps one, and a screen reader hears each cell's name
 * and whether it is picked.
 */

import type { ColorInput } from "../color/index.js";
import { cssColor } from "../color/parse.js";
import type { Point } from "../geometry/index.js";
import type { CompositeContext } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import { group } from "../scene/group.js";
import type { InstancePointerEvent } from "../scene/instances.js";
import { instances } from "../scene/instances.js";
import type { PropsDescriptor, SceneNode } from "../scene/types.js";
import { rect } from "./rect.js";

/** Per-cell value or one for all: a function of the cell's row and column. */
type PerCell<T> = T | ((row: number, column: number) => T);

/**
 * Props of {@link cellGrid}.
 *
 * @category Shapes
 */
export interface CellGridProps {
	/** Rows of cells. Row 0 is the top row in a y-up scene. */
	rows: number;
	/** Columns of cells. Column 0 is on the left. */
	columns: number;
	/** Centre of the grid. Defaults to the origin. */
	center?: Point;
	/**
	 * Side of one square cell. `cellWidth` and `cellHeight` override it per axis.
	 * @default 1
	 */
	cellSize?: number;
	/** Width of one cell, for cells that are not square. Defaults to `cellSize`. */
	cellWidth?: number;
	/** Height of one cell, for cells that are not square. Defaults to `cellSize`. */
	cellHeight?: number;
	/**
	 * Space between cells.
	 * @default 0.1
	 */
	gap?: number;
	/** Each cell's colour, or one for all. Defaults to the theme's grid colour. */
	fill?: PerCell<ColorInput>;
	/**
	 * Which cells are picked. Pass a new function (a `derive` over the picked set) whenever the
	 * picked set changes.
	 */
	selected?: (row: number, column: number) => boolean;
	/** The colour of a picked cell. Defaults to the theme's highlight. */
	selectedFill?: ColorInput;
	/**
	 * Which cells are lit: highlighted without being picked (the cells an event covers, the
	 * answer after grading). A predicate, or a list of `[row, column]` pairs. A picked cell shows
	 * its picked colour. Pass a new value whenever the lit cells change.
	 */
	lit?:
		| ((row: number, column: number) => boolean)
		| readonly (readonly [row: number, column: number])[];
	/** The colour of a lit cell. Defaults to the theme's accent. */
	litFill?: ColorInput;
	/** Cell outline colour, or one per cell. Defaults to none. */
	stroke?: PerCell<ColorInput>;
	/** Cell outline width. @default 0 */
	strokeWidth?: number;
	/** Corner radius of each cell. @default 0 */
	cornerRadius?: number;
	/**
	 * Each cell's opacity from 0 to 1, or one for all. It multiplies the grid's `opacity` and a
	 * disabled cell's dimming.
	 * @default 1
	 */
	cellOpacity?: PerCell<number>;
	/**
	 * Opacity of the whole grid, cells and their contents.
	 * @default 1
	 */
	opacity?: number;
	/**
	 * Child nodes for a cell: labels and marks written in the cell's own frame, origin at the
	 * cell's centre, y up, in scene units. Called once per cell when the cell appears (and again
	 * for every cell when the function itself changes); bind the nodes to tracks to change them.
	 * Return nothing for a plain cell.
	 */
	cell?: (
		row: number,
		column: number,
	) => SceneNode | readonly SceneNode[] | undefined;
	/**
	 * Which cells exist. A cell that is not visible is not drawn, not hit by a tap and not
	 * reachable by the keys; its place stays empty. A plain `false` hides the whole grid.
	 * @default true
	 */
	visible?: boolean | ((row: number, column: number) => boolean);
	/**
	 * Which cells can be tapped. A disabled cell is drawn dimmed, ignores taps and Enter or Space,
	 * is skipped by the arrow keys, and a screen reader announces it as disabled.
	 */
	enabled?: (row: number, column: number) => boolean;
	/**
	 * Opacity factor of a disabled cell.
	 * @default 0.4
	 */
	disabledOpacity?: number;
	/** The grid's accessible name: "Outcomes of two dice". */
	label?: string;
	/**
	 * Each cell's accessible name: `(row, column) => "first die 2, second die 5"`. Defaults to
	 * "row 1, column 1".
	 */
	cellLabel?: (row: number, column: number) => string;
	/**
	 * A cell was tapped, or chosen with Enter or Space. Given it, the grid is interactive: a
	 * pointer cursor and one tab stop whose arrow keys walk the cells.
	 */
	onCell?: (row: number, column: number) => void;
	/** While true, taps and keys change nothing (the cells stay readable). */
	disabled?: boolean;
	/** Paint order; higher draws later. */
	zIndex?: number;
}

/** One cell, by its place. */
interface Cell {
	row: number;
	column: number;
}

/** What a grid keeps between updates: its latest props, read by the batch's channels. */
interface GridState {
	props: Readonly<CellGridProps>;
	theme: CompositeContext<CellGridProps>["theme"];
	/** The visible cells, row by row: the batch's items. */
	cells: Cell[];
}

const states = new WeakMap<object, GridState>();
/** The `cell` function each grid last built its slots from, and a counter that names a build. */
const slotBuilds = new WeakMap<object, { source: unknown; build: number }>();

const DEFAULT_CELL_SIZE = 1;
const DEFAULT_GAP = 0.1;
const DEFAULT_DISABLED_OPACITY = 0.4;

function visibleCell(
	props: Readonly<CellGridProps>,
	row: number,
	column: number,
) {
	const visible = props.visible;
	return typeof visible === "function"
		? visible(row, column)
		: visible !== false;
}

function cellsOf(props: Readonly<CellGridProps>): Cell[] {
	const r = Math.max(0, Math.floor(props.rows));
	const c = Math.max(0, Math.floor(props.columns));
	const cells: Cell[] = [];
	for (let row = 0; row < r; row++) {
		for (let column = 0; column < c; column++) {
			if (visibleCell(props, row, column)) cells.push({ row, column });
		}
	}
	return cells;
}

function sizeOf(props: Readonly<CellGridProps>) {
	const size = props.cellSize ?? DEFAULT_CELL_SIZE;
	return { width: props.cellWidth ?? size, height: props.cellHeight ?? size };
}

function centerOf(props: Readonly<CellGridProps>, cell: Cell): Point {
	const { width: cellWidth, height: cellHeight } = sizeOf(props);
	const gap = props.gap ?? DEFAULT_GAP;
	const rows = Math.max(0, Math.floor(props.rows));
	const columns = Math.max(0, Math.floor(props.columns));
	const width = columns * cellWidth + Math.max(0, columns - 1) * gap;
	const height = rows * cellHeight + Math.max(0, rows - 1) * gap;
	const center = props.center ?? { x: 0, y: 0 };
	return {
		x: center.x - width / 2 + cellWidth / 2 + cell.column * (cellWidth + gap),
		y: center.y + height / 2 - cellHeight / 2 - cell.row * (cellHeight + gap),
	};
}

function resolve<T>(value: PerCell<T>, cell: Cell): T {
	return typeof value === "function"
		? (value as (row: number, column: number) => T)(cell.row, cell.column)
		: value;
}

function isLit(props: Readonly<CellGridProps>, cell: Cell): boolean {
	const lit = props.lit;
	if (lit === undefined) return false;
	if (typeof lit === "function") return lit(cell.row, cell.column);
	return lit.some(
		([row, column]) => row === cell.row && column === cell.column,
	);
}

function isEnabled(props: Readonly<CellGridProps>, cell: Cell): boolean {
	return props.enabled?.(cell.row, cell.column) !== false;
}

function fillOf(state: GridState, cell: Cell): string {
	const { props, theme } = state;
	if (props.selected?.(cell.row, cell.column)) {
		return cssColor(props.selectedFill ?? theme.palette.highlight);
	}
	if (isLit(props, cell)) {
		return cssColor(props.litFill ?? theme.palette.accent);
	}
	return cssColor(resolve(props.fill ?? theme.palette.grid, cell));
}

/** A cell's opacity: its own, the grid's, and the dimming of a disabled cell. */
function opacityOf(props: Readonly<CellGridProps>, cell: Cell): number {
	const own =
		props.cellOpacity === undefined ? 1 : resolve(props.cellOpacity, cell);
	const dim = isEnabled(props, cell)
		? 1
		: (props.disabledOpacity ?? DEFAULT_DISABLED_OPACITY);
	return Math.min(1, Math.max(0, own * (props.opacity ?? 1) * dim));
}

/** The props every cell shares: size, style, and the grid's interaction. */
function sharedOf(state: GridState) {
	const { props, cells } = state;
	const { width, height } = sizeOf(props);
	const cellAt = (item: number | null) =>
		item === null ? undefined : cells[item];
	const nameOf = (cell: Cell) =>
		props.cellLabel?.(cell.row, cell.column) ??
		`row ${cell.row + 1}, column ${cell.column + 1}`;
	const interactive = props.onCell !== undefined;
	const named = interactive || props.cellLabel !== undefined;
	const selected = props.selected;
	const enabled = props.enabled;
	return {
		width,
		height,
		cornerRadius: props.cornerRadius ?? 0,
		strokeWidth: props.strokeWidth ?? 0,
		zIndex: props.zIndex ?? 0,
		visible: props.visible !== false,
		...(named
			? {
					label: props.label ?? `Grid, ${props.rows} by ${props.columns}`,
					itemLabel: (item: number) => {
						const cell = cellAt(item);
						return cell ? nameOf(cell) : undefined;
					},
					focusable: true,
				}
			: {}),
		// A new function per update, so the accessibility list re-reads each cell's state.
		...(selected
			? {
					itemSelected: (item: number) => {
						const cell = cellAt(item);
						return cell ? selected(cell.row, cell.column) : false;
					},
				}
			: {}),
		...(enabled && named
			? {
					itemDisabled: (item: number) => {
						const cell = cellAt(item);
						return cell ? !isEnabled(props, cell) : false;
					},
				}
			: {}),
		...(interactive
			? {
					cursor: props.disabled ? null : "pointer",
					onTap: (event: InstancePointerEvent) => {
						if (props.disabled) return;
						const cell = cellAt(event.item ?? null);
						if (cell && isEnabled(props, cell))
							props.onCell?.(cell.row, cell.column);
					},
				}
			: {}),
	};
}

/** The cells' own nodes: one group per visible cell, at the cell's centre. */
function slotsOf(
	ctx: CompositeContext<CellGridProps>,
	state: GridState,
): SceneNode[] {
	const { props } = state;
	const make = props.cell;
	if (!make || props.visible === false) return [];
	let record = slotBuilds.get(ctx.node);
	if (!record) {
		record = { source: make, build: 0 };
		slotBuilds.set(ctx.node, record);
	}
	if (record.source !== make) {
		record.source = make;
		record.build++;
	}
	const build = record.build;
	const place = (wrapper: ReturnType<typeof group.create>, cell: Cell) => {
		const at = centerOf(props, cell);
		wrapper.set("x", at.x);
		wrapper.set("y", at.y);
		wrapper.set("opacity", opacityOf(props, cell));
	};
	return ctx.list("slots", state.cells, {
		key: (cell) => `${cell.row},${cell.column},${build}`,
		create: (cell) => {
			const made = make(cell.row, cell.column);
			const wrapper = group.create({
				children:
					made === undefined
						? []
						: Array.isArray(made)
							? made
							: [made as SceneNode],
			});
			place(wrapper, cell);
			return wrapper;
		},
		update: (wrapper, cell) => place(wrapper, cell),
	});
}

function draw(ctx: CompositeContext<CellGridProps>): SceneNode[] {
	const cells = cellsOf(ctx.props);
	const state: GridState = { props: ctx.props, theme: ctx.theme, cells };
	states.set(ctx.node, state);
	const batch = ctx.list("cells", [state], {
		key: () => "cells",
		create: () =>
			instances(rect, {
				data: state.cells.slice(),
				key: (cell: Cell) => cell.row * 100003 + cell.column,
				channels: {
					center: (cell: Cell) =>
						centerOf((states.get(ctx.node) as GridState).props, cell),
					fill: (cell: Cell) => fillOf(states.get(ctx.node) as GridState, cell),
					stroke: (cell: Cell) => {
						const { props } = states.get(ctx.node) as GridState;
						return props.stroke === undefined
							? "none"
							: cssColor(resolve(props.stroke, cell));
					},
					opacity: (cell: Cell) =>
						opacityOf((states.get(ctx.node) as GridState).props, cell),
				},
				shared: sharedOf(state) as never,
			}),
		update: (node) => {
			// A new array: the batch re-reads its channels from the latest state.
			node.update({
				data: state.cells.slice(),
				shared: sharedOf(state) as never,
			});
		},
	});
	return [...batch, ...slotsOf(ctx, state)];
}

const props: PropsDescriptor<CellGridProps> = {
	rows: { invalidates: Invalidate.UPDATE },
	columns: { invalidates: Invalidate.UPDATE },
	center: { invalidates: Invalidate.UPDATE },
	cellSize: { invalidates: Invalidate.UPDATE },
	cellWidth: { invalidates: Invalidate.UPDATE },
	cellHeight: { invalidates: Invalidate.UPDATE },
	gap: { invalidates: Invalidate.UPDATE },
	fill: { invalidates: Invalidate.UPDATE },
	selected: { invalidates: Invalidate.UPDATE },
	selectedFill: { invalidates: Invalidate.UPDATE },
	lit: { invalidates: Invalidate.UPDATE },
	litFill: { invalidates: Invalidate.UPDATE },
	cellOpacity: { invalidates: Invalidate.UPDATE },
	opacity: { invalidates: Invalidate.UPDATE },
	cell: { invalidates: Invalidate.UPDATE },
	enabled: { invalidates: Invalidate.UPDATE },
	disabledOpacity: { invalidates: Invalidate.UPDATE },
	stroke: { invalidates: Invalidate.UPDATE },
	strokeWidth: { invalidates: Invalidate.UPDATE },
	cornerRadius: { invalidates: Invalidate.UPDATE },
	label: { invalidates: Invalidate.UPDATE },
	cellLabel: { invalidates: Invalidate.UPDATE },
	onCell: { invalidates: Invalidate.UPDATE },
	disabled: { invalidates: Invalidate.UPDATE },
	zIndex: { invalidates: Invalidate.UPDATE },
	visible: { invalidates: Invalidate.UPDATE },
};

/**
 * A grid of cells to tap: rows by columns of squares, drawn as one batched node. Give `onCell` to
 * make it interactive and `selected` to show which cells are picked; the grid is then one tab
 * stop, a multi-select list whose arrow keys walk the cells by row and column. The grid holds no
 * state: the picked set is yours, so a lesson can check it or a question can grade it.
 *
 * @example
 * ```ts
 * import { cellGrid, createScene, derive, track } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const picked = track<readonly string[]>([]);
 * const key = (row: number, column: number) => `${row},${column}`;
 * scene.add(
 * 	cellGrid.create({
 * 		rows: 6,
 * 		columns: 6,
 * 		label: "Outcomes of two dice",
 * 		cellLabel: (row, column) => `first die ${column + 1}, second die ${6 - row}`,
 * 		// A Readable binds: the grid follows the picked set.
 * 		selected: derive(picked, (keys) => (row: number, column: number) =>
 * 			keys.includes(key(row, column)),
 * 		),
 * 		onCell: (row, column) => {
 * 			const k = key(row, column);
 * 			const now = picked.peek();
 * 			picked.set(now.includes(k) ? now.filter((x) => x !== k) : [...now, k]);
 * 		},
 * 	}),
 * );
 * ```
 *
 * @category Shapes
 */
export const cellGrid = defineComposite<CellGridProps>({
	name: "CellGrid",
	props,
	setup: draw,
	update: (_changed, ctx) => draw(ctx),
});
