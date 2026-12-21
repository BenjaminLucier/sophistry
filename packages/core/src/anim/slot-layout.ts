import type { Point } from "../geometry/index.js";

/**
 * Maps a slot index to a point in scene units.
 *
 * `count` is the number of slots *in the order the point is asked for*, so
 * layouts that depend on it (a centred row, a circle) reflow when items are
 * inserted or removed.
 *
 * @category Layout
 */
export type SlotLayout = (index: number, count: number) => Point;

/** Options for {@link rowSlots}. @category Layout */
export interface RowSlotsOptions {
	/**
	 * Distance between neighbouring slot centres.
	 * @default 1.2
	 */
	spacing?: number;
	/**
	 * Row height (y).
	 * @default 0
	 */
	y?: number;
	/**
	 * `"center"` (default) keeps the row centred on `x` as its length changes;
	 * `"start"` pins slot 0 at `x` and grows to the right.
	 */
	align?: "center" | "start";
	/**
	 * Centre (or start, for `align: "start"`) x.
	 * @default 0
	 */
	x?: number;
}

/**
 * A horizontal row of slots, left to right.
 *
 * @param options - See {@link RowSlotsOptions}.
 * @returns A {@link SlotLayout}.
 * @category Layout
 */
export function rowSlots(options: RowSlotsOptions = {}): SlotLayout {
	const { spacing = 1.2, y = 0, align = "center", x = 0 } = options;
	return (index, count) => ({
		x:
			align === "center"
				? x + (index - (count - 1) / 2) * spacing
				: x + index * spacing,
		y,
	});
}

/** Options for {@link gridSlots}. @category Layout */
export interface GridSlotsOptions {
	/** Number of columns. Defaults to `ceil(sqrt(count))`. */
	columns?: number;
	/**
	 * Horizontal distance between slot centres.
	 * @default 1.2
	 */
	columnSpacing?: number;
	/** Vertical distance between slot centres. Defaults to `columnSpacing`. */
	rowSpacing?: number;
	/** Centre of the grid. Defaults to the origin. */
	center?: Point;
}

/**
 * A row-major grid of slots (rows run downward, since y is up), centred on
 * `center`.
 *
 * @param options - See {@link GridSlotsOptions}.
 * @returns A {@link SlotLayout}.
 *
 * @category Layout
 */
export function gridSlots(options: GridSlotsOptions = {}): SlotLayout {
	const columnSpacing = options.columnSpacing ?? 1.2;
	const rowSpacing = options.rowSpacing ?? columnSpacing;
	const center = options.center ?? { x: 0, y: 0 };
	return (index, count) => {
		const columns = Math.max(
			1,
			options.columns ?? Math.ceil(Math.sqrt(Math.max(1, count))),
		);
		const rows = Math.ceil(count / columns);
		const col = index % columns;
		const row = Math.floor(index / columns);
		return {
			x: center.x + (col - (columns - 1) / 2) * columnSpacing,
			y: center.y - (row - (rows - 1) / 2) * rowSpacing,
		};
	};
}

/** Options for {@link circleSlots}. @category Layout */
export interface CircleSlotsOptions {
	/**
	 * Circle radius.
	 * @default 3
	 */
	radius?: number;
	/**
	 * Angle of slot 0 in radians, counter-clockwise from +x. The top by default.
	 * @default Math.PI / 2
	 */
	start?: number;
	/** Go clockwise (default) or counter-clockwise. */
	clockwise?: boolean;
	/** Centre of the circle. Defaults to the origin. */
	center?: Point;
}

/**
 * Slots evenly spaced round a circle; the layout of a ring buffer, a round
 * table, or a cycle of states.
 *
 * @param options - See {@link CircleSlotsOptions}.
 * @returns A {@link SlotLayout}.
 *
 * @category Layout
 */
export function circleSlots(options: CircleSlotsOptions = {}): SlotLayout {
	const { radius = 3, start = Math.PI / 2, clockwise = true } = options;
	const center = options.center ?? { x: 0, y: 0 };
	return (index, count) => {
		const angle =
			start +
			(clockwise ? -1 : 1) * ((2 * Math.PI * index) / Math.max(1, count));
		return {
			x: center.x + radius * Math.cos(angle),
			y: center.y + radius * Math.sin(angle),
		};
	};
}
