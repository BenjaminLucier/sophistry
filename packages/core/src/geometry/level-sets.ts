/**
 * Level sets of a scalar field sampled on a rectangular grid: iso-lines and
 * the regions they bound, by marching squares with linear interpolation.
 *
 * The grid is sampled once and every level reuses it. A cell whose four
 * corners straddle the level has two or four crossings; with four (a saddle)
 * the mean of the corners decides which diagonal pair is joined, and lines and
 * regions use the same rule, so a region's boundary is exactly its iso-line.
 * Cells with a non-finite corner are skipped.
 *
 * Regions are traced as closed loops with the region on their left, so the
 * outer boundary runs counter-clockwise and a hole clockwise: filling all
 * loops as one path (nonzero winding) leaves the holes empty. Where a region
 * meets the edge of the grid the loop follows the edge.
 */

import type { Point } from "./path/types.js";
import { stitchSegments } from "./stitch.js";

/**
 * A scalar field sampled on a rectangular lattice, row by row.
 *
 * @category Fields
 */
export interface ScalarGrid {
	/** Lattice columns' x coordinates, ascending or descending, at least two. */
	xs: readonly number[];
	/** Lattice rows' y coordinates, at least two. */
	ys: readonly number[];
	/** `values[j * xs.length + i]` is the field at `(xs[i], ys[j])`. */
	values: readonly number[];
}

/**
 * One connected piece of an iso-line.
 *
 * @category Fields
 */
export interface LevelLine {
	/** Vertices in order. A closed line does not repeat its first point. */
	points: Point[];
	/** Whether the line is a loop. An open line ends at the grid's edge or at a skipped cell. */
	closed: boolean;
}

/**
 * Which side of the level a region is on.
 *
 * @category Fields
 */
export type LevelSide = "above" | "below";

/**
 * Options shared by {@link levelLines} and {@link levelRegions}.
 *
 * @category Fields
 */
export interface LevelOptions {
	/**
	 * Replaces the linear interpolation along a lattice edge: given the edge's
	 * endpoint where the field is on the region's side and the one where it is
	 * not, returns the point between them where the boundary lies. For a field
	 * with no meaningful values between samples (a yes/no test), a bisection
	 * gives a boundary that does not wander with the grid.
	 */
	refine?: (inside: Point, outside: Point) => Point;
}

/**
 * Samples `f` on a lattice of `columns × rows` cells over a rectangle.
 *
 * @param f - The field.
 * @param x - The rectangle's x extent, `[from, to]`.
 * @param y - The rectangle's y extent, `[from, to]`.
 * @param columns - Cells across, at least 1.
 * @param rows - Cells up, at least 1.
 * @returns The `(columns + 1) × (rows + 1)` samples.
 *
 * @example
 * ```ts
 * import { levelLines, sampleScalarGrid } from "@sophistry/core/geometry";
 *
 * const grid = sampleScalarGrid((x, y) => x * x + y * y, [-2, 2], [-2, 2], 64, 64);
 * const [circle] = levelLines(grid, 1); // one closed piece of radius 1
 * ```
 *
 * @category Fields
 */
export function sampleScalarGrid(
	f: (x: number, y: number) => number,
	x: readonly [number, number],
	y: readonly [number, number],
	columns: number,
	rows: number,
): ScalarGrid {
	const nx = Math.max(1, Math.floor(columns));
	const ny = Math.max(1, Math.floor(rows));
	const xs = Array.from(
		{ length: nx + 1 },
		(_, i) => x[0] + ((x[1] - x[0]) * i) / nx,
	);
	const ys = Array.from(
		{ length: ny + 1 },
		(_, j) => y[0] + ((y[1] - y[0]) * j) / ny,
	);
	const values: number[] = [];
	for (const yj of ys) for (const xi of xs) values.push(f(xi, yj));
	return { xs, ys, values };
}

/**
 * The smallest and largest finite sample of a grid, or `null` when there is none.
 *
 * @category Fields
 */
export function gridExtent(grid: ScalarGrid): [number, number] | null {
	let low = Infinity;
	let high = -Infinity;
	for (const v of grid.values) {
		if (!Number.isFinite(v)) continue;
		if (v < low) low = v;
		if (v > high) high = v;
	}
	return low <= high ? [low, high] : null;
}

