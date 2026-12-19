/**
 * `cellGrid`: placement row by row, fills from `selected`, taps by cell, and the item list's
 * names and picked states.
 */

import { describe, expect, it, vi } from "vitest";
import type { ScenePointerEvent } from "../interact/types.js";
import { clockContext, themeContext } from "../scene/context.js";
import { SceneGraph } from "../scene/graph.js";
import type { SceneNode } from "../scene/types.js";
import type { MarksSpec } from "../spec/types.js";
import { resolveTheme } from "../themes/index.js";
import { createClock } from "../tween/clock.js";
import { cellGrid } from "./cell-grid.js";
import { circle } from "./circle.js";

const theme = resolveTheme({ mode: "light" });

function setup() {
	const graph = new SceneGraph({ schedule: () => {} });
	graph.root.provide(themeContext, theme);
	graph.root.provide(clockContext, createClock({ reducedMotion: "reduce" }));
	return graph;
}

/** The grid's one batched child, its spec and its handlers. */
function batch(grid: SceneNode) {
	const node = (grid as unknown as { children: SceneNode[] })
		.children[0] as unknown as {
		spec: MarksSpec;
		interactionHandlers(): {
			onTap?: (event: ScenePointerEvent) => void;
			itemLabel?: (item: number) => string | undefined;
			itemSelected?: (item: number) => boolean;
			itemDisabled?: (item: number) => boolean;
		};
	};
	return node;
}

describe("cellGrid", () => {
	it("places rows top to bottom and columns left to right", () => {
		const graph = setup();
		const grid = graph.root.add(
			cellGrid.create({ rows: 2, columns: 3, cellSize: 1, gap: 0 }),
		);
		graph.commit();
		const { spec } = batch(grid);
		expect(spec.count).toBe(6);
		// Item 0 is row 0, column 0: top left.
		expect([spec.centers[0], spec.centers[1]]).toEqual([-1, 0.5]);
		// Item 5 is row 1, column 2: bottom right.
		expect([spec.centers[10], spec.centers[11]]).toEqual([1, -0.5]);
	});

	it("fills picked cells, taps by cell, and names each cell", () => {
		const graph = setup();
		const onCell = vi.fn();
		const grid = graph.root.add(
			cellGrid.create({
				rows: 2,
				columns: 2,
				selected: (row, column) => row === 1 && column === 0,
				selectedFill: "#ff0000",
				fill: "#000000",
				cellLabel: (row, column) => `r${row} c${column}`,
				onCell,
			}),
		);
		graph.commit();
		const node = batch(grid);
		const fills = node.spec.fills as readonly string[];
		expect(fills[2]).not.toBe(fills[0]);
		const handlers = node.interactionHandlers();
		handlers.onTap?.({ item: 3 } as ScenePointerEvent);
		expect(onCell).toHaveBeenCalledWith(1, 1);
		expect(handlers.itemLabel?.(1)).toBe("r0 c1");
		expect(handlers.itemSelected?.(2)).toBe(true);
		expect(handlers.itemSelected?.(0)).toBe(false);
	});

	it("follows a new selection and ignores taps while disabled", () => {
		const graph = setup();
		const onCell = vi.fn();
		const grid = graph.root.add(
			cellGrid.create({ rows: 1, columns: 2, onCell, selected: () => false }),
		);
		graph.commit();
		grid.set("selected", (_row: number, column: number) => column === 1);
		grid.set("disabled", true);
		graph.commit();
		const node = batch(grid);
		expect(node.interactionHandlers().itemSelected?.(1)).toBe(true);
		node.interactionHandlers().onTap?.({ item: 0 } as ScenePointerEvent);
		expect(onCell).not.toHaveBeenCalled();
	});
});

type GroupLike = SceneNode & {
	children: SceneNode[];
	get(key: string): unknown;
};

describe("cellGrid sizing", () => {
	it("lays out cells of a width and height of their own", () => {
		const graph = setup();
		const grid = graph.root.add(
			cellGrid.create({
				rows: 2,
				columns: 2,
				cellWidth: 2,
				cellHeight: 1,
				gap: 0,
			}),
		);
		graph.commit();
		const { spec } = batch(grid);
		// Grid is 4 wide and 2 high: item 0 (row 0, column 0) is top left, item 3 bottom right.
		expect([spec.centers[0], spec.centers[1]]).toEqual([-1, 0.5]);
		expect([spec.centers[6], spec.centers[7]]).toEqual([1, -0.5]);
		expect([spec.extents[0], spec.extents[1]]).toEqual([1, 0.5]);
	});

	it("takes cellSize for an axis cellWidth or cellHeight leaves alone", () => {
		const graph = setup();
		const grid = graph.root.add(
			cellGrid.create({
				rows: 1,
				columns: 2,
				cellSize: 1,
				cellWidth: 3,
				gap: 0,
			}),
		);
		graph.commit();
		const { spec } = batch(grid);
		expect([spec.extents[0], spec.extents[1]]).toEqual([1.5, 0.5]);
		expect(spec.centers[0]).toBe(-1.5);
		expect(spec.centers[2]).toBe(1.5);
	});
});

