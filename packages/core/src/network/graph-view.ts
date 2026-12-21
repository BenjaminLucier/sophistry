/**
 * What `tree` and `dag` share: nodes drawn around a label, edges trimmed to
 * the outlines, edge labels over a plate, a highlighted path, self-loops and
 * node positions other shapes can follow.
 *
 * A view measures every label, hands the sizes to the layout and draws the
 * result. It reruns when a label's size changes and keeps parts by id.
 */

import type { ColorInput } from "../color/index.js";
import type { Point, Size } from "../geometry/index.js";
import type { Readable } from "../reactive/index.js";
import type { SceneNode } from "../scene/types.js";
import type { PaintSpec } from "../spec/gradient.js";

/**
 * An id of a node.
 *
 * @category Coordinate systems & graphs
 */
export type GraphNodeId = string | number;

/**
 * What a node or an edge says: a plain string, drawn as text, or any scene
 * node (a formula, a group of shapes). A scene node is placed by the graph,
 * so give it no `x` or `y` of its own, and the graph leaves room for its
 * measured size, again when the size changes.
 *
 * @category Coordinate systems & graphs
 */
export type GraphLabel = string | SceneNode;

/**
 * The outline drawn around a node's label.
 *
 * @category Coordinate systems & graphs
 */
export type GraphNodeShape = "circle" | "roundedBox";

/**
 * How one node looks. Merged over the graph's `nodeStyle`.
 *
 * @category Coordinate systems & graphs
 */
export interface GraphNodeStyle {
	/** Fill of the outline. Defaults to the theme's surface colour. */
	fill?: ColorInput;
	/** Outline colour or gradient. Defaults to the theme's muted colour. */
	stroke?: PaintSpec;
	/**
	 * Outline width.
	 * @default 0.03
	 */
	strokeWidth?: number;
	/** Opacity of the node and its label, 0..1. */
	opacity?: number;
	/** Colour of a string label. Defaults to the theme's foreground colour. */
	labelColor?: ColorInput;
	/**
	 * Font size of a string label.
	 * @default 0.3
	 */
	labelFontSize?: number;
	/**
	 * Corner radius of a `"roundedBox"`.
	 * @default 0.14
	 */
	cornerRadius?: number;
}

/**
 * How one edge looks. Merged over the graph's `edgeStyle`.
 *
 * @category Coordinate systems & graphs
 */
export interface GraphEdgeStyle {
	/** Line colour or gradient. Defaults to the theme's muted colour. */
	stroke?: PaintSpec;
	/**
	 * Line width.
	 * @default 0.03
	 */
	strokeWidth?: number;
	/** Opacity of the edge and its label, 0..1. */
	opacity?: number;
	/** Dash pattern in scene units. */
	dash?: number[];
	/** Colour of a string edge label. Defaults to the theme's foreground colour. */
	labelColor?: ColorInput;
	/**
	 * Font size of a string edge label.
	 * @default 0.24
	 */
	labelFontSize?: number;
}

/**
 * A self-loop on a node.
 *
 * @category Coordinate systems & graphs
 */
export interface GraphSelfLoop {
	/** Where the loop sits around the node, as a bearing in radians (0 along +x, `Math.PI / 2` above). Defaults to the side clear of the edges. */
	direction?: number;
	/**
	 * Radius of the loop, in scene units.
	 * @default 0.3
	 */
	loopRadius?: number;
	/** What the loop says, drawn beyond it. */
	label?: GraphLabel;
}

/**
 * The look and layout settings `tree` and `dag` share.
 *
 * @category Coordinate systems & graphs
 */
