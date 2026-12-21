/**
 * What `axes` hands its children: positions in data units (linear and log
 * axes), lengths in scene units, the system's own `toScene`/`toData`, the
 * outer box the plotting area fits into, clipping and the phases switch.
 */

import { describe, expect, it } from "vitest";
import { boundsOf } from "../geometry/index.js";
import { group } from "../scene/group.js";
import { text } from "../scene/text.js";
import type { ContainerNode } from "../scene/types.js";
import { arc } from "../shapes/arc.js";
import { arrow, vector } from "../shapes/arrow.js";
import { circle } from "../shapes/circle.js";
import { annotationDot, dot, labeledDot } from "../shapes/dot.js";
import { line } from "../shapes/line.js";
import { path } from "../shapes/path.js";
import { polygon } from "../shapes/polygon.js";
import { rect } from "../shapes/rect.js";
import { measureLabel } from "../spec/metrics.js";
import type { TextSpec } from "../spec/types.js";
import type { AxesProps } from "./axes.js";
import { axes } from "./axes.js";
import { fitMargins } from "./axes-fit.js";
import { complexPlane } from "./complex-plane.js";
import { axesHandle, axesOf, coordsOf } from "./coords.js";
import { functionGraph } from "./function-graph.js";
import { numberPlane } from "./number-plane.js";
import { mount } from "./test-scene.js";

/** A plot whose plotting area is the whole box: no numbers, no labels. */
const BARE: AxesProps["axis"] = { numbers: false };

function plot(props: Partial<AxesProps> & Pick<AxesProps, "children">) {
	const node = axes.create({
		xRange: [0, 10],
		yRange: [0, 100],
		width: 10,
		height: 5,
		axis: BARE,
		...props,
	});
	const scene = mount(node);
	return { node, scene, system: axesOf(node) };
}

/** The spec of the one shape drawn with this `zIndex`. */
function marked(scene: ReturnType<typeof mount>, zIndex: number) {
	const found = scene.shapes().filter((s) => s.zIndex === zIndex);
	expect(found).toHaveLength(1);
	return found[0]!;
}

