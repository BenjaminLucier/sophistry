/**
 * `levelCurve`: the set `f(x, y) = level` as polylines, by marching squares
 * over the graph's domain. Pure data, in `(x, y)`; draw it on the floor of a
 * graph, or lift it onto the surface with `z = level`.
 *
 * The uniform-grid marching squares lives in `geometry/level-sets.ts`, shared
 * with the 2D level-set API; this wrapper maps the graph domain and returns
 * `[x, y]` point pairs with closed loops repeating their first point.
 */

import { levelLines, sampleScalarGrid } from "../../geometry/level-sets.js";
import {
	type GraphDomain,
	type GraphRange,
	graphDomainContains,
	type PlanePoint,
	resolveGraphDomain,
} from "./function-graph3d.js";

/**
 * Options for {@link levelCurve}.
 *
 * @category Plots
 */
export interface LevelCurveOptions {
	/** The function. */
	function: (x: number, y: number) => number;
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

/**
 * The contour `f(x, y) = level`, as polylines of `[x, y]` points: open where
 * it runs into the domain's edge, closed (first point repeated) where it
 * loops. Empty when the level is not reached.
 *
 * @param options - See {@link LevelCurveOptions}.
 * @returns The polylines.
 * @category Plots
 */
export function levelCurve(options: LevelCurveOptions): PlanePoint[][] {
	const { function: f, level } = options;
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
	const grid = sampleScalarGrid(
		(x, y) => {
			if (!graphDomainContains(domain, options.xRange, options.yRange, x, y)) {
				return Number.NaN;
			}
			const value = f(x, y);
			return Number.isFinite(value) ? value : Number.NaN;
		},
		[x0, x1],
		[y0, y1],
		cells,
		cells,
	);
	return levelLines(grid, level).map(({ points, closed }) => {
		const path = points.map((p): PlanePoint => [p.x, p.y]);
		if (closed) path.push([path[0][0], path[0][1]]);
		return path;
	});
}
