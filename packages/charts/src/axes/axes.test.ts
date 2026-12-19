/**
 * The charts' marks as children of a core `axes`: each lands at the data
 * positions of the axes' own coordinate system (linear and log), sizes stay
 * in scene units, and the axes' clip applies.
 */

import type { SceneNode } from "@sophistry/core";
import { axes, axesOf } from "@sophistry/core";
import type { MarksSpec } from "@sophistry/core/internal";
import { describe, expect, it } from "vitest";
import { bars } from "../bars/bars.js";
import { histogram } from "../bars/histogram.js";
import { ruleX, ruleY } from "../bars/rules.js";
import { drawnBoxes, specsOf } from "../bars/test-helpers.js";
import { chart } from "../chart.js";
import { ecdf } from "../curves/ecdf.js";
import { linePlot } from "../curves/line-plot.js";
import { stairs } from "../curves/stairs.js";
import { rug } from "../points/rug.js";
import { scatter } from "../points/scatter.js";
import { stem } from "../points/stem.js";
import { beeswarm } from "../points/strip.js";
import { dotsOf, segmentsOf } from "../points/test-utils.js";
import { markItems, mount } from "../test-harness.js";

const round = (value: number) => Math.round(value * 1e3) / 1e3 + 0;

/** `value` with every number rounded the way {@link round} does. */
const roundFields = <T extends object>(value: T): T =>
	Object.fromEntries(
		Object.entries(value).map(([key, field]) => [
			key,
			typeof field === "number" ? round(field) : field,
		]),
	) as T;

/** `layer` as the only child of a core axes. */
function inAxes(layer: SceneNode, props: Record<string, unknown> = {}) {
	const node = axes.create({
		xRange: [0, 10, 1],
		yRange: [0, 10, 1],
		width: 8,
		height: 5,
		...props,
		children: [layer],
	} as never);
	const scene = mount(node);
	const system = axesOf(node);
	if (!system) throw new Error("no coordinate system");
	return {
		node,
		scene,
		system,
		marks: (): MarksSpec[] => specsOf(scene.marks(), layer),
		/** The vertices of every outline the layer draws, placed in scene units. */
		vertices: () =>
			specsOf(scene.marks(), layer).flatMap((spec) =>
				markItems(spec).flatMap((item) => item.polylines.flat()),
			),
		boxes: () => drawnBoxes(specsOf(scene.marks(), layer)),
		dots: () => dotsOf(specsOf(scene.marks(), layer)).map(roundFields),
		segments: () => segmentsOf(specsOf(scene.marks(), layer)).map(roundFields),
		texts: () => specsOf(scene.texts(), layer),
	};
}

/** A box's data-unit corners, as scene `[minX, maxX]` and `[minY, maxY]` spans of two data points. */
const span = (
	system: NonNullable<ReturnType<typeof axesOf>>,
	a: { x: number; y: number },
	b: { x: number; y: number },
) => {
	const p = system.toScene(a);
	const q = system.toScene(b);
	return {
		minX: round(Math.min(p.x, q.x)),
		maxX: round(Math.max(p.x, q.x)),
		minY: round(Math.min(p.y, q.y)),
		maxY: round(Math.max(p.y, q.y)),
	};
};
const rounded = (box: {
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
}) => ({
	minX: round(box.minX),
	maxX: round(box.maxX),
	minY: round(box.minY),
	maxY: round(box.maxY),
});

