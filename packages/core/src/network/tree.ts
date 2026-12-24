/**
 * `tree`: a top-down (or sideways) tree of labelled nodes, for code trees,
 * decision trees and probability trees. Its tidy layout is sized by what the
 * nodes and edges say, and it reruns when a label's size or the tree changes;
 * parts are kept by id.
 */

import type {
	GraphDirection,
	Point,
	Size,
	TreeLayoutNode,
} from "../geometry/index.js";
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
	// Specs from the root to the node being visited, to catch one inside itself.
	const above = new Set<TreeNodeSpec>();
	/** One node whose children are being visited. */
	interface Visit {
		spec: TreeNodeSpec;
		id: GraphNodeId;
		/** Child indices from the root: the id of a node that names none. */
		path: string;
		next: number;
	}
	const enter = (
		spec: TreeNodeSpec,
		path: string,
		parent: GraphNodeId | undefined,
	): Visit => {
		const id = spec.id ?? path;
		if (seen.has(id))
			throw new Error(`Tree: the id ${String(id)} is used twice.`);
		if (above.has(spec))
			throw new Error(`Tree: the node at ${path} is its own descendant.`);
		seen.add(id);
		above.add(spec);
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
		children.set(id, []);
		return { spec, id, path, next: 0 };
	};
	// Depth first without recursion, so a deep tree is safe.
	const top = enter(root, "0", undefined);
	const stack = [top];
	while (stack.length > 0) {
		const at = stack[stack.length - 1] as Visit;
		const kids = at.spec.children ?? [];
		if (at.next < kids.length) {
			const child = kids[at.next] as TreeNodeSpec;
			stack.push(enter(child, `${at.path}.${at.next}`, at.id));
			at.next++;
			continue;
		}
		stack.pop();
		above.delete(at.spec);
		const parent = stack[stack.length - 1];
		if (!parent) continue;
		// An edge follows the edges of the subtree it leads to.
		children.get(parent.id)?.push(at.id);
		edges.push({
			key: String(at.id),
			source: parent.id,
			target: at.id,
			label: at.spec.edgeLabel,
			style: at.spec.edgeStyle,
		});
	}
	return { nodes, edges, children, root: top.id };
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
			const built = new Map<GraphNodeId, TreeLayoutNode>();
			// Children come after their parent in `nodes`, so walk it backwards.
			for (let i = flat.nodes.length - 1; i >= 0; i--) {
				const { id } = flat.nodes[i] as PartNode;
				built.set(id, {
					id,
					size: sizes.nodes.get(id) as Size,
					edgeLabel: sizes.edgeLabels.get(String(id)),
					children: (flat.children.get(id) ?? []).map(
						(child) => built.get(child) as TreeLayoutNode,
					),
				});
			}
			const laid = layoutTree(built.get(flat.root) as TreeLayoutNode, {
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
 * for code trees, decision trees and probability trees.
 *
 * Nodes and edges say a string or any scene node, so a formula works as a
 * label; the layout makes room for each label's measured size and lays out
 * again when a formula lands. `highlight` takes a path of ids and draws it in
 * the highlight colour. Give nodes an `id` to change the tree while keeping
 * existing nodes, and animate `layoutProgress` from 0 to 1 after a change to
 * move them. {@link treeHandle} gives each node's position for other shapes.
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
 * @category Coordinates and plots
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
