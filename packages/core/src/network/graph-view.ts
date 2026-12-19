/**
 * What `tree` and `dag` share: nodes drawn as circles or rounded boxes around
 * a label (a string, or any scene node such as a formula), edges trimmed to
 * the outlines, edge labels over a plate, a highlighted path, self-loops, and
 * node positions other shapes can follow.
 *
 * A view takes a graph already described in plain terms (nodes with labels
 * and shapes, edges between ids) and a layout function. It measures every
 * label, hands the sizes to the layout, and draws the result. It reruns when
 * a label's size changes (a formula that finishes typesetting), and keeps
 * its parts by id so a graph that grows keeps the nodes it had.
 */

import type { ColorInput } from "../color/index.js";
import type { Point, Size } from "../geometry/index.js";
import { lerp } from "../geometry/lerp.js";
import type { Readable } from "../reactive/index.js";
import type { CompositeContext } from "../scene/composite.js";
import type { BaseNode } from "../scene/node.js";
import { text } from "../scene/text.js";
import type { SceneNode } from "../scene/types.js";
import { circle } from "../shapes/circle.js";
import { arrow, arrowLoop, line } from "../shapes/line.js";
import { rect } from "../shapes/rect.js";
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
export interface PartLayout {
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

/** The addressable half of a tree or dag, made by `treeHandle` and `dagHandle`. */
interface PartsState {
	positions: Map<GraphNodeId, Store<Point | null>>;
	nodes: Map<GraphNodeId, SceneNode>;
	edges: Map<string, SceneNode>;
	sizes: Map<GraphNodeId, Size>;
	/** The label nodes, whose size the layout depends on. */
	labels: Set<SceneNode>;
	/** The last layout, to tell a new one from a repeat. */
	layout: PartLayout | null;
	/** Positions the last build drew, which the next layout starts from. */
	shown: Map<GraphNodeId, Point>;
	from: Map<GraphNodeId, Point> | null;
}

interface Store<T> extends Readable<T> {
	set(value: T): void;
}

function store<T>(initial: T, same: (a: T, b: T) => boolean): Store<T> {
	let value = initial;
	const listeners = new Set<() => void>();
	return {
		peek: () => value,
		subscribe(onStale) {
			listeners.add(onStale);
			return () => {
				listeners.delete(onStale);
			};
		},
		set(next) {
			if (same(value, next)) return;
			value = next;
			for (const listener of [...listeners]) listener();
		},
	};
}

const samePoint = (a: Point | null, b: Point | null): boolean =>
	a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y);

const states = new WeakMap<SceneNode, PartsState>();

/**
 * The state a view keeps for a node.
 *
 * @internal
 */
export function partsState(node: SceneNode): PartsState {
	let state = states.get(node);
	if (!state) {
		state = {
			positions: new Map(),
			nodes: new Map(),
			edges: new Map(),
			sizes: new Map(),
			labels: new Set(),
			layout: null,
			shown: new Map(),
			from: null,
		};
		states.set(node, state);
	}
	return state;
}

/**
 * The position store of one node, created on first ask.
 *
 * @internal
 */
export function positionStore(
	state: PartsState,
	id: GraphNodeId,
): Readable<Point | null> {
	let entry = state.positions.get(id);
	if (!entry) {
		entry = store<Point | null>(null, samePoint);
		state.positions.set(id, entry);
	}
	return entry;
}

const DEFAULT_PADDING = 0.14;
const DEFAULT_MIN_NODE_SIZE = 0.5;
const DEFAULT_LABEL_FONT_SIZE = 0.3;
const DEFAULT_EDGE_LABEL_FONT_SIZE = 0.24;
const DEFAULT_STROKE_WIDTH = 0.03;
const DEFAULT_CORNER_RADIUS = 0.14;
const DEFAULT_TIP_LENGTH = 0.2;
const DEFAULT_LOOP_RADIUS = 0.3;
/** Clearance between an edge and the outline it ends at. */
const EDGE_GAP = 0.03;
/** Extra padding on the plate behind an edge label. */
const PLATE_PADDING = 0.05;
/** How much heavier a highlighted outline and edge are drawn. */
const HIGHLIGHT_WIDTH = 1.7;
/** Moves smaller than this are not worth another layout round. */
const SETTLED = 1e-6;
/** Bend of the two arrows of a two-way edge, in radians. */
export const TWO_WAY_BEND = 0.35;

