/**
 * 2D Delaunay triangulation (Bowyer-Watson), shared by `TriSurface3D` and the
 * tri-contours. Only `(x, y)` is triangulated. Degenerate input (fewer than three
 * points, or all collinear) returns `[]`.
 */

interface Vertex {
	x: number;
	y: number;
}

interface Triangle {
	a: number;
	b: number;
	c: number;
}

/** Points closer than this fraction of the spread are one point, or one line. */
const EPSILON = 1e-9;

/**
 * How far inside a circumcircle a point must be, relative to the size of the
 * determinant's terms, so the four corners of a grid cell count as cocircular
 * and every cell splits along the same diagonal.
 */
const COCIRCULAR = 1e-12;

/** Triangles flatter than this (twice the area, of a unit spread) are collinear points told apart by rounding. */
const FLAT = 1e-12;

/** Distance of the enclosing triangle's corners, in spreads of the point set. */
const FAR = 2 ** 30;

/** Vertices sit on multiples of this, so {@link orientation} can be exact in integers. */
const GRID = 2 ** 52;

/** Twice the signed area of `a,b,c` — positive when counter-clockwise. */
function cross(
	ax: number,
	ay: number,
	bx: number,
	by: number,
	cx: number,
	cy: number,
): number {
	return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

/**
 * The exact sign of {@link cross}: floating point where its error bound allows,
 * integers otherwise. The triangulation stays free of overlaps only while every
 * orientation is right.
 */
function orientation(a: Vertex, b: Vertex, c: Vertex): number {
	const left = (b.x - a.x) * (c.y - a.y);
	const right = (b.y - a.y) * (c.x - a.x);
	const det = left - right;
	if (Math.abs(det) > 4 * Number.EPSILON * (Math.abs(left) + Math.abs(right)))
		return Math.sign(det);
	if (left === 0 && right === 0) return 0;
	const int = (value: number) => BigInt(value * GRID);
	const ax = int(a.x);
	const ay = int(a.y);
	const exact =
		(int(b.x) - ax) * (int(c.y) - ay) - (int(b.y) - ay) * (int(c.x) - ax);
	return exact > 0n ? 1 : exact < 0n ? -1 : 0;
}

/**
 * True when `p` is clearly inside the circumcircle of `a, b, c` — `a, b, c`
 * must already be counter-clockwise for the sign of this determinant to mean
 * "inside" (see Guibas/Stolfi's in-circle predicate).
 */
function inCircumcircle(p: Vertex, a: Vertex, b: Vertex, c: Vertex): boolean {
	const ax = a.x - p.x;
	const ay = a.y - p.y;
	const bx = b.x - p.x;
	const by = b.y - p.y;
	const cx = c.x - p.x;
	const cy = c.y - p.y;
	const aSq = ax * ax + ay * ay;
	const bSq = bx * bx + by * by;
	const cSq = cx * cx + cy * cy;
	const det =
		ax * (by * cSq - bSq * cy) -
		ay * (bx * cSq - bSq * cx) +
		aSq * (bx * cy - by * cx);
	const size =
		aSq * (Math.abs(bx * cy) + Math.abs(by * cx)) +
		bSq * (Math.abs(ax * cy) + Math.abs(ay * cx)) +
		cSq * (Math.abs(ax * by) + Math.abs(ay * bx));
	return det > COCIRCULAR * size;
}

function triVertices(
	vertices: Vertex[],
	t: Triangle,
): [Vertex, Vertex, Vertex] {
	return [vertices[t.a], vertices[t.b], vertices[t.c]];
}

function edgesOf(t: Triangle): [number, number][] {
	return [
		[t.a, t.b],
		[t.b, t.c],
		[t.c, t.a],
	];
}

function edgeKey(u: number, v: number): string {
	return u < v ? `${u}:${v}` : `${v}:${u}`;
}

/** Every point within `EPSILON` (scaled to the point spread) of the line through the first two non-coincident points — i.e. no triangle in this set can have positive area. */
function allCollinear(vertices: Vertex[]): boolean {
	const p0 = vertices[0];
	let p1: Vertex | null = null;
	for (const v of vertices) {
		if (Math.hypot(v.x - p0.x, v.y - p0.y) > EPSILON) {
			p1 = v;
			break;
		}
	}
	if (!p1) return true; // every point coincides with the first
	const scale = Math.hypot(p1.x - p0.x, p1.y - p0.y);
	for (const v of vertices) {
		const area = Math.abs(cross(p0.x, p0.y, p1.x, p1.y, v.x, v.y));
		if (area > EPSILON * scale) return false;
	}
	return true;
}

/** Boundary edges of the polygonal hole left by removing `badTriangles`: an edge shared by two bad triangles is interior to the hole and dropped; an edge that appears once is on its boundary. Direction is preserved from the (CCW) triangle it came from, which is what keeps the new fan triangles CCW too. */
function holeBoundary(badTriangles: Triangle[]): [number, number][] {
	const counts = new Map<string, number>();
	const edges: [number, number][] = [];
	for (const t of badTriangles) {
		for (const [u, v] of edgesOf(t)) {
			counts.set(edgeKey(u, v), (counts.get(edgeKey(u, v)) ?? 0) + 1);
			edges.push([u, v]);
		}
	}
	return edges.filter(([u, v]) => counts.get(edgeKey(u, v)) === 1);
}

/** The triangles of a mesh by directed edge; the triangle across `u → v` is at `v → u`. */
class Mesh {
	private readonly byEdge = new Map<number, Triangle>();
	private readonly vertices: Vertex[];

	constructor(vertices: Vertex[]) {
		this.vertices = vertices;
	}

	add(t: Triangle): void {
		for (const [u, v] of edgesOf(t)) this.byEdge.set(this.key(u, v), t);
	}

	remove(t: Triangle): void {
		for (const [u, v] of edgesOf(t)) this.byEdge.delete(this.key(u, v));
	}

	/**
	 * The triangle holding `p`, its edges included: walks from `from` across
	 * whichever edge has `p` on its far side.
	 */
	locate(p: Vertex, from: Triangle): Triangle {
		let t = from;
		// Ties between cocircular points could send the walk round in a circle.
		for (let left = this.byEdge.size; left > 0; left--) {
			const next = this.toward(p, t);
			if (!next) return t;
			t = next;
		}
		for (const each of this.byEdge.values()) {
			if (!this.toward(p, each)) return each;
		}
		return t;
	}

	/** The neighbour of `t` across an edge with `p` beyond it, or undefined when `t` holds `p`. */
	private toward(p: Vertex, t: Triangle): Triangle | undefined {
		for (const [u, v] of edgesOf(t)) {
			if (orientation(this.vertices[u], this.vertices[v], p) < 0)
				return this.byEdge.get(this.key(v, u));
		}
		return undefined;
	}

	/**
	 * The triangles vertex `p` replaces, grown out from `start`, which holds it.
	 * A neighbour joins only when `p` sees both of its far edges, so the hole can
	 * always be filled with a fan around `p`, whatever the in-circle test rounds to.
	 */
	cavity(p: Vertex, start: Triangle): Set<Triangle> {
		const found = new Set([start]);
		for (const t of found) {
			for (const [u, v] of edgesOf(t)) {
				const next = this.byEdge.get(this.key(v, u));
				if (!next || found.has(next)) continue;
				const [a, b, c] = triVertices(this.vertices, next);
				const from = this.vertices[u];
				const to = this.vertices[v];
				const onEdge = orientation(from, to, p) === 0;
				if (!onEdge && !inCircumcircle(p, a, b, c)) continue;
				const far = this.vertices[next.a + next.b + next.c - u - v];
				const visible =
					orientation(from, far, p) > 0 && orientation(far, to, p) > 0;
				if (onEdge || visible) found.add(next);
			}
		}
		return found;
	}

	private key(u: number, v: number): number {
		return u * this.vertices.length + v;
	}
}

/**
 * A 2D Delaunay triangulation of `(xs[i], ys[i])`, `z` ignored entirely (see
 * module doc), returned as index triples into `xs`/`ys`. `[]` for fewer than
 * 3 usable points or an all-collinear point set.
 *
 * @param xs - X coordinates, in data units.
 * @param ys - Y coordinates, in data units. Paired with `xs` by index; non-finite pairs are skipped.
 * @returns Index triples into the original `xs`/`ys`.
 *
 * @category Math & helpers
 */
export function delaunayTriangleIndices(
	xs: readonly number[],
	ys: readonly number[],
): [number, number, number][] {
	const n = Math.min(xs.length, ys.length);
	const realIndices: number[] = [];
	const raw: Vertex[] = [];
	for (let i = 0; i < n; i++) {
		const x = xs[i];
		const y = ys[i];
		if (Number.isFinite(x) && Number.isFinite(y)) {
			realIndices.push(i);
			raw.push({ x, y });
		}
	}
	if (raw.length < 3) return [];

	// Work in coordinates normalised to the point set's own box: the
	// predicates below compare against fixed epsilons, and a fixed epsilon is
	// only meaningful relative to the spread (the in-circle determinant scales
	// as length^4). Normalising keeps the triangulation scale-invariant.
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const v of raw) {
		if (v.x < minX) minX = v.x;
		if (v.x > maxX) maxX = v.x;
		if (v.y < minY) minY = v.y;
		if (v.y > maxY) maxY = v.y;
	}
	const span = Math.max(maxX - minX, maxY - minY);
	if (!(span > 0)) return [];
	const midX = (minX + maxX) / 2;
	const midY = (minY + maxY) / 2;
	const scale = 1 / span;
	const place = (value: number) => Math.round(value * GRID) / GRID;
	const vertices: Vertex[] = raw.map((v) => ({
		x: place((v.x - midX) * scale),
		y: place((v.y - midY) * scale),
	}));
	if (allCollinear(vertices)) return [];

	// A triangle around the whole point set, its corners far out: a
	// hull edge is lost to them when its nearest point is within about
	// `1 / FAR` of it.
	const superStart = vertices.length;
	const allVertices: Vertex[] = [
		...vertices,
		{ x: -FAR, y: -FAR },
		{ x: 0, y: FAR },
		{ x: FAR, y: -FAR },
	];

	const mesh = new Mesh(allVertices);
	// Counter-clockwise, as every triangle made from it is.
	const all = { a: superStart, b: superStart + 2, c: superStart + 1 };
	mesh.add(all);
	// In the order they were made, which is the order of the result.
	const order = new Map<Triangle, number>([[all, 0]]);
	let made = 1;
	let latest = all;

	for (let pi = 0; pi < vertices.length; pi++) {
		const p = allVertices[pi];
		const start = mesh.locate(p, latest);
		const repeated = triVertices(allVertices, start).some(
			(v) => Math.hypot(v.x - p.x, v.y - p.y) <= EPSILON,
		);
		if (repeated) continue;
		const bad = [...mesh.cavity(p, start)].sort(
			(s, t) => (order.get(s) ?? 0) - (order.get(t) ?? 0),
		);
		const boundary = holeBoundary(bad);
		for (const t of bad) {
			mesh.remove(t);
			order.delete(t);
		}
		for (const [u, v] of boundary) {
			const t = { a: u, b: v, c: pi };
			mesh.add(t);
			order.set(t, made++);
			latest = t;
		}
	}

	const result: [number, number, number][] = [];
	for (const t of order.keys()) {
		if (t.a >= superStart || t.b >= superStart || t.c >= superStart) continue;
		const [a, b, c] = triVertices(allVertices, t);
		if (cross(a.x, a.y, b.x, b.y, c.x, c.y) <= FLAT) continue;
		result.push([realIndices[t.a], realIndices[t.b], realIndices[t.c]]);
	}
	return result;
}