function centerOf(spec: { polylines: { x: number; y: number }[][] }) {
	const box = boundsOf(spec.polylines);
	return { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
}

describe("positions of children are data units", () => {
	it("places a dot, a circle and an annotation dot by their data centre", () => {
		const { scene } = plot({
			children: [
				dot.create({ center: { x: 5, y: 50 }, radius: 0.2, zIndex: 11 }),
				circle.create({ center: { x: 10, y: 100 }, radius: 0.3, zIndex: 12 }),
				annotationDot.create({ center: { x: 0, y: 0 }, zIndex: 13 }),
			],
		});
		expect(centerOf(marked(scene, 11)).x).toBeCloseTo(0, 9);
		expect(centerOf(marked(scene, 11)).y).toBeCloseTo(0, 9);
		expect(centerOf(marked(scene, 12)).x).toBeCloseTo(5, 9);
		expect(centerOf(marked(scene, 12)).y).toBeCloseTo(2.5, 9);
		expect(centerOf(marked(scene, 13)).x).toBeCloseTo(-5, 9);
		expect(centerOf(marked(scene, 13)).y).toBeCloseTo(-2.5, 9);
	});

	it("keeps sizes in scene units: radius and stroke width are not data", () => {
		const { scene } = plot({
			children: [
				circle.create({
					center: { x: 5, y: 50 },
					radius: 0.5,
					strokeWidth: 0.07,
					zIndex: 11,
				}),
			],
		});
		const spec = marked(scene, 11);
		const box = boundsOf(spec.polylines);
		expect(box.maxX - box.minX).toBeCloseTo(1, 6);
		expect(box.maxY - box.minY).toBeCloseTo(1, 6);
		expect(spec.style.strokeWidth).toBeCloseTo(0.07, 9);
	});

	it("maps a line's, an arrow's and a vector's ends", () => {
		const { scene } = plot({
			children: [
				line.create({
					from: { x: 0, y: 0 },
					to: { x: 10, y: 100 },
					zIndex: 11,
				}),
				arrow.create({
					from: { x: 0, y: 100 },
					to: { x: 10, y: 100 },
					tipLength: 0.4,
					zIndex: 12,
				}),
				// The tail defaults to the data origin.
				vector.create({ to: { x: 10, y: 0 }, zIndex: 13 }),
			],
		});
		const diagonal = marked(scene, 11).polylines[0]!;
		expect(diagonal[0]).toMatchObject({ x: -5, y: -2.5 });
		expect(diagonal.at(-1)).toMatchObject({ x: 5, y: 2.5 });
		const top = boundsOf(marked(scene, 12).polylines);
		expect(top.minX).toBeCloseTo(-5, 6);
		expect(top.maxX).toBeCloseTo(5, 6);
		const along = boundsOf(marked(scene, 13).polylines);
		expect(along.minX).toBeCloseTo(-5, 6);
		expect(along.maxX).toBeCloseTo(5, 6);
	});

	it("maps polygon vertices, path points, arc centres and rect corners", () => {
		const { scene } = plot({
			children: [
				polygon.create({
					points: [
						{ x: 0, y: 0 },
						{ x: 10, y: 0 },
						{ x: 10, y: 100 },
					],
					zIndex: 11,
				}),
				path.create({
					points: [
						{ x: 0, y: 0 },
						{ x: 5, y: 100 },
					],
					zIndex: 12,
				}),
				arc.create({
					center: { x: 5, y: 50 },
					radius: 1,
					angle: Math.PI * 2,
					zIndex: 13,
				}),
				rect.create({
					from: { x: 2, y: 20 },
					to: { x: 6, y: 80 },
					zIndex: 14,
				}),
			],
		});
		expect(boundsOf(marked(scene, 11).polylines)).toEqual({
			minX: -5,
			minY: -2.5,
			maxX: 5,
			maxY: 2.5,
		});
		const route = marked(scene, 12).polylines[0]!;
		expect(route[1]).toMatchObject({ x: 0, y: 2.5 });
		const ring = boundsOf(marked(scene, 13).polylines);
		expect((ring.minX + ring.maxX) / 2).toBeCloseTo(0, 6);
		expect(ring.maxX - ring.minX).toBeCloseTo(2, 3);
		const box = boundsOf(marked(scene, 14).polylines);
		expect(box.minX).toBeCloseTo(-3, 9);
		expect(box.maxX).toBeCloseTo(1, 9);
		expect(box.minY).toBeCloseTo(-1.5, 9);
		expect(box.maxY).toBeCloseTo(1.5, 9);
	});

	it("anchors text and a labelled dot at data points, with scene-unit font sizes", () => {
		const { scene } = plot({
			children: [
				text.create({ text: "here", x: 10, y: 100, fontSize: 0.3 }),
				labeledDot.create({ text: "P", center: { x: 0, y: 0 }, zIndex: 11 }),
			],
		});
		const label = scene.texts().find((t) => t.text === "here") as TextSpec;
		expect(label.at.x).toBeCloseTo(5, 9);
		expect(label.at.y).toBeCloseTo(2.5, 9);
		expect(label.style.fontSize).toBeCloseTo(0.3, 9);
		const caption = scene.texts().find((t) => t.text === "P") as TextSpec;
		expect(caption.at.x).toBeCloseTo(-5, 9);
		expect(caption.at.y).toBeCloseTo(-2.5, 9);
	});

	it("keeps a group's own x, y and scale in scene units, around data-placed children", () => {
		const { scene } = plot({
			children: [
				group.create({
					x: 1,
					children: [
						dot.create({ center: { x: 5, y: 50 }, radius: 0.2, zIndex: 11 }),
					],
				}),
			],
		});
		expect(centerOf(marked(scene, 11)).x).toBeCloseTo(1, 9);
		expect(centerOf(marked(scene, 11)).y).toBeCloseTo(0, 9);
	});

	it("follows a range change", () => {
		const { node, scene } = plot({
			children: [
				dot.create({ center: { x: 5, y: 50 }, radius: 0.2, zIndex: 11 }),
			],
		});
		expect(centerOf(marked(scene, 11)).x).toBeCloseTo(0, 9);
		node.set("xRange", [0, 20]);
		scene.commit();
		expect(centerOf(marked(scene, 11)).x).toBeCloseTo(-2.5, 9);
	});

	it("follows a bound data position of the child", () => {
		const child = dot.create({
			center: { x: 0, y: 0 },
			radius: 0.2,
			zIndex: 11,
		});
		const { scene } = plot({ children: [child] });
		child.set("center", { x: 10, y: 0 });
		scene.commit();
		expect(centerOf(marked(scene, 11)).x).toBeCloseTo(5, 9);
	});

	it("lets data-space components keep reading the coordinate context", () => {
		const { scene } = plot({
			children: [functionGraph.create({ function: (x) => 10 * x, zIndex: 11 })],
		});
		const curve = marked(scene, 11).polylines[0]!;
		expect(curve[0]?.x).toBeCloseTo(-5, 6);
		expect(curve.at(-1)?.x).toBeCloseTo(5, 6);
		expect(curve.at(-1)?.y).toBeCloseTo(2.5, 6);
	});

	it("places a second axes at a data point of the first, its box in scene units", () => {
		const outer = plot({
			children: [
				axes.create({
					xRange: [0, 1],
					yRange: [0, 1],
					width: 2,
					height: 1,
					center: { x: 10, y: 100 },
					axis: BARE,
					children: [
						dot.create({ center: { x: 1, y: 1 }, radius: 0.1, zIndex: 11 }),
					],
				}),
			],
		});
		const inner = (outer.node.children[2] as ContainerNode)
			.children[0] as typeof outer.node;
		const system = axesOf(inner);
		// The inner box is centred on the outer's top-right corner.
		expect(system?.area().minX).toBeCloseTo(5 - 1, 9);
		expect(system?.area().maxY).toBeCloseTo(2.5 + 0.5, 9);
		expect(centerOf(marked(outer.scene, 11)).x).toBeCloseTo(6, 9);
		expect(centerOf(marked(outer.scene, 11)).y).toBeCloseTo(3, 9);
	});

	it("works in a number plane and a complex plane", () => {
		const pointPlane = numberPlane.create({
			xRange: [0, 10],
			yRange: [0, 100],
			width: 10,
			height: 5,
			grid: false,
			children: [
				dot.create({ center: { x: 10, y: 100 }, radius: 0.2, zIndex: 11 }),
			],
		});
		const scene = mount(pointPlane);
		expect(centerOf(marked(scene, 11)).x).toBeCloseTo(5, 9);
		const complex = complexPlane.create({
			xRange: [0, 10],
			yRange: [0, 100],
			width: 10,
			height: 5,
			grid: false,
			children: [
				dot.create({ center: { x: 0, y: 0 }, radius: 0.2, zIndex: 11 }),
			],
		});
		const second = mount(complex);
		expect(centerOf(marked(second, 11)).x).toBeCloseTo(-5, 9);
	});
});

describe("log axes", () => {
	const logPlot = (children: AxesProps["children"]) =>
		plot({
			xRange: [1, 1000],
			yRange: [1, 100],
			axis: { numbers: false },
			xAxis: { scale: "log", numbers: false },
			yAxis: { scale: "log", numbers: false },
			children,
		});

	it("maps each position through the scales", () => {
		const { scene } = logPlot([
			dot.create({ center: { x: 10, y: 10 }, radius: 0.2, zIndex: 11 }),
		]);
		// One decade of three across, one of two up.
		expect(centerOf(marked(scene, 11)).x).toBeCloseTo(-5 + 10 / 3, 6);
		expect(centerOf(marked(scene, 11)).y).toBeCloseTo(-2.5 + 2.5, 6);
	});

	it("bends a straight data line with the axes, and leaves a linear one straight", () => {
		const { scene } = logPlot([
			line.create({
				from: { x: 1, y: 1 },
				to: { x: 1000, y: 100 },
				zIndex: 11,
			}),
		]);
		const curve = marked(scene, 11).polylines[0]!;
		expect(curve.length).toBeGreaterThan(8);
		const first = curve[0]!;
		const last = curve.at(-1)!;
		const middle = curve[Math.floor(curve.length / 2)]!;
		// The data midpoint (500.5, 50.5) sits near the top right on a log axis,
		// far off the chord between the ends.
		const chordY = (first.y + last.y) / 2;
		expect(middle.y).toBeGreaterThan(chordY + 0.5);

		const flat = plot({
			children: [
				line.create({
					from: { x: 0, y: 0 },
					to: { x: 10, y: 100 },
					zIndex: 11,
				}),
			],
		});
		expect(marked(flat.scene, 11).polylines[0]).toHaveLength(2);
	});

	it("keeps sizes in scene units on a log axis", () => {
		const { scene } = logPlot([
			circle.create({ center: { x: 100, y: 10 }, radius: 0.4, zIndex: 11 }),
		]);
		const box = boundsOf(marked(scene, 11).polylines);
		expect(box.maxX - box.minX).toBeCloseTo(0.8, 6);
		expect(box.maxY - box.minY).toBeCloseTo(0.8, 6);
	});
});

describe("toScene and toData", () => {
	it("round trip on linear and log axes, as the system and as a handle", () => {
		const node = axes.create({
			xRange: [1, 1000],
			yRange: [-5, 5],
			width: 9,
			height: 6,
			xAxis: { scale: "log" },
		});
		mount(node);
		const system = axesOf(node);
		const handle = axesHandle(node);
		for (const data of [
			{ x: 1, y: -5 },
			{ x: 31.6, y: 0.5 },
			{ x: 1000, y: 5 },
			{ x: 2000, y: 9 },
		]) {
			const scene = system?.toScene(data) ?? { x: 0, y: 0 };
			const back = system?.toData(scene);
			expect(back?.x).toBeCloseTo(data.x, 6);
			expect(back?.y).toBeCloseTo(data.y, 9);
			expect(handle.toScene(data)).toEqual(scene);
			expect(handle.toData(scene)).toEqual(back);
		}
		expect(system?.coordsToPoint(10, 1)).toEqual(
			system?.toScene({ x: 10, y: 1 }),
		);
		expect(system?.straight).toBe(false);
		expect(handle.xRange()).toEqual([1, 1000]);
		expect(handle.yScale().toUnit(0)).toBeCloseTo(0.5, 9);
		expect(handle.area()).toEqual(system?.area());
	});

	it("a handle follows range changes of its node", () => {
		const node = axes.create({
			xRange: [0, 10],
			yRange: [0, 10],
			width: 10,
			height: 10,
			axis: BARE,
		});
		const scene = mount(node);
		const handle = axesHandle(node);
		expect(handle.toScene({ x: 10, y: 0 }).x).toBeCloseTo(5, 9);
		node.set("xRange", [0, 20]);
		scene.commit();
		expect(handle.toScene({ x: 10, y: 0 }).x).toBeCloseTo(0, 9);
		expect(coordsOf(node)).toBe(handle.system());
	});

	it("reports no system for a node that publishes none", () => {
		const bare = circle.create({ radius: 1 });
		expect(axesOf(bare)).toBeNull();
		expect(() => axesHandle(bare).toScene({ x: 0, y: 0 })).toThrow();
	});
});

/** The horizontal and vertical reach of a text spec, as drawn. */
function reach(spec: TextSpec) {
	const width = measureLabel(spec.text, {
		fontSize: spec.style.fontSize,
		fontFamily: spec.style.fontFamily,
		fontWeight: spec.style.fontWeight,
		italic: spec.style.italic,
		letterSpacing: spec.style.letterSpacing,
	}).width;
	const align = spec.style.align;
	const minX =
		align === "right" || align === "end"
			? spec.at.x - width
			: align === "left" || align === "start"
				? spec.at.x
				: spec.at.x - width / 2;
	return { minX, maxX: minX + width };
}

describe("the box is the outer size", () => {
	it("keeps long numbers and both labels inside the box", () => {
		const node = axes.create({
			xRange: [0, 1_000_000],
			yRange: [0, 1_000_000],
			width: 10,
			height: 6,
			center: { x: 1, y: -1 },
			axis: { position: "edge" },
			xLabel: "population in the year",
			yLabel: "measured value",
		});
		const scene = mount(node);
		const area = axesOf(node)?.area();
		// The box is x in [-4, 6], y in [-4, 2].
		expect(area?.minX).toBeGreaterThan(-4 + 0.5);
		expect((area?.maxX ?? 0) - (area?.minX ?? 0)).toBeLessThan(10);
		expect(area?.maxY).toBeLessThan(2);
		expect(area?.minY).toBeGreaterThan(-4);
		for (const spec of scene.texts()) {
			const { minX, maxX } = reach(spec);
			expect(minX).toBeGreaterThanOrEqual(-4 - 1e-6);
			expect(maxX).toBeLessThanOrEqual(6 + 1e-6);
			expect(spec.at.y).toBeGreaterThan(-4 - 0.3);
			expect(spec.at.y).toBeLessThan(2 + 1e-6);
		}
	});

	it("shrinks the plot more for longer numbers", () => {
		const widthOf = (top: number) => {
			const node = axes.create({
				xRange: [0, 10],
				yRange: [0, top],
				width: 10,
				height: 6,
				axis: { position: "edge" },
			});
			mount(node);
			const area = axesOf(node)?.area();
			return (area?.maxX ?? 0) - (area?.minX ?? 0);
		};
		expect(widthOf(1_000_000)).toBeLessThan(widthOf(10));
		expect(widthOf(10)).toBeLessThan(10);
	});

	it("is the whole box when nothing is written outside the plot", () => {
		const node = axes.create({
			xRange: [0, 10],
			yRange: [0, 100],
			width: 10,
			height: 6,
			axis: { numbers: false },
		});
		mount(node);
		const area = axesOf(node)?.area();
		expect(area).toEqual({ minX: -5, maxX: 5, minY: -3, maxY: 3 });
	});

	it("fits a numbers-in-the-middle plot by the room the numbers need beside the line", () => {
		const margins = fitMargins(
			10,
			6,
			{
				numbers: { width: 0.4, height: 0.36, gap: 0.24 },
				direction: { x: 0, y: -1 },
				across: 0,
				label: null,
			},
			{
				numbers: { width: 1, height: 0.36, gap: 0.24 },
				direction: { x: -1, y: 0 },
				across: 0.5,
				label: null,
			},
			0.22,
		);
		// The x line is on the bottom edge: its numbers need the room below.
		expect(margins.bottom).toBeCloseTo(0.6, 9);
		// The y line is in the middle with 5 units to its left: its numbers fit.
		expect(margins.left).toBeCloseTo(0.2, 9);
		expect(margins.top).toBeCloseTo(0.18, 9);
	});

	it("moves with the box's centre", () => {
		const area = (cx: number) => {
			const node = axes.create({
				xRange: [0, 10],
				yRange: [0, 100],
				width: 10,
				height: 6,
				center: { x: cx, y: 0 },
				axis: { position: "edge" },
			});
			mount(node);
			return axesOf(node)?.area();
		};
		expect((area(3)?.minX ?? 0) - (area(0)?.minX ?? 0)).toBeCloseTo(3, 9);
	});
});

describe("clipping", () => {
	const spill = () =>
		dot.create({ center: { x: 12, y: 50 }, radius: 0.2, zIndex: 11 });

	it("clips children to the plotting area by default", () => {
		const { scene, system } = plot({ children: [spill()] });
		const clip = marked(scene, 11).clip;
		expect(clip).toHaveLength(1);
		const area = system?.area();
		const region = clip?.[0];
		expect(JSON.stringify(region)).toContain(String(area?.maxX));
	});

	it("draws past the plot with clip: false", () => {
		const { scene } = plot({ clip: false, children: [spill()] });
		expect(marked(scene, 11).clip).toBeUndefined();
	});

	it("toggles with the prop", () => {
		const { node, scene } = plot({ children: [spill()] });
		expect(marked(scene, 11).clip).toBeDefined();
		node.set("clip", false);
		scene.commit();
		expect(marked(scene, 11).clip).toBeUndefined();
		node.set("clip", true);
		scene.commit();
		expect(marked(scene, 11).clip).toBeDefined();
	});

	it("clips a data-space graph to the plot too", () => {
		const { scene } = plot({
			children: [functionGraph.create({ function: (x) => x, zIndex: 11 })],
		});
		expect(marked(scene, 11).clip).toBeDefined();
	});
});

describe("phases", () => {
	function progressOf(phases: boolean | undefined, progress: number) {
		const node = axes.create({
			xRange: [-4, 4, 1],
			yRange: [-2, 2, 1],
			width: 8,
			height: 4,
			xLabel: "x",
			progress,
			phases,
		});
		const scene = mount(node);
		return {
			label: scene.texts().find((t) => t.text === "x")?.progress ?? 0,
			lines: scene.segments().map((s) => s.spec.progress),
		};
	}

	it("spends progress in three waves by default", () => {
		const half = progressOf(undefined, 0.5);
		// Half way: the axis lines are done, the labels not started.
		expect(half.label).toBe(0);
		expect(Math.max(...half.lines)).toBe(1);
	});

	it("draws everything together with phases: false", () => {
		const half = progressOf(false, 0.5);
		expect(half.label).toBeCloseTo(0.5, 9);
		expect(Math.max(...half.lines)).toBeCloseTo(0.5, 9);
		expect(progressOf(false, 1).label).toBe(1);
		expect(progressOf(false, 0).label).toBe(0);
	});
});
