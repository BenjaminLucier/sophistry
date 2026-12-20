import { boundsOf } from "../bounds.js";
import type { Point } from "../path/types.js";
import type { GraphLayout, VertexId } from "./shared.js";
import { finish, groupsOf, orient, prepare } from "./shared.js";

/**
 * Evenly around one ring, first vertex at `startAngle` (the top by default).
 * Reads `startAngle` and `clockwise`.
 *
 * @param graph - Vertices and edges (edges do not affect placement).
 * @param options - Fit and layout settings.
 * @returns A map from vertex id to position, in `graph.vertices` order.
 *
 * @category Graph layouts
 */
export const circularLayout: GraphLayout = (graph, options = {}) => {
	const prepared = prepare(graph);
	const n = prepared.ids.length;
	if (n === 0) return new Map();
	if (n === 1) return finish(prepared.ids, [{ x: 0, y: 0 }], options);

	const start = options.startAngle ?? Math.PI / 2;
	const sign = options.clockwise ? -1 : 1;
	const raw = prepared.ids.map((_, i) => {
		const angle = start + (sign * (2 * Math.PI * i)) / n;
		return { x: Math.cos(angle), y: Math.sin(angle) };
	});
	return finish(prepared.ids, raw, options);
};

/* -------------------------------------------------------------------- grid */

/**
 * Row-major, reading order, rows running downward because y is up. Reads
 * `columns` and `rows`.
 *
 * @param graph - Vertices and edges (edges do not affect placement).
 * @param options - Fit and layout settings.
 * @returns A map from vertex id to position, in `graph.vertices` order.
 *
 * @category Graph layouts
 */
export const gridLayout: GraphLayout = (graph, options = {}) => {
	const prepared = prepare(graph);
	const n = prepared.ids.length;
	if (n === 0) return new Map();

	const columns = Math.max(
		1,
		Math.round(
			options.columns ??
				(options.rows
					? Math.ceil(n / Math.max(1, options.rows))
					: Math.ceil(Math.sqrt(n))),
		),
	);
	const raw = prepared.ids.map((_, i) => ({
		x: i % columns,
		y: -Math.floor(i / columns),
	}));
	return finish(prepared.ids, raw, options);
};

/* ------------------------------------------------------------------- shell */

/**
 * Concentric rings (Manim's `layout="shell"`): rings from `partitions`, or BFS
 * distance from `root`. Alternate rings are rotated half a step so small rings
 * don't collapse onto one diameter.
 *
 * @param graph - Vertices and edges.
 * @param options - Fit settings plus `partitions`, `root`, `startAngle`, `clockwise`.
 * @returns A map from vertex id to position, in `graph.vertices` order.
 *
 * @category Graph layouts
 */
export const shellLayout: GraphLayout = (graph, options = {}) => {
	const prepared = prepare(graph);
	const n = prepared.ids.length;
	if (n === 0) return new Map();

	const rings = groupsOf(options, prepared);
	const centred = rings.length > 0 && rings[0].length === 1;
	const start = options.startAngle ?? Math.PI / 2;
	const sign = options.clockwise ? -1 : 1;
	const raw = new Array<Point>(n).fill({ x: 0, y: 0 });

	rings.forEach((ring, index) => {
		const radius = centred ? index : index + 1;
		const stagger = index % 2 === 0 ? 0 : (sign * Math.PI) / ring.length;
		ring.forEach((at, i) => {
			if (radius === 0 || ring.length === 0) {
				raw[at] = { x: 0, y: 0 };
				return;
			}
			const angle = start + stagger + (sign * (2 * Math.PI * i)) / ring.length;
			raw[at] = { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
		});
	});

	return finish(prepared.ids, raw, options);
};

/* ----------------------------------------------------------------- partite */

/**
 * Columns of vertices (Manim's `layout="partite"`): groups from `partitions`, or
 * BFS levels from `root`, run along `direction` (default `"right"`), each centred
 * across it.
 *
 * @param graph - Vertices and edges.
 * @param options - Fit settings plus `partitions`, `root`, `direction`, `siblingGap`, `levelGap`.
 * @returns A map from vertex id to position, in `graph.vertices` order.
 *
 * @category Graph layouts
 */
export const partiteLayout: GraphLayout = (graph, options = {}) => {
	const prepared = prepare(graph);
	const n = prepared.ids.length;
	if (n === 0) return new Map();

	const groups = groupsOf(options, prepared);
	const direction = options.direction ?? "right";
	const siblingGap = options.siblingGap ?? 1;
	const levelGap = options.levelGap ?? 1;
	const raw = new Array<Point>(n).fill({ x: 0, y: 0 });

	groups.forEach((group, index) => {
		group.forEach((at, i) => {
			const across = (i - (group.length - 1) / 2) * siblingGap;
			raw[at] = orient(across, index * levelGap, direction);
		});
	});

	return finish(prepared.ids, raw, options);
};

/* ---------------------------------------------------------------- explicit */

/**
 * The caller's own coordinates (Manim's `layout={vertex: point}`). Not refitted
 * unless `scale` is given; vertices without a position are spread on a ring.
 *
 * @param graph - Vertices and edges.
 * @param options - Must carry `positions`: a `Map` or a plain object keyed by `String(id)`.
 * @returns A map from vertex id to position, in `graph.vertices` order.
 *
 * @category Graph layouts
 */
export const explicitLayout: GraphLayout = (graph, options = {}) => {
	const prepared = prepare(graph);
	const n = prepared.ids.length;
	if (n === 0) return new Map();

	const source = options.positions;
	const lookup = (id: VertexId): Point | undefined => {
		if (!source) return undefined;
		if (source instanceof Map) return source.get(id);
		return (source as Record<string, Point>)[String(id)];
	};

	const raw = new Array<Point>(n).fill({ x: 0, y: 0 });
	const missing: number[] = [];
	const placed: Point[] = [];

	prepared.ids.forEach((id, i) => {
		const at = lookup(id);
		if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.y)) {
			missing.push(i);
			return;
		}
		raw[i] = { x: at.x, y: at.y };
		placed.push(raw[i]);
	});

	if (missing.length > 0) {
		const known = n - missing.length;
		const { minX, minY, maxX, maxY } = boundsOf([placed]);
		const cx = known > 0 ? (minX + maxX) / 2 : 0;
		const cy = known > 0 ? (minY + maxY) / 2 : 0;
		const radius =
			known > 0
				? Math.max(maxX - minX, maxY - minY) / 2 + 1
				: missing.length / 4 + 1;
		missing.forEach((at, i) => {
			const angle = Math.PI / 2 + (2 * Math.PI * i) / missing.length;
			raw[at] = {
				x: cx + radius * Math.cos(angle),
				y: cy + radius * Math.sin(angle),
			};
		});
	}

	return finish(prepared.ids, raw, options, "none");
};
