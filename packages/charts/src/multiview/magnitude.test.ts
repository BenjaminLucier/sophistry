/** The plots that fit or smooth their data draw at any magnitude. */

import type { SceneNode } from "@sophistry/core";
import { random } from "@sophistry/core";
import { describe, expect, it } from "vitest";
import { chart } from "../chart.js";
import { density } from "../curves/density.js";
import { regressionPlot } from "../curves/regression.js";
import { markItems, mount } from "../test-harness.js";
import { jointPlot } from "./joint-plot.js";
import { pairPlot } from "./pair-plot.js";

interface Row {
	x: number;
	y: number;
}
const inChart = (layer: SceneNode) =>
	chart.create({ width: 6, height: 4, children: [layer] });
const plots: Record<string, (data: Row[]) => SceneNode> = {
	density: (data) => inChart(density.create({ data, x: "x" })),
	regressionPlot: (data) =>
		inChart(regressionPlot.create({ data, x: "x", y: "y" })),
	"regressionPlot with loess": (data) =>
		inChart(regressionPlot.create({ data, x: "x", y: "y", method: "loess" })),
	pairPlot: (data) =>
		pairPlot.create({ data, variables: ["x", "y"], width: 6, height: 6 }),
	jointPlot: (data) =>
		jointPlot.create({ data, x: "x", y: "y", width: 6, height: 6 }),
};

describe.each([1e300, 1e-300])("data near %s", (size) => {
	const draw = random(11);
	const data = Array.from({ length: 40 }, () => {
		const x = draw();
		return { x: x * size, y: (x + draw()) * size };
	});

	it.each(Object.entries(plots))("draws a %s", (_, make) => {
		const points = mount(make(data))
			.marks()
			.flatMap(markItems)
			.flatMap((item) => [item.center, ...item.polylines.flat()]);
		expect(points.length).toBeGreaterThan(40);
		expect(
			points.filter((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y)),
		).toEqual([]);
	});
});
