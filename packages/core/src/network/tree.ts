/**
 * `tree`: a top-down (or sideways) tree of labelled nodes, for code trees,
 * decision trees and probability trees.
 *
 * The layout is a tidy tree sized by what the nodes and edges say: a label is
 * a string or any scene node (a formula, say), the node is as big as its
 * label needs, and siblings and cousins keep clear of each other by those
 * sizes. The tree is laid out again when a label's size changes (a formula
 * that finishes typesetting) and when the tree changes; its parts are kept by
 * id, so a tree that grows keeps the nodes it had.
 */

import type { GraphDirection, Point, Size } from "../geometry/index.js";
import { layoutTree } from "../geometry/index.js";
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
 * One node of a {@link tree}.
 *
 * @category Coordinate systems & graphs
 */
export interface TreeNodeSpec {
	/**
	 * Names the node across changes to the tree: the same id is the same node,
	 * so it keeps its parts and moves. Unique within the tree. Defaults to the
	 * node's path from the root (`"0"`, `"0.1"`, ...), which is stable only
	 * while the nodes before it stay put; give an id to anything that moves.
	 */
	id?: GraphNodeId;
	/** What the node says: a string, or a scene node such as a formula. */
	label?: GraphLabel;
	/** What the edge from the parent says; the root has none. */
	edgeLabel?: GraphLabel;
	/** The node's children, in order. */
	children?: readonly TreeNodeSpec[];
	/** This node's outline, over the tree's `nodeShape`. */
	shape?: GraphNodeShape;
	/** This node's appearance, merged over the tree's `nodeStyle`. */
	style?: GraphNodeStyle;
	/** The appearance of the edge from the parent, merged over the tree's `edgeStyle`. */
	edgeStyle?: GraphEdgeStyle;
	/** A loop from the node back to itself. */
	selfLoop?: boolean | GraphSelfLoop;
}

/**
 * Props for {@link tree}.
 *
 * @category Coordinate systems & graphs
 */
export interface TreeProps extends GraphViewProps {
	/** The tree. */
	root: TreeNodeSpec;
	/**
	 * Which way the tree grows from the root.
	 * @default "down"
	 */
	direction?: GraphDirection;
	/**
	 * Clear space between neighbouring nodes of one level.
	 * @default 0.4
	 */
	siblingGap?: number;
	/**
	 * Clear space between a level and the next, before any edge label.
	 * @default 0.8
	 */
	levelGap?: number;
	/**
	 * Whether edges end in a tip, pointing from parent to child.
	 * @default false
	 */
	arrows?: boolean;
}

/** The id of a node that names none: its path from the root. */
function pathId(path: readonly number[]): string {
	return path.join(".");
}

interface Flat {
	nodes: PartNode[];
	edges: PartEdge[];
	/** Child ids by parent id, for the layout. */
	children: Map<GraphNodeId, GraphNodeId[]>;
	root: GraphNodeId;
}

function flatten(root: TreeNodeSpec): Flat {
	const nodes: PartNode[] = [];
	const edges: PartEdge[] = [];
	const children = new Map<GraphNodeId, GraphNodeId[]>();
	const seen = new Set<GraphNodeId>();
	const visit = (
		spec: TreeNodeSpec,
		path: number[],
		parent: GraphNodeId | undefined,
	): GraphNodeId => {
		const id = spec.id ?? pathId(path);
		if (seen.has(id))
			throw new Error(`Tree: the id ${String(id)} is used twice.`);
		seen.add(id);
		nodes.push({
			id,
			label: spec.label,
			shape: spec.shape,
			style: spec.style,
			parent,
			loop:
				spec.selfLoop === undefined || spec.selfLoop === false
					? undefined
					: spec.selfLoop === true
						? {}
						: spec.selfLoop,
		});
		const kids: GraphNodeId[] = [];
		children.set(id, kids);
		(spec.children ?? []).forEach((child, i) => {
			const childId = visit(child, [...path, i], id);
			kids.push(childId);
			edges.push({
				key: String(childId),
				source: id,
				target: childId,
				label: child.edgeLabel,
				style: child.edgeStyle,
			});
		});
		return id;
	};
	const rootId = visit(root, [0], undefined);
	return { nodes, edges, children, root: rootId };
}