describe("bars", () => {
	const rows = [
		{ k: 1, v: 3 },
		{ k: 2, v: 5 },
		{ k: 4, v: 2 },
	];

	it("stand on their category's data x, 0.6 of the smallest gap wide, up to their value", () => {
		const { system, boxes } = inAxes(
			bars.create({ data: rows, category: "k", value: "v" } as never),
		);
		const drawn = boxes()
			.map(rounded)
			.sort((a, b) => a.minX - b.minX);
		expect(drawn).toHaveLength(3);
		rows.forEach((row, i) => {
			expect(drawn[i]).toMatchObject(
				span(system, { x: row.k - 0.3, y: 0 }, { x: row.k + 0.3, y: row.v }),
			);
		});
	});

	it("take their width in data units from barWidth", () => {
		const { system, boxes } = inAxes(
			bars.create({
				data: rows,
				category: "k",
				value: "v",
				barWidth: 0.5,
			} as never),
		);
		const first = boxes()
			.map(rounded)
			.sort((a, b) => a.minX - b.minX)[0];
		expect(first).toMatchObject(
			span(system, { x: 0.75, y: 0 }, { x: 1.25, y: 3 }),
		);
	});

	it("default to the datum's index as the x position", () => {
		const { system, boxes } = inAxes(bars.create({ data: [4, 6] } as never));
		const drawn = boxes()
			.map(rounded)
			.sort((a, b) => a.minX - b.minX);
		expect(drawn[0]).toMatchObject(
			span(system, { x: -0.3, y: 0 }, { x: 0.3, y: 4 }),
		);
		expect(drawn[1]).toMatchObject(
			span(system, { x: 0.7, y: 0 }, { x: 1.3, y: 6 }),
		);
	});

	it("dodge side by side inside the band", () => {
		const data = [
			{ k: 1, s: "a", v: 3 },
			{ k: 1, s: "b", v: 4 },
			{ k: 2, s: "a", v: 2 },
			{ k: 2, s: "b", v: 5 },
		];
		const { system, boxes } = inAxes(
			bars.create({
				data,
				category: "k",
				value: "v",
				series: "s",
				layout: "dodge",
			} as never),
		);
		const drawn = boxes().map(rounded);
		expect(drawn).toHaveLength(4);
		// The band of x = 1 is [0.7, 1.3], split in halves (the dodge keeps a
		// small gap between them, so each half sits inside its half).
		const left = span(system, { x: 0.7, y: 0 }, { x: 1, y: 3 });
		const right = span(system, { x: 1, y: 0 }, { x: 1.3, y: 4 });
		const a = drawn.find((box) => round(box.maxY) === left.maxY);
		const b = drawn.find((box) => round(box.maxY) === right.maxY);
		expect(a).toBeDefined();
		expect(b).toBeDefined();
		expect(a!.minX).toBeGreaterThanOrEqual(left.minX - 1e-3);
		expect(a!.maxX).toBeLessThanOrEqual(left.maxX + 1e-3);
		expect(b!.minX).toBeGreaterThanOrEqual(right.minX - 1e-3);
		expect(b!.maxX).toBeLessThanOrEqual(right.maxX + 1e-3);
		expect(a!.maxX).toBeLessThanOrEqual(b!.minX + 1e-3);
		expect(a!.minY).toBe(left.minY);
	});

	it("lie along y when horizontal", () => {
		const { system, boxes } = inAxes(
			bars.create({
				data: rows,
				category: "k",
				value: "v",
				orientation: "horizontal",
			} as never),
		);
		const drawn = boxes()
			.map(rounded)
			.sort((a, b) => a.minY - b.minY);
		expect(drawn).toHaveLength(3);
		expect(drawn).toContainEqual(
			span(system, { x: 0, y: 0.7 }, { x: 3, y: 1.3 }),
		);
	});

	it("grow from the axes' crossing, which stays on screen", () => {
		const { system, boxes } = inAxes(
			bars.create({
				data: [
					{ k: 1, v: -2 },
					{ k: 2, v: 3 },
				],
				category: "k",
				value: "v",
			} as never),
			{ yRange: [-4, 6, 2] },
		);
		const drawn = boxes()
			.map(rounded)
			.sort((a, b) => a.minX - b.minX);
		expect(drawn[0]).toMatchObject(
			span(system, { x: 0.7, y: 0 }, { x: 1.3, y: -2 }),
		);
		expect(drawn[1]).toMatchObject(
			span(system, { x: 1.7, y: 0 }, { x: 2.3, y: 3 }),
		);
	});

	it("reach their value on a log y axis, from the bottom of the range", () => {
		const { system, boxes } = inAxes(
			bars.create({
				data: [
					{ k: 1, v: 100 },
					{ k: 2, v: 10 },
				],
				category: "k",
				value: "v",
			} as never),
			{ yRange: [1, 1000], yAxis: { scale: "log" } },
		);
		const drawn = boxes()
			.map(rounded)
			.sort((a, b) => a.minX - b.minX);
		expect(drawn[0]).toMatchObject(
			span(system, { x: 0.7, y: 1 }, { x: 1.3, y: 100 }),
		);
		expect(drawn[1]).toMatchObject(
			span(system, { x: 1.7, y: 1 }, { x: 2.3, y: 10 }),
		);
	});

	it("are clipped to the plotting area, like any child", () => {
		const { marks } = inAxes(
			bars.create({ data: rows, category: "k", value: "v" } as never),
		);
		expect(marks()[0]?.clip).toHaveLength(1);
		const free = inAxes(
			bars.create({ data: rows, category: "k", value: "v" } as never),
			{
				clip: false,
			},
		);
		expect(free.marks()[0]?.clip).toBeUndefined();
	});

	it("write each value past the bar's end with labels", () => {
		const { texts, system } = inAxes(
			bars.create({
				data: [{ k: 2, v: 5 }],
				category: "k",
				value: "v",
				labels: true,
			} as never),
		);
		const label = texts().find((text) => text.text === "5");
		expect(label).toBeDefined();
		const top = system.toScene({ x: 2, y: 5 });
		expect(label!.at.x).toBeCloseTo(top.x, 3);
		expect(label!.at.y).toBeGreaterThan(top.y);
	});

	it("draw nothing at a category that is not a number", () => {
		const { boxes } = inAxes(
			bars.create({
				data: [{ k: "a", v: 3 }],
				category: "k",
				value: "v",
			} as never),
		);
		expect(boxes()).toHaveLength(0);
	});

	it("follow the axes when their range changes", () => {
		const { node, scene, system, boxes } = inAxes(
			bars.create({ data: rows, category: "k", value: "v" } as never),
		);
		const before = boxes().map(rounded);
		node.set("xRange", [0, 20, 5] as never);
		scene.commit();
		const after = boxes().map(rounded);
		expect(after).not.toEqual(before);
		const next = axesOf(node)!;
		expect(next).not.toBe(system);
		expect(after).toContainEqual(
			span(next, { x: 0.7, y: 0 }, { x: 1.3, y: 3 }),
		);
	});
});

