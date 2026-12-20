/**
 * `fromHierarchy`: nested data (`{ id, children }`, a parsed file tree, a
 * taxonomy) as the `{ vertices, edges }` a `networkGraph` takes.
 */

import type { VertexId } from "../geometry/index.js";
import type { EdgeSpec } from "./network-graph.js";

/**
 * Vertices and edges of a hierarchy: the shape of `networkGraph`'s
 * `vertices` and `edges` props.
 *
 * @category Coordinate systems & graphs
 */
export interface HierarchyGraph {
	/** Every node's id, parents before children, siblings in order. The root is first. */
	vertices: VertexId[];
	/** One `[parent, child]` edge per child, in the order of `vertices`. */
	edges: EdgeSpec[];
}

/**
 * How {@link fromHierarchy} reads a node.
 *
 * @category Coordinate systems & graphs
 */
export interface FromHierarchyOptions<T> {
	/**
	 * A node's id. Defaults to its `id`, else its `name`.
	 */
	id?: (node: T) => VertexId | undefined;
	/**
	 * A node's children, in order. Defaults to its `children` array.
	 */
	children?: (node: T) => readonly T[] | undefined;
}

function defaultId(node: unknown): VertexId | undefined {
	if (typeof node !== "object" || node === null) return undefined;
	const { id, name } = node as { id?: unknown; name?: unknown };
	for (const value of [id, name]) {
		if (typeof value === "string" || typeof value === "number") return value;
	}
	return undefined;
}

function defaultChildren(node: unknown): readonly unknown[] | undefined {
	if (typeof node !== "object" || node === null) return undefined;
	const { children } = node as { children?: unknown };
	return Array.isArray(children) ? children : undefined;
}

/**
 * Turns nested data into the vertices and edges of a graph, ready for
 * {@link networkGraph} with `layout: "tree"` (the root is the first vertex,
 * so it is the tree's root).
 *
 * Each node is named by its `id` (else its `name`), and its children are its
 * `children` array; pass `id` and `children` to read other shapes of data.
 * A node with no id, or an id used twice, throws: ids name the vertices, so
 * they must be unique across the whole hierarchy.
 *
 * @example
 * ```ts
 * import { createScene, fromHierarchy, networkGraph } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const { vertices, edges } = fromHierarchy({
 * 	name: "animals",
 * 	children: [
 * 		{ name: "birds", children: [{ name: "owl" }, { name: "wren" }] },
 * 		{ name: "fish" },
 * 	],
 * });
 * scene.add(networkGraph.create({ vertices, edges, layout: "tree", labels: true }));
 * ```
 *
 * @param root - The root of the hierarchy.
 * @param options - How to read an id and the children from a node.
 * @returns The vertices and edges.
 * @throws For a node without an id, and for an id used twice.
 *
 * @category Coordinate systems & graphs
 */
export function fromHierarchy<T = unknown>(
	root: T,
	options: FromHierarchyOptions<T> = {},
): HierarchyGraph {
	const idOf = options.id ?? (defaultId as (node: T) => VertexId | undefined);
	const childrenOf =
		options.children ??
		(defaultChildren as (node: T) => readonly T[] | undefined);
	const vertices: VertexId[] = [];
	const edges: EdgeSpec[] = [];
	const seen = new Set<VertexId>();
	// Depth first, children in order, without recursion so a deep hierarchy is safe.
	const pending: { node: T; parent: VertexId | undefined; path: string }[] = [
		{ node: root, parent: undefined, path: "root" },
	];
	while (pending.length > 0) {
		const { node, parent, path } = pending.pop() as (typeof pending)[number];
		const id = idOf(node);
		if (id === undefined || id === null || id === "") {
			throw new Error(
				`fromHierarchy: the node at ${path} has no id (give it an "id" or a "name", or pass options.id).`,
			);
		}
		if (seen.has(id)) {
			throw new Error(
				`fromHierarchy: the id ${JSON.stringify(id)} is used by more than one node (second use at ${path}); ids must be unique.`,
			);
		}
		seen.add(id);
		vertices.push(id);
		if (parent !== undefined) edges.push([parent, id]);
		const children = childrenOf(node) ?? [];
		for (let i = children.length - 1; i >= 0; i--) {
			pending.push({
				node: children[i] as T,
				parent: id,
				path: `${path}.children[${i}]`,
			});
		}
	}
	return { vertices, edges };
}