/**
 * Level values: the explicit list as given (finite ones, ascending), or
 * `count` evenly spaced values strictly between `low` and `high`.
 *
 * @category Fields
 */
export function levelValues(
	levels: readonly number[] | number,
	extent: readonly [number, number] | null,
): number[] {
	if (typeof levels !== "number") {
		return levels.filter(Number.isFinite).toSorted((a, b) => a - b);
	}
	if (!extent) return [];
	const count = Math.max(0, Math.floor(levels));
	return Array.from(
		{ length: count },
		(_, i) => extent[0] + ((extent[1] - extent[0]) * (i + 1)) / (count + 1),
	);
}

/** A cell's four corners, counter-clockwise from the lower left. */
const CORNERS: readonly (readonly [number, number])[] = [
	[0, 0],
	[1, 0],
	[1, 1],
	[0, 1],
];

/** A vertex of a cell's outline: its identity (shared with the neighbours) and place. */
interface Vertex {
	key: number;
	point: Point;
}

/** What a sweep over the lattice needs, resolved once. */
interface Lattice {
	grid: ScalarGrid;
	nx: number;
	ny: number;
	/** Number of lattice corners; edge keys start after it. */
	corners: number;
	level: number;
	sign: 1 | -1;
	refine?: (inside: Point, outside: Point) => Point;
}

function lattice(
	grid: ScalarGrid,
	level: number,
	side: LevelSide,
	options: LevelOptions,
): Lattice | null {
	const nx = grid.xs.length - 1;
	const ny = grid.ys.length - 1;
	if (nx < 1 || ny < 1 || grid.values.length !== (nx + 1) * (ny + 1)) {
		return null;
	}
	if (!Number.isFinite(level)) return null;
	return {
		grid,
		nx,
		ny,
		corners: (nx + 1) * (ny + 1),
		level,
		sign: side === "above" ? 1 : -1,
		refine: options.refine,
	};
}

/** Whether a field value is on the region's side. A value exactly at the level is. */
function isInside(l: Lattice, value: number): boolean {
	return l.sign * (value - l.level) >= 0;
}

/**
 * Where the boundary crosses the lattice edge from corner `a` to corner `b`,
 * of which exactly one is inside. An inside corner exactly at the level is the
 * crossing and shares its key, so every cell touching it meets there.
 */
function crossing(
	l: Lattice,
	a: [number, number],
	b: [number, number],
	edgeKey: number,
): Vertex {
	const { grid, nx } = l;
	const n1 = nx + 1;
	const ka = a[1] * n1 + a[0];
	const kb = b[1] * n1 + b[0];
	const va = grid.values[ka] as number;
	const vb = grid.values[kb] as number;
	const pa = { x: grid.xs[a[0]] as number, y: grid.ys[a[1]] as number };
	const pb = { x: grid.xs[b[0]] as number, y: grid.ys[b[1]] as number };
	const aInside = isInside(l, va);
	if (aInside && va === l.level) return { key: ka, point: pa };
	if (!aInside && vb === l.level) return { key: kb, point: pb };
	if (l.refine) {
		return {
			key: edgeKey,
			point: aInside ? l.refine(pa, pb) : l.refine(pb, pa),
		};
	}
	const t = (l.level - va) / (vb - va);
	return {
		key: edgeKey,
		point: { x: pa.x + (pb.x - pa.x) * t, y: pa.y + (pb.y - pa.y) * t },
	};
}

/** A cell's outline of the inside: corners and crossings in walking order, per piece. */
interface Cell {
	/** The inside corners, by corner index 0..3 (or `undefined` for outside). */
	corner: (Vertex | undefined)[];
	/** The crossing on the edge leaving corner `k` (towards `k + 1`), if any. */
	cross: (Vertex | undefined)[];
	/** Whether the saddle's centre is inside (meaningful with four crossings). */
	centreInside: boolean;
}