describe("histogram", () => {
	it("bins raw data and draws each bin at its data edges", () => {
		const { system, boxes } = inAxes(
			histogram.create({ data: [1, 2, 2, 3, 5], range: [0, 6, 1] } as never),
		);
		const drawn = boxes()
			.map(rounded)
			.sort((a, b) => a.minX - b.minX);
		const counts = [1, 2, 1, 1];
		const edges = [1, 2, 3, 5];
		expect(drawn).toHaveLength(4);
		counts.forEach((count, i) => {
			expect(drawn[i]).toMatchObject(
				span(
					system,
					{ x: edges[i] as number, y: 0 },
					{ x: (edges[i] as number) + 1, y: count },
				),
			);
		});
	});

	it("takes its bin width from binCount over the data range", () => {
		const { system, boxes } = inAxes(
			histogram.create({
				data: [0, 2, 4, 6],
				binCount: 2,
				range: [0, 6],
			} as never),
		);
		const drawn = boxes()
			.map(rounded)
			.sort((a, b) => a.minX - b.minX);
		expect(drawn).toHaveLength(2);
		expect(drawn[0]).toMatchObject(
			span(system, { x: 0, y: 0 }, { x: 3, y: 2 }),
		);
		expect(drawn[1]).toMatchObject(
			span(system, { x: 3, y: 0 }, { x: 6, y: 2 }),
		);
	});
});

describe("stem", () => {
	const pmf = [
		{ k: 1, p: 2 },
		{ k: 3, p: 4 },
		{ k: 6, p: 1 },
	];

	it("drops a line from the baseline to each value, capped by a marker", () => {
		const { system, segments, dots } = inAxes(
			stem.create({ data: pmf, x: "k", y: "p" } as never),
		);
		const lines = segments();
		expect(lines).toHaveLength(3);
		for (const row of pmf) {
			const foot = system.toScene({ x: row.k, y: 0 });
			const top = system.toScene({ x: row.k, y: row.p });
			expect(lines).toContainEqual(
				expect.objectContaining({
					x0: round(foot.x),
					y0: round(foot.y),
					x1: round(top.x),
					y1: round(top.y),
				}),
			);
			expect(dots()).toContainEqual(
				expect.objectContaining({ x: round(top.x), y: round(top.y) }),
			);
		}
	});

	it("stands on a baseline in data units", () => {
		const { system, segments } = inAxes(
			stem.create({ data: pmf, x: "k", y: "p", baseline: 2 } as never),
		);
		const foot = system.toScene({ x: 3, y: 2 });
		expect(segments()).toContainEqual(
			expect.objectContaining({ x0: round(foot.x), y0: round(foot.y) }),
		);
	});

	it("keeps marker size in scene units whatever the range", () => {
		const narrow = inAxes(stem.create({ data: pmf, x: "k", y: "p" } as never));
		const wide = inAxes(stem.create({ data: pmf, x: "k", y: "p" } as never), {
			xRange: [0, 1000, 100],
		});
		expect(wide.dots()[0]?.r).toBe(narrow.dots()[0]?.r);
	});
});