export interface GraphViewProps {
	/**
	 * Outline of nodes that name none.
	 * @default "circle"
	 */
	nodeShape?: GraphNodeShape;
	/** Shared node appearance. */
	nodeStyle?: GraphNodeStyle;
	/** Shared edge appearance. */
	edgeStyle?: GraphEdgeStyle;
	/**
	 * Clear space between a label and its node's outline.
	 * @default 0.14
	 */
	padding?: number;
	/**
	 * Smallest a node gets across, whatever its label: a circle's diameter, a
	 * box's width and height.
	 * @default 0.5
	 */
	minNodeSize?: number;
	/**
	 * A path to emphasise: node ids in order. Each is drawn in the highlight
	 * style, and so is every edge between two ids that follow each other. A
	 * root-to-leaf path of a tree, say, or the route a signal takes.
	 */
	highlight?: readonly GraphNodeId[];
	/** Colour of the highlighted path. Defaults to the theme's highlight colour. */
	highlightColor?: ColorInput;
	/**
	 * Colour behind an edge label, so the edge does not run through it.
	 * Defaults to the theme's background.
	 */
	edgeLabelBackground?: ColorInput;
	/** Centre of the drawing. Defaults to the scene origin. */
	center?: Point;
	/**
	 * How far each node has moved from where the previous layout had it to
	 * where the current one does, 0..1. A node that is new starts at its
	 * parent's old place. Animate it from 0 to 1 after changing the graph to
	 * move the nodes instead of jumping them.
	 * @default 1
	 */
	layoutProgress?: number;
	/**
	 * Reveal amount, 0..1, of the drawn outlines and edges.
	 * @default 1
	 */
	progress?: number;
	/** Placed after the graph, so annotations paint over it. */
	children?: readonly SceneNode[];
}

/**
 * What a node is, in plain terms: handed to the view by `tree` and `dag`.
 *
 * @internal
 */
export interface PartNode {
	id: GraphNodeId;
	label?: GraphLabel;
	shape?: GraphNodeShape;
	style?: GraphNodeStyle;
	loop?: GraphSelfLoop;
	/** The node a new node appears from. */
	parent?: GraphNodeId;
}

/** @internal */
export interface PartEdge {
	key: string;
	source: GraphNodeId;
	target: GraphNodeId;
	label?: GraphLabel;
	style?: GraphEdgeStyle;
}

/** What a layout hands back to the view. @internal */
interface PartLayout {
	positions: Map<GraphNodeId, Point>;
	/** Centre of each edge label, by edge key. */
	edgeLabels: Map<string, Point>;
	/** Waypoints between the ends of an edge, by edge key. Absent for a straight edge. */
	waypoints: Map<string, Point[]>;
}

/** What the view measured, for the layout. @internal */
export interface PartSizes {
	nodes: Map<GraphNodeId, Size>;
	edgeLabels: Map<string, Size>;
}

/** @internal */
export interface PartsInput {
	nodes: readonly PartNode[];
	edges: readonly PartEdge[];
	/** Whether edges carry a tip. */
	arrows: boolean;
	/** Where loops sit when a node does not say. */
	loopDirection: number;
	layout: (sizes: PartSizes) => PartLayout;
}

/**
 * The addressable half of a tree or dag, made by `treeHandle` and
 * `dagHandle`. Reads the graph's current state on every call.
 *
 * @category Coordinate systems & graphs
 */
export interface GraphHandle {
	/** Every node's id, in declaration order. */
	nodeIds(): GraphNodeId[];
	/**
	 * Where a node is drawn, in scene units, as a value other shapes can follow
	 * (bind a prop to it, or `subscribe`). Follows the graph as it re-lays out
	 * and moves; `null` for an id that is not present in the graph.
	 */
	nodePosition(id: GraphNodeId): Readable<Point | null>;
	/** A node's outline size, in scene units. Null for an unknown id. */
	nodeSize(id: GraphNodeId): Size | null;
	/** The outline shape of a node, for `bounds()` and `nextTo`. Undefined before the first commit. */
	nodeHandle(id: GraphNodeId): SceneNode | undefined;
	/** The shape of an edge by its key, or undefined if it is not drawn. */
	edgeHandle(key: string): SceneNode | undefined;
}

export { buildParts, graphHandle, isLabelOf } from "./graph-view-parts.js";
