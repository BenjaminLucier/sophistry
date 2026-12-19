/**
 * `functionGraph3D`: the data behind a surface `z = f(x, y)` in maths
 * coordinates (`z` up): the sampled faces over a rectangle or a disc, the
 * resolved ranges and the bounds a camera frames. Pure: no scene, no camera.
 */

import type { Point3 } from "../../geometry3d/mat.js";
import type { Bounds3 } from "../camera-fit.js";
import type { MeshFace } from "../mesh-math.js";

/**
 * A point of the `(x, y)` plane, as `[x, y]`.
 *
 * @category Plots
 */
export type GraphPoint = readonly [x: number, y: number];

/**
 * A closed interval, as `[min, max]`.
 *
 * @category Plots
 */
export type GraphRange = readonly [min: number, max: number];

/**
 * The part of the plane a graph is sampled over: the rectangle
 * `xRange x yRange` (`"rect"`, the default), or a disc, sampled in polar
 * coordinates (`"disc"`: centred on the rectangle, as wide as its narrower
 * side; or give its `center` and `radius`).
 *
 * @category Plots
 */
export type GraphDomain =
	| "rect"
	| "disc"
	| { kind: "rect" }
	| {
			kind: "disc";
			/** @default the centre of `xRange x yRange` */
			center?: GraphPoint;
			/** @default half the narrower side of `xRange x yRange` */
			radius?: number;
	  };

/**
 * A {@link GraphDomain} with its defaults filled in.
 *
 * @category Plots
 */
export type ResolvedGraphDomain =
	| { kind: "rect" }
	| { kind: "disc"; center: GraphPoint; radius: number };

/**
 * Options for {@link functionGraph3D}.
 *
 * @category Plots
 */
export interface FunctionGraph3DOptions {
	/** The surface's height at `(x, y)`. Non-finite values leave a hole. */
	f: (x: number, y: number) => number;
	/** The `x` interval, `[min, max]`. */
	xRange: GraphRange;
	/** The `y` interval, `[min, max]`. */
	yRange: GraphRange;
	/**
	 * The `z` interval the graph shows, `[min, max]`; heights outside it are
	 * clamped to it. Defaults to the sampled minimum and maximum.
	 */
	zRange?: GraphRange;
	/**
	 * How much taller `z` is drawn than `x` and `y`. It scales `bounds`; the
	 * camera applies the same stretch to the view, so coordinates stay in
	 * data units.
	 * @default 1
	 */
	zScale?: number;
	/**
	 * Where to sample.
	 * @default "rect"
	 */
	domain?: GraphDomain;
	/**
	 * Quads across the rectangle on each axis, or across a disc's diameter
	 * (rounded, at least 2).
	 * @default 40
	 */
	resolution?: number;
}

/**
 * What {@link functionGraph3D} computes.
 *
 * @category Plots
 */
export interface FunctionGraph3D {
	/**
	 * The surface as quads (triangles at a disc's centre), in data
	 * coordinates, wound so the normal points up (`+z`). Cells with a
	 * non-finite height are left out.
	 */
	faces: MeshFace[];
	/** Every sampled vertex that has a finite height, with `z` clamped to `zRange`. */
	samples: Point3[];
	/** The `x` interval. */
	xRange: GraphRange;
	/** The `y` interval. */
	yRange: GraphRange;
	/** The `z` interval shown. */
	zRange: GraphRange;
	/** The height stretch. */
	zScale: number;
	/** The sampled domain, with its defaults filled in. */
	domain: ResolvedGraphDomain;
	/**
	 * The box a camera frames, in the stretched space the camera works in:
	 * the data box with `z` multiplied by `zScale`. Pass it to `fitCamera`.
	 */
	bounds: Bounds3;
	/** The height at `(x, y)`, clamped to `zRange`; `NaN` where `f` is not finite. */
	height(x: number, y: number): number;
	/** Whether `(x, y)` lies in the domain. */
	contains(x: number, y: number): boolean;
}

const DEFAULT_RESOLUTION = 40;
const MIN_RESOLUTION = 2;
const MAX_RESOLUTION = 400;
/** Slack for points on the domain's edge, relative to its size. */
const EDGE_SLACK = 1e-9;

function sortedRange(range: GraphRange): GraphRange {
	return range[0] <= range[1] ? [range[0], range[1]] : [range[1], range[0]];
}

