/**
 * Labels that are scene nodes: placed beside their anchor once the node has
 * a size (a node that typesets asynchronously, as `mathTex` does, is waited
 * for), by every composite that takes a label: axes end labels, line,
 * tangent, drop line, secant and basis labels, and tick numbers.
 */

import { describe, expect, it } from "vitest";
import { track } from "../reactive/index.js";
import { defineShape, type ShapeProps, shapeProps } from "../scene/shape.js";
import type { SceneNode } from "../scene/types.js";
import { rect } from "../shapes/rect.js";
import { axes } from "./axes.js";
import { axesOf } from "./coords.js";
import { secantSlopeGroup, verticalLineToGraph } from "./graph-annotations.js";
import { graphPoint } from "./graph-point.js";
import { tangent } from "./graph-tangent.js";
import { labeledLine } from "./labeled-line.js";
import { basisVectors } from "./linear-transform.js";
import { numberLine } from "./number-line.js";
import { mount } from "./test-scene.js";

/**
 * A node whose outline arrives later, like a formula: nothing is drawn and it
 * has no box until `land()` resolves its geometry, and `ready()` says when.
 */
function laterNode(width: number, height: number) {
	let release: () => void = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	let landed = false;
	const sized = defineShape<ShapeProps>({
		name: "Later",
		props: { ...shapeProps },
		geometry: async () => {
			await gate;
			return {
				closed: true,
				polylines: [
					[
						{ x: -width / 2, y: -height / 2 },
						{ x: width / 2, y: -height / 2 },
						{ x: width / 2, y: height / 2 },
						{ x: -width / 2, y: height / 2 },
					],
				],
			};
		},
	});
	const node = Object.assign(sized.create({}), {
		ready: () => gate.then(() => undefined),
		pending: () => !landed,
	});
	return {
		node,
		land: async (commit: () => void) => {
			landed = true;
			release();
			commit();
			// The geometry settles, then `ready()`, then the owner reruns.
			await new Promise((resolve) => setTimeout(resolve, 0));
			commit();
			await new Promise((resolve) => setTimeout(resolve, 0));
			commit();
		},
	};
}

function centreOf(node: SceneNode) {
	const box = node.bounds();
	return box
		? { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }
		: null;
}

/** Data 0..10 by 0..100 in a 10 by 5 box. */
function plot(
	children: Parameters<typeof axes.create>[0]["children"],
	extra: Partial<Parameters<typeof axes.create>[0]> = {},
) {
	const node = axes.create({
		xRange: [0, 10],
		yRange: [0, 100],
		width: 10,
		height: 5,
		axis: { numbers: false },
		children,
		...extra,
	});
	return { node, scene: mount(node) };
}

describe("a label as text and as a node", () => {
	const directions = [
		["above", { x: 0, y: 1 }],
		["below", { x: 0, y: -1 }],
		["right", { x: 1, y: 0 }],
		["left", { x: -1, y: 0 }],
		["above right", { x: 1, y: 1 }],
	] as const;

	it.each(directions)(
		"puts the box point facing the point on the same spot, %s",
		(_name, direction) => {
			const box = rect.create({ width: 1, height: 0.4 });
			plot([
				graphPoint.create({
					of: (x) => 10 * x,
					x: 5,
					radius: 0,
					label: box,
					labelDirection: direction,
				}),
			]);
			const { scene: textScene } = plot([
				graphPoint.create({
					of: (x) => 10 * x,
					x: 5,
					radius: 0,
					label: "P",
					labelDirection: direction,
				}),
			]);
			const facing = {
				x: direction.x > 0 ? 0 : direction.x < 0 ? 1 : 0.5,
				y: direction.y > 0 ? 0 : direction.y < 0 ? 1 : 0.5,
			};
			const bounds = box.bounds()!;
			const nodePoint = {
				x: bounds.minX + (bounds.maxX - bounds.minX) * facing.x,
				y: bounds.minY + (bounds.maxY - bounds.minY) * facing.y,
			};
			const [label] = textScene.texts().filter((t) => t.text === "P");
			expect(label?.at.x).toBeCloseTo(nodePoint.x, 6);
			expect(label?.at.y).toBeCloseTo(nodePoint.y, 6);
		},
	);
});

