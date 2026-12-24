/**
 * `tree`: nodes sized by their labels, laid out without overlap, kept by id
 * as the tree grows, laid out again when a label changes size, with a
 * highlighted path and positions other shapes can follow.
 */

import { describe, expect, it } from "vitest";
import type { Bounds, Point } from "../geometry/index.js";
import { themeContext } from "../scene/context.js";
import { SceneGraph } from "../scene/graph.js";
import type { SceneNode } from "../scene/types.js";
import { rect } from "../shapes/rect.js";
import type { ShapeSpec } from "../spec/types.js";
import { resolveTheme } from "../themes/index.js";
import type { TreeNodeSpec } from "./tree.js";
import { tree, treeHandle } from "./tree.js";

const theme = resolveTheme({ mode: "dark" });

function scene() {
	const graph = new SceneGraph({ schedule: () => {} });
	graph.root.provide(themeContext, theme);
	return {
		graph,
		commit: () => graph.commit(),
		shapes: () => graph.frame.filter((s): s is ShapeSpec => s.kind === "shape"),
	};
}

/** A label whose size the test controls. */
function label(width: number, height = 0.3): SceneNode {
	return rect.create({ width, height, fill: "#ffffff" });
}

function centreOf(node: SceneNode): Point {
	return (node as unknown as { get(key: string): Point }).get("center");
}

function boxOf(node: SceneNode): Bounds {
	return node.bounds() as Bounds;
}

function overlap(a: Bounds, b: Bounds): boolean {
	return (
		a.minX < b.maxX - 1e-9 &&
		b.minX < a.maxX - 1e-9 &&
		a.minY < b.maxY - 1e-9 &&
		b.minY < a.maxY - 1e-9
	);
}

const coin: TreeNodeSpec = {
	id: "root",
	label: "flip",
	children: [
		{ id: "heads", label: "H", edgeLabel: "0.5" },
		{ id: "tails", label: "T", edgeLabel: "0.5" },
	],
};