function cellAt(l: Lattice, i: number, j: number): Cell | null {
	const { grid, nx } = l;
	const n1 = nx + 1;
	const idx = CORNERS.map(([di, dj]) => (j + dj) * n1 + i + di);
	const values = idx.map((k) => grid.values[k] as number);
	if (!values.every(Number.isFinite)) return null;
	const inside = values.map((v) => isInside(l, v));
	const corner = idx.map((k, c) =>
		inside[c]
			? {
					key: k,
					point: {
						x: grid.xs[
							i + (CORNERS[c] as readonly [number, number])[0]
						] as number,
						y: grid.ys[
							j + (CORNERS[c] as readonly [number, number])[1]
						] as number,
					},
				}
			: undefined,
	);
	// Edge keys: 2 * (lower-left corner) for an edge going right, + 1 going up.
	const edgeKeys = [
		l.corners + 2 * (j * n1 + i),
		l.corners + 2 * (j * n1 + i + 1) + 1,
		l.corners + 2 * ((j + 1) * n1 + i),
		l.corners + 2 * (j * n1 + i) + 1,
	];
	const at = (c: number): [number, number] => [
		i + (CORNERS[c] as readonly [number, number])[0],
		j + (CORNERS[c] as readonly [number, number])[1],
	];
	const cross = [0, 1, 2, 3].map((c) => {
		const next = (c + 1) % 4;
		if (inside[c] === inside[next]) return undefined;
		return crossing(l, at(c), at(next), edgeKeys[c] as number);
	});
	const mean = (values[0]! + values[1]! + values[2]! + values[3]!) / 4;
	return { corner, cross, centreInside: isInside(l, mean) };
}

/** Every cell of the lattice that has a boundary through it or lies inside. */
function* cells(l: Lattice): Generator<Cell> {
	for (let j = 0; j < l.ny; j++) {
		for (let i = 0; i < l.nx; i++) {
			const cell = cellAt(l, i, j);
			if (cell) yield cell;
		}
	}
}

/** The boundary segments of one cell: one with two crossings, two at a saddle. */
function cellSegments(cell: Cell): [Vertex, Vertex][] {
	const hits = cell.cross.filter((c): c is Vertex => c !== undefined);
	if (hits.length === 2) return [[hits[0] as Vertex, hits[1] as Vertex]];
	if (hits.length < 4) return [];
	const [c0, c1, c2, c3] = cell.cross as Vertex[];
	// Crossing `c` lies on the edge leaving corner `c`, so it touches corners
	// `c` and `c + 1`: the pair (c3, c0) surrounds corner 0, (c0, c1) corner 1.
	return cell.centreInside
		? [
				// The centre is joined to the inside corners: cut off the outside ones.
				...(cell.corner[0] ? [] : [[c3, c0] as [Vertex, Vertex]]),
				...(cell.corner[1] ? [] : [[c0, c1] as [Vertex, Vertex]]),
				...(cell.corner[2] ? [] : [[c1, c2] as [Vertex, Vertex]]),
				...(cell.corner[3] ? [] : [[c2, c3] as [Vertex, Vertex]]),
			]
		: [
				...(cell.corner[0] ? [[c3, c0] as [Vertex, Vertex]] : []),
				...(cell.corner[1] ? [[c0, c1] as [Vertex, Vertex]] : []),
				...(cell.corner[2] ? [[c1, c2] as [Vertex, Vertex]] : []),
				...(cell.corner[3] ? [[c2, c3] as [Vertex, Vertex]] : []),
			];
}

/**
 * The part of a cell on the inside, as counter-clockwise polygons: one, or two
 * corner triangles at a saddle whose centre is outside.
 */
function cellPolygons(cell: Cell): Vertex[][] {
	const crossings = cell.cross.filter((c) => c !== undefined).length;
	if (crossings === 4 && !cell.centreInside) {
		const triangles: Vertex[][] = [];
		for (let c = 0; c < 4; c++) {
			const corner = cell.corner[c];
			if (!corner) continue;
			triangles.push([
				cell.cross[(c + 3) % 4] as Vertex,
				corner,
				cell.cross[c] as Vertex,
			]);
		}
		return triangles;
	}
	const walk: Vertex[] = [];
	for (let c = 0; c < 4; c++) {
		const corner = cell.corner[c];
		if (corner) walk.push(corner);
		const cross = cell.cross[c];
		if (cross) walk.push(cross);
	}
	return walk.length >= 3 ? [walk] : [];
}

/**
 * Iso-lines of a gridded field: the curve where the field equals `level`, as
 * connected polylines.
 *
 * @param grid - The sampled field.
 * @param level - The value to trace.
 * @param options - See {@link LevelOptions}.
 * @returns The pieces, loops marked `closed`; `[]` when the level is not crossed.
 *
 * @example
 * ```ts
 * import { levelLines, sampleScalarGrid } from "@sophistry/core/geometry";
 *
 * // x² − y² = 0 is two lines crossing at the origin: a saddle.
 * const grid = sampleScalarGrid((x, y) => x * x - y * y, [-1, 1], [-1, 1], 40, 40);
 * const pieces = levelLines(grid, 0);
 * ```
 *
 * @category Fields
 */