describe("axes end labels as nodes", () => {
	it("places the node beside the end of the x axis once its size arrives", async () => {
		const label = laterNode(1, 0.4);
		const { node, scene } = plot([], { xLabel: label.node });
		// No size yet: nothing to place against.
		expect(centreOf(label.node)).toBeNull();
		await label.land(scene.commit);
		const centre = centreOf(label.node)!;
		const end = axesOf(node)!.toScene({ x: 10, y: 0 });
		// Right of the axis end by the gap and half the node's width.
		expect(centre.x).toBeCloseTo(end.x + 0.22 + 0.5, 6);
		expect(centre.y).toBeCloseTo(end.y, 6);
	});

	it("keeps room for the node in the box once measured", async () => {
		const label = laterNode(1.5, 0.4);
		const { node, scene } = plot([], { xLabel: label.node });
		const before = axesOf(node)!.area();
		await label.land(scene.commit);
		const after = axesOf(node)!.area();
		expect(after.maxX).toBeLessThan(before.maxX - 1);
		expect(after.maxX + 0.22 + 1.5).toBeLessThanOrEqual(5 + 1e-6);
	});

	it("places a node that already has a size straight away", () => {
		const box = rect.create({ width: 1, height: 0.4 });
		const { node } = plot([], { yLabel: box });
		const centre = centreOf(box)!;
		const top = axesOf(node)!.toScene({ x: 0, y: 100 });
		expect(centre.x).toBeCloseTo(top.x, 6);
		expect(centre.y).toBeCloseTo(top.y + 0.22 + 0.2, 6);
	});

	it("goes back to text and disposes the node when the label is a string again", () => {
		const box = rect.create({ width: 1, height: 0.4 });
		const { node, scene } = plot([], { xLabel: box });
		expect(box.disposed).toBe(false);
		node.set("xLabel", "x");
		scene.commit();
		expect(box.disposed).toBe(true);
		expect(scene.texts().map((t) => t.text)).toContain("x");
	});

	it("stays text by default", () => {
		const { scene } = plot([], { xLabel: "x", yLabel: "y" });
		expect(scene.texts().map((t) => t.text)).toEqual(["x", "y"]);
	});
});

describe("line labels as nodes", () => {
	it("places the node beside the end where the line leaves the plotting area", async () => {
		const label = laterNode(0.8, 0.3);
		const { scene } = plot([
			labeledLine.create({
				through: { x: 5, y: 50 },
				direction: { x: 1, y: 0 },
				label: label.node,
			}),
		]);
		await label.land(scene.commit);
		const centre = centreOf(label.node)!;
		// The line runs level through the middle and leaves at the right edge:
		// the label sits inside the plot (beyond it, it would be clipped), above the line.
		expect(label.node.bounds()!.maxX).toBeLessThanOrEqual(5 + 1e-6);
		expect(centre.y).toBeGreaterThan(0);
		expect(centre.x).toBeGreaterThan(3.5);
	});

	it("puts text at the start end when asked", () => {
		const { scene } = plot([
			labeledLine.create({
				through: { x: 5, y: 50 },
				direction: { x: 1, y: 0 },
				label: "y = 50",
				labelAt: "start",
			}),
		]);
		const [label] = scene.texts();
		expect(label?.at.x).toBeGreaterThan(-5);
		expect(label?.at.x).toBeLessThan(-3);
	});

	it("draws no label for a line that misses the area", () => {
		const { scene } = plot([
			labeledLine.create({
				through: { x: 5, y: 500 },
				direction: { x: 1, y: 0 },
				label: "off",
			}),
		]);
		expect(scene.texts()).toHaveLength(0);
	});
});

