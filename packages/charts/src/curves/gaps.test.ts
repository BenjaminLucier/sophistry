/**
 * Gaps in the line marks: a value that has no place on the plot (not finite,
 * or not positive on a log axis) breaks the line instead of being bridged,
 * and a mark with nothing to draw draws nothing.
 */

import type { SceneNode } from "@sophistry/core";
import { describe, expect, it } from "vitest";
import type { ChartProps } from "../chart.js";
import { chart } from "../chart.js";
import { mount } from "../test-harness.js";
import { density } from "./density.js";
import { ecdf } from "./ecdf.js";
import { linePlot } from "./line-plot.js";
import { regressionPlot } from "./regression.js";
import { stackPlot } from "./stack-plot.js";
import { stairs } from "./stairs.js";
import { itemsAt } from "./test-items.js";

/** The paint order the mark under test is drawn at, so axes are left out. */
const Z = 7;

/** The point counts of each piece the mark draws, one list per line. */
function pieces(layer: SceneNode, props: Partial<ChartProps> = {}): number[][] {
	const scene = mount(
		chart.create({ width: 8, height: 4, ...props, children: [layer] }),
	);
	const items = itemsAt(scene.marks(), Z);
	for (const at of items.flatMap((item) => item.points))
		expect([at.x, at.y].every(Number.isFinite)).toBe(true);
	return items.map((item) => item.polylines.map((line) => line.length));
}

describe("gaps in stairs", () => {
	it("draws each run of finite steps as its own piece", () => {
		expect(
			pieces(stairs.create({ data: [1, 2, Number.NaN, 3], zIndex: Z })),
		).toEqual([[4, 2]]);
	});

	it("draws nothing when no step is finite", () => {
		expect(
			pieces(stairs.create({ data: [Number.NaN, Number.NaN], zIndex: Z })),
		).toEqual([]);
	});

	it("keeps the gaps of each end through a transition", () => {
		const at = (blend: number) =>
			pieces(
				stairs.create({
					data: [1, Number.NaN, 3],
					to: [2, 1, 4],
					blend,
					zIndex: Z,
				}),
			);
		expect(at(0)).toEqual([[2, 2]]);
		expect(at(0.5)).toEqual([[2, 2]]);
		expect(at(1)).toEqual([[6]]);
	});

	it("still rejects edges that do not fit the data", () => {
		expect(() => pieces(stairs.create({ data: [], edges: [0, 1, 2] }))).toThrow(
			/one more entry/,
		);
	});
});

describe("an ecdf without a finite value", () => {
	it.each([{ data: [] }, { data: [Number.NaN, Number.POSITIVE_INFINITY] }])(
		"draws nothing for $data",
		({ data }) => {
			expect(pieces(ecdf.create({ data, zIndex: Z }))).toEqual([]);
		},
	);

	it("draws the series that have values", () => {
		const data = [
			{ s: "a", v: Number.NaN },
			{ s: "b", v: 1 },
			{ s: "b", v: 2 },
		];
		expect(
			pieces(ecdf.create({ data, value: "v", series: "s", zIndex: Z })),
		).toEqual([[6]]);
	});

	it("transitions from and to nothing", () => {
		const at = (data: number[], to: number[], blend: number) =>
			pieces(ecdf.create({ data, to, blend, zIndex: Z }));
		expect(at([], [1, 2], 1)).toEqual([[6]]);
		expect(at([1, 2], [], 0)).toEqual([[6]]);
		expect(at([1, 2], [], 1)).toEqual([]);
	});
});

describe("values a log axis cannot place", () => {
	const log: Partial<ChartProps> = { yAxis: { scale: "log" } };

	it("break a line", () => {
		const data = [1, 10, 0, 100, 10, -5, 1, 2];
		const layer = linePlot.create({
			data,
			x: (_, i) => i,
			y: (d) => d,
			zIndex: Z,
		});
		expect(pieces(layer, log)).toEqual([[2, 2, 2]]);
	});

	it("break stairs", () => {
		const layer = stairs.create({ data: [1, 10, 0, 100], zIndex: Z });
		expect(pieces(layer, log)).toEqual([[4, 2]]);
	});

	it("break a line along x", () => {
		const data = [-1, 0, 1, 10, 100];
		const layer = linePlot.create({
			data,
			x: (d) => d,
			y: (_, i) => i,
			zIndex: Z,
		});
		expect(pieces(layer, { xAxis: { scale: "log" } })).toEqual([[3]]);
	});
});

