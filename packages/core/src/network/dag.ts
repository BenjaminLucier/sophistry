/**
 * `dag`: a directed graph drawn in layers, for computational graphs (a
 * forward and a backward pass), state diagrams and dependency graphs.
 *
 * Nodes are placed in rows by longest path from the sources, long edges run
 * through a waypoint in every row they cross, rows are ordered to cut
 * crossings, and nodes are pulled toward their neighbours. Labels are strings
 * or scene nodes and the layout makes room for each one's measured size, and
 * lays out again when one changes.
 */

import type { GraphDirection, Point, Size } from "../geometry/index.js";
import { layoutLayered } from "../geometry/index.js";
import type { CompositeContext } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { SceneNode } from "../scene/types.js";
import type {
	GraphEdgeStyle,
	GraphHandle,
	GraphLabel,
	GraphNodeId,
	GraphNodeShape,
	GraphNodeStyle,
	GraphSelfLoop,
	GraphViewProps,
	PartEdge,
	PartNode,
} from "./graph-view.js";
import { buildParts, graphHandle, isLabelOf } from "./graph-view.js";

/**
 * One node of a {@link dag}.
 *
 * @category Coordinate systems & graphs
 */
export interface DagNodeSpec {
	/** Names the node; unique within the graph, and what edges refer to. */
	id: GraphNodeId;
	/** What the node says: a string, or a scene node such as a formula. Defaults to the id. */
	label?: GraphLabel;
	/** This node's outline, over the graph's `nodeShape`. */
	shape?: GraphNodeShape;
	/** This node's appearance, merged over the graph's `nodeStyle`. */
	style?: GraphNodeStyle;
	/** A loop from the node back to itself, as for an edge from the node to itself. */
	selfLoop?: boolean | GraphSelfLoop;
}

/**
 * One edge of a {@link dag}.
 *
 * @category Coordinate systems & graphs
 */
export interface DagEdgeSpec {
	/** Id of the node the edge leaves. */
	source: GraphNodeId;
	/** Id of the node the edge enters. */
	target: GraphNodeId;
	/** What the edge says: a string, or a scene node such as a formula. */
	label?: GraphLabel;
	/** This edge's appearance, merged over the graph's `edgeStyle`. */
	style?: GraphEdgeStyle;
	/**
	 * Names the edge across changes; defaults to `dagEdgeKey(source, target)`.
	 * Needed only for parallel edges between the same pair.
	 */
	id?: string;
}

/**
 * Props for {@link dag}.
 *
 * @category Coordinate systems & graphs
 */
export interface DagProps extends GraphViewProps {
	/** The nodes. An id used only by an edge is added as a node labelled with it. */
	nodes: readonly DagNodeSpec[];
	/**
	 * The edges, drawn as arrows from `source` to `target`. An edge from a node
	 * to itself is a self-loop. Two edges between a pair, one each way, are
	 * drawn bent apart.
	 */
	edges: readonly DagEdgeSpec[];
	/**
	 * Which way the edges point.
	 * @default "down"
	 */
	direction?: GraphDirection;
	/**
	 * Clear space between neighbouring nodes of one row.
	 * @default 0.5
	 */
	nodeGap?: number;
	/**
	 * Clear space between a row and the next.
	 * @default 0.9
	 */
	layerGap?: number;
	/**
	 * Rounds of crossing reduction; 0 keeps the order the nodes are declared in.
	 * @default 24
	 */
	sweeps?: number;
}

/**
 * The key an edge is known by in {@link GraphHandle.edgeHandle} when it has
 * no `id`.
 *
 * @example
 * ```ts
 * import { dagEdgeKey } from "@sophistry/core";
 *
 * dagEdgeKey("x", "sum"); // "x->sum"
 * ```
 *
 * @param source - The node the edge leaves.
 * @param target - The node it enters.
 * @returns The key.
 * @category Coordinate systems & graphs
 */
export function dagEdgeKey(source: GraphNodeId, target: GraphNodeId): string {
	return `${source}->${target}`;
}

interface Normal {
	nodes: PartNode[];
	edges: PartEdge[];
	loops: PartEdge[];
}

function normalise(props: Readonly<DagProps>): Normal {
	const nodes = new Map<GraphNodeId, PartNode>();
	for (const spec of props.nodes) {
		if (nodes.has(spec.id))
			throw new Error(`Dag: the id ${String(spec.id)} is used twice.`);
		nodes.set(spec.id, {
			id: spec.id,
			label: spec.label ?? String(spec.id),
			shape: spec.shape,
			style: spec.style,
			loop:
				spec.selfLoop === undefined || spec.selfLoop === false
					? undefined
					: spec.selfLoop === true
						? {}
						: spec.selfLoop,
		});
	}
	const edges: PartEdge[] = [];
	const loops: PartEdge[] = [];
	const keys = new Set<string>();
	for (const spec of props.edges) {
		for (const id of [spec.source, spec.target]) {
			if (!nodes.has(id)) nodes.set(id, { id, label: String(id) });
		}
		const base = spec.id ?? dagEdgeKey(spec.source, spec.target);
		let key = base;
		for (let n = 2; keys.has(key); n++) key = `${base}#${n}`;
		keys.add(key);
		const edge: PartEdge = {
			key,
			source: spec.source,
			target: spec.target,
			label: spec.label,
			style: spec.style,
		};
		if (spec.source === spec.target) {
			loops.push(edge);
			const node = nodes.get(spec.source) as PartNode;
			node.loop = { ...node.loop, label: node.loop?.label ?? spec.label };
		} else {
			edges.push(edge);
		}
	}
	return { nodes: [...nodes.values()], edges, loops };
}

