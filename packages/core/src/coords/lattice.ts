/**
 * `lattice`: the image of the integer grid under a matrix. A linear map takes
 * lines to lines, so the image is two families of straight segments: the
 * images of the vertical grid lines `x = k` (parallel to the image of ĵ) and of
 * the horizontal ones `y = k` (parallel to the image of î). The segments cover
 * the whole visible frame: the frame is pulled back through the inverse to find
 * which grid lines can reach it, so a shear or a stretch never leaves the corners bare.
 */

import type { Bounds, Matrix, MatrixInput, Point } from "../geometry/index.js";
import {
	applyToPoint,
	asMatrix,
	IDENTITY,
	invert,
	polylineToCurvePath,
	singularValueDecomposition,
} from "../geometry/index.js";
import { Invalidate } from "../scene/context.js";
import type { ShapeProps } from "../scene/shape.js";
import type { ShapeGeometry } from "../spec/bake.js";
import type { CartesianCoordinateSystem, CoordinateSystem } from "./coords.js";
import { defineOutlineComposite } from "./outline-composite.js";

/** Lines per family beyond which the lattice thins to every n-th line. */
export const MAX_LATTICE_LINES = 200;

/** A singular value below this fraction of the largest counts as zero. */
const RANK_TOLERANCE = 1e-9;

/**
 * Options of {@link latticeLines}.
 *
 * @category Coordinate systems & graphs
 */
export interface LatticeOptions {
	/**
	 * Spacing of the grid before the map, in input units.
	 * @default 1
	 */
	step?: number;
	/**
	 * Cut the lines at the frame. Off, each line runs across the part of the
	 * input plane that maps onto the frame, a little past it.
	 * @default true
	 */
	clip?: boolean;
	/**
	 * Most lines per family; more are thinned to every n-th (the line through
	 * the origin is always kept).
	 * @default 200
	 */
	maxLines?: number;
}

/**
 * The two families of a lattice, as segments in data units.
 *
 * @category Coordinate systems & graphs
 */
export interface LatticeLines {
	/** Images of the vertical grid lines `x = k·step`, in order of `k`. */
	columns: Point[][];
	/** Images of the horizontal grid lines `y = k·step`, in order of `k`. */
	rows: Point[][];
}

/** The input-plane box whose image contains the frame, or null when the map is zero. */
function preimageBox(frame: Bounds, matrix: Matrix): Bounds | null {
	const { values } = singularValueDecomposition(matrix);
	const corners = [
		{ x: frame.minX, y: frame.minY },
		{ x: frame.maxX, y: frame.minY },
		{ x: frame.maxX, y: frame.maxY },
		{ x: frame.minX, y: frame.maxY },
	];
	if (values[0] <= 0) return null;
	if (values[1] > RANK_TOLERANCE * values[0]) {
		const back = invert(matrix);
		const points = corners.map((corner) => applyToPoint(back, corner));
		return {
			minX: Math.min(...points.map((p) => p.x)),
			maxX: Math.max(...points.map((p) => p.x)),
			minY: Math.min(...points.map((p) => p.y)),
			maxY: Math.max(...points.map((p) => p.y)),
		};
	}
	// A collapsed map: the preimage of the frame is unbounded along the kernel.
	// Everything lands on one line, so a disc as wide as the frame reaches
	// stands in for it.
	const reach = Math.max(
		...corners.map((corner) =>
			Math.hypot(corner.x - matrix.e, corner.y - matrix.f),
		),
	);
	const radius = reach / values[0];
	return { minX: -radius, maxX: radius, minY: -radius, maxY: radius };
}

/** The part of segment `a`→`b` inside `frame` (Liang–Barsky), or null. */
function clipSegment(a: Point, b: Point, frame: Bounds): Point[] | null {
	let t0 = 0;
	let t1 = 1;
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const edges: [number, number][] = [
		[-dx, a.x - frame.minX],
		[dx, frame.maxX - a.x],
		[-dy, a.y - frame.minY],
		[dy, frame.maxY - a.y],
	];
	for (const [p, q] of edges) {
		if (p === 0) {
			if (q < 0) return null;
			continue;
		}
		const t = q / p;
		if (p < 0) {
			if (t > t1) return null;
			if (t > t0) t0 = t;
		} else {
			if (t < t0) return null;
			if (t < t1) t1 = t;
		}
	}
	if (t1 - t0 <= 0) return null;
	return [
		{ x: a.x + t0 * dx, y: a.y + t0 * dy },
		{ x: a.x + t1 * dx, y: a.y + t1 * dy },
	];
}

/** The integers `k` with `k·step` in `[low, high]`, thinned to at most `maxLines`. */
function gridIndices(
	low: number,
	high: number,
	step: number,
	maxLines: number,
): number[] {
	const first = Math.ceil(low / step - 1e-9);
	const last = Math.floor(high / step + 1e-9);
	if (!Number.isFinite(first) || !Number.isFinite(last) || last < first)
		return [];
	const count = last - first + 1;
	const stride = Math.max(1, Math.ceil(count / Math.max(1, maxLines)));
	const out: number[] = [];
	for (let k = Math.ceil(first / stride) * stride; k <= last; k += stride) {
		out.push(k);
	}
	return out;
}

