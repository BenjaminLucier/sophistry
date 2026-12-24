import type { Point, Range } from "../geometry/index.js";
import { isFinitePoint } from "../geometry/num.js";
import type { CoordinateSystem } from "./coords.js";

export const DEFAULT_SAMPLES = 160;
/** A step of half the axis extent between neighbours is not a curve, it's a cliff. */
export const DEFAULT_JUMP_THRESHOLD = 0.5;
/** A step under this many nominal sample intervals of the axis extent is never a jump. */
const JUMP_NOMINAL_STEPS = 2;
/** Overshoot past the plotting area before a sample counts as outside. */
export const DEFAULT_CLIP_PADDING = 0.02;
/** Bisection steps for a boundary crossing: 12 halvings of one sample interval. */
const CROSSING_REFINEMENTS = 12;
/** Clearance either side of a named discontinuity, as a fraction of the domain. */
const DISCONTINUITY_CLEARANCE = 1e-9;

/**
 * Sampling controls shared by every curve in data space.
 *
 * @category Coordinate systems & graphs
 */
export interface CurveSampling {
	/**
	 * Evaluations across the whole domain (sampling is by input, not by screen distance).
	 * @default 160
	 */
	samples?: number;
	/** Inputs (data units) where the function is known to break. The curve is split there exactly — no heuristic. */
	discontinuities?: number[];
	/**
	 * Step between neighbouring samples, as a fraction of the axis extent, above
	 * which the run is split. Defaults to 0.5. See the note at the top of the
	 * file: this is a heuristic and it is wrong in both directions.
	 */
	jumpThreshold?: number;
	/**
	 * Drop samples outside the plotting area.
	 * @default true
	 */
	clip?: boolean;
	/**
	 * How far past the area a sample may stray before it is dropped, as a fraction of the axis extent.
	 * @default 0.02
	 */
	clipPadding?: number;
}

/** Data-space extent of a range. A degenerate axis reports 1, never 0. */
function extentOf(range: Range): number {
	const span = Math.abs(range[1] - range[0]);
	return span > 0 ? span : 1;
}

/** The padded plotting area, in *data* coordinates. */
export interface Band {
	xLow: number;
	xHigh: number;
	yLow: number;
	yHigh: number;
}

/**
 * A degenerate axis is not clipped at all — a `numberLine` publishes
 * `yRange` `[0, 0]`, and clipping a graph to a band of zero height would erase
 * it rather than tidy it.
 */
function limits(range: Range, padding: number): [number, number] {
	const span = Math.abs(range[1] - range[0]);
	if (span === 0) return [-Infinity, Infinity];
	const pad = span * padding;
	return [
		Math.min(range[0], range[1]) - pad,
		Math.max(range[0], range[1]) + pad,
	];
}

export function clipBand(coords: CoordinateSystem, padding: number): Band {
	const [xLow, xHigh] = limits(coords.xRange(), padding);
	const [yLow, yHigh] = limits(coords.yRange(), padding);
	return { xLow, xHigh, yLow, yHigh };
}

export function within(band: Band, at: Point): boolean {
	return (
		at.x >= band.xLow &&
		at.x <= band.xHigh &&
		at.y >= band.yLow &&
		at.y <= band.yHigh
	);
}

/**
 * Whether two neighbouring samples are too far apart to be one curve, measured
 * in axis extents so the answer doesn't change when the units do.
 */
function jumped(
	a: Point,
	b: Point,
	extent: { x: number; y: number },
	threshold: number,
): boolean {
	return Math.hypot((b.x - a.x) / extent.x, (b.y - a.y) / extent.y) > threshold;
}

/**
 * Where the straight step from `a` to `b`, both outside the band, passes
 * through it: the entry and exit points, or null when it misses (Liang-Barsky).
 */
function crossThrough(band: Band, a: Point, b: Point): [Point, Point] | null {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	let enter = 0;
	let leave = 1;
	const edges: [number, number][] = [
		[-dx, a.x - band.xLow],
		[dx, band.xHigh - a.x],
		[-dy, a.y - band.yLow],
		[dy, band.yHigh - a.y],
	];
	for (const [direction, distance] of edges) {
		if (direction === 0) {
			if (distance < 0) return null;
			continue;
		}
		const at = distance / direction;
		if (direction < 0) {
			if (at > leave) return null;
			enter = Math.max(enter, at);
		} else {
			if (at < enter) return null;
			leave = Math.min(leave, at);
		}
	}
	if (!(enter < leave)) return null;
	return [
		{ x: a.x + dx * enter, y: a.y + dy * enter },
		{ x: a.x + dx * leave, y: a.y + dy * leave },
	];
}

/**
 * The parameter at which the curve leaves the band, by bisection between a
 * known-inside and a known-outside sample. Returns a parameter still *inside*,
 * so the caller can evaluate it without meeting the singularity it is chasing.
 */
function crossing(
	curve: (t: number) => Point,
	band: Band,
	insideT: number,
	outsideT: number,
): number {
	let inside = insideT;
	let outside = outsideT;
	for (let i = 0; i < CROSSING_REFINEMENTS; i++) {
		const middle = (inside + outside) / 2;
		const at = curve(middle);
		if (isFinitePoint(at) && within(band, at)) inside = middle;
		else outside = middle;
	}
	return inside;
}

/**
 * `[from, to]` split at the named discontinuities, with a hair of clearance
 * either side so the singular input itself is never evaluated. Sampling
 * direction is preserved — a graph plotted right to left reveals right to left.
 */
