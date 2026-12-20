import { boundsOf } from "../bounds.js";
import type { Point } from "../path/types.js";

/**
 * Whatever the caller identifies a vertex by. Compared with `===`.
 *
 * @category Graph layouts
 */
export type VertexId = string | number;

/**
 * One edge of a graph, between two vertex ids.
 *
 * @category Graph layouts
 */
export interface GraphEdge {
	/** Id of the vertex the edge starts at. */
	source: VertexId;
	/** Id of the vertex the edge ends at. */
	target: VertexId;
	/** Scales a spring's pull. Every other layout ignores it. */
	weight?: number;
}

/**
 * The plain data a layout reads: vertex ids and the edges between them.
 *
 * @category Graph layouts
 */
export interface GraphData {
	/** Every vertex id, in the order the result map will iterate. */
	vertices: readonly VertexId[];
	/** Edges between the ids in `vertices`. */
	edges: readonly GraphEdge[];
	/**
	 * Read the edge list as directed. Only root-picking uses it — `tree` and
	 * `partite` prefer a vertex with no incoming edge when they have to guess a
	 * root, which is almost always the one the author meant.
	 */
	directed?: boolean;
}

/**
 * A square of this side, or an explicit box. In scene units.
 *
 * @category Graph layouts
 */
export type GraphExtent = number | { width: number; height: number };

/**
 * Which way the layered layouts (`tree`, `partite`) grow.
 *
 * @category Graph layouts
 */
export type GraphDirection = "down" | "up" | "right" | "left";

/**
 * One options bag for every layout (Manim's `layout_config`), so swapping layouts
 * is a one-word change; each layout ignores the fields it doesn't use.
 *
 * @category Graph layouts
 */
export interface GraphLayoutOptions {
	/** Box the result is fitted into. Defaults to a square of side 4. */
	scale?: GraphExtent;
	/** Centre of that box. Defaults to the origin. */
	center?: Point;
	/**
	 * `"contain"` (the default) scales both axes by the same factor, so the
	 * layout keeps its proportions and merely fills as much of `scale` as it can.
	 * `"stretch"` fills the box exactly, at the cost of distorting it.
	 * `"none"` leaves layout space alone entirely — no scale and no translation
	 * unless `center` is named, so `explicit` positions come back exactly as
	 * they went in.
	 */
	fit?: "contain" | "stretch" | "none";
	/** Growth direction for `tree` (default `"down"`) and `partite` (`"right"`). */
	direction?: GraphDirection;
	/** Root(s) for `tree`, and the BFS source for `shell`/`partite` layers. */
	root?: VertexId | readonly VertexId[];
	/**
	 * Explicit groups: columns for `partite`, rings for `shell` (innermost
	 * first). Vertices left out land in one extra final group. Absent, both
	 * derive their groups from BFS distance to `root`.
	 */
	partitions?: readonly (readonly VertexId[])[];
	/** Positions for the `explicit` layout. */
	positions?: ReadonlyMap<VertexId, Point> | Readonly<Record<string, Point>>;
	/** `grid`: defaults to `ceil(sqrt(n))` columns, or whatever `rows` implies. */
	columns?: number;
	/** `grid`: number of rows; only consulted when `columns` is absent. */
	rows?: number;
	/**
	 * `circular`/`shell`: angle in radians where the first vertex sits. The top by default.
	 * @default Math.PI / 2
	 */
	startAngle?: number;
	/** `circular`/`shell`: go clockwise instead of the mathematical direction. */
	clockwise?: boolean;
	/** `spring`: relaxation steps. Defaults to 300, reduced on large graphs. */
	iterations?: number;
	/** `spring`: perturbs the deterministic start, for when a layout tangles. */
	seed?: number;
	/**
	 * `tree`/`partite`: gap between neighbours within a level.
	 * @default 1
	 */
	siblingGap?: number;
	/**
	 * `tree`/`partite`: gap between levels.
	 * @default 1
	 */
	levelGap?: number;
}

/**
 * A layout: `(graph, options) => Map<id, point>`, in `graph.vertices` order.
 * Any function with this signature can be passed as `layout`.
 *
 * @category Graph layouts
 */
export type GraphLayout = (
	graph: GraphData,
	options: GraphLayoutOptions,
) => Map<VertexId, Point>;

const DEFAULT_SCALE = 4;

/* ------------------------------------------------------------------ shared */

export interface Prepared {
	ids: VertexId[];
	index: Map<VertexId, number>;
	/** Undirected, deduplicated, self-loops removed — placement's view. */
	links: { u: number; v: number; weight: number }[];
	neighbors: number[][];
	/** Only meaningful when `graph.directed`; all zero otherwise. */
	indegree: number[];
}

/**
 * The graph as indices, which is the only form the algorithms want.
 *
 * Vertices named only by an edge are appended rather than ignored: Manim
 * requires every vertex to be declared and silently misplaces the ones that
 * aren't, and a vertex with no position is the direct route to a `NaN` on
 * screen.
 */
