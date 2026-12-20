import { describe, expect, it } from "vitest";
import { fromHierarchy } from "./from-hierarchy.js";
import { networkGraph } from "./network-graph.js";

describe("fromHierarchy", () => {
	it("lists vertices parents first, siblings in order, and an edge per child", () => {
		const graph = fromHierarchy({
			id: "a",
			children: [
				{ id: "b", children: [{ id: "d" }, { id: "e" }] },
				{ id: "c" },
			],
		});
		expect(graph.vertices).toEqual(["a", "b", "d", "e", "c"]);
		expect(graph.edges).toEqual([
			["a", "b"],
			["b", "d"],
			["b", "e"],
			["a", "c"],
		]);
	});

	it("reads name when there is no id, and numbers as ids", () => {
		const graph = fromHierarchy({
			name: "root",
			children: [{ name: "leaf" }, { id: 7 }],
		});
		expect(graph.vertices).toEqual(["root", "leaf", 7]);
	});

	it("takes accessors for other shapes of data", () => {
		interface Dir {
			path: string;
			entries?: Dir[];
		}
		const graph = fromHierarchy<Dir>(
			{ path: "/", entries: [{ path: "/a" }, { path: "/b" }] },
			{ id: (dir) => dir.path, children: (dir) => dir.entries },
		);
		expect(graph.vertices).toEqual(["/", "/a", "/b"]);
		expect(graph.edges).toEqual([
			["/", "/a"],
			["/", "/b"],
		]);
	});

	it("is a single vertex and no edges for a lone root", () => {
		expect(fromHierarchy({ id: "only" })).toEqual({
			vertices: ["only"],
			edges: [],
		});
	});

	it("throws on a duplicate id and names it and where it sits", () => {
		expect(() =>
			fromHierarchy({ id: "a", children: [{ id: "b" }, { id: "b" }] }),
		).toThrow(/"b".*more than one node.*root\.children\[1\]/);
	});

	it("throws on a node without an id", () => {
		expect(() => fromHierarchy({ id: "a", children: [{}] })).toThrow(
			/root\.children\[0\] has no id/,
		);
	});

	it("handles a very deep hierarchy", () => {
		interface Chain {
			id: number;
			children?: Chain[];
		}
		let node: Chain = { id: 0 };
		const root = node;
		for (let i = 1; i < 20000; i++) {
			const next: Chain = { id: i };
			node.children = [next];
			node = next;
		}
		expect(fromHierarchy(root).vertices).toHaveLength(20000);
	});

	it("feeds networkGraph with the tree layout", () => {
		const { vertices, edges } = fromHierarchy({
			id: "a",
			children: [{ id: "b" }, { id: "c" }],
		});
		const node = networkGraph.create({ vertices, edges, layout: "tree" });
		expect(node.type).toBe("NetworkGraph");
	});
});
