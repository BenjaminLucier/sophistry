/**
 * `item-order.ts`: where the keys move a batched node's current item.
 */

import { describe, expect, it } from "vitest";
import type { Matrix } from "../geometry/transform.js";
import type { ImageSpec, MarksSpec, StrokeStyle } from "../spec/types.js";
import { itemBox, itemPosition, stepItem } from "./item-order.js";

const style: StrokeStyle = {
	stroke: "none",
	strokeWidth: 0,
	fill: null,
	along: null,
	opacity: 1,
	fillOpacity: 1,
	lineCap: "round",
	lineJoin: "round",
	dash: null,
	dashOffset: 0,
};

/** A y-up view: scene y up is screen y down. */
const yUp: Matrix = { a: 10, b: 0, c: 0, d: -10, e: 0, f: 0 };

function marks(points: [number, number][]): MarksSpec {
	return {
		kind: "marks",
		id: 1,
		zIndex: 0,
		shape: { kind: "circle" },
		count: points.length,
		centers: new Float64Array(points.flat()),
		extents: new Float64Array(points.length).fill(0.5),
		fills: "red",
		alphas: null,
		style,
		progress: 1,
		bounds: null,
	};
}

describe("stepItem on marks", () => {
	const spec = marks([
		[2, 0],
		[0, 0],
		[1, 5],
		[1, -5],
	]);

	it("starts at the leftmost and steps along the screen's x", () => {
		expect(stepItem(spec, null, "ArrowRight", yUp)).toBe(1);
		expect(stepItem(spec, 1, "ArrowRight", yUp)).not.toBe(0);
		expect(stepItem(spec, 0, "ArrowRight", yUp)).toBe(0);
		expect(stepItem(spec, 1, "End", yUp)).toBe(0);
		expect(itemPosition(spec, 0, yUp)).toBe(4);
	});

	it("goes up and down on screen, under a y-up view", () => {
		// Item 2 is at scene y 5: above on screen.
		expect(stepItem(spec, 1, "ArrowUp", yUp)).toBe(2);
		expect(stepItem(spec, 1, "ArrowDown", yUp)).toBe(3);
		expect(stepItem(spec, 2, "ArrowUp", yUp)).toBe(2);
	});

	it("reads left to right on screen under a mirrored view", () => {
		const mirrored: Matrix = { ...yUp, a: -10 };
		expect(stepItem(spec, null, "ArrowRight", mirrored)).toBe(0);
	});

	it("ignores keys that do not navigate", () => {
		expect(stepItem(spec, 1, "a", yUp)).toBeNull();
	});

	it("boxes an item by its extent", () => {
		expect(itemBox(spec, 0)).toEqual({
			minX: 1.5,
			maxX: 2.5,
			minY: -0.5,
			maxY: 0.5,
		});
	});
});

describe("stepItem on an image", () => {
	const image: ImageSpec = {
		kind: "image",
		id: 2,
		zIndex: 0,
		pixels: { width: 3, height: 2, data: new Uint8ClampedArray(24) },
		// Row 0 at the top of a y-up scene: rows run down the screen.
		origin: { x: 0, y: 2 },
		xAxis: { x: 3, y: 0 },
		yAxis: { x: 0, y: -2 },
		smoothing: false,
		opacity: 1,
		progress: 1,
	};

	it("moves by column and row as the image is drawn", () => {
		expect(stepItem(image, null, "ArrowRight", yUp)).toBe(0);
		expect(stepItem(image, 0, "ArrowRight", yUp)).toBe(1);
		expect(stepItem(image, 2, "ArrowRight", yUp)).toBe(2);
		expect(stepItem(image, 1, "ArrowDown", yUp)).toBe(4);
		expect(stepItem(image, 4, "ArrowUp", yUp)).toBe(1);
		expect(stepItem(image, 4, "End", yUp)).toBe(5);
	});

	it("boxes a pixel", () => {
		expect(itemBox(image, 4)).toEqual({
			minX: 1,
			maxX: 2,
			minY: 0,
			maxY: 1,
		});
	});
});