describe("cellGrid per-cell style", () => {
	it("strokes and fades each cell by its place, under the grid's opacity", () => {
		const graph = setup();
		const grid = graph.root.add(
			cellGrid.create({
				rows: 1,
				columns: 3,
				strokeWidth: 0.1,
				stroke: (_row, column) => (column === 1 ? "#ff0000" : "#00ff00"),
				cellOpacity: (_row, column) => (column === 2 ? 0.5 : 1),
				opacity: 0.5,
			}),
		);
		graph.commit();
		const { spec } = batch(grid);
		expect(spec.strokes?.[0]).not.toBe(spec.strokes?.[1]);
		expect(spec.strokes?.[0]).toBe(spec.strokes?.[2]);
		expect(spec.style.strokeWidth).toBeCloseTo(0.1);
		expect(Array.from(spec.alphas ?? [])).toEqual([0.5, 0.5, 0.25]);
	});

	it("has no outline by default, and one stroke for all when given one colour", () => {
		const graph = setup();
		const plain = graph.root.add(cellGrid.create({ rows: 1, columns: 2 }));
		const outlined = graph.root.add(
			cellGrid.create({
				rows: 1,
				columns: 2,
				stroke: "#123456",
				strokeWidth: 0.05,
			}),
		);
		graph.commit();
		expect(batch(plain).spec.style.stroke).toBe("none");
		const strokes = batch(outlined).spec.strokes ?? [];
		expect(strokes[0]).toBe(strokes[1]);
		expect(strokes[0]).not.toBe("none");
	});
});

describe("cellGrid lit cells", () => {
	const fills = (grid: SceneNode) =>
		batch(grid).spec.fills as readonly string[];

	it("lights cells by predicate without picking them", () => {
		const graph = setup();
		const grid = graph.root.add(
			cellGrid.create({
				rows: 1,
				columns: 3,
				fill: "#000000",
				litFill: "#00ff00",
				selected: (_row, column) => column === 2,
				selectedFill: "#ff0000",
				lit: (_row, column) => column >= 1,
			}),
		);
		graph.commit();
		const [plain, lit, picked] = fills(grid);
		expect(lit).not.toBe(plain);
		// A picked cell shows the picked colour even when it is lit.
		expect(picked).not.toBe(lit);
		const handlers = batch(grid).interactionHandlers();
		expect(handlers.itemSelected?.(1)).toBe(false);
		expect(handlers.itemSelected?.(2)).toBe(true);
	});

	it("lights cells from a list of places, and follows a new one", () => {
		const graph = setup();
		const grid = graph.root.add(
			cellGrid.create({
				rows: 2,
				columns: 2,
				fill: "#000000",
				lit: [[1, 0]],
			}),
		);
		graph.commit();
		expect(fills(grid)[2]).not.toBe(fills(grid)[0]);
		expect(fills(grid)[3]).toBe(fills(grid)[0]);
		grid.set("lit", [[0, 1]]);
		graph.commit();
		expect(fills(grid)[1]).not.toBe(fills(grid)[0]);
		expect(fills(grid)[2]).toBe(fills(grid)[0]);
	});
});

describe("cellGrid visible cells", () => {
	it("draws only visible cells, each in its own place", () => {
		const graph = setup();
		const onCell = vi.fn();
		const grid = graph.root.add(
			cellGrid.create({
				rows: 2,
				columns: 2,
				cellSize: 1,
				gap: 0,
				visible: (row, column) => !(row === 0 && column === 1),
				cellLabel: (row, column) => `r${row} c${column}`,
				onCell,
			}),
		);
		graph.commit();
		const node = batch(grid);
		expect(node.spec.count).toBe(3);
		// Items: (0,0), (1,0), (1,1); the empty place is not an item.
		expect([node.spec.centers[2], node.spec.centers[3]]).toEqual([-0.5, -0.5]);
		const handlers = node.interactionHandlers();
		expect(handlers.itemLabel?.(1)).toBe("r1 c0");
		expect(handlers.itemLabel?.(3)).toBeUndefined();
		handlers.onTap?.({ item: 2 } as ScenePointerEvent);
		expect(onCell).toHaveBeenCalledWith(1, 1);
	});

	it("follows a new predicate", () => {
		const graph = setup();
		const grid = graph.root.add(
			cellGrid.create({ rows: 2, columns: 2, visible: () => true }),
		);
		graph.commit();
		expect(batch(grid).spec.count).toBe(4);
		grid.set("visible", (row: number) => row === 0);
		graph.commit();
		expect(batch(grid).spec.count).toBe(2);
	});

	it("hides the whole grid, cells and contents, with false", () => {
		const graph = setup();
		const grid = graph.root.add(
			cellGrid.create({
				rows: 1,
				columns: 2,
				visible: false,
				cell: () => circle.create({ radius: 0.1 }),
			}),
		);
		graph.commit();
		expect(grid.children).toHaveLength(1);
	});
});

