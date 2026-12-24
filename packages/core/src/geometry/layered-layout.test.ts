import { describe, expect, it } from "vitest";
import type { LayeredEdge, LayeredNode } from "./layered-layout.js";
import { layoutLayered } from "./layered-layout.js";
import type { Bounds, Point } from "./path/types.js";
import { random } from "./random.js";
import type { Size } from "./tree-layout.js";

const small: Size = { width: 0.8, height: 0.5 };

function nodesOf(ids: string[], size: Size = small): LayeredNode[] {
	return ids.map((id) => ({ id, size }));
}

function edgesOf(pairs: [string, string][], label?: Size): LayeredEdge[] {
	return pairs.map(([source, target]) => ({ source, target, label }));
}

function box(center: Point, size: Size): Bounds {
	return {
		minX: center.x - size.width / 2,
		maxX: center.x + size.width / 2,
		minY: center.y - size.height / 2,
		maxY: center.y + size.height / 2,
	};
}

function overlap(a: Bounds, b: Bounds): boolean {
	const tolerance = 1e-9;
	return (
		a.minX < b.maxX - tolerance &&
		b.minX < a.maxX - tolerance &&
		a.minY < b.maxY - tolerance &&
		b.minY < a.maxY - tolerance
	);
}

function expectNoOverlap(
	nodes: LayeredNode[],
	edges: LayeredEdge[],
	layout: ReturnType<typeof layoutLayered>,
) {
	const boxes: { name: string; bounds: Bounds }[] = [];
	for (const node of nodes) {
		boxes.push({
			name: `node ${node.id}`,
			bounds: box(layout.positions.get(node.id) as Point, node.size),
		});
	}
	edges.forEach((edge, i) => {
		const at = layout.edgeLabels[i];
		if (edge.label && at) {
			boxes.push({ name: `label ${i}`, bounds: box(at, edge.label) });
		}
	});
	for (let i = 0; i < boxes.length; i++) {
		for (let j = i + 1; j < boxes.length; j++) {
			const a = boxes[i] as (typeof boxes)[number];
			const b = boxes[j] as (typeof boxes)[number];
			expect(overlap(a.bounds, b.bounds), `${a.name} overlaps ${b.name}`).toBe(
				false,
			);
		}
	}
}