describe("stepItem on marks that fill a lattice", () => {
	// Two dice: first die across (x), second up (y), stored column by column.
	const cells: [number, number][] = [];
	for (let x = 1; x <= 3; x++) for (let y = 1; y <= 3; y++) cells.push([x, y]);
	const spec = marks(cells);
	const index = (x: number, y: number) => (x - 1) * 3 + (y - 1);

	it("steps along a row and down a column, as on screen", () => {
		// Reading order starts top left: x 1, y 3 under a y-up view.
		expect(stepItem(spec, null, "ArrowRight", yUp)).toBe(index(1, 3));
		expect(stepItem(spec, index(1, 2), "ArrowRight", yUp)).toBe(index(2, 2));
		expect(stepItem(spec, index(2, 2), "ArrowLeft", yUp)).toBe(index(1, 2));
		expect(stepItem(spec, index(2, 2), "ArrowUp", yUp)).toBe(index(2, 3));
		expect(stepItem(spec, index(2, 2), "ArrowDown", yUp)).toBe(index(2, 1));
	});

	it("stays put at an edge, and ends at the bottom right", () => {
		expect(stepItem(spec, index(3, 2), "ArrowRight", yUp)).toBe(index(3, 2));
		expect(stepItem(spec, index(2, 3), "ArrowUp", yUp)).toBe(index(2, 3));
		expect(stepItem(spec, index(1, 1), "End", yUp)).toBe(index(3, 1));
	});

	it("numbers items in reading order", () => {
		expect(itemPosition(spec, index(1, 3), yUp)).toBe(1);
		expect(itemPosition(spec, index(3, 3), yUp)).toBe(3);
		expect(itemPosition(spec, index(1, 2), yUp)).toBe(4);
	});

	it("leaves a lattice with a hole to the screen-order walk", () => {
		const holed = marks(cells.slice(1));
		// Without the lattice, Right walks along x first: from (1, 2) to (1, 3)'s column-mate order.
		expect(itemPosition(holed, 0, yUp)).not.toBe(4);
	});
});

describe("stepItem with items to skip", () => {
	// A 3 by 3 lattice, column by column (first die across, second up).
	const cells: [number, number][] = [];
	for (let x = 1; x <= 3; x++) for (let y = 1; y <= 3; y++) cells.push([x, y]);
	const spec = marks(cells);
	const index = (x: number, y: number) => (x - 1) * 3 + (y - 1);
	const skipping =
		(...skipped: number[]) =>
		(item: number) =>
			skipped.includes(item);

	it("steps over a skipped item in the direction of travel", () => {
		const skip = skipping(index(2, 2), index(3, 2));
		expect(stepItem(spec, index(1, 2), "ArrowRight", yUp, skip)).toBe(
			index(1, 2),
		);
		expect(stepItem(spec, index(2, 3), "ArrowDown", yUp, skip)).toBe(
			index(2, 1),
		);
		expect(stepItem(spec, index(1, 3), "ArrowRight", yUp, skip)).toBe(
			index(2, 3),
		);
	});

	it("starts at, and Home and End land on, the first item not skipped", () => {
		const skip = skipping(index(1, 3), index(2, 3), index(3, 1));
		expect(stepItem(spec, null, "ArrowRight", yUp, skip)).toBe(index(3, 3));
		expect(stepItem(spec, index(2, 2), "Home", yUp, skip)).toBe(index(3, 3));
		expect(stepItem(spec, index(2, 2), "End", yUp, skip)).toBe(index(2, 1));
	});

	it("stays put when everything ahead is skipped", () => {
		const skip = skipping(index(3, 2), index(3, 3), index(3, 1));
		expect(stepItem(spec, index(2, 2), "ArrowRight", yUp, skip)).toBe(
			index(2, 2),
		);
	});

	it("skips on a node that is not a lattice", () => {
		const scatter = marks([
			[0, 0],
			[1, 0],
			[2, 0],
		]);
		expect(stepItem(scatter, 0, "ArrowRight", yUp, (i) => i === 1)).toBe(2);
	});
});
