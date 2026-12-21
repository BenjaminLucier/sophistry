/**
 * `networkGraph` and `diGraph`: Manim's `Graph` and `DiGraph` (the function
 * plotter is `functionGraph`).
 *
 * Every vertex and edge is its own node, so one part can be styled, animated
 * or measured; `vertexConfigs`/`edgeConfigs` restyle single parts and
 * {@link networkHandle} hands back each part's node. Positions are a cached
 * function of `layout`, drawn counts are capped (`MAX_VERTICES`), and parts
 * are kept by id and edge key when props change.
 */

import type {
	GraphEdge,
	GraphExtent,
	GraphLayoutOptions,
	GraphLayoutSpec,
	Point,
	TipShape,
	VertexId,
} from "../geometry/index.js";
import type { Readable } from "../reactive/index.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { SceneNode } from "../scene/types.js";
import type { PaintSpec } from "../spec/gradient.js";
import type { ColorSpec } from "../themes/roles.js";
import { buildGraph } from "./network-graph-build.js";

/**
 * One vertex's appearance. Merged over `vertexConfig`, so a scene names only
 * what differs.
 *
 * @category Coordinate systems & graphs
 */
export interface VertexConfig {
	/** Disc fill. Defaults to the theme accent. */
	color?: ColorSpec;
	/** Outline colour or gradient. Defaults to `color`. */
	stroke?: PaintSpec;
	/**
	 * Outline width. No outline by default.
	 * @default 0
	 */
	strokeWidth?: number;
	/**
	 * Scene-unit radius. A *floor* when the vertex is labelled, as `labeledDot`.
	 * @default 0.16
	 */
	radius?: number;
	/** Opacity, 0..1. */
	opacity?: number;
	/**
	 * Local scale about the vertex — what `indicate` drives.
	 * @default 1
	 */
	scale?: number;
	/** Paint order; falls back to the graph's `zIndex`. */
	zIndex?: number;
	/** Falls back to the graph's `visible`. */
	visible?: boolean;
	/** Overrides whatever `labels` derived for this vertex. */
	label?: string;
	/** Label colour. Defaults to the theme background, to read on the filled disc. */
	labelColor?: ColorSpec;
	/** Label font size, before `scale`. Defaults to the `labeledDot` size. */
	fontSize?: number;
}

/**
 * One edge's appearance. Merged over `edgeConfig`.
 *
 * @category Coordinate systems & graphs
 */
export interface EdgeConfig {
	/** Line colour or gradient. Defaults to the theme's muted colour. */
	stroke?: PaintSpec;
	/**
	 * Line width.
	 * @default 0.028
	 */
	strokeWidth?: number;
	/** Opacity, 0..1. */
	opacity?: number;
	/** Dash pattern in scene units. */
	dash?: number[];
	/** Offset into the dash pattern, in scene units. */
	dashOffset?: number;
	/** Paint order; falls back to the graph's `zIndex`. */
	zIndex?: number;
	/** Falls back to the graph's `visible`. */
	visible?: boolean;
	/** Arc-length reveal for this edge alone, on top of the graph's `progress`. */
	progress?: number;
	/** Drawn at the edge's midpoint, offset clear of the line. A weight, usually. */
	label?: string;
	/** Edge label colour. Defaults to the theme's muted colour. */
	labelColor?: ColorSpec;
	/**
	 * Edge label font size.
	 * @default 0.24
	 */
	labelFontSize?: number;
	/**
	 * Arrow tip shape. Directed graphs only. Defaults to the graph's `tipShape`, else `"triangle"`.
	 */
	tipShape?: TipShape;
	/**
	 * Arrow tip length. Directed graphs only.
	 * @default 0.22
	 */
	tipLength?: number;
	/**
	 * Extra clearance beyond the vertex radius at each end.
	 * @default 0.02
	 */
	gap?: number;
}

/**
 * An edge as the caller may write it: Manim's `[source, target]` tuple, or a `{ source, target }` object (which can also carry a weight).
 *
 * @category Coordinate systems & graphs
 */
export type EdgeSpec = GraphEdge | readonly [VertexId, VertexId];

/**
 * Per-vertex data, keyed by `String(vertexId)` in a plain object, or by the id itself in a `Map`.
 *
 * @category Coordinate systems & graphs
 */
export type VertexMap<T> =
	Readonly<Record<string, T>> | ReadonlyMap<VertexId, T>;
/**
 * Per-edge data, keyed by the {@link edgeKey} string in a plain object, or by that same string in a `Map`.
 *
 * @category Coordinate systems & graphs
 */