/**
 * The domain with its defaults filled in.
 *
 * @param domain - As given.
 * @param xRange - The `x` interval.
 * @param yRange - The `y` interval.
 * @returns A rectangle, or a disc with a centre and a radius.
 * @category Plots
 */
export function resolveGraphDomain(
	domain: GraphDomain | undefined,
	xRange: GraphRange,
	yRange: GraphRange,
): ResolvedGraphDomain {
	if (domain === undefined || domain === "rect") return { kind: "rect" };
	if (typeof domain === "object" && domain.kind === "rect") {
		return { kind: "rect" };
	}
	const options: { center?: GraphPoint; radius?: number } =
		domain === "disc" ? {} : domain;
	const [x0, x1] = sortedRange(xRange);
	const [y0, y1] = sortedRange(yRange);
	return {
		kind: "disc",
		center: options.center ?? [(x0 + x1) / 2, (y0 + y1) / 2],
		radius: Math.max(1e-9, options.radius ?? Math.min(x1 - x0, y1 - y0) / 2),
	};
}

/**
 * Whether `(x, y)` lies in the domain over `xRange x yRange`.
 *
 * @param domain - A resolved domain.
 * @param xRange - The `x` interval.
 * @param yRange - The `y` interval.
 * @param x - The point's `x`.
 * @param y - The point's `y`.
 * @category Plots
 */
export function graphDomainContains(
	domain: ResolvedGraphDomain,
	xRange: GraphRange,
	yRange: GraphRange,
	x: number,
	y: number,
): boolean {
	if (domain.kind === "disc") {
		const reach = domain.radius * (1 + EDGE_SLACK);
		return Math.hypot(x - domain.center[0], y - domain.center[1]) <= reach;
	}
	const [x0, x1] = sortedRange(xRange);
	const [y0, y1] = sortedRange(yRange);
	const slackX = (x1 - x0) * EDGE_SLACK;
	const slackY = (y1 - y0) * EDGE_SLACK;
	return (
		x >= x0 - slackX && x <= x1 + slackX && y >= y0 - slackY && y <= y1 + slackY
	);
}

/**
 * The gradient `[df/dx, df/dy]` of `f` at `(x, y)`, by central differences.
 *
 * @param f - The function.
 * @param x - The point's `x`.
 * @param y - The point's `y`.
 * @param step - The difference step.
 * @default 1e-5 times the point's magnitude, at least 1e-5
 * @category Plots
 */
export function surfaceGradient(
	f: (x: number, y: number) => number,
	x: number,
	y: number,
	step?: number,
): [number, number] {
	const h = step ?? 1e-5 * Math.max(1, Math.abs(x), Math.abs(y));
	return [
		(f(x + h, y) - f(x - h, y)) / (2 * h),
		(f(x, y + h) - f(x, y - h)) / (2 * h),
	];
}

function clamp(value: number, range: GraphRange): number {
	return Math.min(range[1], Math.max(range[0], value));
}

/** A vertex: its point, or `null` where `f` is not finite. */
type Vertex = Point3 | null;

/**
 * Samples `z = f(x, y)` over a rectangle or a disc into the faces of a
 * surface, with the ranges and bounds a graph needs. Coordinates are maths
 * coordinates: `z` is the height, and `x`, `y` span the floor.
 *
 * A disc is sampled in polar coordinates (rings of equal radius spacing,
 * sectors of equal angle), so every sample lies inside it and its edge is
 * round, with no second plot to cover the corners.
 *
 * @example
 * ```ts
 * import { fitCamera, functionGraph3D } from "@sophistry/core/3d";
 *
 * const graph = functionGraph3D({
 * 	f: (x, y) => x * x - y * y,
 * 	xRange: [-2, 2],
 * 	yRange: [-2, 2],
 * });
 * const { eye, target } = fitCamera(graph.bounds);
 * ```
 *
 * @param options - See {@link FunctionGraph3DOptions}.
 * @returns The faces, samples, resolved ranges and bounds.
 * @category Plots
 */