describe("stairs and ecdf", () => {
	it("hold each height across its edges, in data units", () => {
		const { system, vertices } = inAxes(
			stairs.create({ data: [0.2, 0.5, 1], edges: [0, 2, 4, 6] } as never),
		);
		const line = vertices();
		const has = (x: number, y: number) => {
			const at = system.toScene({ x, y });
			return line.some(
				(point) =>
					round(point.x) === round(at.x) && round(point.y) === round(at.y),
			);
		};
		expect(has(0, 0.2)).toBe(true);
		expect(has(2, 0.2)).toBe(true);
		expect(has(2, 0.5)).toBe(true);
		expect(has(4, 1)).toBe(true);
		expect(has(6, 1)).toBe(true);
	});

	it("steps the empirical CDF of raw data up to 1", () => {
		const { system, vertices } = inAxes(
			ecdf.create({ data: [2, 4, 6, 8], pad: 1 } as never),
			{ yRange: [0, 1, 0.25] },
		);
		const line = vertices();
		const at = (x: number, y: number) => {
			const p = system.toScene({ x, y });
			return line.some(
				(point) =>
					round(point.x) === round(p.x) && round(point.y) === round(p.y),
			);
		};
		expect(at(1, 0)).toBe(true);
		expect(at(2, 0.25)).toBe(true);
		expect(at(4, 0.5)).toBe(true);
		expect(at(8, 1)).toBe(true);
		expect(at(9, 1)).toBe(true);
	});
});

describe("scatter", () => {
	const cloud = (n: number) =>
		Array.from({ length: n }, (_, i) => ({
			x: (i * 7) % 10,
			y: ((i * 13) % 100) / 10,
		}));

	it("places thousands of points in one batch at their data positions", () => {
		const data = cloud(5000);
		const { system, marks } = inAxes(
			scatter.create({ data, x: "x", y: "y" } as never),
		);
		const specs = marks();
		expect(specs).toHaveLength(1);
		const items = markItems(specs[0] as MarksSpec);
		expect(items).toHaveLength(5000);
		for (const i of [0, 1, 777, 4999]) {
			const at = system.toScene(data[i] as { x: number; y: number });
			expect(round(items[i]!.center.x)).toBe(round(at.x));
			expect(round(items[i]!.center.y)).toBe(round(at.y));
		}
		expect(specs[0]?.clip).toHaveLength(1);
	});

	it("maps through log axes on both", () => {
		const data = [
			{ x: 1, y: 10 },
			{ x: 10, y: 100 },
			{ x: 100, y: 1000 },
		];
		const { system, dots } = inAxes(
			scatter.create({ data, x: "x", y: "y" } as never),
			{
				xRange: [1, 100],
				yRange: [1, 1000],
				xAxis: { scale: "log" },
				yAxis: { scale: "log" },
			},
		);
		for (const point of data) {
			const at = system.toScene(point);
			expect(dots()).toContainEqual(
				expect.objectContaining({ x: round(at.x), y: round(at.y) }),
			);
		}
	});

	it("keeps its marker radius in scene units", () => {
		const a = inAxes(
			scatter.create({ data: [{ x: 1, y: 1 }], x: "x", y: "y" } as never),
		);
		const b = inAxes(
			scatter.create({ data: [{ x: 1, y: 1 }], x: "x", y: "y" } as never),
			{
				xRange: [0, 1000, 100],
			},
		);
		expect(a.dots()[0]?.r).toBe(b.dots()[0]?.r);
	});
});

describe("rug", () => {
	it("ticks along the x axis at each value", () => {
		const values = [1, 2.5, 7];
		const { system, segments } = inAxes(rug.create({ data: values } as never));
		const ticks = segments();
		expect(ticks).toHaveLength(3);
		for (const value of values) {
			const at = system.toScene({ x: value, y: 0 });
			expect(ticks.map((tick) => tick.x0)).toContain(round(at.x));
		}
		// Every tick is vertical and a fixed scene length.
		for (const tick of ticks) expect(tick.x0).toBe(tick.x1);
		expect(
			new Set(ticks.map((tick) => round(Math.abs(tick.y1 - tick.y0)))).size,
		).toBe(1);
	});

	it("lines the y axis with axis y", () => {
		const { system, segments } = inAxes(
			rug.create({ data: [3], axis: "y" } as never),
		);
		const at = system.toScene({ x: 0, y: 3 });
		expect(segments()[0]?.y0).toBe(round(at.y));
	});
});