export type EdgeMap<T> = Readonly<Record<string, T>> | ReadonlyMap<string, T>;

/**
 * The addressable half of a graph node, made by {@link networkHandle}. Reads
 * the graph's current state on every call.
 *
 * @category Coordinate systems & graphs
 */
export interface NetworkGraphHandle {
	/** Every declared vertex, including any implied by an edge. */
	vertexIds(): VertexId[];
	/** `edgeKey(source, target)` for every edge, in declaration order. */
	edgeKeys(): string[];
	/** Layout position in scene units, for every vertex — drawn or capped out. */
	positions(): Map<VertexId, Point>;
	/** One vertex's layout position in scene units, or null if the id is unknown. */
	positionOf(id: VertexId): Point | null;
	/** The disc's radius in scene units — what the edges are trimmed to. */
	radiusOf(id: VertexId): number;
	/**
	 * One vertex's node (its disc, or what `renderVertex` returned):
	 * `bounds()` for a surrounding rectangle, `center()` for `nextTo`.
	 * Undefined before the graph's first commit, and for a vertex past the
	 * drawing cap.
	 */
	vertexHandle(id: VertexId): SceneNode | undefined;
	/** One edge's node, or undefined before it exists (or if it is not drawn). Undirected graphs match either direction. */
	edgeHandle(source: VertexId, target: VertexId): SceneNode | undefined;
}

/**
 * What `renderVertex` is handed.
 *
 * @category Coordinate systems & graphs
 */
export interface VertexRender {
	id: VertexId;
	/** Centre in scene units. */
	at: Point;
	/** Disc radius in scene units; edges are trimmed to this. */
	radius: number;
	/** The merged `vertexConfig` and per-vertex override. */
	config: VertexConfig;
	/** Label text, if the vertex has one. */
	label: string | undefined;
	/** Reveal amount for this vertex, 0..1: bind the node's `progress` to it. */
	progress: Readable<number>;
}

/**
 * What `renderEdge` is handed. `from`/`to` are already trimmed to the discs.
 *
 * @category Coordinate systems & graphs
 */
export interface EdgeRender {
	/** The {@link edgeKey} for this edge. */
	key: string;
	source: VertexId;
	target: VertexId;
	/** Start point in scene units, already trimmed to the source disc. */
	from: Point;
	/** End point in scene units, already trimmed to the target disc. */
	to: Point;
	/** The merged `edgeConfig` and per-edge override. */
	config: EdgeConfig;
	/** Whether the graph is directed (draw a tip). */
	directed: boolean;
	/** Reveal amount for this edge, 0..1: bind the node's `progress` to it. */
	progress: Readable<number>;
}

/**
 * Props for {@link networkGraph} and {@link diGraph}.
 *
 * @category Coordinate systems & graphs
 */
export interface NetworkGraphProps {
	/** Vertex ids (strings or numbers), in declaration order. An id used only in an edge is added implicitly. At most 400 are drawn. */
	vertices: readonly VertexId[];
	/** Edges as `[source, target]` tuples or `{ source, target }` objects. At most 1500 are drawn; extras are thinned evenly. */
	edges: readonly EdgeSpec[];
	/**
	 * A name from `graphLayouts`, or your own pure function.
	 * @default "spring"
	 */
	layout?: GraphLayoutSpec;
	/** Everything the layout takes. `layoutScale` and `center` are sugar over it. */
	layoutOptions?: GraphLayoutOptions;
	/** Scene-unit box the layout is fitted into. Defaults to a square of side 4. */
	layoutScale?: GraphExtent;
	/** Centre of that box. Defaults to the scene origin. */
	center?: Point;
	/** `true` labels every vertex with its own id; a map labels the named ones. */
	labels?: boolean | VertexMap<string>;
	/** Shared vertex appearance. */
	vertexConfig?: VertexConfig;
	/** Per-vertex overrides, merged over `vertexConfig`. */
	vertexConfigs?: VertexMap<VertexConfig>;
	/** Shared edge appearance. */
	edgeConfig?: EdgeConfig;
	/** Per-edge overrides. Keyed by `edgeKey(u, v)`; undirected tries both ways. */
	edgeConfigs?: EdgeMap<EdgeConfig>;
	/** Set by {@link diGraph}. Draws arrow tips and stops treating `(u,v)` as `(v,u)`. */
	directed?: boolean;
	/** Default tip shape for a directed graph. */
	tipShape?: TipShape;
	/**
	 * Draw a vertex however you like — Manim's `vertex_type`/`vertex_mobjects`.
	 * Called whenever the vertex's render data changes, with the node it
	 * returned last time (undefined the first time): update and return that
	 * node to keep it, or return a new one (the replaced node is disposed).
	 */
	renderVertex?: (
		vertex: VertexRender,
		previous: SceneNode | undefined,
	) => SceneNode;
	/** Draw an edge however you like. Receives trimmed endpoints; called as `renderVertex` is. */
	renderEdge?: (edge: EdgeRender, previous: SceneNode | undefined) => SceneNode;
	/**
	 * Reveal amount, 0..1: vertices and their edges in graph order — each vertex, then the edges
	 * that connect it to the next, and so on across the network.
	 * @default 1
	 */
	progress?: number;
	/** Default paint order for vertices and edges (a part's own `zIndex` wins). */
	zIndex?: number;
	/** Default visibility for vertices and edges (a part's own `visible` wins). */
	visible?: boolean;
	/** Placed after the graph, so annotations paint over it. */
	children?: readonly SceneNode[];
}