describe("tree", () => {
	it("draws a node and a label per node and an edge per child", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(tree.create({ root: coin }));
		commit();
		const handle = treeHandle(node);
		expect(handle.nodeIds().sort()).toEqual(["heads", "root", "tails"]);
		expect(handle.nodeHandle("root")).toBeDefined();
		expect(handle.edgeHandle("heads")).toBeDefined();
		expect(handle.edgeHandle("root")).toBeUndefined();
	});

	it("places a parent above and centred over its children", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(tree.create({ root: coin }));
		commit();
		const at = (id: string) =>
			treeHandle(node).nodePosition(id).peek() as Point;
		expect(at("root").x).toBeCloseTo((at("heads").x + at("tails").x) / 2);
		expect(at("root").y).toBeGreaterThan(at("heads").y);
		expect(at("heads").y).toBeCloseTo(at("tails").y);
		expect(at("heads").x).toBeLessThan(at("tails").x);
	});

	it("centres the drawing on `center`", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			tree.create({ root: coin, center: { x: 5, y: -2 } }),
		);
		commit();
		const box = node.bounds() as Bounds;
		expect((box.minX + box.maxX) / 2).toBeCloseTo(5, 0);
		expect((box.minY + box.maxY) / 2).toBeCloseTo(-2, 0);
	});

	it("draws the node's position where its outline is", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(tree.create({ root: coin }));
		commit();
		const handle = treeHandle(node);
		for (const id of handle.nodeIds()) {
			expect(centreOf(handle.nodeHandle(id) as SceneNode)).toEqual(
				handle.nodePosition(id).peek(),
			);
		}
	});

	it("gives each node the room its label measures, whatever the sizes", () => {
		const { graph, commit } = scene();
		const wide = (id: string) => ({ id, label: label(2.6) });
		const node = graph.root.add(
			tree.create({
				root: {
					id: "r",
					label: label(0.2),
					children: [
						{
							id: "a",
							label: label(1.8, 0.9),
							children: [wide("a1"), wide("a2")],
						},
						{
							id: "b",
							label: label(0.3),
							children: [wide("b1"), { id: "b2" }],
						},
					],
				},
			}),
		);
		commit();
		const handle = treeHandle(node);
		const ids = handle.nodeIds();
		for (let i = 0; i < ids.length; i++) {
			for (let j = i + 1; j < ids.length; j++) {
				expect(
					overlap(
						boxOf(handle.nodeHandle(ids[i] as string) as SceneNode),
						boxOf(handle.nodeHandle(ids[j] as string) as SceneNode),
					),
					`${ids[i]} overlaps ${ids[j]}`,
				).toBe(false);
			}
		}
		// A node holds its label.
		const holds = handle.nodeSize("a1") as { width: number; height: number };
		expect(holds.width).toBeGreaterThanOrEqual(2.6);
	});

	it("lays out again when a label changes size, as a formula does once typeset", () => {
		const { graph, commit } = scene();
		const first = label(0.3);
		const second = label(0.3);
		const node = graph.root.add(
			tree.create({
				root: {
					id: "r",
					children: [
						{ id: "a", label: first },
						{ id: "b", label: second },
					],
				},
			}),
		);
		commit();
		const handle = treeHandle(node);
		const gap = () =>
			(handle.nodePosition("b").peek() as Point).x -
			(handle.nodePosition("a").peek() as Point).x;
		const before = gap();
		(first as SceneNode<{ width: number }>).set("width", 3);
		commit();
		const after = gap();
		expect(after).toBeGreaterThan(before + 1);
		const a = boxOf(handle.nodeHandle("a") as SceneNode);
		const b = boxOf(handle.nodeHandle("b") as SceneNode);
		expect(overlap(a, b)).toBe(false);
		// And the label is still centred in its node.
		const labelBox = first.bounds() as Bounds;
		expect((labelBox.minX + labelBox.maxX) / 2).toBeCloseTo(
			(handle.nodePosition("a").peek() as Point).x,
		);
		// Shrinking again goes back.
		(first as SceneNode<{ width: number }>).set("width", 0.3);
		commit();
		expect(gap()).toBeCloseTo(before);
	});

	it("keeps the nodes it had when the tree grows", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			tree.create({
				root: { id: "r", children: [{ id: "a" }, { id: "b" }] },
			}),
		);
		commit();
		const handle = treeHandle(node);
		const before = new Map(
			["r", "a", "b"].map((id) => [id, handle.nodeHandle(id)]),
		);
		const rootAt = handle.nodePosition("r").peek() as Point;
		node.set("root", {
			id: "r",
			children: [
				{ id: "a", children: [{ id: "c" }, { id: "d" }] },
				{ id: "b" },
			],
		});
		commit();
		for (const id of ["r", "a", "b"]) {
			expect(handle.nodeHandle(id)).toBe(before.get(id));
		}
		expect(handle.nodeIds().sort()).toEqual(["a", "b", "c", "d", "r"]);
		expect(handle.nodePosition("r").peek()).not.toEqual(rootAt);
		// A node that goes away is gone.
		node.set("root", { id: "r", children: [{ id: "b" }] });
		commit();
		expect(handle.nodeIds().sort()).toEqual(["b", "r"]);
		expect(handle.nodePosition("a").peek()).toBeNull();
	});

	it("moves the nodes from where they were as layoutProgress runs from 0 to 1", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			tree.create({ root: { id: "r", children: [{ id: "a" }, { id: "b" }] } }),
		);
		commit();
		const handle = treeHandle(node);
		const oldA = handle.nodePosition("a").peek() as Point;
		const oldR = handle.nodePosition("r").peek() as Point;
		node.update({
			layoutProgress: 0,
			root: {
				id: "r",
				children: [
					{ id: "a", children: [{ id: "c" }, { id: "d" }] },
					{ id: "b" },
				],
			},
		});
		commit();
		expect(handle.nodePosition("a").peek()).toEqual(oldA);
		// A new node starts where its parent was.
		expect(handle.nodePosition("c").peek()).toEqual(oldA);
		const targetA = (() => {
			node.set("layoutProgress", 1);
			commit();
			return handle.nodePosition("a").peek() as Point;
		})();
		expect(targetA).not.toEqual(oldA);
		expect(handle.nodePosition("r").peek()).not.toEqual(oldR);
		node.set("layoutProgress", 0.5);
		commit();
		const halfway = handle.nodePosition("a").peek() as Point;
		expect(halfway.x).toBeCloseTo((oldA.x + targetA.x) / 2);
		expect(halfway.y).toBeCloseTo((oldA.y + targetA.y) / 2);
	});

	it("tells whoever follows a node's position when it moves", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			tree.create({ root: { id: "r", children: [{ id: "a" }, { id: "b" }] } }),
		);
		commit();
		const position = treeHandle(node).nodePosition("a");
		let heard = 0;
		position.subscribe(() => heard++);
		node.set("root", {
			id: "r",
			children: [{ id: "x" }, { id: "a" }, { id: "b" }],
		});
		commit();
		expect(heard).toBeGreaterThan(0);
		expect(position.peek()).toEqual(treeHandle(node).nodePosition("a").peek());
	});

	it("draws the highlighted path, nodes and the edges between them, in the highlight colour", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			tree.create({
				root: {
					id: "r",
					children: [
						{ id: "a", children: [{ id: "a1" }, { id: "a2" }] },
						{ id: "b" },
					],
				},
				highlight: ["r", "a", "a2"],
			}),
		);
		commit();
		const handle = treeHandle(node);
		const stroke = (shape: SceneNode | undefined) =>
			(shape as unknown as { get(key: string): unknown }).get("stroke");
		for (const id of ["r", "a", "a2"]) {
			expect(stroke(handle.nodeHandle(id))).toBe(theme.palette.highlight);
			expect(stroke(handle.edgeHandle(id) ?? handle.nodeHandle(id))).toBe(
				theme.palette.highlight,
			);
		}
		for (const id of ["b", "a1"]) {
			expect(stroke(handle.nodeHandle(id))).not.toBe(theme.palette.highlight);
			expect(stroke(handle.edgeHandle(id))).not.toBe(theme.palette.highlight);
		}
	});

	it("puts an edge label on its edge, over a plate that hides the line", () => {
		const { graph, commit } = scene();
		const formula = label(1.1, 0.4);
		const node = graph.root.add(
			tree.create({
				root: {
					id: "r",
					children: [
						{ id: "a", edgeLabel: formula },
						{ id: "b", edgeLabel: "p" },
					],
				},
			}),
		);
		commit();
		const handle = treeHandle(node);
		const r = handle.nodePosition("r").peek() as Point;
		const a = handle.nodePosition("a").peek() as Point;
		const box = formula.bounds() as Bounds;
		const mid = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
		expect(mid.x).toBeCloseTo((r.x + a.x) / 2, 1);
		expect(mid.y).toBeLessThan(r.y);
		expect(mid.y).toBeGreaterThan(a.y);
		// Neither label touches a node.
		for (const id of ["r", "a", "b"]) {
			expect(overlap(box, boxOf(handle.nodeHandle(id) as SceneNode))).toBe(
				false,
			);
		}
	});

	it("grows sideways", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			tree.create({ root: coin, direction: "right" }),
		);
		commit();
		const at = (id: string) =>
			treeHandle(node).nodePosition(id).peek() as Point;
		expect(at("heads").x).toBeGreaterThan(at("root").x);
		expect(at("heads").y).toBeGreaterThan(at("tails").y);
	});

	it("draws box nodes around their label", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			tree.create({
				root: { id: "r", label: label(1.5, 0.4), shape: "roundedBox" },
			}),
		);
		commit();
		const size = treeHandle(node).nodeSize("r") as {
			width: number;
			height: number;
		};
		expect(size.width).toBeCloseTo(1.5 + 2 * 0.14);
		expect(size.height).toBeCloseTo(0.4 + 2 * 0.14);
	});

	it("applies a node's own style over the tree's", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			tree.create({
				root: {
					id: "r",
					children: [{ id: "a", style: { fill: "#ff0000" } }, { id: "b" }],
				},
				nodeStyle: { fill: "#00ff00" },
			}),
		);
		commit();
		const fill = (id: string) =>
			(
				treeHandle(node).nodeHandle(id) as unknown as {
					get(k: string): unknown;
				}
			).get("fill");
		expect(fill("a")).toBe("#ff0000");
		expect(fill("b")).toBe("#00ff00");
	});

	it("draws a self-loop on a node", () => {
		const { graph, commit, shapes } = scene();
		graph.root.add(
			tree.create({
				root: { id: "r", selfLoop: true, children: [{ id: "a" }] },
			}),
		);
		commit();
		// The loop is the one shape with a tip but no straight edge: two curve paths.
		const loops = shapes().filter((shape) => shape.curvePaths?.length === 2);
		expect(loops).toHaveLength(1);
	});

	it("rejects an id used twice", () => {
		const { graph, commit } = scene();
		graph.root.add(
			tree.create({
				root: { id: "r", children: [{ id: "a" }, { id: "a" }] },
			}),
		);
		expect(() => commit()).toThrow(/used twice/);
	});

	it("names nodes without an id by their path", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			tree.create({ root: { children: [{}, { children: [{}] }] } }),
		);
		commit();
		expect(treeHandle(node).nodeIds().sort()).toEqual([
			"0",
			"0.0",
			"0.1",
			"0.1.0",
		]);
	});

	it("draws tips on the edges when asked", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(tree.create({ root: coin, arrows: true }));
		commit();
		expect(
			(
				treeHandle(node).edgeHandle("heads") as unknown as {
					get(k: string): unknown;
				}
			).get("tipShape"),
		).toBe("triangle");
	});
});

describe("tree depth", () => {
	it("draws a chain of 3,000 levels", () => {
		let root: TreeNodeSpec = {};
		for (let level = 1; level < 3000; level++) root = { children: [root] };
		const { graph, commit } = scene();
		const node = tree.create({ root });
		graph.root.add(node);
		commit();
		expect(treeHandle(node).nodePosition("0").peek()).toBeDefined();
	});

	it("rejects a node that is its own descendant", () => {
		const loop: TreeNodeSpec = { children: [] };
		loop.children = [{ children: [loop] }];
		const { graph, commit } = scene();
		expect(() => {
			graph.root.add(tree.create({ root: loop }));
			commit();
		}).toThrow("its own descendant");
	});

	it("allows one spec object in two branches", () => {
		const leaf: TreeNodeSpec = { label: "x" };
		const { graph, commit } = scene();
		const node = tree.create({ root: { children: [leaf, leaf] } });
		graph.root.add(node);
		commit();
		expect(treeHandle(node).nodePosition("0.1").peek()).toBeDefined();
	});
});
