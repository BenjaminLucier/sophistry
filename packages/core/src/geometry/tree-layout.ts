/**
 * A tidy tree sized by what it holds: every node and edge label has a
 * measured size, siblings and cousins are kept apart by those sizes, and each
 * level is as deep as its tallest node (and the labels hanging below it).
 *
 * The placement is Reingold-Tilford with Buchheim, Jünger and Leipert's
 * linear-time improvement (`tidyTree`), with the separation between two
 * neighbours a function of their sizes rather than a constant.
 */

import type { GraphDirection } from "./graph-layout.js";
import { buildTidyNodes, tidyTree } from "./graph-layout.js";
import type { Bounds, Point } from "./path/types.js";

/**
 * A width and a height in scene units.
 *
 * @category Graph layouts
 */
export interface Size {
	/** Extent along x. */
	width: number;
	/** Extent along y. */
	height: number;
}

/**
 * One node of the tree handed to {@link layoutTree}.
 *
 * @category Graph layouts
 */
export interface TreeLayoutNode {
	/** Unique within the tree. */
	id: string | number;
	/** Size of the node's box. */
	size: Size;
	/** Size of the label on the edge from the parent. Absent for no label (and for the root). */
	edgeLabel?: Size;
	/** Children, left to right (top to bottom for a sideways tree). */
	children: readonly TreeLayoutNode[];
}

/**
 * Settings of {@link layoutTree}.
 *
 * @category Graph layouts
 */
export interface TreeLayoutOptions {
	/**
	 * Which way the tree grows from the root.
	 * @default "down"
	 */
	direction?: GraphDirection;
	/**
	 * Clear space between neighbouring boxes of one level.
	 * @default 0.4
	 */
	siblingGap?: number;
	/**
	 * Clear space between a level and the next, before any edge label.
	 * @default 0.8
	 */
	levelGap?: number;
	/**
	 * Clear space around an edge label.
	 * @default 0.08
	 */
	edgeLabelGap?: number;
}

/**
 * What {@link layoutTree} returns: every box's centre, in scene units
 * (y up), with the root's level at `y = 0` (`x = 0` for a sideways tree) and
 * the tree centred across.
 *
 * @category Graph layouts
 */
export interface TreeLayout {
	/** Centre of each node's box. */
	positions: Map<string | number, Point>;
	/** Centre of each edge label, keyed by the child the edge leads to. */
	edgeLabels: Map<string | number, Point>;
	/** Everything the layout places: boxes and labels. */
	bounds: Bounds;
	/** Level of each node: 0 for the root. */
	levels: Map<string | number, number>;
}

const DEFAULT_SIBLING_GAP = 0.4;
const DEFAULT_LEVEL_GAP = 0.8;
const DEFAULT_EDGE_LABEL_GAP = 0.08;

/** Whether the tree's levels stack along y (so breadth is x). */
function isVertical(direction: GraphDirection): boolean {
	return direction === "down" || direction === "up";
}

/** Breadth and depth of a box for a direction. */
/** @internal */
export function extentsOf(
	size: Size,
	direction: GraphDirection,
): { breadth: number; depth: number } {
	return isVertical(direction)
		? { breadth: size.width, depth: size.height }
		: { breadth: size.height, depth: size.width };
}

/** (breadth, depth) to scene units, y up. */
/** @internal */
export function orient(
	breadth: number,
	depth: number,
	direction: GraphDirection,
): Point {
	switch (direction) {
		case "up":
			return { x: breadth, y: depth };
		case "right":
			return { x: depth, y: -breadth };
		case "left":
			return { x: -depth, y: -breadth };
		default:
			return { x: breadth, y: -depth };
	}
}

/**
 * Lays out a tree whose nodes and edge labels have sizes.
 *
 * No two boxes of the tree overlap and no edge label overlaps a box or
 * another label (labels are centred on their edge, so draw them over a plate
 * that hides the line behind); each level is a straight row (or column), a parent sits
 * centred over its children, and equal subtrees look alike.
 *
 * @example
 * ```ts
 * import { layoutTree } from "@sophistry/core/geometry";
 *
 * const size = { width: 0.6, height: 0.6 };
 * const { positions } = layoutTree({
 * 	id: "root",
 * 	size,
 * 	children: [
 * 		{ id: "a", size, children: [] },
 * 		{ id: "b", size: { width: 1.4, height: 0.6 }, children: [] },
 * 	],
 * });
 * positions.get("a"); // { x: -0.7, y: -1.4 }
 * ```
 *
 * @param root - The tree.
 * @param options - Direction and gaps.
 * @returns The boxes' and labels' centres.
 *
 * @category Graph layouts
 */