export function levelLines(
	grid: ScalarGrid,
	level: number,
	options: LevelOptions = {},
): LevelLine[] {
	const l = lattice(grid, level, "above", options);
	if (!l) return [];
	const points = new Map<number, Point>();
	const pairs: [number, number][] = [];
	for (const cell of cells(l)) {
		for (const [a, b] of cellSegments(cell)) {
			if (a.key === b.key) continue;
			points.set(a.key, a.point);
			points.set(b.key, b.point);
			pairs.push([a.key, b.key]);
		}
	}
	return stitchSegments(pairs).map(({ keys, closed }) => ({
		points: keys.map((key) => points.get(key) as Point),
		closed,
	}));
}

/**
 * The region of a gridded field on one side of `level`, as closed loops with
 * the region on their left (outer boundaries counter-clockwise, holes
 * clockwise). Fill them together as one path. The boundary follows the iso-line
 * and, where the region reaches the edge of the grid, the edge.
 *
 * @param grid - The sampled field.
 * @param level - The boundary value; the boundary itself is part of the region.
 * @param side - `"below"` for `field ≤ level`, `"above"` for `field ≥ level`.
 * @param options - See {@link LevelOptions}.
 * @returns The loops, none repeating its first point; `[]` for an empty region.
 *
 * @example
 * ```ts
 * import { levelRegions, sampleScalarGrid } from "@sophistry/core/geometry";
 *
 * // The unit disc, sampled in a square that contains it.
 * const grid = sampleScalarGrid((x, y) => x * x + y * y, [-2, 2], [-2, 2], 80, 80);
 * const [disc] = levelRegions(grid, 1, "below");
 * ```
 *
 * @category Fields
 */
export function levelRegions(
	grid: ScalarGrid,
	level: number,
	side: LevelSide,
	options: LevelOptions = {},
): Point[][] {
	const l = lattice(grid, level, side, options);
	if (!l) return [];
	const points = new Map<number, Point>();
	// Directed edges of every cell's polygon; an edge shared by two cells is
	// walked once each way and cancels, leaving only the boundary.
	const span = l.corners + 2 * l.corners + 1;
	const edges = new Map<number, [number, number]>();
	for (const cell of cells(l)) {
		for (const polygon of cellPolygons(cell)) {
			// A sliver that touches the cell only along the level has no area.
			if (new Set(polygon.map((v) => v.key)).size < 3) continue;
			for (const vertex of polygon) points.set(vertex.key, vertex.point);
			polygon.forEach((from, k) => {
				const to = polygon[(k + 1) % polygon.length] as Vertex;
				if (from.key === to.key) return;
				const reverse = to.key * span + from.key;
				if (edges.delete(reverse)) return;
				edges.set(from.key * span + to.key, [from.key, to.key]);
			});
		}
	}
	return trace(edges.values(), points);
}

/** Joins directed edges into closed loops. */
function trace(
	edges: Iterable<[number, number]>,
	points: ReadonlyMap<number, Point>,
): Point[][] {
	const leaving = new Map<number, number[]>();
	for (const [from, to] of edges) {
		const list = leaving.get(from);
		if (list) list.push(to);
		else leaving.set(from, [to]);
	}
	const loops: Point[][] = [];
	for (const [start, targets] of leaving) {
		while (targets.length > 0) {
			const loop: Point[] = [points.get(start) as Point];
			let at = targets.pop() as number;
			while (at !== start) {
				loop.push(points.get(at) as Point);
				const next = leaving.get(at)?.pop();
				if (next === undefined) break;
				at = next;
			}
			if (at === start && loop.length >= 3) loops.push(loop);
		}
	}
	return loops;
}

/**
 * Signed area of a closed polygon (positive counter-clockwise), by the shoelace formula.
 *
 * @category Fields
 */
export function signedArea(loop: readonly Point[]): number {
	let sum = 0;
	for (let k = 0; k < loop.length; k++) {
		const a = loop[k] as Point;
		const b = loop[(k + 1) % loop.length] as Point;
		sum += a.x * b.y - b.x * a.y;
	}
	return sum / 2;
}
