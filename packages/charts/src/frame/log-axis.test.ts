/**
 * A log axis has no place for a value at or below 0: every mark leaves it
 * out, and a mark that grows from a baseline grows from the axis's low end.
 */

import { isDeepStrictEqual } from "node:util";
import type { SceneNode } from "@sophistry/core";
import { describe, expect, it } from "vitest";
import * as charts from "../index.js";
import { markItems, mount } from "../test-harness.js";

const { chart } = charts;

/** One datum per sign of every channel, among enough positive ones to draw. */
const values = [-5, 0, 0.5, 2, 30, 8, -1, 100];
interface Row {
	id: string;
	i: number;
	v: number;
	low: number;
	high: number;
	next: number;
	s: string;
}
const rows = (vs: readonly number[]): Row[] =>
	vs.map((v, i) => ({
		id: `k${i}`,
		i: i + 1,
		v,
		low: v - 3,
		high: v + 4,
		next: vs[(i + 1) % vs.length] as number,
		s: i % 2 ? "a" : "b",
	}));
const data = rows(values);
const to = rows([3, -2, 0, 0.1, 50, -8, 6, 0]);

type Ends = { data: Row[]; to?: Row[]; blend?: number };
type Make = (ends: Ends, along: "x" | "y") => SceneNode;
/** `value` on the log axis and `other` on the linear one. */
const on = (along: "x" | "y", value: string, other = "i") =>
	along === "y" ? { x: other, y: value } : { x: value, y: other };
const orientation = (along: "x" | "y") =>
	along === "y" ? ("vertical" as const) : ("horizontal" as const);

/** Every mark whose data sit on an axis; `ends` when it takes a `to`. */
const keyed: Record<string, Make> = {
	bars: (ends, along) =>
		charts.bars.create({
			...ends,
			category: "id",
			value: "v",
			orientation: orientation(along),
			labels: true,
		}),
	"bars from a base": (ends, along) =>
		charts.bars.create({
			...ends,
			category: "id",
			value: "high",
			base: "low",
			orientation: orientation(along),
			labels: true,
			reference: "next",
		}),
	"stacked bars": (ends, along) =>
		charts.bars.create({
			...ends,
			category: "s",
			value: "v",
			series: "id",
			layout: "stack",
			orientation: orientation(along),
			labels: true,
		}),
	rules: (ends, along) =>
		(along === "y" ? charts.ruleY : charts.ruleX).create({
			...ends,
			...(along === "y" ? { y: "v" } : { x: "v" }),
		} as never),
	"rule spans": (ends, along) =>
		(along === "y" ? charts.ruleX : charts.ruleY).create({
			...ends,
			...(along === "y"
				? { x: "i", y1: "low", y2: "high" }
				: { y: "i", x1: "low", x2: "high" }),
		} as never),
	rects: (ends, along) =>
		charts.rects.create({
			...ends,
			...(along === "y"
				? { x1: "i", x2: "i", y1: "low", y2: "high" }
				: { x1: "low", x2: "high", y1: "i", y2: "i" }),
		}),
	links: (ends, along) =>
		charts.links.create({
			data: ends.data,
			...(along === "y"
				? { x1: "i", y1: "v", x2: "i", y2: "next" }
				: { x1: "v", y1: "i", x2: "next", y2: "i" }),
		}),
	vectors: (ends, along) =>
		charts.vectors.create({
			data: ends.data,
			...on(along, "v"),
			u: "low",
			v: "low",
		}),
	rug: (ends, along) => charts.rug.create({ ...ends, value: "v", axis: along }),
	stem: (ends) => charts.stem.create({ ...ends, x: "i", y: "v" }),
	"stem along x": (ends) => charts.stem.create({ ...ends, x: "v", y: "i" }),
	"stem from 0": (ends) =>
		charts.stem.create({ ...ends, x: "i", y: "v", baseline: 0 }),
	scatter: (ends, along) =>
		charts.scatter.create({ ...ends, ...on(along, "v") }),
	strip: (ends, along) =>
		charts.strip.create({
			...ends,
			category: "s",
			value: "v",
			orientation: orientation(along),
		}),
	beeswarm: (ends, along) =>
		charts.beeswarm.create({
			...ends,
			category: "s",
			value: "v",
			orientation: orientation(along),
		}),
	ticks: (ends, along) =>
		(along === "y" ? charts.tickY : charts.tickX).create({
			...ends,
			...on(along, "v"),
		} as never),
	labels: (ends, along) =>
		charts.labels.create({ ...ends, ...on(along, "v"), text: "id" }),
	eventPlot: ({ data }) =>
		charts.eventPlot.create({
			data,
			events: (d: Row) => [d.v, d.next],
			lineOffset: 1,
		} as never),
	linePlot: (ends, along) =>
		charts.linePlot.create({ ...ends, ...on(along, "v") }),
	stairs: (ends) =>
		charts.stairs.create({
			...ends,
			data: ends.data.map((d) => d.v),
			...(ends.to ? { to: ends.to.map((d) => d.v) } : {}),
		} as never),
	"stairs with edges": (ends) =>
		charts.stairs.create({
			data: ends.data.map((d) => Math.abs(d.v) + 1),
			edges: [-2, -1, 0, 1, 2, 3, 4, 5, 6],
		} as never),
	fillBetween: (ends) =>
		charts.fillBetween.create({ ...ends, x: "i", y1: "low", y2: "high" }),
	"fillBetween to the baseline": (ends) =>
		charts.fillBetween.create({ ...ends, x: "i", y1: "v" } as never),
	"fillBetween along x": (ends) =>
		charts.fillBetween.create({ ...ends, x: "v", y1: "i" } as never),
	stackPlot: (ends) =>
		charts.stackPlot.create({ ...ends, x: "i", y: ["v", "next"] }),
	"stackPlot from 0": (ends) =>
		charts.stackPlot.create({ ...ends, x: "i", y: ["v"], baseline: 0 }),
	"centred stackPlot": (ends) =>
		charts.stackPlot.create({
			...ends,
			x: "i",
			y: ["high", "next"],
			offset: "silhouette",
		} as never),
	regressionPlot: (ends, along) =>
		charts.regressionPlot.create({ ...ends, ...on(along, "v") }),
	density: (ends) => charts.density.create({ ...ends, x: "v" }),
	"upright density": (ends) =>
		charts.density.create({
			...ends,
			x: "v",
			orientation: "horizontal",
		} as never),
	ecdf: (ends) => charts.ecdf.create({ ...ends, value: "v" }),
	errorBar: (ends) =>
		charts.errorBar.create({ ...ends, x: "i", y: "v", yError: () => 3 }),
	"errorBar along x": (ends) =>
		charts.errorBar.create({ ...ends, x: "v", y: "i", xError: () => 3 }),
	histogram: (ends) => charts.histogram.create({ ...ends, value: "v" }),
	candlestick: (ends) =>
		charts.candlestick.create({
			data: ends.data,
			x: "i",
			open: "v",
			close: "next",
			low: "low",
			high: "high",
		}),
	hexBin: (ends, along) =>
		charts.hexBin.create({ radius: 0.3, data: ends.data, ...on(along, "v") }),
	hist2d: (ends, along) =>
		charts.hist2d.create({ data: ends.data, ...on(along, "v") }),
	tripcolor: (ends, along) =>
		charts.tripcolor.create({
			data: ends.data,
			...on(along, "v", "next"),
			value: "i",
		}),
	triContour: (ends, along) =>
		charts.triContour.create({
			data: ends.data,
			...on(along, "v", "next"),
			value: "i",
		}),
	triContourF: (ends, along) =>
		charts.triContourF.create({
			data: ends.data,
			...on(along, "v", "next"),
			value: "i",
		}),
	contour: (_, along) => charts.contour.create(grid(along, 4)),
	contourF: (_, along) => charts.contourF.create(grid(along, 4)),
	pcolormesh: (_, along) => charts.pcolormesh.create(grid(along, 5)),
	imshow: (_, along) =>
		charts.imshow.create({
			values: field,
			xRange: along === "x" ? [-1, 10] : [0, 4],
			yRange: along === "y" ? [-1, 10] : [0, 4],
		}),
	barbs: (_, along) =>
		charts.barbs.create({
			function: () => ({ x: 20, y: 10 }),
			xRange: along === "x" ? [-1, 10] : [0, 4],
			yRange: along === "y" ? [-1, 10] : [0, 4],
		} as never),
};