export function prepare(graph: GraphData): Prepared {
	const ids: VertexId[] = [];
	const index = new Map<VertexId, number>();
	const add = (id: VertexId) => {
		if (index.has(id)) return;
		index.set(id, ids.length);
		ids.push(id);
	};
	for (const id of graph.vertices) add(id);
	for (const edge of graph.edges) {
		add(edge.source);
		add(edge.target);
	}

	const neighbors: number[][] = ids.map(() => []);
	const indegree = new Array<number>(ids.length).fill(0);
	const links: Prepared["links"] = [];
	const seen = new Set<string>();
	for (const edge of graph.edges) {
		const u = index.get(edge.source);
		const v = index.get(edge.target);
		if (u === undefined || v === undefined) continue;
		if (graph.directed) indegree[v] += 1;
		if (u === v) continue;
		const key = u < v ? `${u}:${v}` : `${v}:${u}`;
		if (seen.has(key)) continue;
		seen.add(key);
		neighbors[u].push(v);
		neighbors[v].push(u);
		links.push({ u, v, weight: edge.weight ?? 1 });
	}

	return { ids, index, links, neighbors, indegree };
}

function extentOf(scale: GraphExtent | undefined): {
	width: number;
	height: number;
} {
	if (scale === undefined)
		return { width: DEFAULT_SCALE, height: DEFAULT_SCALE };
	if (typeof scale === "number") return { width: scale, height: scale };
	return { width: scale.width, height: scale.height };
}

/**
 * Layout space → scene units: scale to `scale`, centre on `center`.
 *
 * A degenerate axis (every vertex on one row, or a single vertex) contributes
 * no scale factor rather than an infinite one, which is the whole of the
 * single-vertex and empty-graph story.
 */
export function finish(
	ids: VertexId[],
	raw: Point[],
	options: GraphLayoutOptions,
	fallbackFit: GraphLayoutOptions["fit"] = "contain",
): Map<VertexId, Point> {
	const out = new Map<VertexId, Point>();
	if (ids.length === 0) return out;

	const fit =
		options.fit ?? (options.scale === undefined ? fallbackFit : "contain");
	// `"none"` with no `center` is the identity, so a caller who wrote out
	// coordinates gets those coordinates back rather than a recentred copy.
	if (fit === "none" && options.center === undefined) {
		for (let i = 0; i < ids.length; i++) {
			const point = raw[i] ?? { x: 0, y: 0 };
			out.set(ids[i], {
				x: Number.isFinite(point.x) ? point.x : 0,
				y: Number.isFinite(point.y) ? point.y : 0,
			});
		}
		return out;
	}
	const center = options.center ?? { x: 0, y: 0 };

	// A layout that produced a non-finite coordinate is a bug, but shipping it
	// to the renderer turns one bad vertex into an unbounded scene.
	const { minX, minY, maxX, maxY } = boundsOf([
		raw.map((point) => ({
			x: Number.isFinite(point.x) ? point.x : 0,
			y: Number.isFinite(point.y) ? point.y : 0,
		})),
	]);

	const spanX = maxX - minX;
	const spanY = maxY - minY;
	const box = extentOf(options.scale);
	let scaleX = 1;
	let scaleY = 1;
	if (fit === "stretch") {
		scaleX = spanX > 0 ? box.width / spanX : 1;
		scaleY = spanY > 0 ? box.height / spanY : 1;
	} else if (fit === "contain") {
		const candidates: number[] = [];
		if (spanX > 0) candidates.push(box.width / spanX);
		if (spanY > 0) candidates.push(box.height / spanY);
		scaleX = scaleY = candidates.length > 0 ? Math.min(...candidates) : 1;
	}

	const midX = (minX + maxX) / 2;
	const midY = (minY + maxY) / 2;
	for (let i = 0; i < ids.length; i++) {
		const point = raw[i] ?? { x: 0, y: 0 };
		const x = Number.isFinite(point.x) ? point.x : 0;
		const y = Number.isFinite(point.y) ? point.y : 0;
		out.set(ids[i], {
			x: center.x + (x - midX) * scaleX,
			y: center.y + (y - midY) * scaleY,
		});
	}
	return out;
}

/** The caller's roots as indices, in the order given; empty when unusable. */
function requestedRoots(
	options: GraphLayoutOptions,
	prepared: Prepared,
): number[] {
	const asked = options.root;
	if (asked === undefined) return [];
	const list = Array.isArray(asked)
		? (asked as readonly VertexId[])
		: [asked as VertexId];
	const out: number[] = [];
	for (const id of list) {
		const at = prepared.index.get(id);
		if (at !== undefined && !out.includes(at)) out.push(at);
	}
	return out;
}