describe("tangent labels as nodes", () => {
	it("places the node once its size arrives", async () => {
		const label = laterNode(1, 0.3);
		const at = track(4);
		const { scene } = plot([
			tangent.create({ of: (x) => x * x, at, label: label.node }),
		]);
		await label.land(scene.commit);
		const centre = centreOf(label.node)!;
		// The tangent at x = 4 leaves through the right edge: the label sits just inside it.
		expect(label.node.bounds()!.maxX).toBeLessThanOrEqual(5 + 1e-6);
		expect(centre.x).toBeGreaterThan(3);
	});
});

describe("annotation labels as nodes", () => {
	it("places a drop line's caption below its foot", async () => {
		const label = laterNode(0.6, 0.3);
		const { scene } = plot([
			verticalLineToGraph.create({
				function: (x) => 10 * x,
				x: 5,
				label: label.node,
			}),
		]);
		await label.land(scene.commit);
		const centre = centreOf(label.node)!;
		expect(centre.x).toBeCloseTo(0, 6);
		expect(centre.y).toBeCloseTo(-2.5 - 0.14 - 0.15, 6);
	});

	it("places secant leg captions", async () => {
		const dx = laterNode(0.5, 0.3);
		const dy = laterNode(0.5, 0.3);
		const { scene } = plot([
			secantSlopeGroup.create({
				function: (x) => 10 * x,
				x: 2,
				dx: 4,
				dxLabel: dx.node,
				dyLabel: dy.node,
			}),
		]);
		await dx.land(scene.commit);
		await dy.land(scene.commit);
		// The horizontal leg runs from data x = 2 to 6: its caption sits under its middle (x = 4, scene -1).
		expect(centreOf(dx.node)!.x).toBeCloseTo(-1, 6);
		// The vertical leg stands at data x = 6 (scene 1): its caption sits to its right.
		expect(centreOf(dy.node)!.x).toBeCloseTo(1 + 0.14 + 0.25, 6);
	});
});

describe("basis vector labels as nodes", () => {
	it("centres the node on the label point", () => {
		const node = rect.create({ width: 0.4, height: 0.4 });
		const scene = mount(
			basisVectors.create({
				iHat: { x: 2, y: 0 },
				jHat: { x: 0, y: 2 },
				labels: true,
				iLabel: node,
			}),
		);
		scene.commit();
		const centre = centreOf(node)!;
		expect(centre.x).toBeCloseTo(2 + 0.28, 6);
		expect(centre.y).toBeCloseTo(0, 6);
	});
});

describe("tick numbers as nodes", () => {
	it("asks the formatter once per tick value and places each node beside its tick", () => {
		const made: number[] = [];
		const nodes = new Map<number, SceneNode>();
		const scene = mount(
			numberLine.create({
				range: [0, 2, 1],
				length: 4,
				tickFormat: (value) => {
					made.push(value);
					const node = rect.create({ width: 0.4, height: 0.2 });
					nodes.set(value, node);
					return node;
				},
			}),
		);
		scene.commit();
		expect(made.toSorted()).toEqual([0, 1, 2]);
		// Below each tick (the axis is horizontal): x at the tick, y under the line.
		for (const [value, node] of nodes) {
			const centre = centreOf(node)!;
			expect(centre.x).toBeCloseTo(-2 + value * 2, 6);
			expect(centre.y).toBeLessThan(-0.1);
		}
		// A second layout reuses the nodes.
		scene.commit();
		expect(made).toHaveLength(3);
	});

	it("keeps formatters that return text as before", () => {
		const scene = mount(
			numberLine.create({
				range: [0, 2, 1],
				length: 4,
				tickFormat: (v) => `<${v}>`,
			}),
		);
		expect(scene.texts().map((t) => t.text)).toEqual(["<0>", "<1>", "<2>"]);
	});
});