/**
 * The image of the integer grid under `matrix`, clipped to `frame`.
 *
 * The grid lines that reach the frame are found by mapping the frame back
 * through the inverse, so the lines cover all of `frame` whatever the map does
 * to the plane. A map that collapses the plane onto a line gives lines lying
 * on that line; the zero map gives none.
 *
 * @param frame - The visible window, in data units.
 * @param matrix - The map (its translation moves the whole lattice).
 * @param options - Spacing, clipping and the line cap.
 * @returns The segments, in data units.
 *
 * @example
 * ```ts
 * import { latticeLines } from "@sophistry/core";
 *
 * const frame = { minX: -4, maxX: 4, minY: -3, maxY: 3 };
 * const { columns } = latticeLines(frame, { a: 1, b: 0, c: 1, d: 1, e: 0, f: 0 });
 * // each column is a segment through k·(1, 0), running along (1, 1)
 * ```
 *
 * @category Coordinate systems & graphs
 */
export function latticeLines(
	frame: Bounds,
	matrix: Matrix,
	options: LatticeOptions = {},
): LatticeLines {
	const box = preimageBox(frame, matrix);
	if (!box) return { columns: [], rows: [] };
	const step = options.step && options.step > 0 ? options.step : 1;
	const maxLines = options.maxLines ?? MAX_LATTICE_LINES;
	const clip = options.clip !== false;
	const place = (a: Point, b: Point): Point[] | null => {
		const from = applyToPoint(matrix, a);
		const to = applyToPoint(matrix, b);
		return clip ? clipSegment(from, to, frame) : [from, to];
	};
	const columns: Point[][] = [];
	for (const k of gridIndices(box.minX, box.maxX, step, maxLines)) {
		const segment = place(
			{ x: k * step, y: box.minY },
			{ x: k * step, y: box.maxY },
		);
		if (segment) columns.push(segment);
	}
	const rows: Point[][] = [];
	for (const k of gridIndices(box.minY, box.maxY, step, maxLines)) {
		const segment = place(
			{ x: box.minX, y: k * step },
			{ x: box.maxX, y: k * step },
		);
		if (segment) rows.push(segment);
	}
	return { columns, rows };
}

/** A coordinate system's visible window in data units. */
export function frameOf(coords: CoordinateSystem): Bounds {
	const [x0, x1] = coords.xRange();
	const [y0, y1] = coords.yRange();
	return {
		minX: Math.min(x0, x1),
		maxX: Math.max(x0, x1),
		minY: Math.min(y0, y1),
		maxY: Math.max(y0, y1),
	};
}

/** The lattice as one outline in scene units (an open subpath per line). */
export function latticeGeometry(
	coords: CartesianCoordinateSystem,
	matrix: Matrix,
	options: LatticeOptions = {},
): ShapeGeometry {
	const { columns, rows } = latticeLines(frameOf(coords), matrix, options);
	const lines = [...columns, ...rows].map((line) =>
		line.map((point) => coords.coordsToPoint(point.x, point.y)),
	);
	return {
		curvePaths: lines.map((line) => polylineToCurvePath(line, false)),
		closed: false,
	};
}

/**
 * Props for {@link lattice}: any shape prop (`stroke`, `strokeWidth`,
 * `opacity`, `progress`, ...), plus the map.
 *
 * @category Coordinate systems & graphs
 */
export interface LatticeProps extends ShapeProps {
	/**
	 * The map: a {@link Matrix} (columns are where `î` and `ĵ` land) or rows
	 * `[[a, b], [c, d]]`. Bind a `Readable` to animate it; the lines follow
	 * without a rebuild of the node.
	 * @default the identity
	 */
	matrix?: MatrixInput;
	/**
	 * Spacing of the grid before the map, in input units.
	 * @default 1
	 */
	step?: number;
	/**
	 * Cut the lines at the plane's frame. Off, they run a little past it and
	 * the plane's own clip trims them.
	 * @default true
	 */
	clip?: boolean;
	/**
	 * Most lines per family; more are thinned to every n-th.
	 * @default 200
	 */
	maxLines?: number;
}

/**
 * The image of the integer grid under a matrix: the lines `M·(k, t)` and
 * `M·(t, k)` through every integer `k`, drawn across the whole visible plane.
 * Put it inside a `numberPlane` (or `axes`) and give it a `matrix`; positions
 * are in data units, widths in scene units.
 *
 * Because it re-reads the plane's frame and the matrix on every change, a
 * `Readable` matrix animates it: drive a `track` of the matrix with
 * `lerpFromIdentity`, or derive one from a progress value.
 *
 * @example
 * ```ts
 * import { createScene, lattice, numberPlane } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.add(
 * 	numberPlane.create({
 * 		xRange: [-4, 4, 1],
 * 		yRange: [-3, 3, 1],
 * 		width: 8,
 * 		height: 6,
 * 		children: [lattice.create({ matrix: [[1, 1], [0, 1]] })],
 * 	}),
 * );
 * ```
 *
 * @see {@link latticeLines}
 * @see {@link linearImage}
 * @category Coordinate systems & graphs
 */
export const lattice = defineOutlineComposite<LatticeProps>(
	"Lattice",
	{
		matrix: { invalidates: Invalidate.UPDATE },
		step: { default: 1, invalidates: Invalidate.UPDATE },
		clip: { default: true, invalidates: Invalidate.UPDATE },
		maxLines: { default: MAX_LATTICE_LINES, invalidates: Invalidate.UPDATE },
	},
	(props, coords) =>
		latticeGeometry(
			coords,
			props.matrix === undefined ? IDENTITY : asMatrix(props.matrix),
			props,
		),
	(theme) => ({
		stroke: theme.palette.series[0] as string,
		strokeWidth: 0.025,
	}),
);
