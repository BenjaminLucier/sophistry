import type { Point, Range, ScalarGrid } from "../geometry/index.js";
import { sampleScalarGrid } from "../geometry/index.js";
import type { CoordinateSystem } from "./coords.js";

export const DEFAULT_RESOLUTION = 120;

/** The field sampled over a rectangle of the plot, with the mapping back to data. */
export interface Sampled {
	grid: ScalarGrid;
	toData: (point: Point) => Point;
}

/**
 * Samples `f(x, y)` (data units) on an even scene-unit grid over the data
 * rectangle `xRange × yRange`, `resolution` cells along its longer side.
 */
export function sampleField(
	coords: CoordinateSystem,
	f: (x: number, y: number) => number,
	xRange: Range,
	yRange: Range,
	resolution: number,
): Sampled {
	const low = coords.coordsToPoint(xRange[0], yRange[0]);
	const high = coords.coordsToPoint(xRange[1], yRange[1]);
	const width = Math.abs(high.x - low.x);
	const height = Math.abs(high.y - low.y);
	const cell = Math.max(width, height) / Math.max(1, resolution);
	const columns = cell > 0 ? Math.max(1, Math.ceil(width / cell)) : 1;
	const rows = cell > 0 ? Math.max(1, Math.ceil(height / cell)) : 1;
	const toData = (point: Point): Point => coords.pointToCoords(point);
	const grid = sampleScalarGrid(
		(u, v) => {
			const at = toData({ x: u, y: v });
			return f(at.x, at.y);
		},
		[low.x, high.x],
		[low.y, high.y],
		columns,
		rows,
	);
	return { grid, toData };
}

export function resolutionOf(resolution: number | undefined): number {
	const value = resolution ?? DEFAULT_RESOLUTION;
	return Number.isFinite(value)
		? Math.max(2, Math.round(value))
		: DEFAULT_RESOLUTION;
}