describe("transitions from and to an empty chart", () => {
	const data = [1, 4, 2, 5, 3];
	const x = (_: unknown, i: number) => i;
	const marks = {
		linePlot: (ends: Ends) =>
			linePlot.create({ ...ends, x, y: (d) => d as number, zIndex: Z }),
		stairs: (ends: Ends) => stairs.create({ ...ends, zIndex: Z }),
		ecdf: (ends: Ends) => ecdf.create({ ...ends, zIndex: Z }),
		density: (ends: Ends) => density.create({ ...ends, zIndex: Z }),
		regressionPlot: (ends: Ends) =>
			regressionPlot.create({ ...ends, x, y: (d) => d as number, zIndex: Z }),
	};
	interface Ends {
		data: number[];
		to?: number[];
		blend?: number;
	}
	/** The widest item's extent along x, and the strongest item's opacity. */
	const look = (layer: SceneNode) => {
		const scene = mount(
			chart.create({ width: 8, height: 4, children: [layer] }),
		);
		const items = itemsAt(scene.marks(), Z).filter(
			(item) => item.points.length > 0 && item.opacity > 0,
		);
		const widths = items.map((item) => {
			const xs = item.points.map((at) => at.x);
			return Math.max(...xs) - Math.min(...xs);
		});
		return {
			width: Math.max(0, ...widths),
			opacity: Math.max(0, ...items.map((item) => item.opacity)),
		};
	};

	it.each(Object.entries(marks))("sweep a %s in", (_, make) => {
		const at = (blend: number) => look(make({ data: [], to: data, blend }));
		const whole = look(make({ data })).width;
		expect(at(0).width).toBe(0);
		expect(at(0.5).width).toBe(0);
		// The enter stage's midpoint.
		expect(at(5 / 6).width).toBeGreaterThan(0.1 * whole);
		expect(at(5 / 6).width).toBeLessThan(0.9 * whole);
		expect(at(1).width).toBeCloseTo(whole);
	});

	it.each(Object.entries(marks))("fade a %s out", (_, make) => {
		const at = (blend: number) => look(make({ data, to: [], blend })).opacity;
		const whole = look(make({ data })).opacity;
		expect(at(0)).toBeCloseTo(whole);
		// The exit stage's midpoint.
		expect(at(1 / 6)).toBeCloseTo(whole / 2);
		expect(at(1)).toBe(0);
	});

	it("grow a stackPlot from its baseline and shrink it back", () => {
		const height = (ends: Ends) => {
			const layer = stackPlot.create({
				...ends,
				x,
				y: [(d) => d as number],
				zIndex: Z,
			});
			const scene = mount(
				chart.create({ width: 8, height: 4, children: [layer] }),
			);
			const ys = itemsAt(scene.marks(), Z).flatMap((item) =>
				item.points.map((at) => at.y),
			);
			return ys.length > 0 ? Math.max(...ys) - Math.min(...ys) : 0;
		};
		const whole = height({ data });
		expect(height({ data: [], to: data, blend: 0.5 })).toBe(0);
		expect(height({ data: [], to: data, blend: 5 / 6 })).toBeCloseTo(whole / 2);
		expect(height({ data: [], to: data, blend: 1 })).toBeCloseTo(whole);
		expect(height({ data, to: [], blend: 1 / 6 })).toBeCloseTo(whole / 2);
		expect(height({ data, to: [], blend: 1 })).toBe(0);
	});

	it("end on the ticks of the chart they lead to", () => {
		const ticks = (ends: Ends) =>
			mount(
				chart.create({
					width: 8,
					height: 4,
					children: [ecdf.create(ends)],
				}),
			)
				.texts()
				.map((spec) => spec.text);
		// An empty axis and an ecdf's both run from 0 to 1, in different steps.
		expect(ticks({ data: [], to: data, blend: 1 })).toEqual(ticks({ data }));
		expect(ticks({ data, to: [], blend: 1 })).toEqual(ticks({ data: [] }));
	});
});