function sizeOfNode(node: BaseNode): Size {
	const box = node.ownBounds();
	return box
		? { width: box.maxX - box.minX, height: box.maxY - box.minY }
		: { width: 0, height: 0 };
}

/** Moves a node so the centre of its box is at `to`. */
function centreAt(node: BaseNode, to: Point): void {
	const box = node.ownBounds();
	if (!box) return;
	const dx = to.x - (box.minX + box.maxX) / 2;
	const dy = to.y - (box.minY + box.maxY) / 2;
	if (Math.abs(dx) < SETTLED && Math.abs(dy) < SETTLED) return;
	const target = node as unknown as {
		get(key: string): number | undefined;
		set(key: string, value: number): void;
	};
	target.set("x", (target.get("x") ?? 0) + dx);
	target.set("y", (target.get("y") ?? 0) + dy);
}

/** The outline's size for a label: a circle that holds it, or a box around it. */
function outlineSize(
	shape: GraphNodeShape,
	label: Size | undefined,
	padding: number,
	minimum: number,
): Size {
	if (shape === "circle") {
		const radius = label
			? Math.hypot(label.width, label.height) / 2 + padding
			: 0;
		const diameter = Math.max(minimum, 2 * radius);
		return { width: diameter, height: diameter };
	}
	return {
		width: Math.max(minimum, label ? label.width + 2 * padding : 0),
		height: Math.max(minimum, label ? label.height + 2 * padding : 0),
	};
}

/** How far the outline is from its centre, along the unit vector `(ux, uy)`. */
function reachOf(
	shape: GraphNodeShape,
	size: Size,
	ux: number,
	uy: number,
): number {
	if (shape === "circle") return size.width / 2;
	return Math.min(
		Math.abs(ux) < 1e-9
			? Number.POSITIVE_INFINITY
			: size.width / 2 / Math.abs(ux),
		Math.abs(uy) < 1e-9
			? Number.POSITIVE_INFINITY
			: size.height / 2 / Math.abs(uy),
	);
}