function domains(
	from: number,
	to: number,
	discontinuities: readonly number[] | undefined,
): [number, number][] {
	const low = Math.min(from, to);
	const high = Math.max(from, to);
	// At least two steps of the input's own precision, or adding it to a large
	// input (a timestamp) would leave the input as it was.
	const clearance = Math.max(
		(high - low) * DISCONTINUITY_CLEARANCE,
		2 * Number.EPSILON * Math.max(1, Math.abs(low), Math.abs(high)),
	);
	const breaks = (discontinuities ?? [])
		.filter((value) => value >= low && value <= high)
		.sort((a, b) => a - b);

	const spans: [number, number][] = [];
	let start = low;
	for (const value of breaks) {
		if (value - clearance > start) spans.push([start, value - clearance]);
		start = value + clearance;
	}
	if (high > start) spans.push([start, high]);
	if (spans.length === 0) spans.push([low, high]);

	if (from <= to) return spans;
	return spans.reverse().map(([a, b]) => [b, a]);
}

/**
 * Samples a data-space curve into continuous runs, in **data** coordinates.
 *
 * The shared engine behind `functionGraph`, `parametricGraph`, `polarGraph`
 * and the graph annotations. It returns data points rather than scene points
 * so an annotation can close a run against a baseline before mapping.
 *
 * @example
 * ```ts
 * import { createCartesianCoords, sampleRuns } from "@sophistry/core";
 *
 * const coords = createCartesianCoords({
 * 	xRange: [-3, 3],
 * 	yRange: [-2, 2],
 * 	width: 6,
 * 	height: 4,
 * 	center: { x: 0, y: 0 },
 * });
 * const runs = sampleRuns(coords, (x) => ({ x, y: 1 / x }), -3, 3, { discontinuities: [0] });
 * // two runs, one either side of the pole
 * ```
 *
 * @param coords - The coordinate system (its ranges set the clip band and the jump scale).
 * @param curve - Parameter to data point.
 * @param from - Start of the parameter domain.
 * @param to - End of the parameter domain.
 * @param options - See {@link CurveSampling}.
 * @returns The continuous runs, each with at least two points, in data coordinates.
 *
 * @category Coordinate systems & graphs
 */
export function sampleRuns(
	coords: CoordinateSystem,
	curve: (t: number) => Point,
	from: number,
	to: number,
	options: CurveSampling = {},
): Point[][] {
	const total = Math.max(2, Math.round(options.samples ?? DEFAULT_SAMPLES));
	const threshold = options.jumpThreshold ?? DEFAULT_JUMP_THRESHOLD;
	const band =
		options.clip === false
			? null
			: clipBand(coords, options.clipPadding ?? DEFAULT_CLIP_PADDING);
	const extent = {
		x: extentOf(coords.xRange()),
		y: extentOf(coords.yRange()),
	};
	const span = Math.abs(to - from);

	const runs: Point[][] = [];
	let run: Point[] = [];
	const flush = () => {
		if (run.length > 1) runs.push(run);
		run = [];
	};

	for (const [a, b] of domains(from, to, options.discontinuities)) {
		// Sample density follows each sub-domain's share of the whole, so naming a
		// discontinuity doesn't quietly multiply the work.
		const count =
			span === 0
				? total
				: Math.max(2, Math.round((Math.abs(b - a) / span) * total));
		// With few samples a plain line steps further than the threshold between
		// neighbours; a step is only a jump when it is well beyond the nominal one.
		const jumpLimit = Math.max(threshold, JUMP_NOMINAL_STEPS / count);
		let previous: { t: number; at: Point; inside: boolean } | null = null;

		for (let i = 0; i <= count; i++) {
			const t = a + ((b - a) * i) / count;
			const at = curve(t);
			if (!isFinitePoint(at)) {
				flush();
				previous = null;
				continue;
			}
			const inside = !band || within(band, at);

			if (inside) {
				if (band && previous && !previous.inside) {
					run.push(curve(crossing(curve, band, t, previous.t)));
				} else if (
					previous?.inside &&
					jumped(previous.at, at, extent, jumpLimit)
				) {
					flush();
				}
				run.push(at);
			} else if (band && previous?.inside) {
				run.push(curve(crossing(curve, band, previous.t, t)));
				flush();
			} else {
				flush();
				// Two samples outside can still straddle a corner of the area.
				if (band && previous && !jumped(previous.at, at, extent, jumpLimit)) {
					const through = crossThrough(band, previous.at, at);
					if (through) runs.push(through);
				}
			}
			previous = { t, at, inside };
		}
		flush();
	}
	return runs;
}

function nearly(a: number, b: number): boolean {
	return Math.abs(a - b) <= 1e-9 * (1 + Math.abs(a) + Math.abs(b));
}

/** Polylines clipped to the band, segment by segment (a corner on the edge stays exact). */
export function clipRuns(band: Band | null, runs: Point[][]): Point[][] {
	if (!band) return runs;
	const clipped: Point[][] = [];
	let current: Point[] = [];
	const flush = () => {
		if (current.length > 1) clipped.push(current);
		current = [];
	};
	for (const run of runs) {
		for (let i = 0; i + 1 < run.length; i++) {
			const a = run[i];
			const b = run[i + 1];
			const through = crossThrough(band, a, b);
			if (!through) {
				flush();
				continue;
			}
			const start =
				nearly(through[0].x, a.x) && nearly(through[0].y, a.y) ? a : through[0];
			const end =
				nearly(through[1].x, b.x) && nearly(through[1].y, b.y) ? b : through[1];
			const last = current[current.length - 1];
			if (!last || !nearly(last.x, start.x) || !nearly(last.y, start.y)) {
				flush();
				current.push(start);
			}
			current.push(end);
		}
		flush();
	}
	return clipped;
}