export function functionGraph3D(
	options: FunctionGraph3DOptions,
): FunctionGraph3D {
	const { f } = options;
	const xRange = sortedRange(options.xRange);
	const yRange = sortedRange(options.yRange);
	const domain = resolveGraphDomain(options.domain, xRange, yRange);
	const cells = Math.min(
		MAX_RESOLUTION,
		Math.max(
			MIN_RESOLUTION,
			Math.round(options.resolution ?? DEFAULT_RESOLUTION),
		),
	);
	const zScale = options.zScale ?? 1;

	// Heights first, so the default `zRange` is the sampled one and every
	// vertex is clamped to the same interval.
	const raw: { x: number; y: number; z: number }[] = [];
	const rows: ({ x: number; y: number; z: number } | null)[][] = [];
	const sample = (x: number, y: number) => {
		const z = f(x, y);
		if (!Number.isFinite(z)) return null;
		const vertex = { x, y, z };
		raw.push(vertex);
		return vertex;
	};

	let sectors = 0;
	if (domain.kind === "rect") {
		for (let j = 0; j <= cells; j++) {
			const y = yRange[0] + ((yRange[1] - yRange[0]) * j) / cells;
			const row: ({ x: number; y: number; z: number } | null)[] = [];
			for (let i = 0; i <= cells; i++) {
				row.push(sample(xRange[0] + ((xRange[1] - xRange[0]) * i) / cells, y));
			}
			rows.push(row);
		}
	} else {
		const rings = Math.max(1, Math.ceil(cells / 2));
		sectors = Math.max(6, Math.round(Math.PI * rings));
		const [cx, cy] = domain.center;
		for (let k = 0; k <= rings; k++) {
			const radius = (domain.radius * k) / rings;
			const row: ({ x: number; y: number; z: number } | null)[] = [];
			if (k === 0) row.push(sample(cx, cy));
			else {
				for (let m = 0; m < sectors; m++) {
					const angle = (2 * Math.PI * m) / sectors;
					row.push(
						sample(
							cx + radius * Math.cos(angle),
							cy + radius * Math.sin(angle),
						),
					);
				}
			}
			rows.push(row);
		}
	}

	let lowest = Number.POSITIVE_INFINITY;
	let highest = Number.NEGATIVE_INFINITY;
	for (const vertex of raw) {
		lowest = Math.min(lowest, vertex.z);
		highest = Math.max(highest, vertex.z);
	}
	let zRange: GraphRange;
	if (options.zRange) zRange = sortedRange(options.zRange);
	else if (raw.length === 0) zRange = [0, 1];
	else if (highest - lowest < 1e-12) zRange = [lowest - 0.5, highest + 0.5];
	else zRange = [lowest, highest];

	const place = (vertex: Vertex): Vertex =>
		vertex && { x: vertex.x, y: vertex.y, z: clamp(vertex.z, zRange) };
	const placed = rows.map((row) => row.map(place));
	const samples = placed.flat().filter((v): v is Point3 => v !== null);

	const faces: MeshFace[] = [];
	const push = (...corners: Vertex[]) => {
		if (corners.every((c): c is Point3 => c !== null)) {
			faces.push({ points: corners });
		}
	};
	if (domain.kind === "rect") {
		for (let j = 0; j < cells; j++) {
			for (let i = 0; i < cells; i++) {
				push(
					placed[j][i],
					placed[j][i + 1],
					placed[j + 1][i + 1],
					placed[j + 1][i],
				);
			}
		}
	} else {
		const centre = placed[0][0];
		const ring = (k: number, m: number) => placed[k][m % sectors];
		for (let m = 0; m < sectors; m++) push(ring(1, m), ring(1, m + 1), centre);
		for (let k = 1; k < placed.length - 1; k++) {
			for (let m = 0; m < sectors; m++) {
				push(ring(k, m), ring(k + 1, m), ring(k + 1, m + 1), ring(k, m + 1));
			}
		}
	}

	return {
		faces,
		samples,
		xRange,
		yRange,
		zRange,
		zScale,
		domain,
		bounds: {
			min: { x: xRange[0], y: yRange[0], z: zRange[0] * zScale },
			max: { x: xRange[1], y: yRange[1], z: zRange[1] * zScale },
		},
		height: (x, y) => {
			const z = f(x, y);
			return Number.isFinite(z) ? clamp(z, zRange) : Number.NaN;
		},
		contains: (x, y) => graphDomainContains(domain, xRange, yRange, x, y),
	};
}
