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