const field = [
	[1, 2, 3, 4],
	[2, 3, 4, 5],
	[3, 4, 5, 6],
	[4, 5, 6, 8],
];
/** A 4 × 4 field over values of every sign on the log axis. */
const grid = (along: "x" | "y", count: number) => {
	const log = [-2, 0, 1, 10, 100].slice(0, count);
	const linear = [0, 1, 2, 3, 4].slice(0, count);
	return {
		xs: along === "x" ? log : linear,
		ys: along === "y" ? log : linear,
		values: field,
	};
};

type Size = { width: number; height: number; yAxis: { scale: "log" } };
const presets: Record<string, (size: Size) => SceneNode> = {
	barChart: (size) => charts.barChart.create({ data: values, ...size }),
	waterfall: (size) =>
		charts.waterfall.create({
			data,
			value: "v",
			label: "id",
			...size,
		} as never),
	boxPlot: (size) =>
		charts.boxPlot.create({ data: [values, [1, 2, 3, 50]], ...size } as never),
	violinPlot: (size) =>
		charts.violinPlot.create({
			data: [values, [1, 2, 3, 50]],
			...size,
		} as never),
};

/** Every number in `value` that is not finite, by path. */
function nonFinite(value: unknown, path = "", out: string[] = []): string[] {
	if (typeof value === "number") {
		if (!Number.isFinite(value)) out.push(`${path}: ${value}`);
	} else if (value && typeof value === "object") {
		const entries = ArrayBuffer.isView(value)
			? Array.from(value as unknown as ArrayLike<number>).entries()
			: Object.entries(value);
		for (const [key, part] of entries) nonFinite(part, `${path}.${key}`, out);
	}
	return out;
}

