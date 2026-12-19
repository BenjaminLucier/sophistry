/**
 * Dragging a point along a graph: where the pointer is on screen becomes the
 * `(x, y)` whose point on the surface lies under it.
 */

import type { Point } from "../../geometry/path/types.js";
import type { DragParam } from "../../interact/drag.js";
import type { Camera3DValue } from "../context.js";
import { projectPoint } from "../project.js";
import type { GraphPoint } from "./function-graph3d.js";

/** What a drag needs of the graph it runs on. */
export interface SurfaceDragGraph {
	/** The surface height at `(x, y)`. */
	height(x: number, y: number): number;
	/** Whether `(x, y)` is on the graph. */
	contains(x: number, y: number): boolean;
	/** The nearest `(x, y)` on the graph to one off it. */
	clamp(x: number, y: number): GraphPoint;
}

const MAX_ITERATIONS = 24;
const TOLERANCE = 1e-7;

/** The scene point the surface point `(x, y)` projects to, or `null` behind the eye. */
function screenOf(
	camera: Camera3DValue,
	graph: SurfaceDragGraph,
	x: number,
	y: number,
): Point | null {
	const z = graph.height(x, y);
	if (!Number.isFinite(z)) return null;
	return projectPoint(camera, { x, y, z });
}

/**
 * The `(x, y)` on the graph whose surface point projects to `target`, found
 * by Newton's method from `from`; the closest it gets when the pointer is off
 * the graph or the surface is seen edge-on.
 *
 * @param camera - The camera the graph is drawn through.
 * @param graph - The graph's height and domain.
 * @param target - A scene point.
 * @param from - Where to start looking.
 * @returns The graph point.
 */
export function unprojectOntoSurface(
	camera: Camera3DValue,
	graph: SurfaceDragGraph,
	target: Point,
	from: GraphPoint,
): GraphPoint {
	let [x, y] = graph.clamp(from[0], from[1]);
	const step = 1e-4 * Math.max(1, Math.abs(x), Math.abs(y));
	for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
		const here = screenOf(camera, graph, x, y);
		if (!here) break;
		const rx = here.x - target.x;
		const ry = here.y - target.y;
		const error = Math.hypot(rx, ry);
		if (error < TOLERANCE) break;

		const px0 = screenOf(camera, graph, x - step, y);
		const px1 = screenOf(camera, graph, x + step, y);
		const py0 = screenOf(camera, graph, x, y - step);
		const py1 = screenOf(camera, graph, x, y + step);
		if (!(px0 && px1 && py0 && py1)) break;
		const a = (px1.x - px0.x) / (2 * step);
		const c = (px1.y - px0.y) / (2 * step);
		const b = (py1.x - py0.x) / (2 * step);
		const d = (py1.y - py0.y) / (2 * step);
		const det = a * d - b * c;
		if (Math.abs(det) < 1e-12) break;
		const dx = -(d * rx - b * ry) / det;
		const dy = -(-c * rx + a * ry) / det;

		// Halve the step until the pointer gets no further away.
		let scale = 1;
		let moved = false;
		for (let attempt = 0; attempt < 8; attempt++) {
			const [nx, ny] = graph.clamp(x + dx * scale, y + dy * scale);
			const next = screenOf(camera, graph, nx, ny);
			if (next && Math.hypot(next.x - target.x, next.y - target.y) < error) {
				moved = Math.hypot(nx - x, ny - y) > 1e-12;
				x = nx;
				y = ny;
				break;
			}
			scale /= 2;
		}
		if (!moved) break;
	}
	return [x, y];
}

/**
 * A `draggable` projection for a point riding a graph: the value is its
 * `[x, y]`, and the pointer picks the point of the surface under it.
 *
 * @param camera - The camera the graph is drawn through.
 * @param graph - The graph's height and domain.
 * @returns The drag param.
 */
export function surfaceDragParam(
	camera: Camera3DValue,
	graph: () => SurfaceDragGraph,
): DragParam<GraphPoint> {
	// Each move starts where the last one ended, so a quick drag cannot jump
	// to another branch; a new gesture (a new origin) starts from its origin.
	let gesture: GraphPoint | null = null;
	let last: GraphPoint | null = null;
	return {
		toValue: (at, ctx) => {
			if (gesture !== ctx.origin || last === null) {
				gesture = ctx.origin;
				last = ctx.origin;
			}
			last = unprojectOntoSurface(camera, graph(), at, last);
			return last;
		},
		toPoint: ([x, y]) => {
			const projected = screenOf(camera, graph(), x, y);
			return projected ? { x: projected.x, y: projected.y } : { x: 0, y: 0 };
		},
	};
}