/**
 * A network of vertices and edges (Manim's `Graph`). `layout` is a pure
 * function of `vertices` and `edges` (`"spring"` by default, or `"tree"`,
 * `"circular"`, `"grid"`, `"shell"`, `"partite"`, `"explicit"`, or your own),
 * fitted into `layoutScale` (default 4) around `center`. Per-vertex and
 * per-edge configs restyle single parts; key edges with {@link edgeKey}.
 * Self-loops are not drawn.
 *
 * @example
 * ```ts
 * import { createScene, networkGraph } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.root.add(
 * 	networkGraph.create({
 * 		vertices: [1, 2, 3, 4],
 * 		edges: [[1, 2], [2, 3], [3, 4], [4, 1]],
 * 		layout: "circular",
 * 		labels: true,
 * 	}),
 * );
 * ```
 *
 * @see {@link diGraph}
 * @see {@link https://sophistry.dev/reference/coordinates-and-plots/}
 * @category Coordinates and plots
 */
export const networkGraph = defineComposite<NetworkGraphProps>({
	name: "NetworkGraph",
	props: {
		vertices: { default: [], invalidates: Invalidate.UPDATE },
		edges: { default: [], invalidates: Invalidate.UPDATE },
		layout: { default: "spring", invalidates: Invalidate.UPDATE },
		layoutOptions: { invalidates: Invalidate.UPDATE },
		layoutScale: { invalidates: Invalidate.UPDATE },
		center: { invalidates: Invalidate.UPDATE },
		labels: { invalidates: Invalidate.UPDATE },
		vertexConfig: { invalidates: Invalidate.UPDATE },
		vertexConfigs: { invalidates: Invalidate.UPDATE },
		edgeConfig: { invalidates: Invalidate.UPDATE },
		edgeConfigs: { invalidates: Invalidate.UPDATE },
		directed: { default: false, invalidates: Invalidate.UPDATE },
		tipShape: { invalidates: Invalidate.UPDATE },
		renderVertex: { invalidates: Invalidate.UPDATE },
		renderEdge: { invalidates: Invalidate.UPDATE },
		// The parts bind to derived progress readers: no update.
		progress: { default: 1, invalidates: Invalidate.NONE },
		zIndex: { invalidates: Invalidate.UPDATE },
		visible: { invalidates: Invalidate.UPDATE },
		children: { kind: "children", invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => buildGraph(ctx, false),
	update: (_changed, ctx) => buildGraph(ctx, false),
});

/**
 * A directed {@link networkGraph}: edges are arrows from `source` to `target`
 * and `(u, v)` is distinct from `(v, u)` — Manim's `DiGraph`.
 *
 * Takes the same props as `networkGraph`, with `directed` defaulting to true.
 * Pass `directed: false` to turn the arrows off again.
 *
 * @example
 * ```ts
 * import { createScene, diGraph } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.root.add(diGraph.create({ vertices: ["a", "b"], edges: [["a", "b"]], layout: "circular" }));
 * ```
 *
 * @category Coordinates and plots
 */
export const diGraph = defineComposite<NetworkGraphProps>({
	name: "DiGraph",
	props: {
		...networkGraph.descriptor,
		directed: { default: true, invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => buildGraph(ctx, true),
	update: (_changed, ctx) => buildGraph(ctx, true),
});

export { networkHandle } from "./network-graph-build.js";