describe("layoutLayered", () => {
	it("ends for a sweep count that is not finite", () => {
		// K3,3 always crosses, so no sweep ends the search early.
		const nodes = nodesOf(["a", "b", "c", "x", "y", "z"]);
		const edges = edgesOf(
			["a", "b", "c"].flatMap((from) =>
				["x", "y", "z"].map((to): [string, string] => [from, to]),
			),
		);
		for (const sweeps of [Number.POSITIVE_INFINITY, Number.NaN]) {
			expect(layoutLayered(nodes, edges, { sweeps })).toEqual(
				layoutLayered(nodes, edges),
			);
		}
	});

	it("gives an empty graph finite, empty bounds", () => {
		expect(layoutLayered([], [])).toMatchObject({
			layers: [],
			routes: [],
			crossings: 0,
			bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
		});
	});

	const nodes = nodesOf(["x", "w", "dot", "b", "sum", "loss"]);
	const edges = edgesOf([
		["x", "dot"],
		["w", "dot"],
		["dot", "sum"],
		["b", "sum"],
		["sum", "loss"],
	]);

	it("puts each node one row below its deepest input, and pulls a late input next to its use", () => {
		const { layers } = layoutLayered(nodes, edges);
		expect(layers.map((row) => [...row].sort())).toEqual([
			["w", "x"],
			["b", "dot"],
			["sum"],
			["loss"],
		]);
	});

	it("points every edge down", () => {
		const { routes } = layoutLayered(nodes, edges);
		for (const route of routes) {
			for (let i = 1; i < route.length; i++) {
				expect((route[i] as Point).y).toBeLessThan((route[i - 1] as Point).y);
			}
		}
	});

	it("points edges the other way for each direction", () => {
		const up = layoutLayered(nodes, edges, { direction: "up" });
		const right = layoutLayered(nodes, edges, { direction: "right" });
		const left = layoutLayered(nodes, edges, { direction: "left" });
		for (const route of up.routes) {
			expect((route[1] as Point).y).toBeGreaterThan((route[0] as Point).y);
		}
		for (const route of right.routes) {
			expect((route[1] as Point).x).toBeGreaterThan((route[0] as Point).x);
		}
		for (const route of left.routes) {
			expect((route[1] as Point).x).toBeLessThan((route[0] as Point).x);
		}
	});

	it("starts and ends each route at its nodes' centres", () => {
		const { routes, positions } = layoutLayered(nodes, edges);
		edges.forEach((edge, i) => {
			const route = routes[i] as Point[];
			expect(route[0]).toEqual(positions.get(edge.source));
			expect(route[route.length - 1]).toEqual(positions.get(edge.target));
		});
	});

	it("routes a long edge through a waypoint in each row it crosses", () => {
		const chain = layoutLayered(
			nodesOf(["a", "b", "c", "d"]),
			edgesOf([
				["a", "b"],
				["b", "c"],
				["c", "d"],
				["a", "d"],
			]),
		);
		const long = chain.routes[3] as Point[];
		expect(long).toHaveLength(4);
		const a = chain.positions.get("a") as Point;
		const b = chain.positions.get("b") as Point;
		expect((long[1] as Point).y).toBeCloseTo(b.y);
		// The waypoint keeps clear of the node in its row.
		expect(Math.abs((long[1] as Point).x - b.x)).toBeGreaterThanOrEqual(0.4);
		expect(long[0]).toEqual(a);
	});

	it("removes crossings that the declared order has", () => {
		const ids = ["a", "b", "c", "x", "y"];
		const crossed = edgesOf([
			["a", "x"],
			["b", "y"],
			["c", "x"],
		]);
		const naive = layoutLayered(nodesOf(ids), crossed, { sweeps: 0 });
		const ordered = layoutLayered(nodesOf(ids), crossed);
		expect(naive.crossings).toBeGreaterThan(0);
		expect(ordered.crossings).toBe(0);
	});

	it("never has more crossings than the declared order, on random graphs", () => {
		const rng = random(11);
		let fewer = 0;
		for (let trial = 0; trial < 40; trial++) {
			const count = 8 + rng.int(0, 8);
			const ids = Array.from({ length: count }, (_, i) => `n${i}`);
			const pairs: [string, string][] = [];
			for (let i = 0; i < count; i++) {
				for (let j = i + 1; j < count; j++) {
					if (rng.chance(0.22))
						pairs.push([ids[i] as string, ids[j] as string]);
				}
			}
			// Shuffle the declaration so the naive order is not already a good one.
			const shuffled = rng.shuffle(ids);
			const naive = layoutLayered(nodesOf(shuffled), edgesOf(pairs), {
				sweeps: 0,
			});
			const ordered = layoutLayered(nodesOf(shuffled), edgesOf(pairs));
			expect(ordered.crossings).toBeLessThanOrEqual(naive.crossings);
			if (ordered.crossings < naive.crossings) fewer++;
		}
		expect(fewer).toBeGreaterThan(10);
	});

	it("draws a cycle's closing edge against the layering", () => {
		const layout = layoutLayered(
			nodesOf(["a", "b", "c"]),
			edgesOf([
				["a", "b"],
				["b", "c"],
				["c", "a"],
			]),
		);
		expect(layout.reversed).toEqual([false, false, true]);
		const back = layout.routes[2] as Point[];
		const c = layout.positions.get("c") as Point;
		const a = layout.positions.get("a") as Point;
		expect(back[0]).toEqual(c);
		expect(back[back.length - 1]).toEqual(a);
		expect((back[0] as Point).y).toBeLessThan(
			(back[back.length - 1] as Point).y,
		);
	});

	it("gives a self-loop no route and keeps the node in place", () => {
		const layout = layoutLayered(
			nodesOf(["a", "b"]),
			edgesOf([
				["a", "a"],
				["a", "b"],
			]),
		);
		expect(layout.routes[0]).toEqual([]);
		expect(layout.layers).toEqual([["a"], ["b"]]);
	});

	it("lays out isolated nodes and an empty graph", () => {
		const lone = layoutLayered(nodesOf(["a", "b", "c"]), []);
		expect(lone.layers).toEqual([["a", "b", "c"]]);
		expectNoOverlap(nodesOf(["a", "b", "c"]), [], lone);
		const empty = layoutLayered([], []);
		expect(empty.layers).toEqual([]);
	});

	it("is centred across", () => {
		const { bounds } = layoutLayered(nodes, edges);
		expect(bounds.minX + bounds.maxX).toBeCloseTo(0, 5);
	});

	it("makes room for edge labels in a row of their own", () => {
		const label: Size = { width: 1.4, height: 0.4 };
		const labelled = edgesOf(
			[
				["x", "dot"],
				["w", "dot"],
				["dot", "loss"],
			],
			label,
		);
		const layout = layoutLayered(nodesOf(["x", "w", "dot", "loss"]), labelled);
		expectNoOverlap(nodesOf(["x", "w", "dot", "loss"]), labelled, layout);
		const x = layout.positions.get("x") as Point;
		const dot = layout.positions.get("dot") as Point;
		const at = layout.edgeLabels[0] as Point;
		expect(at.y).toBeLessThan(x.y - 0.25);
		expect(at.y).toBeGreaterThan(dot.y + 0.25);
		// The label sits on its edge.
		const route = layout.routes[0] as Point[];
		expect(route.map((point) => point.x)).toContainEqual(at.x);
		expect(layout.layers).toHaveLength(3);
	});

	it("makes a row as thick as its thickest box", () => {
		const tall = { id: "t", size: { width: 0.6, height: 2 } };
		const layout = layoutLayered(
			[{ id: "r", size: small }, tall, { id: "u", size: small }],
			edgesOf([
				["r", "t"],
				["r", "u"],
			]),
			{ layerGap: 0.5 },
		);
		const r = layout.positions.get("r") as Point;
		const t = layout.positions.get("t") as Point;
		const u = layout.positions.get("u") as Point;
		expect(t.y).toBeCloseTo(u.y);
		expect(r.y - 0.25 - (t.y + 1)).toBeCloseTo(0.5);
	});

	it("never overlaps, for random graphs of varied sizes and labels", () => {
		const rng = random(5);
		const sizeOf = (): Size => ({
			width: 0.3 + rng() * 2,
			height: 0.3 + rng() * 0.8,
		});
		for (const direction of ["down", "right"] as const) {
			for (let trial = 0; trial < 40; trial++) {
				const count = 3 + rng.int(0, 9);
				const graphNodes: LayeredNode[] = Array.from(
					{ length: count },
					(_, i) => ({
						id: `n${i}`,
						size: sizeOf(),
					}),
				);
				const graphEdges: LayeredEdge[] = [];
				for (let i = 0; i < count; i++) {
					for (let j = 0; j < count; j++) {
						if (i !== j && rng.chance(0.18)) {
							graphEdges.push({
								source: `n${i}`,
								target: `n${j}`,
								label: rng.chance(0.5) ? sizeOf() : undefined,
							});
						}
					}
				}
				expectNoOverlap(
					graphNodes,
					graphEdges,
					layoutLayered(graphNodes, graphEdges, { direction }),
				);
			}
		}
	});
});
