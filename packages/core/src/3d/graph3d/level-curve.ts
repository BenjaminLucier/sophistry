/**
 * `levelCurve`: the set `f(x, y) = level` as polylines, by marching squares
 * over the graph's domain. Pure data, in `(x, y)`; draw it on the floor of a
 * graph, or lift it onto the surface with `z = level`.
 */

import {
	type GraphDomain,
	type GraphPoint,
	type GraphRange,
	graphDomainContains,
	resolveGraphDomain,
} from "./function-graph3d.js";

/**
 * Options for {@link levelCurve}.
 *
 * @category Plots
 */
export interface LevelCurveOptions {
	/** The function. */
	f: (x: number, y: number) => number;
	/** The height whose contour to trace. */
	level: number;
	/** The `x` interval. */
	xRange: GraphRange;
	/** The `y` interval. */
	yRange: GraphRange;
	/**
	 * Cells to trace over; cells with a corner outside the domain are skipped.
	 * @default "rect"
	 */
	domain?: GraphDomain;
	/**
	 * Grid cells per axis (rounded, at least 2).
	 * @default 64
	 */
	resolution?: number;
}

/** A crossing on a grid edge, shared by the (up to two) cells beside it. */
interface Crossing {
	point: GraphPoint;
	/** The crossings it is joined to by a segment. */
	links: number[];
}

/**
 * The contour `f(x, y) = level`, as polylines of `[x, y]` points: open where
 * it runs into the domain's edge, closed (first point repeated) where it
 * loops. Empty when the level is not reached.
 *
 * @example
 * ```ts
 * import { levelCurve } from "@sophistry/core/3d";
 *
 * // Two branches of a hyperbola.
 * const branches = levelCurve({
 * 	f: (x, y) => x * x - y * y,
 * 	level: 1,
 * 	xRange: [-3, 3],
 * 	yRange: [-3, 3],
 * });
 * ```
 *
 * @param options - See {@link LevelCurveOptions}.
 * @returns The polylines.
 * @category Plots
 */
export function levelCurve(options: LevelCurveOptions): GraphPoint[][] {
	const { f, level } = options;
	const [x0, x1] = [
		Math.min(...options.xRange),
		Math.max(...options.xRange),
	] as const;
	const [y0, y1] = [
		Math.min(...options.yRange),
		Math.max(...options.yRange),
	] as const;
	const cells = Math.max(2, Math.round(options.resolution ?? 64));
	const domain = resolveGraphDomain(
		options.domain,
		options.xRange,
		options.yRange,
	);
	const size = cells + 1;

	const value = new Float64Array(size * size);
	const usable = new Uint8Array(size * size);
	for (let j = 0; j < size; j++) {
		const y = y0 + ((y1 - y0) * j) / cells;
		for (let i = 0; i < size; i++) {
			const x = x0 + ((x1 - x0) * i) / cells;
			const v = f(x, y) - level;
			value[j * size + i] = v;
			usable[j * size + i] =
				Number.isFinite(v) &&
				graphDomainContains(domain, options.xRange, options.yRange, x, y)
					? 1
					: 0;
		}
	}

	const crossings: Crossing[] = [];
	const byEdge = new Map<number, number>();
	/** The crossing on the edge between vertices `a` and `b` (flat indices). */
	function crossingOn(
		a: number,
		b: number,
		ai: number,
		aj: number,
		bi: number,
		bj: number,
	): number {
		const key = Math.min(a, b) * size * size + Math.max(a, b);
		const known = byEdge.get(key);
		if (known !== undefined) return known;
		const t = value[a] / (value[a] - value[b]);
		const ax = x0 + ((x1 - x0) * ai) / cells;
		const ay = y0 + ((y1 - y0) * aj) / cells;
		const bx = x0 + ((x1 - x0) * bi) / cells;
		const by = y0 + ((y1 - y0) * bj) / cells;
		const index = crossings.length;
		crossings.push({
			point: [ax + (bx - ax) * t, ay + (by - ay) * t],
			links: [],
		});
		byEdge.set(key, index);
		return index;
	}
	const link = (a: number, b: number) => {
		crossings[a].links.push(b);
		crossings[b].links.push(a);
	};

	for (let j = 0; j < cells; j++) {
		for (let i = 0; i < cells; i++) {
			const v00 = j * size + i;
			const v10 = v00 + 1;
			const v01 = v00 + size;
			const v11 = v01 + 1;
			if (!(usable[v00] && usable[v10] && usable[v01] && usable[v11])) continue;
			const s00 = value[v00] >= 0;
			const s10 = value[v10] >= 0;
			const s11 = value[v11] >= 0;
			const s01 = value[v01] >= 0;
			// Edges around the cell: bottom, right, top, left.
			const edges: number[] = [];
			if (s00 !== s10) edges.push(crossingOn(v00, v10, i, j, i + 1, j));
			if (s10 !== s11) edges.push(crossingOn(v10, v11, i + 1, j, i + 1, j + 1));
			if (s11 !== s01) edges.push(crossingOn(v11, v01, i + 1, j + 1, i, j + 1));
			if (s01 !== s00) edges.push(crossingOn(v01, v00, i, j + 1, i, j));
			if (edges.length === 2) link(edges[0], edges[1]);
			else if (edges.length === 4) {
				const centre =
					(value[v00] + value[v10] + value[v11] + value[v01]) / 4 >= 0;
				// The centre decides which pair of opposite corners is joined.
				if (centre === s00) {
					link(edges[0], edges[1]);
					link(edges[2], edges[3]);
				} else {
					link(edges[3], edges[0]);
					link(edges[1], edges[2]);
				}
			}
		}
	}

	const seen = new Uint8Array(crossings.length);
	const paths: GraphPoint[][] = [];
	const walk = (start: number): void => {
		const path: GraphPoint[] = [];
		let previous = -1;
		let current = start;
		while (current !== -1 && !seen[current]) {
			seen[current] = 1;
			path.push(crossings[current].point);
			const next = crossings[current].links.find(
				(n) => n !== previous && !seen[n],
			);
			previous = current;
			current = next ?? -1;
		}
		// A loop returns to where it began.
		const first = crossings[start];
		if (path.length > 2 && first.links.includes(previous))
			path.push(first.point);
		if (path.length > 1) paths.push(path);
	};
	// Open curves start at an end, loops anywhere.
	for (let c = 0; c < crossings.length; c++) {
		if (!seen[c] && crossings[c].links.length === 1) walk(c);
	}
	for (let c = 0; c < crossings.length; c++) {
		if (!seen[c]) walk(c);
	}
	return paths;
}