function buildTree(ctx: CompositeContext<TreeProps>): SceneNode[] {
	const props = ctx.props;
	const direction = props.direction ?? "down";
	const flat = flatten(props.root);
	return buildParts(ctx as unknown as CompositeContext<GraphViewProps>, {
		nodes: flat.nodes,
		edges: flat.edges,
		arrows: props.arrows ?? false,
		loopDirection:
			direction === "left" || direction === "right" ? Math.PI / 2 : 0,
		layout: (sizes) => {
			const build = (id: GraphNodeId): Parameters<typeof layoutTree>[0] => ({
				id,
				size: sizes.nodes.get(id) as Size,
				edgeLabel: sizes.edgeLabels.get(String(id)),
				children: (flat.children.get(id) ?? []).map(build),
			});
			const laid = layoutTree(build(flat.root), {
				direction,
				siblingGap: props.siblingGap,
				levelGap: props.levelGap,
			});
			const shift: Point = {
				x: -(laid.bounds.minX + laid.bounds.maxX) / 2,
				y: -(laid.bounds.minY + laid.bounds.maxY) / 2,
			};
			const moved = (point: Point): Point => ({
				x: point.x + shift.x,
				y: point.y + shift.y,
			});
			return {
				positions: new Map(
					[...laid.positions].map(([id, point]) => [id, moved(point)]),
				),
				edgeLabels: new Map(
					[...laid.edgeLabels].map(([id, point]) => [String(id), moved(point)]),
				),
				waypoints: new Map(),
			};
		},
	});
}

/**
 * A tree of labelled nodes, laid out top-down or sideways (Reingold-Tilford),
 * for code trees (Huffman), decision trees and probability trees.
 *
 * Nodes and edges say a string or any scene node, so a formula works as a
 * label (`edgeLabel: mathTex.create({ tex: "p = \\frac{1}{2}" })`); the layout
 * makes room for each label's measured size and lays out again when a formula
 * lands. `highlight` takes a path of ids (a root-to-leaf run, say) and draws
 * it in the theme's highlight colour. Give nodes an `id` and the tree can grow
 * or change while the nodes it keeps stay the same nodes: animate
 * `layoutProgress` from 0 to 1 after a change to move them rather than jump
 * them. {@link treeHandle} gives each node's position, for other shapes to
 * attach to.
 *
 * @example
 * ```ts
 * import { createScene, tree } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.root.add(
 * 	tree.create({
 * 		root: {
 * 			id: "root",
 * 			label: "start",
 * 			children: [
 * 				{ id: "heads", label: "H", edgeLabel: "0.5" },
 * 				{ id: "tails", label: "T", edgeLabel: "0.5" },
 * 			],
 * 		},
 * 		highlight: ["root", "heads"],
 * 	}),
 * );
 * ```
 *
 * @see {@link dag}
 * @see {@link treeHandle}
 * @category Coordinate systems & graphs
 */
export const tree = defineComposite<TreeProps>({
	name: "Tree",
	props: {
		root: { default: { children: [] }, invalidates: Invalidate.UPDATE },
		direction: { default: "down", invalidates: Invalidate.UPDATE },
		siblingGap: { invalidates: Invalidate.UPDATE },
		levelGap: { invalidates: Invalidate.UPDATE },
		arrows: { default: false, invalidates: Invalidate.UPDATE },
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
	setup: buildTree,
	update: (_changed, ctx) => buildTree(ctx),
});

/**
 * The {@link GraphHandle} of a `tree` node: each node's position and parts.
 *
 * @example
 * ```ts
 * import { circle, createScene, tree, treeHandle } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const node = scene.root.add(
 * 	tree.create({ root: { id: "a", children: [{ id: "b" }] } }),
 * );
 * const marker = scene.root.add(circle.create({ radius: 0.08 }));
 * marker.set("center", {
 * 	peek: () => treeHandle(node).nodePosition("b").peek() ?? { x: 0, y: 0 },
 * 	subscribe: (onStale) => treeHandle(node).nodePosition("b").subscribe(onStale),
 * });
 * ```
 *
 * @param node - A tree node.
 * @returns Its handle; empty until the tree's first commit.
 * @category Coordinate systems & graphs
 */
export function treeHandle(node: SceneNode): GraphHandle {
	return graphHandle(node);
}
