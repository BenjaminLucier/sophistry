/**
 * `dag`: layered, with edges pointing down, labels given room, crossings
 * reduced, two-way edges bent apart, self-loops, and nodes kept by id.
 */

import { describe, expect, it } from "vitest";
import type { Bounds, Point } from "../geometry/index.js";
import { themeContext } from "../scene/context.js";
import { SceneGraph } from "../scene/graph.js";
import type { SceneNode } from "../scene/types.js";
import { rect } from "../shapes/rect.js";
import { resolveTheme } from "../themes/index.js";
import type { DagEdgeSpec, DagNodeSpec } from "./dag.js";
import { dag, dagEdgeKey, dagHandle } from "./dag.js";

const theme = resolveTheme({ mode: "dark" });

function scene() {
	const graph = new SceneGraph({ schedule: () => {} });
	graph.root.provide(themeContext, theme);
	return { graph, commit: () => graph.commit() };
}

function label(width: number, height = 0.3): SceneNode {
	return rect.create({ width, height, fill: "#ffffff" });
}

type Loose = { get(key: string): unknown };
const read = (node: SceneNode | undefined, key: string) =>
	(node as unknown as Loose).get(key);

function overlap(a: Bounds, b: Bounds): boolean {
	return (
		a.minX < b.maxX - 1e-9 &&
		b.minX < a.maxX - 1e-9 &&
		a.minY < b.maxY - 1e-9 &&
		b.minY < a.maxY - 1e-9
	);
}

const pairs = (list: [string, string][]): DagEdgeSpec[] =>
	list.map(([source, target]) => ({ source, target }));
const named = (ids: string[]): DagNodeSpec[] => ids.map((id) => ({ id }));

const forwardPass = {
	nodes: named(["x", "w", "dot", "b", "sum", "loss"]),
	edges: pairs([
		["x", "dot"],
		["w", "dot"],
		["dot", "sum"],
		["b", "sum"],
		["sum", "loss"],
	]),
};

/** Segment crossings among a set of straight edges between positions. */
function crossings(
	handle: ReturnType<typeof dagHandle>,
	edges: DagEdgeSpec[],
): number {
	const at = (id: string) => handle.nodePosition(id).peek() as Point;
	const turn = (a: Point, b: Point, c: Point) =>
		Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
	let count = 0;
	for (let i = 0; i < edges.length; i++) {
		for (let j = i + 1; j < edges.length; j++) {
			const [p, q] = [edges[i], edges[j]] as [DagEdgeSpec, DagEdgeSpec];
			const ends = [p.source, p.target, q.source, q.target];
			if (new Set(ends).size < 4) continue;
			const [a, b, c, d] = ends.map((id) => at(id as string)) as [
				Point,
				Point,
				Point,
				Point,
			];
			if (turn(a, b, c) !== turn(a, b, d) && turn(c, d, a) !== turn(c, d, b)) {
				count++;
			}
		}
	}
	return count;
}