function buildDag(ctx: CompositeContext<DagProps>): SceneNode[] {
	const props = ctx.props;
	const direction = props.direction ?? "down";
	const normal = normalise(props);
	return buildParts(ctx as unknown as CompositeContext<GraphViewProps>, {
		nodes: normal.nodes,
		edges: normal.edges,
		arrows: true,
		loopDirection:
			direction === "left" || direction === "right" ? Math.PI / 2 : 0,
		layout: (sizes) => {
			const laid = layoutLayered(
				normal.nodes.map((node) => ({
					id: node.id,
					size: sizes.nodes.get(node.id) as Size,
				})),
				normal.edges.map((edge) => ({
					source: edge.source,
					target: edge.target,
					label: sizes.edgeLabels.get(edge.key),
				})),
				{
					direction,
					nodeGap: props.nodeGap,
					layerGap: props.layerGap,
					sweeps: props.sweeps,
				},
			);
			const shift: Point = {
				x: -(laid.bounds.minX + laid.bounds.maxX) / 2,
				y: -(laid.bounds.minY + laid.bounds.maxY) / 2,
			};
			const moved = (point: Point): Point => ({
				x: point.x + shift.x,
				y: point.y + shift.y,
			});
			const edgeLabels = new Map<string, Point>();
			const waypoints = new Map<string, Point[]>();
			normal.edges.forEach((edge, i) => {
				const at = laid.edgeLabels[i];
				if (at) edgeLabels.set(edge.key, moved(at));
				const route = laid.routes[i] ?? [];
				waypoints.set(edge.key, route.slice(1, -1).map(moved));
			});
			return {
				positions: new Map(
					[...laid.positions].map(([id, point]) => [id, moved(point)]),
				),
				edgeLabels,
				waypoints,
			};
		},
	});
}

/**
 * A directed graph in layers (Sugiyama): rows by longest path, long edges
 * routed through the rows they cross, crossings reduced by the barycentre
 * heuristic. For computational graphs (the forward and backward pass of a
 * network), state diagrams and dependency graphs.
 *
 * Nodes and edges say a string or any scene node, and the layout makes room
 * for each one's measured size, again when it changes. Edges that close a
 * cycle are drawn against the layering; two edges between a pair, one each
 * way, are drawn bent apart; an edge from a node to itself (or `selfLoop` on
 * the node) is a loop. `highlight` takes a path of ids and draws it in the
 * theme's highlight colour. {@link dagHandle} gives each node's position, for
 * other shapes to attach to.
 *
 * @example
 * ```ts
 * import { createScene, dag } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.root.add(
 * 	dag.create({
 * 		nodes: [{ id: "x" }, { id: "w" }, { id: "dot", label: "x·w" }, { id: "loss" }],
 * 		edges: [
 * 			{ source: "x", target: "dot" },
 * 			{ source: "w", target: "dot" },
 * 			{ source: "dot", target: "loss", label: "ŷ" },
 * 		],
 * 		highlight: ["x", "dot", "loss"],
 * 	}),
 * );
 * ```
 *
 * @see {@link tree}
 * @see {@link dagHandle}
 * @category Coordinate systems & graphs
 */
export const dag = defineComposite<DagProps>({
	name: "Dag",
	props: {
		nodes: { default: [], invalidates: Invalidate.UPDATE },
		edges: { default: [], invalidates: Invalidate.UPDATE },
		direction: { default: "down", invalidates: Invalidate.UPDATE },
		nodeGap: { invalidates: Invalidate.UPDATE },
		layerGap: { invalidates: Invalidate.UPDATE },
		sweeps: { invalidates: Invalidate.UPDATE },
		nodeShape: { invalidates: Invalidate.UPDATE },
		nodeStyle: { invalidates: Invalidate.UPDATE },
		edgeStyle: { invalidates: Invalidate.UPDATE },
		padding: { invalidates: Invalidate.UPDATE },
		minNodeSize: { invalidates: Invalidate.UPDATE },
		highlight: { invalidates: Invalidate.UPDATE },
		highlightColor: { invalidates: Invalidate.UPDATE },
		edgeLabelBackground: { invalidates: Invalidate.UPDATE },
		center: { invalidates: Invalidate.UPDATE },
		layoutProgress: { default: 1, invalidates: Invalidate.UPDATE },
		progress: { default: 1, invalidates: Invalidate.NONE },
		children: { kind: "children", invalidates: Invalidate.UPDATE },
	},
	watchChildGeometry: isLabelOf,
	setup: buildDag,
	update: (_changed, ctx) => buildDag(ctx),
});

/**
 * The {@link GraphHandle} of a `dag` node: each node's position and parts.
 * Edges are found by `dagEdgeKey(source, target)` (or their `id`).
 *
 * @example
 * ```ts
 * import { createScene, dag, dagEdgeKey, dagHandle } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const graph = scene.root.add(
 * 	dag.create({ nodes: [{ id: "a" }, { id: "b" }], edges: [{ source: "a", target: "b" }] }),
 * );
 * scene.commit();
 * const handle = dagHandle(graph);
 * handle.nodePosition("a").peek();
 * handle.edgeHandle(dagEdgeKey("a", "b"));
 * ```
 *
 * @param node - A dag node.
 * @returns Its handle; empty until the graph's first commit.
 * @category Coordinate systems & graphs
 */
export function dagHandle(node: SceneNode): GraphHandle {
	return graphHandle(node);
}
