/**
 * Bars with a `reference` outline (before and after), and signed bars standing on a baseline.
 */

import type { SceneNode } from "@sophistry/core";
import { describe, expect, it } from "vitest";
import type { ChartHandle, ChartProps } from "../chart.js";
import { chart, chartHandle } from "../chart.js";
import { mount } from "../test-harness.js";
import { bars } from "./bars.js";
import { drawnBoxes, specsOf } from "./test-helpers.js";

function frame(
	props: Omit<ChartProps, "width" | "height" | "children">,
	children: SceneNode[],
) {
	const plot = chart.create({
		width: 8,
		height: 4,
		axis: { visible: false },
		...props,
		children,
	});
	const scene = mount(plot);
	return { scene, handle: chartHandle(plot) as ChartHandle };
}

const rows = [
	{ name: "a", now: 3, before: 5 },
	{ name: "b", now: 4, before: 2 },
	{ name: "c", now: 1, before: Number.NaN },
];

describe("bars reference", () => {
	it("draws an outline per bar from the same foot to the reference value", () => {
		const node = bars.create({
			data: rows,
			category: "name",
			value: "now",
			reference: "before",
		});
		const { scene, handle } = frame({ yRange: [0, 6] }, [node]);
		const y = (v: number) => handle.coords.coordsToPoint(0, v).y;
		const all = drawnBoxes(scene.marks());
		// Three bars and two outlines: the NaN reference draws none.
		expect(all).toHaveLength(5);
		const marks = specsOf(scene.marks(), node);
		const outline = marks.find((spec) => spec.style.fillOpacity === 0);
		expect(outline).toBeDefined();
		expect(drawnBoxes(outline ? [outline] : [])).toHaveLength(2);
		const tops = all.map((box) => Math.max(box.maxY, box.minY));
		for (const value of [3, 4, 1, 5, 2]) {
			expect(tops.some((top) => Math.abs(top - y(value)) < 1e-6)).toBe(true);
		}
		for (const box of all) expect(box.minY).toBeCloseTo(y(0));
	});

	it("paints behind or over the bars by placement", () => {
		const z = (placement: "behind" | "over") => {
			const node = bars.create({
				data: rows,
				category: "name",
				value: "now",
				reference: "before",
				referencePlacement: placement,
			});
			const { scene } = frame({ yRange: [0, 6] }, [node]);
			const marks = specsOf(scene.marks(), node);
			expect(marks).toHaveLength(2);
			const zs = marks.map((spec) => spec.zIndex).sort((a, b) => a - b);
			return {
				zs,
				barsZ: marks.find((spec) => spec.style.fillOpacity > 0)?.zIndex,
			};
		};
		const behind = z("behind");
		const over = z("over");
		expect(behind.zs[0]).toBeLessThan(behind.barsZ as number);
		expect(over.zs[1]).toBeGreaterThan(over.barsZ as number);
	});

	it("draws nothing extra without a reference", () => {
		const node = bars.create({ data: rows, category: "name", value: "now" });
		const { scene } = frame({ yRange: [0, 6] }, [node]);
		expect(specsOf(scene.marks(), node)).toHaveLength(1);
	});

	it("keeps the reference in the value axis's extent", () => {
		const node = bars.create({
			data: [{ name: "a", now: 1, before: 9 }],
			category: "name",
			value: "now",
			reference: "before",
		});
		const { handle } = frame({}, [node]);
		const [, max] = handle.coords.yRange();
		expect(max).toBeGreaterThanOrEqual(1);
	});

	it("follows the reveal progress about the foot", () => {
		const node = bars.create({
			data: rows.slice(0, 2),
			category: "name",
			value: "now",
			reference: "before",
			progress: 0.5,
		});
		const { scene, handle } = frame({ yRange: [0, 6] }, [node]);
		const y = (v: number) => handle.coords.coordsToPoint(0, v).y;
		for (const box of drawnBoxes(scene.marks())) {
			expect(box.minY).toBeCloseTo(y(0));
			expect(box.maxY).toBeLessThanOrEqual(y(5) + 1e-6);
		}
	});
});

describe("signed bars on a baseline", () => {
	it("stand up for positive values and hang down for negative ones from zero", () => {
		const node = bars.create({
			data: [-2, 3, -1],
		});
		const { scene, handle } = frame({ yRange: [-4, 4] }, [node]);
		const y = (v: number) => handle.coords.coordsToPoint(0, v).y;
		const boxes = drawnBoxes(scene.marks());
		expect(boxes).toHaveLength(3);
		expect(boxes[0]?.maxY).toBeCloseTo(y(0));
		expect(boxes[0]?.minY).toBeCloseTo(y(-2));
		expect(boxes[1]?.minY).toBeCloseTo(y(0));
		expect(boxes[1]?.maxY).toBeCloseTo(y(3));
		expect(boxes[2]?.minY).toBeCloseTo(y(-1));
	});

	it("measure from a baseline set by `base`", () => {
		const node = bars.create({
			data: [-2, 3],
			base: () => 1,
		});
		const { scene, handle } = frame({ yRange: [-4, 4] }, [node]);
		const y = (v: number) => handle.coords.coordsToPoint(0, v).y;
		const boxes = drawnBoxes(scene.marks());
		expect(boxes[0]?.maxY).toBeCloseTo(y(1));
		expect(boxes[0]?.minY).toBeCloseTo(y(-2));
		expect(boxes[1]?.minY).toBeCloseTo(y(1));
		expect(boxes[1]?.maxY).toBeCloseTo(y(3));
	});

	it("hang horizontal bars left of zero for negative values", () => {
		const node = bars.create({ data: [-2, 3], orientation: "horizontal" });
		const { scene, handle } = frame({ xRange: [-4, 4] }, [node]);
		const x = (v: number) => handle.coords.coordsToPoint(v, 0).x;
		const boxes = drawnBoxes(scene.marks());
		expect(boxes[0]?.maxX).toBeCloseTo(x(0));
		expect(boxes[0]?.minX).toBeCloseTo(x(-2));
		expect(boxes[1]?.minX).toBeCloseTo(x(0));
	});
});
