import { describe, expect, it } from "vitest";
import { arrow } from "../../shapes/arrow.js";
import { manualGraph, shapeSpec } from "../../shapes/test-graph.js";
import {
	measure,
	revealedPolylines,
	revealLength,
	revealRuns,
} from "./arclength.js";
import type { Polyline } from "./types.js";

const shaft: Polyline = [
	{ x: 0, y: 0 },
	{ x: 10, y: 0 },
];
const up: Polyline = [
	{ x: 10, y: 0 },
	{ x: 8, y: 2 },
];
const down: Polyline = [
	{ x: 10, y: 0 },
	{ x: 8, y: -2 },
];

describe("reveal runs", () => {
	it("groups subpaths in a row that start at the same point", () => {
		const tables = [shaft, up, down].map(measure);
		expect(revealRuns(tables)).toEqual([
			[0, 1],
			[1, 3],
		]);
	});

	it("costs a run its longest member once", () => {
		const tables = [shaft, up, down].map(measure);
		expect(revealLength(tables)).toBeCloseTo(10 + Math.hypot(2, 2));
	});

	it("draws the shaft first, then both barbs out of the point together", () => {
		const tables = [shaft, up, down].map(measure);
		const total = revealLength(tables);
		const barb = Math.hypot(2, 2);
		// The shaft and half a barb's length.
		const drawn = revealedPolylines(tables, total, (10 + barb / 2) / total);
		expect(drawn).toHaveLength(3);
		const [, a, b] = drawn as [Polyline, Polyline, Polyline];
		expect(a[0]).toEqual({ x: 10, y: 0 });
		expect(b[0]).toEqual({ x: 10, y: 0 });
		expect(a.at(-1)?.x).toBeCloseTo(9);
		expect(a.at(-1)?.y).toBeCloseTo(1);
		expect(b.at(-1)?.y).toBeCloseTo(-1);
	});

	it("keeps parts with different starts in order", () => {
		const elsewhere: Polyline = [
			{ x: 0, y: 5 },
			{ x: 10, y: 5 },
		];
		const tables = [shaft, elsewhere].map(measure);
		expect(revealLength(tables)).toBeCloseTo(20);
		const drawn = revealedPolylines(tables, 20, 0.25);
		expect(drawn).toHaveLength(1);
	});

	it("grows an arrow's vee from its point once the shaft is drawn", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			arrow.create({ from: { x: 0, y: 0 }, to: { x: 4, y: 0 } }),
		);
		commit();
		const [, left, right] = shapeSpec(node).curvePaths ?? [];
		expect(left?.start).toEqual({ x: 4, y: 0 });
		expect(right?.start).toEqual({ x: 4, y: 0 });
	});
});