describe("dag", () => {
	it("draws a node per id and an edge per edge", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(dag.create(forwardPass));
		commit();
		const handle = dagHandle(node);
		expect(handle.nodeIds().sort()).toEqual(
			["b", "dot", "loss", "sum", "w", "x"].sort(),
		);
		expect(handle.edgeHandle(dagEdgeKey("x", "dot"))).toBeDefined();
		expect(handle.edgeHandle(dagEdgeKey("dot", "x"))).toBeUndefined();
	});

	it("points every edge down", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(dag.create(forwardPass));
		commit();
		const handle = dagHandle(node);
		for (const edge of forwardPass.edges) {
			const from = handle.nodePosition(edge.source as string).peek() as Point;
			const to = handle.nodePosition(edge.target as string).peek() as Point;
			expect(to.y).toBeLessThan(from.y);
		}
	});

	it("reads left to right in a sideways graph", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			dag.create({ ...forwardPass, direction: "right" }),
		);
		commit();
		const handle = dagHandle(node);
		for (const edge of forwardPass.edges) {
			const from = handle.nodePosition(edge.source as string).peek() as Point;
			const to = handle.nodePosition(edge.target as string).peek() as Point;
			expect(to.x).toBeGreaterThan(from.x);
		}
	});

	it("adds a node for an id only an edge names, labelled with it", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			dag.create({ nodes: [{ id: "a" }], edges: pairs([["a", "ghost"]]) }),
		);
		commit();
		expect(dagHandle(node).nodeIds()).toContain("ghost");
	});

	it("has fewer crossings than the declared order", () => {
		const nodes = named(["a", "b", "c", "x", "y"]);
		const edges = pairs([
			["a", "x"],
			["b", "y"],
			["c", "x"],
		]);
		const count = (sweeps: number) => {
			const { graph, commit } = scene();
			const node = graph.root.add(dag.create({ nodes, edges, sweeps }));
			commit();
			return crossings(dagHandle(node), edges);
		};
		const naive = count(0);
		const reduced = count(24);
		expect(naive).toBeGreaterThan(0);
		expect(reduced).toBeLessThan(naive);
		expect(reduced).toBe(0);
	});

	it("makes room for each node's measured label and never overlaps", () => {
		const { graph, commit } = scene();
		const widths = [0.3, 2.4, 1.1, 0.5, 3, 0.9];
		const nodes = forwardPass.nodes.map((spec, i) => ({
			...spec,
			label: label(widths[i] as number, 0.3 + (i % 3) * 0.3),
		}));
		const node = graph.root.add(dag.create({ ...forwardPass, nodes }));
		commit();
		const handle = dagHandle(node);
		const ids = handle.nodeIds();
		for (let i = 0; i < ids.length; i++) {
			for (let j = i + 1; j < ids.length; j++) {
				const a = (handle.nodeHandle(ids[i] as string) as SceneNode).bounds();
				const b = (handle.nodeHandle(ids[j] as string) as SceneNode).bounds();
				expect(overlap(a as Bounds, b as Bounds), `${ids[i]} / ${ids[j]}`).toBe(
					false,
				);
			}
		}
	});

	it("lays out again when a label lands at its real size", () => {
		const { graph, commit } = scene();
		const wide = label(0.3);
		const node = graph.root.add(
			dag.create({
				nodes: [{ id: "a", label: wide }, { id: "b" }, { id: "c" }],
				edges: pairs([
					["a", "c"],
					["b", "c"],
				]),
			}),
		);
		commit();
		const handle = dagHandle(node);
		const gap = () =>
			Math.abs(
				(handle.nodePosition("a").peek() as Point).x -
					(handle.nodePosition("b").peek() as Point).x,
			);
		const before = gap();
		(wide as SceneNode<{ width: number }>).set("width", 3);
		commit();
		expect(gap()).toBeGreaterThan(before + 1);
	});

	it("puts an edge label in a row of its own, over a plate", () => {
		const { graph, commit } = scene();
		const formula = label(1.2, 0.4);
		const node = graph.root.add(
			dag.create({
				nodes: named(["a", "b"]),
				edges: [{ source: "a", target: "b", label: formula }],
			}),
		);
		commit();
		const handle = dagHandle(node);
		const a = handle.nodePosition("a").peek() as Point;
		const b = handle.nodePosition("b").peek() as Point;
		const box = formula.bounds() as Bounds;
		const middle = (box.minY + box.maxY) / 2;
		expect(middle).toBeLessThan(a.y - 0.25);
		expect(middle).toBeGreaterThan(b.y + 0.25);
		for (const id of ["a", "b"]) {
			const outline = (handle.nodeHandle(id) as SceneNode).bounds() as Bounds;
			expect(overlap(box, outline)).toBe(false);
		}
	});

	it("routes a long edge through waypoints clear of the nodes between", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			dag.create({
				nodes: named(["a", "b", "c", "d"]),
				edges: pairs([
					["a", "b"],
					["b", "c"],
					["c", "d"],
					["a", "d"],
				]),
			}),
		);
		commit();
		const handle = dagHandle(node);
		const long = handle.edgeHandle(dagEdgeKey("a", "d"));
		const via = read(long, "via") as Point[];
		expect(via).toHaveLength(2);
		for (const point of via) {
			for (const id of ["b", "c"]) {
				const outline = (handle.nodeHandle(id) as SceneNode).bounds() as Bounds;
				const inside =
					point.x > outline.minX &&
					point.x < outline.maxX &&
					point.y > outline.minY &&
					point.y < outline.maxY;
				expect(inside).toBe(false);
			}
		}
		expect(
			read(handle.edgeHandle(dagEdgeKey("a", "b")), "via"),
		).toBeUndefined();
	});

	it("bends the two edges of a two-way pair to opposite sides", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			dag.create({
				nodes: named(["on", "off"]),
				edges: pairs([
					["on", "off"],
					["off", "on"],
				]),
			}),
		);
		commit();
		const handle = dagHandle(node);
		const forward = read(
			handle.edgeHandle(dagEdgeKey("on", "off")),
			"bend",
		) as number;
		const back = read(
			handle.edgeHandle(dagEdgeKey("off", "on")),
			"bend",
		) as number;
		expect(forward).not.toBe(0);
		expect(back).toBe(forward);
		// Opposite directions with the same bend bow to opposite sides.
		const a = handle.nodePosition("on").peek() as Point;
		const b = handle.nodePosition("off").peek() as Point;
		expect(Math.abs(a.y - b.y)).toBeGreaterThan(0.5);
	});

	it("does not bend an edge with no twin", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(dag.create(forwardPass));
		commit();
		expect(
			read(dagHandle(node).edgeHandle(dagEdgeKey("x", "dot")), "bend"),
		).toBe(0);
	});

	it("draws a cycle's closing edge, upward", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			dag.create({
				nodes: named(["a", "b", "c"]),
				edges: pairs([
					["a", "b"],
					["b", "c"],
					["c", "a"],
				]),
			}),
		);
		commit();
		const handle = dagHandle(node);
		const closing = handle.edgeHandle(dagEdgeKey("c", "a"));
		expect(closing).toBeDefined();
		const from = read(closing, "from") as Point;
		const to = read(closing, "to") as Point;
		expect(to.y).toBeGreaterThan(from.y);
	});

	it("draws a self-loop for an edge from a node to itself, or selfLoop on the node", () => {
		const { graph, commit } = scene();
		const viaEdge = graph.root.add(
			dag.create({
				nodes: named(["a", "b"]),
				edges: [
					{ source: "a", target: "b" },
					{ source: "b", target: "b", label: "stay" },
				],
			}),
		);
		const viaNode = graph.root.add(
			dag.create({
				nodes: [{ id: "a", selfLoop: true }, { id: "b" }],
				edges: pairs([["a", "b"]]),
			}),
		);
		commit();
		for (const node of [viaEdge, viaNode]) {
			// Two ends, one arrow edge and one loop: the loop has no straight edge to fetch.
			expect(dagHandle(node).edgeHandle(dagEdgeKey("a", "b"))).toBeDefined();
		}
		// The loop is a shape in the graph's own children.
		const loops = (node: SceneNode) =>
			(node as unknown as { children: SceneNode[] }).children.filter(
				(child) => (child as unknown as { type: string }).type === "ArrowLoop",
			);
		expect(loops(viaEdge)).toHaveLength(1);
		expect(loops(viaNode)).toHaveLength(1);
		const b = dagHandle(viaEdge).nodePosition("b").peek() as Point;
		expect(read(loops(viaEdge)[0], "center")).toEqual(b);
	});

	it("keeps the nodes it had when the graph grows", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			dag.create({ nodes: named(["a", "b"]), edges: pairs([["a", "b"]]) }),
		);
		commit();
		const handle = dagHandle(node);
		const a = handle.nodeHandle("a");
		const b = handle.nodeHandle("b");
		node.update({
			nodes: named(["a", "b", "c"]),
			edges: pairs([
				["a", "b"],
				["b", "c"],
			]),
		});
		commit();
		expect(handle.nodeHandle("a")).toBe(a);
		expect(handle.nodeHandle("b")).toBe(b);
		expect(handle.nodeIds()).toContain("c");
	});

	it("highlights a path of nodes and the edges between them", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			dag.create({ ...forwardPass, highlight: ["x", "dot", "sum", "loss"] }),
		);
		commit();
		const handle = dagHandle(node);
		const lit = theme.palette.highlight;
		expect(read(handle.nodeHandle("dot"), "stroke")).toBe(lit);
		expect(read(handle.nodeHandle("w"), "stroke")).not.toBe(lit);
		expect(read(handle.edgeHandle(dagEdgeKey("x", "dot")), "stroke")).toBe(lit);
		expect(read(handle.edgeHandle(dagEdgeKey("sum", "loss")), "stroke")).toBe(
			lit,
		);
		expect(read(handle.edgeHandle(dagEdgeKey("w", "dot")), "stroke")).not.toBe(
			lit,
		);
	});

	it("names parallel edges apart", () => {
		const { graph, commit } = scene();
		const node = graph.root.add(
			dag.create({
				nodes: named(["a", "b"]),
				edges: [
					{ source: "a", target: "b", id: "first" },
					{ source: "a", target: "b", id: "second" },
				],
			}),
		);
		commit();
		const handle = dagHandle(node);
		expect(handle.edgeHandle("first")).toBeDefined();
		expect(handle.edgeHandle("second")).toBeDefined();
	});

	it("rejects an id used twice", () => {
		const { graph, commit } = scene();
		graph.root.add(dag.create({ nodes: named(["a", "a"]), edges: [] }));
		expect(() => commit()).toThrow(/used twice/);
	});
});