describe("dot plot", () => {
	it("stacks dots on each value from a baseline in data units", () => {
		const values = [1, 2, 2, 2, 3, 3];
		const { system, dots } = inAxes(
			beeswarm.create({
				data: values,
				orientation: "horizontal",
				side: "positive",
				baseline: 0,
				radius: 0.1,
				gap: 0,
			} as never),
		);
		const drawn = dots();
		expect(drawn).toHaveLength(6);
		const foot = system.toScene({ x: 0, y: 0 });
		for (const value of new Set(values)) {
			const column = drawn
				.filter((dot) => dot.x === round(system.toScene({ x: value, y: 0 }).x))
				.sort((a, b) => a.y - b.y);
			expect(column).toHaveLength(values.filter((v) => v === value).length);
			// Piled upward in steps of one diameter, the first resting on the baseline.
			column.forEach((dot, k) => {
				expect(dot.y).toBeCloseTo(foot.y + 0.1 + 0.2 * k, 3);
			});
		}
	});

	it("rests on the baseline wherever it is in the range", () => {
		const { system, dots } = inAxes(
			beeswarm.create({
				data: [5],
				orientation: "horizontal",
				side: "positive",
				baseline: 2,
				radius: 0.1,
			} as never),
		);
		expect(dots()[0]?.y).toBeCloseTo(system.toScene({ x: 5, y: 2 }).y + 0.1, 3);
	});
});

describe("value markers", () => {
	it("draws a mean rule at its data x across the plot", () => {
		const { system, segments } = inAxes(ruleX.create({ data: [4.5] } as never));
		const rule = segments()[0];
		const at = system.toScene({ x: 4.5, y: 0 });
		expect(rule?.x0).toBe(round(at.x));
		expect(rule?.x1).toBe(round(at.x));
		const area = system.area();
		expect(Math.abs((rule?.y1 ?? 0) - (rule?.y0 ?? 0))).toBeCloseTo(
			area.maxY - area.minY,
			3,
		);
	});
});

describe("lines and rules", () => {
	it("runs a line through its data points", () => {
		const points = [
			{ x: 1, y: 2 },
			{ x: 4, y: 7 },
			{ x: 8, y: 3 },
		];
		const { system, vertices } = inAxes(
			linePlot.create({ data: points, x: "x", y: "y" } as never),
		);
		const drawn = vertices().map(roundFields);
		for (const point of points) {
			expect(drawn).toContainEqual(roundFields(system.toScene(point)));
		}
	});

	it("draws a horizontal rule at its data y", () => {
		const { system, segments } = inAxes(ruleY.create({ data: [6] } as never));
		const at = system.toScene({ x: 0, y: 6 });
		expect(segments()[0]).toMatchObject({ y0: round(at.y), y1: round(at.y) });
	});
});

describe("unchanged inside a chart", () => {
	it("keeps categories on the chart's band axis", () => {
		const node = chart.create({
			width: 6,
			height: 4,
			children: [
				bars.create({
					data: [
						{ k: "a", v: 3 },
						{ k: "b", v: 5 },
					],
					category: "k",
					value: "v",
				} as never),
			],
		});
		const scene = mount(node);
		const boxes = drawnBoxes(scene.marks()).sort((a, b) => a.minX - b.minX);
		expect(boxes).toHaveLength(2);
		// Two slots, a band 0.6 of a slot: the gap between bars is 0.8 of a band.
		const width = boxes[0]!.maxX - boxes[0]!.minX;
		expect(boxes[1]!.minX - boxes[0]!.maxX).toBeCloseTo((width / 0.6) * 0.4, 3);
	});

	it("reads numeric categories as slots, not data positions", () => {
		const node = chart.create({
			width: 6,
			height: 4,
			children: [
				bars.create({
					data: [
						{ k: 10, v: 3 },
						{ k: 500, v: 5 },
					],
					category: "k",
					value: "v",
				} as never),
			],
		});
		const scene = mount(node);
		const boxes = drawnBoxes(scene.marks()).sort((a, b) => a.minX - b.minX);
		expect(boxes).toHaveLength(2);
		expect(boxes[0]!.maxX - boxes[0]!.minX).toBeCloseTo(
			boxes[1]!.maxX - boxes[1]!.minX,
			3,
		);
		expect(boxes[1]!.minX).toBeGreaterThan(boxes[0]!.maxX);
	});
});