describe("cellGrid enabled cells", () => {
	it("dims disabled cells, ignores their taps and announces them", () => {
		const graph = setup();
		const onCell = vi.fn();
		const grid = graph.root.add(
			cellGrid.create({
				rows: 1,
				columns: 3,
				enabled: (_row, column) => column !== 1,
				disabledOpacity: 0.25,
				onCell,
			}),
		);
		graph.commit();
		const node = batch(grid);
		expect(Array.from(node.spec.alphas ?? [])).toEqual([1, 0.25, 1]);
		const handlers = node.interactionHandlers();
		expect(handlers.itemDisabled?.(1)).toBe(true);
		expect(handlers.itemDisabled?.(0)).toBe(false);
		handlers.onTap?.({ item: 1 } as ScenePointerEvent);
		expect(onCell).not.toHaveBeenCalled();
		handlers.onTap?.({ item: 2 } as ScenePointerEvent);
		expect(onCell).toHaveBeenCalledWith(0, 2);
	});

	it("indexes disabled cells among the visible ones", () => {
		const graph = setup();
		const onCell = vi.fn();
		const grid = graph.root.add(
			cellGrid.create({
				rows: 1,
				columns: 3,
				visible: (_row, column) => column !== 0,
				enabled: (_row, column) => column !== 1,
				onCell,
			}),
		);
		graph.commit();
		const handlers = batch(grid).interactionHandlers();
		// Item 0 is column 1 (disabled), item 1 is column 2.
		expect(handlers.itemDisabled?.(0)).toBe(true);
		expect(handlers.itemDisabled?.(1)).toBe(false);
	});

	it("keeps everything enabled without the predicate", () => {
		const graph = setup();
		const grid = graph.root.add(
			cellGrid.create({ rows: 1, columns: 2, onCell: () => {} }),
		);
		graph.commit();
		const node = batch(grid);
		expect(node.interactionHandlers().itemDisabled).toBeUndefined();
		expect(node.spec.alphas).toBeNull();
	});
});

describe("cellGrid cell contents", () => {
	it("puts a cell's nodes in that cell's frame", () => {
		const graph = setup();
		const made = vi.fn((_row: number, _column: number) =>
			circle.create({ radius: 0.2 }),
		);
		const grid = graph.root.add(
			cellGrid.create({
				rows: 2,
				columns: 2,
				cellSize: 1,
				gap: 0,
				visible: (row, column) => !(row === 0 && column === 0),
				cell: made,
			}),
		);
		graph.commit();
		const slots = grid.children.slice(1) as GroupLike[];
		expect(slots).toHaveLength(3);
		expect(made).toHaveBeenCalledTimes(3);
		expect(made).not.toHaveBeenCalledWith(0, 0);
		// The (0, 1) cell: top right.
		expect([slots[0]?.get("x"), slots[0]?.get("y")]).toEqual([0.5, 0.5]);
		expect(slots[0]?.children).toHaveLength(1);
		// (1, 0): bottom left.
		expect([slots[1]?.get("x"), slots[1]?.get("y")]).toEqual([-0.5, -0.5]);
	});

	it("builds a cell's contents once, and again when the function changes", () => {
		const graph = setup();
		const first = vi.fn(() => circle.create({ radius: 0.2 }));
		const grid = graph.root.add(
			cellGrid.create({ rows: 1, columns: 2, cell: first }),
		);
		graph.commit();
		grid.set("gap", 0.5);
		graph.commit();
		expect(first).toHaveBeenCalledTimes(2);
		const second = vi.fn(() => [
			circle.create({ radius: 0.1 }),
			circle.create({ radius: 0.2 }),
		]);
		grid.set("cell", second);
		graph.commit();
		expect(second).toHaveBeenCalledTimes(2);
		expect((grid.children[1] as GroupLike).children).toHaveLength(2);
		expect(grid.children).toHaveLength(3);
	});

	it("fades a disabled cell's contents with it, and moves them with the grid", () => {
		const graph = setup();
		const grid = graph.root.add(
			cellGrid.create({
				rows: 1,
				columns: 2,
				cellSize: 1,
				gap: 0,
				enabled: (_row, column) => column === 0,
				opacity: 0.5,
				cell: () => circle.create({ radius: 0.2 }),
			}),
		);
		graph.commit();
		const slots = () => grid.children.slice(1) as GroupLike[];
		expect(slots().map((slot) => slot.get("opacity"))).toEqual([0.5, 0.2]);
		grid.set("center", { x: 3, y: 0 });
		graph.commit();
		expect(slots()[0]?.get("x")).toBe(2.5);
	});

	it("adds nothing for a cell that returns nothing", () => {
		const graph = setup();
		const grid = graph.root.add(
			cellGrid.create({
				rows: 1,
				columns: 2,
				cell: (_row, column) =>
					column === 0 ? undefined : circle.create({ radius: 0.2 }),
			}),
		);
		graph.commit();
		const slots = grid.children.slice(1) as GroupLike[];
		expect(slots.map((slot) => slot.children.length)).toEqual([0, 1]);
	});
});