export function layoutTree(
	root: TreeLayoutNode,
	options: TreeLayoutOptions = {},
): TreeLayout {
	const direction = options.direction ?? "down";
	const siblingGap = options.siblingGap ?? DEFAULT_SIBLING_GAP;
	const levelGap = options.levelGap ?? DEFAULT_LEVEL_GAP;
	const labelGap = options.edgeLabelGap ?? DEFAULT_EDGE_LABEL_GAP;

	// Flatten to indices, parents before children.
	const order: TreeLayoutNode[] = [];
	const parentOf: number[] = [];
	const childrenOf: number[][] = [];
	const levelOf: number[] = [];
	const stack: { node: TreeLayoutNode; parent: number; level: number }[] = [
		{ node: root, parent: -1, level: 0 },
	];
	while (stack.length > 0) {
		const item = stack.pop() as (typeof stack)[number];
		const index = order.length;
		order.push(item.node);
		parentOf.push(item.parent);
		childrenOf.push([]);
		levelOf.push(item.level);
		for (let i = item.node.children.length - 1; i >= 0; i--) {
			stack.push({
				node: item.node.children[i] as TreeLayoutNode,
				parent: index,
				level: item.level + 1,
			});
		}
	}
	// Child lists in the order given.
	const byId = new Map<string | number, number>();
	order.forEach((node, index) => {
		byId.set(node.id, index);
	});
	for (let i = 0; i < order.length; i++) {
		childrenOf[i] = (order[i] as TreeLayoutNode).children.map(
			(child) => byId.get(child.id) as number,
		);
	}

	const breadthOf = order.map(
		(node) => extentsOf(node.size, direction).breadth,
	);
	const labelBreadthOf = order.map((node) =>
		node.edgeLabel ? extentsOf(node.edgeLabel, direction).breadth : 0,
	);

	// Level thickness (tallest box) and the room each level's incoming labels need above it.
	const levelCount = Math.max(...levelOf) + 1;
	const thickness = new Array<number>(levelCount).fill(0);
	const labelDepth = new Array<number>(levelCount).fill(0);
	order.forEach((node, i) => {
		const level = levelOf[i] as number;
		thickness[level] = Math.max(
			thickness[level] as number,
			extentsOf(node.size, direction).depth,
		);
		if (node.edgeLabel) {
			labelDepth[level] = Math.max(
				labelDepth[level] as number,
				extentsOf(node.edgeLabel, direction).depth,
			);
		}
	});
	const depthAt = new Array<number>(levelCount).fill(0);
	const gapAbove = new Array<number>(levelCount).fill(0);
	for (let level = 1; level < levelCount; level++) {
		const gap = Math.max(
			levelGap,
			(labelDepth[level] as number) + 2 * labelGap,
		);
		gapAbove[level] = gap;
		depthAt[level] =
			(depthAt[level - 1] as number) +
			(thickness[level - 1] as number) / 2 +
			gap +
			(thickness[level] as number) / 2;
	}

	// A labelled child's footprint across is its box or its label scaled by how far
	// along the edge the label sits, whichever is wider: a label sits on its edge's
	// middle, a fraction `along` of the way from parent to child, so neighbouring labels
	// are at least `along` times as far apart as their children are.
	const along = (level: number) =>
		((thickness[level - 1] as number) / 2 + (gapAbove[level] as number) / 2) /
		((depthAt[level] as number) - (depthAt[level - 1] as number));
	const footprintOf = order.map((_, i) =>
		Math.max(
			breadthOf[i] as number,
			labelBreadthOf[i]
				? ((labelBreadthOf[i] as number) + labelGap) /
						along(levelOf[i] as number)
				: 0,
		),
	);

	const nodes = buildTidyNodes(childrenOf, parentOf);
	tidyTree(
		0,
		nodes,
		(left, right) =>
			((footprintOf[left] as number) + (footprintOf[right] as number)) / 2 +
			siblingGap,
	);

	// Breadth: the tidy placement, centred on the extent of boxes.
	const breadth = nodes.map((node) => node.x);
	const positions = new Map<string | number, Point>();
	const levels = new Map<string | number, number>();
	const edgeLabels = new Map<string | number, Point>();
	const boxes: Bounds[] = [];
	const boxOf = (center: Point, size: Size): Bounds => ({
		minX: center.x - size.width / 2,
		maxX: center.x + size.width / 2,
		minY: center.y - size.height / 2,
		maxY: center.y + size.height / 2,
	});

	let low = Number.POSITIVE_INFINITY;
	let high = Number.NEGATIVE_INFINITY;
	order.forEach((_, i) => {
		low = Math.min(low, (breadth[i] as number) - (breadthOf[i] as number) / 2);
		high = Math.max(
			high,
			(breadth[i] as number) + (breadthOf[i] as number) / 2,
		);
	});
	const shift = -(low + high) / 2;

	order.forEach((node, i) => {
		const level = levelOf[i] as number;
		const at = orient(
			(breadth[i] as number) + shift,
			depthAt[level] as number,
			direction,
		);
		positions.set(node.id, at);
		levels.set(node.id, level);
		boxes.push(boxOf(at, node.size));
	});

	order.forEach((node, i) => {
		const parent = parentOf[i] as number;
		if (!node.edgeLabel || parent < 0) return;
		const level = levelOf[i] as number;
		const parentLevel = level - 1;
		const gap = gapAbove[level] as number;
		// The label's depth: the middle of the clear space between the two levels.
		const midDepth =
			(depthAt[parentLevel] as number) +
			(thickness[parentLevel] as number) / 2 +
			gap / 2;
		const parentBreadth = (breadth[parent] as number) + shift;
		const childBreadth = (breadth[i] as number) + shift;
		const fromDepth = depthAt[parentLevel] as number;
		const toDepth = depthAt[level] as number;

		const center = orient(
			parentBreadth +
				((childBreadth - parentBreadth) * (midDepth - fromDepth)) /
					(toDepth - fromDepth),
			midDepth,
			direction,
		);
		edgeLabels.set(node.id, center);
		boxes.push(boxOf(center, node.edgeLabel));
	});

	return {
		positions,
		edgeLabels,
		levels,
		bounds: {
			minX: Math.min(...boxes.map((box) => box.minX)),
			maxX: Math.max(...boxes.map((box) => box.maxX)),
			minY: Math.min(...boxes.map((box) => box.minY)),
			maxY: Math.max(...boxes.map((box) => box.maxY)),
		},
	};
}