const drawn = (node: SceneNode) =>
	nonFinite(mount(node).graph.frame.map((spec) => ({ ...spec })));

describe.each(["x", "y"] as const)("on a log %s axis", (along) => {
	const plot = (layer: SceneNode) =>
		chart.create({
			width: 8,
			height: 4,
			[along === "x" ? "xAxis" : "yAxis"]: { scale: "log" },
			children: [layer],
		});

	it.each(Object.entries(keyed))("%s has finite geometry", (_, make) => {
		expect(drawn(plot(make({ data }, along)))).toEqual([]);
	});

	it.each(Object.entries(keyed))(
		"%s has finite geometry in a transition",
		(_, make) => {
			for (const blend of [0, 0.2, 0.5, 0.8, 1])
				expect(drawn(plot(make({ data, to, blend }, along)))).toEqual([]);
		},
	);
});

it.each(Object.entries(presets))(
	"%s has finite geometry on a log axis",
	(_, make) => {
		expect(
			drawn(make({ width: 8, height: 4, yAxis: { scale: "log" } })),
		).toEqual([]);
	},
);

describe("on a log y axis over 1 to 100", () => {
	const SIZE = { width: 8, height: 4 };
	/** Scene y of the plot's low edge. */
	const LOW = -2;
	/** Every outline drawn by `layer`, as its y values, lowest mark first. */
	const spansOf = (layer: SceneNode) => {
		const frame = itemsOf([]);
		return itemsOf([layer]).filter(
			(item) => !frame.some((other) => isDeepStrictEqual(other, item)),
		);
	};
	const itemsOf = (children: SceneNode[]) =>
		mount(
			chart.create({
				...SIZE,
				xRange: [0, 4],
				yRange: [1, 100],
				yAxis: { scale: "log" },
				children,
			}),
		)
			.marks()
			.flatMap((spec) => markItems(spec))
			.map((item) => {
				const ys = item.polylines.flat().map((p) => p.y);
				const xs = item.polylines.flat().map((p) => p.x);
				return {
					low: Math.min(...ys),
					high: Math.max(...ys),
					left: Math.min(...xs),
					right: Math.max(...xs),
				};
			});
	const near = (value: number) => expect.closeTo(value, 6);

	it("leaves out a bar at or below 0 and stands the rest on the low edge", () => {
		const spans = spansOf(
			charts.bars.create({
				data: [-3, 0, 10],
				category: (_: number, i: number) => `c${i}`,
			}),
		);
		expect(spans).toEqual([
			expect.objectContaining({ low: near(LOW), high: near(0) }),
		]);
	});

	it("runs a bar with a base at or below 0 from the low edge", () => {
		const spans = spansOf(
			charts.bars.create({
				data: [
					{ id: "a", from: -4, to: 10 },
					{ id: "b", from: -4, to: 0 },
				],
				category: "id",
				value: "to",
				base: "from",
			}),
		);
		expect(spans).toEqual([
			expect.objectContaining({ low: near(LOW), high: near(0) }),
		]);
	});

	it("draws an error bar's upper half, and its lower one to the low edge uncapped", () => {
		const spans = spansOf(
			charts.errorBar.create({
				data: [{ x: 1, y: 10 }],
				x: "x",
				y: "y",
				yError: () => [20, 90],
				markerRadius: 0,
			} as never),
		);
		const bar = spans.filter((span) => span.right === span.left);
		const caps = spans.filter(
			(span) => span.right > span.left && span.high - span.low < 1e-9,
		);
		expect(bar).toContainEqual(
			expect.objectContaining({ low: near(LOW), high: near(2) }),
		);
		expect(caps.map((cap) => cap.high)).toEqual([near(2)]);
	});

	it("splits an area where its value has no place", () => {
		const spans = spansOf(
			charts.fillBetween.create({
				data: [10, 10, 0, 10, 10],
				x: (_: number, i: number) => i,
				y1: (d: number) => d,
			} as never),
		);
		expect(spans.length).toBe(1);
		expect(spans[0]).toMatchObject({ low: near(LOW), high: near(0) });
	});

	it("stands a stem with a baseline of 0 on the low edge", () => {
		const spans = spansOf(
			charts.stem.create({ data: [10], baseline: 0, markerRadius: 0 }),
		);
		expect(spans).toContainEqual(
			expect.objectContaining({ low: near(LOW), high: near(0) }),
		);
	});

	it("runs a rectangle whose lower edge is below 0 to the low edge", () => {
		const spans = spansOf(
			charts.rects.create({
				data: [
					{ from: -5, to: 10 },
					{ from: -5, to: -1 },
				],
				y1: "from",
				y2: "to",
			}),
		);
		expect(spans).toEqual([
			expect.objectContaining({ low: near(LOW), high: near(0) }),
		]);
	});

	it("runs a cell whose lower edge is at 0 to the low edge", () => {
		const spans = spansOf(
			charts.pcolormesh.create({
				xs: [0, 1],
				ys: [-5, 0, 10],
				values: [[1], [2]],
			}),
		);
		expect(spans).toEqual([
			expect.objectContaining({ low: near(LOW), high: near(0) }),
		]);
	});
});
