/**
 * Text placed inside `axes`: `at` and `x`/`y` are data points, mapped to
 * scene units once; `anchor`, `offset` and `keepInside` then work in scene
 * units, with the plotting area as the clip they keep text inside.
 */

import { describe, expect, it } from "vitest";
import type { Bounds } from "../geometry/index.js";
import { createScene } from "../scene/scene.js";
import { text } from "../scene/text.js";
import { axes } from "./axes.js";

// A 10 x 5 plot centred on the origin: data x 0..10 is scene -5..5 and data
// y 0..100 is scene -2.5..2.5 (linear), or x 1..100 on a log axis.
function mount(options: { log?: boolean } = {}) {
	const scene = createScene({
		headless: true,
		size: { width: 800, height: 450 },
		units: 16,
	});
	const label = (props: Parameters<typeof text.create>[0]) =>
		text.create(props);
	const add = (children: ReturnType<typeof label>[], clip?: boolean) =>
		scene.add(
			axes.create({
				xRange: options.log ? [1, 100] : [0, 10],
				yRange: [0, 100],
				xAxis: options.log ? { scale: "log" } : undefined,
				width: 10,
				height: 5,
				axis: { numbers: false },
				clip,
				children,
			}),
		);
	return { scene, label, add };
}

const boxOf = (node: { bounds(): Bounds | null }) => node.bounds() as Bounds;

describe("text in axes", () => {
	it("anchors and offsets from the mapped data point (linear)", () => {
		const { scene, label, add } = mount();
		const right = label({
			text: "abc",
			at: { x: 10, y: 100 },
			anchor: "right",
			offset: 0.2,
		});
		const left = label({
			text: "abc",
			x: 0,
			y: 50,
			anchor: "left",
			offset: 0.1,
		});
		add([right, left]);
		scene.commit();
		expect(boxOf(right).maxX).toBeCloseTo(5 - 0.2, 6);
		expect((boxOf(right).minY + boxOf(right).maxY) / 2).toBeCloseTo(2.5, 6);
		expect(boxOf(left).minX).toBeCloseTo(-5 + 0.1, 6);
		expect((boxOf(left).minY + boxOf(left).maxY) / 2).toBeCloseTo(0, 6);
		scene.dispose();
	});

	it("maps the data point through a log axis", () => {
		const { scene, label, add } = mount({ log: true });
		// x = 10 is halfway along 1..100, so scene x = 0.
		const node = label({
			text: "abc",
			at: { x: 10, y: 0 },
			anchor: "bottom-left",
			offset: { x: 0.3, y: 0.1 },
		});
		add([node]);
		scene.commit();
		expect(boxOf(node).minX).toBeCloseTo(0.3, 6);
		expect(boxOf(node).minY).toBeCloseTo(-2.5 + 0.1, 6);
		scene.dispose();
	});

	it("keepInside keeps text inside the plotting area, not just the stage", () => {
		const { scene, label, add } = mount();
		const node = label({
			text: "abcdef",
			at: { x: 10, y: 100 },
			keepInside: true,
		});
		add([node]);
		scene.commit();
		const box = boxOf(node);
		expect(box.maxX).toBeCloseTo(5, 6);
		expect(box.maxY).toBeCloseTo(2.5, 6);
		scene.dispose();
	});

	it("keepInside leaves a label that is already inside where it is", () => {
		const { scene, label, add } = mount();
		const node = label({
			text: "abc",
			at: { x: 5, y: 50 },
			keepInside: { padding: 0.1 },
		});
		add([node]);
		scene.commit();
		const box = boxOf(node);
		expect((box.minX + box.maxX) / 2).toBeCloseTo(0, 6);
		scene.dispose();
	});

	it("keepInside is limited by the stage when the axes do not clip", () => {
		const { scene, label, add } = mount();
		const node = label({
			text: "abc",
			at: { x: 10, y: 50 },
			anchor: "left",
			keepInside: true,
		});
		add([node], false);
		scene.commit();
		// The frame is 16 wide: the label may run past the plot's edge but not the stage's.
		expect(boxOf(node).minX).toBeCloseTo(5, 6);
		scene.dispose();
	});
});