/**
 * One root per connected component: the caller's, then — for components they
 * didn't name — a source vertex if the edges are directed and one exists, and
 * otherwise the component's first vertex in declaration order.
 *
 * Picking the first vertex is a guess, but it is a *legible* one: an author
 * writing out a tree lists the root first. The alternative (a min-eccentricity
 * centre) gives balanced pictures of graphs and surprising pictures of trees.
 */
export function pickRoots(
	options: GraphLayoutOptions,
	prepared: Prepared,
): number[] {
	const n = prepared.ids.length;
	const roots = requestedRoots(options, prepared);
	const claimed = new Array<boolean>(n).fill(false);

	const claim = (from: number) => {
		if (claimed[from]) return;
		const queue = [from];
		claimed[from] = true;
		for (let head = 0; head < queue.length; head++) {
			for (const next of prepared.neighbors[queue[head]]) {
				if (claimed[next]) continue;
				claimed[next] = true;
				queue.push(next);
			}
		}
	};
	for (const root of roots) claim(root);

	for (let i = 0; i < n; i++) {
		if (claimed[i]) continue;
		// Walk the component looking for a source before settling for `i`.
		let best = i;
		const queue = [i];
		const seen = new Array<boolean>(n).fill(false);
		seen[i] = true;
		for (let head = 0; head < queue.length; head++) {
			const at = queue[head];
			if (prepared.indegree[at] === 0 && prepared.indegree[best] > 0) best = at;
			for (const next of prepared.neighbors[at]) {
				if (seen[next]) continue;
				seen[next] = true;
				queue.push(next);
			}
		}
		roots.push(best);
		claim(best);
	}
	return roots;
}

/**
 * BFS distance from every root at once, `-1` for anything unreachable.
 * Multi-source rather than per-root so a forest layers consistently.
 */
function bfsLevels(prepared: Prepared, roots: number[]): number[] {
	const level = new Array<number>(prepared.ids.length).fill(-1);
	const queue: number[] = [];
	for (const root of roots) {
		if (level[root] >= 0) continue;
		level[root] = 0;
		queue.push(root);
	}
	for (let head = 0; head < queue.length; head++) {
		const at = queue[head];
		for (const next of prepared.neighbors[at]) {
			if (level[next] >= 0) continue;
			level[next] = level[at] + 1;
			queue.push(next);
		}
	}
	return level;
}

/**
 * Turns `partitions` (or BFS levels, when none were given) into index groups.
 * Anything unassigned joins one extra trailing group rather than vanishing.
 */
export function groupsOf(
	options: GraphLayoutOptions,
	prepared: Prepared,
): number[][] {
	const n = prepared.ids.length;
	const placed = new Array<boolean>(n).fill(false);
	const groups: number[][] = [];

	if (options.partitions) {
		for (const partition of options.partitions) {
			const group: number[] = [];
			for (const id of partition) {
				const at = prepared.index.get(id);
				if (at === undefined || placed[at]) continue;
				placed[at] = true;
				group.push(at);
			}
			groups.push(group);
		}
	} else {
		const level = bfsLevels(prepared, pickRoots(options, prepared));
		const depth = Math.max(0, ...level) + 1;
		for (let d = 0; d < depth; d++) groups.push([]);
		for (let i = 0; i < n; i++) {
			if (level[i] < 0) continue;
			placed[i] = true;
			groups[level[i]].push(i);
		}
	}

	const leftovers: number[] = [];
	for (let i = 0; i < n; i++) if (!placed[i]) leftovers.push(i);
	if (leftovers.length > 0) groups.push(leftovers);
	return groups.filter((group) => group.length > 0);
}

/** Layout-space `(across, depth)` mapped onto scene axes. y is up. */
export function orient(
	across: number,
	depth: number,
	direction: GraphDirection,
): Point {
	switch (direction) {
		case "up":
			return { x: across, y: depth };
		case "right":
			return { x: depth, y: -across };
		case "left":
			return { x: -depth, y: -across };
		default:
			return { x: across, y: -depth };
	}
}

/**
 * A stable, collision-free key for one edge in the per-edge config maps:
 * `"<source> <target>"`, with spaces and backslashes inside ids escaped.
 *
 * @param source - Edge start id.
 * @param target - Edge end id.
 * @returns The key.
 *
 * @category Graph layouts
 */
export function edgeKey(source: VertexId, target: VertexId): string {
	const esc = (id: VertexId) => String(id).replace(/[\\ ]/g, "\\$&");
	return `${esc(source)} ${esc(target)}`;
}

/**
 * A walk `[a, b, c]` as edge pairs `[a, b], [b, c]`, for highlighting a traversal.
 *
 * @param path - Vertex ids in walk order.
 * @returns Consecutive `[from, to]` pairs; empty for fewer than two vertices.
 *
 * @category Graph layouts
 */
export function pathEdges(path: readonly VertexId[]): [VertexId, VertexId][] {
	const out: [VertexId, VertexId][] = [];
	for (let i = 1; i < path.length; i++) out.push([path[i - 1], path[i]]);
	return out;
}