describe("rebuilds", () => {
	/** A labelled binary tree of `count` nodes, and how often the view read its edges. */
	function counted(count: number) {
		let reads = 0;
		const edges = pairs(
			Array.from({ length: count - 1 }, (_, i) => [
				`n${Math.floor(i / 2)}`,
				`n${i + 1}`,
			]),
		);
		Object.defineProperty(edges[0], "source", {
			enumerable: true,
			get: () => {
				reads++;
				return "n0";
			},
		});
		const { graph, commit } = scene();
		const node = dag.create({
			nodes: named(Array.from({ length: count }, (_, i) => `n${i}`)),
			edges,
		});
		graph.root.add(node);
		const readsOf = (change: () => void) => {
			reads = 0;
			change();
			commit();
			return reads;
		};
		return { node, readsOf };
	}

	it("lays out the same number of times however many labels it places", () => {
		const [small, large] = [counted(4), counted(24)];
		const steps: ((node: typeof small.node) => void)[] = [
			() => {},
			(node) => node.set("layerGap", 1.5),
			(node) => node.set("nodeStyle", { labelFontSize: 0.5 }),
			(node) => node.update({ layerGap: 2, layoutProgress: 0.5 }),
			(node) => node.set("layoutProgress", 0.75),
		];
		for (const step of steps) {
			expect(large.readsOf(() => step(large.node))).toBe(
				small.readsOf(() => step(small.node)),
			);
		}
	});

	it("lays out again when a label it placed changes size or is moved", () => {
		const { graph, commit } = scene();
		const wide = rect.create({ width: 1, height: 0.3 });
		const node = dag.create({
			nodes: [{ id: "a", label: wide }, { id: "b" }],
			edges: pairs([["a", "b"]]),
		});
		graph.root.add(node);
		commit();
		const handle = dagHandle(node);
		const before = handle.nodeSize("a")?.width as number;
		wide.set("width", 3);
		commit();
		expect(handle.nodeSize("a")?.width).toBeGreaterThan(before + 1);
		wide.set("x", 9);
		commit();
		const box = wide.bounds() as Bounds;
		expect((box.minX + box.maxX) / 2).toBeCloseTo(
			handle.nodePosition("a").peek()?.x as number,
			6,
		);
	});
});