function lerpPoint(a: Point, b: Point, t: number): Point {
	return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function samePositions(
	a: Map<GraphNodeId, Point>,
	b: Map<GraphNodeId, Point>,
): boolean {
	if (a.size !== b.size) return false;
	for (const [id, point] of a) {
		const other = b.get(id);
		if (!other || Math.abs(other.x - point.x) > SETTLED) return false;
		if (Math.abs(other.y - point.y) > SETTLED) return false;
	}
	return true;
}

interface LabelEntry {
	key: string;
	label: GraphLabel;
	fontSize: number;
	color: ColorInput;
	opacity: number | undefined;
}

/** The nodes of a label list: a text node for each string, the node itself for a scene node. */
function labelNodes(
	ctx: CompositeContext<GraphViewProps>,
	slot: string,
	entries: readonly LabelEntry[],
): Map<string, SceneNode> {
	const strings = entries.filter((entry) => typeof entry.label === "string");
	const made = ctx.list(slot, strings, {
		key: (entry) => entry.key,
		create: () => ctx.node.add(text.create({ text: "" })),
	});
	const nodes = new Map<string, SceneNode>();
	strings.forEach((entry, i) => {
		const node = made[i] as SceneNode<Record<string, unknown>>;
		node.update({
			text: entry.label as string,
			fontSize: entry.fontSize,
			color: entry.color,
			opacity: entry.opacity,
		});
		nodes.set(entry.key, node);
	});
	for (const entry of entries) {
		if (typeof entry.label === "string") continue;
		const node = entry.label;
		if (
			(node as unknown as BaseNode).parentNode !==
			(ctx.node as unknown as BaseNode)
		) {
			ctx.node.add(node);
		}
		nodes.set(entry.key, node);
	}
	return nodes;
}

/**
 * Builds every part of a view for the current graph.
 *
 * @internal
 */
export function buildParts(
	ctx: CompositeContext<GraphViewProps>,
	input: PartsInput,
): SceneNode[] {
	const props = ctx.props;
	const theme = ctx.theme;
	const state = partsState(ctx.node);
	const padding = props.padding ?? DEFAULT_PADDING;
	const minimum = props.minNodeSize ?? DEFAULT_MIN_NODE_SIZE;
	const highlightColor = props.highlightColor ?? theme.palette.highlight;
	const center = props.center ?? { x: 0, y: 0 };
	const progress = ctx.prop("progress");

	/* Highlighted path. */
	const lit = new Set<GraphNodeId>(props.highlight ?? []);
	const litEdges = new Set<string>();
	const path = props.highlight ?? [];
	const joint = (a: GraphNodeId, b: GraphNodeId) => `${a}\u0000${b}`;
	for (let i = 0; i + 1 < path.length; i++) {
		litEdges.add(joint(path[i] as GraphNodeId, path[i + 1] as GraphNodeId));
		litEdges.add(joint(path[i + 1] as GraphNodeId, path[i] as GraphNodeId));
	}

	const nodeStyleOf = (node: PartNode): GraphNodeStyle => ({
		...props.nodeStyle,
		...node.style,
	});
	const edgeStyleOf = (edge: PartEdge): GraphEdgeStyle => ({
		...props.edgeStyle,
		...edge.style,
	});
	const edgeIsLit = (edge: PartEdge) =>
		litEdges.has(joint(edge.source, edge.target));

	/* Labels, measured where they are. */
	const nodeLabelNodes = labelNodes(
		ctx,
		"nodeLabels",
		input.nodes.flatMap((node) => {
			if (node.label === undefined) return [];
			const style = nodeStyleOf(node);
			return [
				{
					key: String(node.id),
					label: node.label,
					fontSize: style.labelFontSize ?? DEFAULT_LABEL_FONT_SIZE,
					color: lit.has(node.id)
						? highlightColor
						: (style.labelColor ?? theme.palette.foreground),
					opacity: style.opacity,
				},
			];
		}),
	);
	const labelledEdges = input.edges.filter((edge) => edge.label !== undefined);
	const edgeLabelNodes = labelNodes(
		ctx,
		"edgeLabels",
		labelledEdges.map((edge) => {
			const style = edgeStyleOf(edge);
			return {
				key: edge.key,
				label: edge.label as GraphLabel,
				fontSize: style.labelFontSize ?? DEFAULT_EDGE_LABEL_FONT_SIZE,
				color: edgeIsLit(edge)
					? highlightColor
					: (style.labelColor ?? theme.palette.foreground),
				opacity: style.opacity,
			};
		}),
	);
	const loopLabelNodes = labelNodes(
		ctx,
		"loopLabels",
		input.nodes.flatMap((node) =>
			node.loop?.label === undefined
				? []
				: [
						{
							key: String(node.id),
							label: node.loop.label,
							fontSize: DEFAULT_EDGE_LABEL_FONT_SIZE,
							color: theme.palette.foreground,
							opacity: nodeStyleOf(node).opacity,
						},
					],
		),
	);

	/* Sizes, then the layout. */
	const shapeOf = (node: PartNode): GraphNodeShape =>
		node.shape ?? props.nodeShape ?? "circle";
	const nodeSizes = new Map<GraphNodeId, Size>();
	for (const node of input.nodes) {
		const label = nodeLabelNodes.get(String(node.id));
		nodeSizes.set(
			node.id,
			outlineSize(
				shapeOf(node),
				label ? sizeOfNode(label as unknown as BaseNode) : undefined,
				padding,
				minimum,
			),
		);
	}
	const edgeLabelSizes = new Map<string, Size>();
	for (const edge of labelledEdges) {
		const label = edgeLabelNodes.get(edge.key);
		if (!label) continue;
		const size = sizeOfNode(label as unknown as BaseNode);
		edgeLabelSizes.set(edge.key, {
			width: size.width + 2 * PLATE_PADDING,
			height: size.height + 2 * PLATE_PADDING,
		});
	}
	const laid = input.layout({ nodes: nodeSizes, edgeLabels: edgeLabelSizes });
	state.sizes = nodeSizes;

	/* Where each node is drawn: between the layout it came from and this one. */
	const centred = new Map<GraphNodeId, Point>();
	for (const [id, point] of laid.positions) {
		centred.set(id, { x: point.x + center.x, y: point.y + center.y });
	}
	if (!state.layout || !samePositions(state.layout.positions, laid.positions)) {
		state.from = state.layout ? new Map(state.shown) : null;
	}
	state.layout = laid;
	const blend = Math.min(1, Math.max(0, props.layoutProgress ?? 1));
	const parentOf = new Map<GraphNodeId, GraphNodeId | undefined>(
		input.nodes.map((node) => [node.id, node.parent]),
	);
	const originOf = (id: GraphNodeId): Point | undefined => {
		const from = state.from;
		if (!from) return undefined;
		for (
			let at: GraphNodeId | undefined = id;
			at !== undefined;
			at = parentOf.get(at)
		) {
			const point = from.get(at);
			if (point) return point;
		}
		return undefined;
	};
	const at = new Map<GraphNodeId, Point>();
	for (const [id, to] of centred) {
		const start = originOf(id);
		at.set(id, start && blend < 1 ? lerpPoint(start, to, blend) : to);
	}
	const settled = blend >= 1;
	state.shown = at;

	/* Outlines. */
	const outlines = ctx.list("outlines", input.nodes, {
		key: (node) => `${node.id}|${shapeOf(node)}`,
		create: (node) =>
			shapeOf(node) === "circle"
				? circle.create({ radius: 0.25 })
				: rect.create({ width: 0.5, height: 0.5 }),
	});
	const nodeShapes = new Map<GraphNodeId, SceneNode>();
	input.nodes.forEach((node, i) => {
		const shape = outlines[i] as SceneNode<Record<string, unknown>>;
		const style = nodeStyleOf(node);
		const size = nodeSizes.get(node.id) as Size;
		const point = at.get(node.id) ?? center;
		const emphasised = lit.has(node.id);
		const common = {
			fill: style.fill ?? theme.palette.surface,
			stroke: emphasised
				? highlightColor
				: (style.stroke ?? theme.palette.muted),
			strokeWidth:
				(style.strokeWidth ?? DEFAULT_STROKE_WIDTH) *
				(emphasised ? HIGHLIGHT_WIDTH : 1),
			opacity: style.opacity,
			progress,
		};
		if (shapeOf(node) === "circle") {
			shape.update({ ...common, center: point, radius: size.width / 2 });
		} else {
			shape.update({
				...common,
				center: point,
				width: size.width,
				height: size.height,
				cornerRadius: Math.min(
					style.cornerRadius ?? DEFAULT_CORNER_RADIUS,
					size.height / 2,
				),
			});
		}
		nodeShapes.set(node.id, shape);
		const label = nodeLabelNodes.get(String(node.id));
		if (label) centreAt(label as unknown as BaseNode, point);
	});

	/* Edges. */
	const twin = new Set(
		input.edges
			.filter((edge) =>
				input.edges.some(
					(other) =>
						other !== edge &&
						other.source === edge.target &&
						other.target === edge.source,
				),
			)
			.map((edge) => edge.key),
	);
	interface DrawnEdge {
		edge: PartEdge;
		from: Point;
		to: Point;
		via: Point[];
		bend: number;
		style: GraphEdgeStyle;
		lit: boolean;
	}
	const drawn: DrawnEdge[] = [];
	for (const edge of input.edges) {
		const sourceAt = at.get(edge.source);
		const targetAt = at.get(edge.target);
		if (!sourceAt || !targetAt || edge.source === edge.target) continue;
		const sourceShape = shapeOf(
			input.nodes.find((node) => node.id === edge.source) as PartNode,
		);
		const targetShape = shapeOf(
			input.nodes.find((node) => node.id === edge.target) as PartNode,
		);
		const waypoints = settled ? (laid.waypoints.get(edge.key) ?? []) : [];
		const via = waypoints.map((point) => ({
			x: point.x + center.x,
			y: point.y + center.y,
		}));
		// Each end leaves along the line to the next point on the route.
		const next = via[0] ?? targetAt;
		const previous = via[via.length - 1] ?? sourceAt;
		const out = (
			shape: GraphNodeShape,
			size: Size,
			from: Point,
			toward: Point,
			gap: number,
		): Point => {
			const dx = toward.x - from.x;
			const dy = toward.y - from.y;
			const length = Math.hypot(dx, dy);
			if (length === 0) return from;
			const reach = reachOf(shape, size, dx / length, dy / length) + gap;
			return {
				x: from.x + (dx / length) * reach,
				y: from.y + (dy / length) * reach,
			};
		};
		const from = out(
			sourceShape,
			nodeSizes.get(edge.source) as Size,
			sourceAt,
			next,
			EDGE_GAP,
		);
		const to = out(
			targetShape,
			nodeSizes.get(edge.target) as Size,
			targetAt,
			previous,
			EDGE_GAP + (input.arrows ? 0 : 0),
		);
		drawn.push({
			edge,
			from,
			to,
			via,
			bend: via.length === 0 && twin.has(edge.key) ? TWO_WAY_BEND : 0,
			style: edgeStyleOf(edge),
			lit: edgeIsLit(edge),
		});
	}

	const kind = input.arrows ? "arrow" : "line";
	const edgeShapes = ctx.list("edges", drawn, {
		key: (item) => `${item.edge.key}|${kind}`,
		create: () =>
			(input.arrows ? arrow : line).create({
				from: { x: 0, y: 0 },
				to: { x: 1, y: 0 },
			}),
	});
	const edgeNodes = new Map<string, SceneNode>();
	drawn.forEach((item, i) => {
		const shape = edgeShapes[i] as SceneNode<Record<string, unknown>>;
		shape.update({
			from: item.from,
			to: item.to,
			stroke: item.lit
				? highlightColor
				: (item.style.stroke ?? theme.palette.muted),
			strokeWidth:
				(item.style.strokeWidth ?? DEFAULT_STROKE_WIDTH) *
				(item.lit ? HIGHLIGHT_WIDTH : 1),
			opacity: item.style.opacity,
			dash: item.style.dash,
			progress,
		});
		if (input.arrows) {
			shape.update({
				tipShape: "triangle",
				tipLength: DEFAULT_TIP_LENGTH,
				bend: item.bend,
				via: item.via.length > 0 ? item.via : undefined,
			});
		}
		edgeNodes.set(item.edge.key, shape);
	});

	/* Edge labels over a plate. */
	const plated = drawn.filter((item) => edgeLabelNodes.has(item.edge.key));
	const plates = ctx.list("plates", plated, {
		key: (item) => item.edge.key,
		create: () => rect.create({ width: 0.1, height: 0.1 }),
	});
	plated.forEach((item, i) => {
		const label = edgeLabelNodes.get(item.edge.key) as SceneNode;
		const size = edgeLabelSizes.get(item.edge.key) as Size;
		const laidAt = laid.edgeLabels.get(item.edge.key);
		const middle = lerpPoint(item.from, item.to, 0.5);
		const point =
			settled && laidAt
				? { x: laidAt.x + center.x, y: laidAt.y + center.y }
				: item.bend !== 0
					? bowedMiddle(item.from, item.to, item.bend)
					: middle;
		(plates[i] as SceneNode<Record<string, unknown>>).update({
			center: point,
			width: size.width,
			height: size.height,
			cornerRadius: 0.06,
			fill: props.edgeLabelBackground ?? theme.palette.background,
			strokeWidth: 0,
			opacity: item.style.opacity,
			progress,
		});
		centreAt(label as unknown as BaseNode, point);
	});

	/* Self-loops. */
	const looped = input.nodes.filter((node) => node.loop !== undefined);
	const loops = ctx.list("loops", looped, {
		key: (node) => `${node.id}|${shapeOf(node)}`,
		create: () => arrowLoop.create({ center: { x: 0, y: 0 } }),
	});
	looped.forEach((node, i) => {
		const spec = node.loop as GraphSelfLoop;
		const style = nodeStyleOf(node);
		const size = nodeSizes.get(node.id) as Size;
		const point = at.get(node.id) ?? center;
		const direction = spec.direction ?? input.loopDirection;
		const loopRadius = spec.loopRadius ?? DEFAULT_LOOP_RADIUS;
		const emphasised =
			lit.has(node.id) && litEdges.has(joint(node.id, node.id));
		const shape = loops[i] as SceneNode<Record<string, unknown>>;
		shape.update({
			center: point,
			...(shapeOf(node) === "circle"
				? { radius: size.width / 2, width: undefined, height: undefined }
				: { width: size.width, height: size.height }),
			direction,
			loopRadius,
			stroke: emphasised ? highlightColor : theme.palette.muted,
			strokeWidth: DEFAULT_STROKE_WIDTH,
			opacity: style.opacity,
			tipShape: "triangle",
			tipLength: DEFAULT_TIP_LENGTH,
			progress,
		});
		const label = loopLabelNodes.get(String(node.id));
		if (label) {
			const box = (label as unknown as BaseNode).ownBounds();
			const half = box
				? Math.max(box.maxX - box.minX, box.maxY - box.minY) / 2
				: 0;
			const reach = reachOf(
				shapeOf(node),
				size,
				Math.cos(direction),
				Math.sin(direction),
			);
			const distance = reach + 2 * loopRadius + half + 0.05;
			centreAt(label as unknown as BaseNode, {
				x: point.x + Math.cos(direction) * distance,
				y: point.y + Math.sin(direction) * distance,
			});
		}
	});

	/* Positions for whoever attaches to them. */
	for (const [id, point] of at) {
		let entry = state.positions.get(id);
		if (!entry) {
			entry = store<Point | null>(null, samePoint);
			state.positions.set(id, entry);
		}
		entry.set(point);
	}
	for (const [id, entry] of state.positions) {
		if (!at.has(id)) entry.set(null);
	}
	state.nodes = nodeShapes;
	state.edges = edgeNodes;
	state.labels = new Set([
		...nodeLabelNodes.values(),
		...edgeLabelNodes.values(),
		...loopLabelNodes.values(),
	]);

	const parts: SceneNode[] = [
		...edgeShapes,
		...plates,
		...edgeLabelNodes.values(),
		...outlines,
		...nodeLabelNodes.values(),
		...loops,
		...loopLabelNodes.values(),
		...ctx.children,
	];
	return parts;
}

/** The middle of the arc a bent arrow takes from `from` to `to`. */
function bowedMiddle(from: Point, to: Point, bend: number): Point {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const chord = Math.hypot(dx, dy);
	if (chord === 0) return from;
	// A circular arc of turn `bend`: its midpoint is the sagitta off the chord's, to the left.
	const sagitta = (chord / 2) * Math.tan(bend / 4);
	return {
		x: (from.x + to.x) / 2 - (dy / chord) * sagitta,
		y: (from.y + to.y) / 2 + (dx / chord) * sagitta,
	};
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
	 * and moves; `null` for an id that is not (or no longer) in the graph.
	 */
	nodePosition(id: GraphNodeId): Readable<Point | null>;
	/** A node's outline size, in scene units. Null for an unknown id. */
	nodeSize(id: GraphNodeId): Size | null;
	/** The outline shape of a node, for `bounds()` and `nextTo`. Undefined before the first commit. */
	nodeHandle(id: GraphNodeId): SceneNode | undefined;
	/** The shape of an edge by its key, or undefined if it is not drawn. */
	edgeHandle(key: string): SceneNode | undefined;
}

/** @internal */
export function graphHandle(node: SceneNode): GraphHandle {
	const state = () => partsState(node);
	return {
		nodeIds: () => [...state().nodes.keys()],
		nodePosition: (id) => positionStore(state(), id),
		nodeSize: (id) => state().sizes.get(id) ?? null,
		nodeHandle: (id) => state().nodes.get(id),
		edgeHandle: (key) => state().edges.get(key),
	};
}

/**
 * Whether `child` is a label of the view `node`: what a view watches for a
 * change of size.
 *
 * @internal
 */
export function isLabelOf(child: SceneNode, node: SceneNode): boolean {
	return partsState(node).labels.has(child);
}
