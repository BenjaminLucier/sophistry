/**
 * The data-space half of `functionGraph`'s discontinuity marks and step mode:
 * where the open and closed dots go, and the exact corners of a staircase.
 * Everything here is in **data** coordinates; `function-graph.ts` clips the
 * runs, maps them through the coordinate system and draws them.
 */

import type { Point } from "../geometry/index.js";

/** Fraction of the domain either side of a point at which a one-sided limit is read. */
const LIMIT_REACH = 1e-7;
/** Fraction of a domain's width within which two inputs are the same step edge. */
const EDGE_TOLERANCE = 1e-9;
/** The step width used when none, or a useless one, is given. */
const DEFAULT_STEP_WIDTH = 1;

/**
 * How a dot is drawn at the end of a curve or on one side of a jump.
 *
 * @category Coordinate systems & graphs
 */
export type GraphMarker = "open" | "closed" | "none";

/**
 * A dot at a data point of a graph.
 *
 * @category Coordinate systems & graphs
 */
export interface GraphPoint {
	/** Input, in data units. */
	x: number;
	/** Output, in data units. */
	y: number;
	/**
	 * An open dot (the value is excluded) rather than a filled one.
	 * @default false
	 */
	open?: boolean;
}

/**
 * A jump in a graph: the curve breaks at `x`, and each side's limit gets a dot.
 *
 * @category Coordinate systems & graphs
 */
export interface GraphJump {
	/** Input where the curve jumps, in data units. */
	x: number;
	/**
	 * The dot at the limit from the left.
	 * @default "open"
	 */
	left?: GraphMarker;
	/**
	 * The dot at the limit from the right.
	 * @default "closed"
	 */
	right?: GraphMarker;
}

/**
 * A jump's input alone (default markers) or with its markers.
 *
 * @category Coordinate systems & graphs
 */
export type GraphJumpInput = number | GraphJump;

/**
 * Where a staircase holds each value: `"after"` holds `f(edge)` from an edge
 * to the next (a CDF), `"before"` holds `f(next edge)` back to it (a ceiling),
 * `"center"` holds `f(breakpoint)` between the midpoints to its neighbours.
 *
 * @category Coordinate systems & graphs
 */
export type StepSide = "after" | "before" | "center";

/** One dot, in data coordinates. */
export interface DataMarker {
	at: Point;
	open: boolean;
}

/** The input range of a graph, low to high. */
export interface Span {
	low: number;
	high: number;
}

/** The inputs the curve is broken at, sorted and unique. */
export function breakInputs(
	holes: readonly number[] | undefined,
	jumps: readonly GraphJumpInput[] | undefined,
): number[] {
	const inputs = [
		...(holes ?? []),
		...(jumps ?? []).map((jump) => (typeof jump === "number" ? jump : jump.x)),
	].filter(Number.isFinite);
	return [...new Set(inputs)].sort((a, b) => a - b);
}

/** The limit of `f` approaching `x` from one side, or NaN when it has none there. */
export function limitFrom(
	f: (x: number) => number,
	x: number,
	side: "left" | "right",
	span: Span,
): number {
	const reach = Math.max(
		(span.high - span.low) * LIMIT_REACH,
		Math.abs(x) * 1e-12,
		Number.EPSILON,
	);
	const y = f(side === "left" ? x - reach : x + reach);
	return Number.isFinite(y) ? y : Number.NaN;
}

/** The limits of the curve from the left and the right of `x`; NaN on the side past an end of the domain. */
function limitsAt(
	f: (x: number) => number,
	x: number,
	span: Span,
): [left: number, right: number] {
	return [
		x > span.low ? limitFrom(f, x, "left", span) : Number.NaN,
		x < span.high ? limitFrom(f, x, "right", span) : Number.NaN,
	];
}

/** The value `f` approaches at `x` from inside `span`: the one-sided limits agree, or only one side has one. */
export function limitAt(
	f: (x: number) => number,
	x: number,
	span: Span,
): number {
	const [left, right] = limitsAt(f, x, span);
	if (Number.isNaN(left)) return right;
	if (Number.isNaN(right)) return left;
	// Reading the two sides a hair out and averaging cancels the first-order error.
	return Math.abs(left - right) <= 1e-5 * (1 + Math.abs(left) + Math.abs(right))
		? (left + right) / 2
		: left;
}

function inside(x: number, span: Span): boolean {
	return x >= span.low && x <= span.high;
}

function marker(x: number, y: number, open: boolean): DataMarker | null {
	return Number.isFinite(x) && Number.isFinite(y)
		? { at: { x, y }, open }
		: null;
}

/** An open dot at each hole: `(x, lim f)`. Holes outside the domain are skipped. */
export function holeMarkers(
	f: (x: number) => number,
	holes: readonly number[] | undefined,
	span: Span,
): DataMarker[] {
	const markers: DataMarker[] = [];
	for (const x of holes ?? []) {
		if (!inside(x, span)) continue;
		const dot = marker(x, limitAt(f, x, span), true);
		if (dot) markers.push(dot);
	}
	return markers;
}

/** A dot per entry of `points`, filled unless the entry says `open`. */
export function pointMarkers(
	points: readonly GraphPoint[] | undefined,
	span: Span,
): DataMarker[] {
	const markers: DataMarker[] = [];
	for (const point of points ?? []) {
		if (!inside(point.x, span)) continue;
		const dot = marker(point.x, point.y, point.open === true);
		if (dot) markers.push(dot);
	}
	return markers;
}

/** A filled dot on the curve at each input of `filled`. */
export function filledMarkers(
	f: (x: number) => number,
	filled: readonly number[] | undefined,
	span: Span,
): DataMarker[] {
	const markers: DataMarker[] = [];
	for (const x of filled ?? []) {
		if (!inside(x, span)) continue;
		const y = f(x);
		const dot = marker(x, Number.isFinite(y) ? y : limitAt(f, x, span), false);
		if (dot) markers.push(dot);
	}
	return markers;
}

/** The two dots of a jump with limits `left` and `right`. */
function jumpMarkers(
	x: number,
	left: number,
	right: number,
	jump: Omit<GraphJump, "x">,
	defaults: readonly [GraphMarker, GraphMarker] = ["open", "closed"],
): DataMarker[] {
	const leftMarker = jump.left ?? defaults[0];
	const rightMarker = jump.right ?? defaults[1];
	const markers: DataMarker[] = [];
	if (leftMarker !== "none") {
		const dot = marker(x, left, leftMarker === "open");
		if (dot) markers.push(dot);
	}
	if (rightMarker !== "none") {
		const dot = marker(x, right, rightMarker === "open");
		if (dot) markers.push(dot);
	}
	return markers;
}

/** The dots at the one-sided limits of each jump of a continuous curve. */
export function curveJumpMarkers(
	f: (x: number) => number,
	jumps: readonly GraphJumpInput[] | undefined,
	span: Span,
): DataMarker[] {
	const markers: DataMarker[] = [];
	for (const input of jumps ?? []) {
		const jump = typeof input === "number" ? { x: input } : input;
		if (!inside(jump.x, span)) continue;
		const [left, right] = limitsAt(f, jump.x, span);
		markers.push(...jumpMarkers(jump.x, left, right, jump));
	}
	return markers;
}

/** The dot at one end of the domain, at the curve's value (or limit) there. */
export function endMarker(
	f: (x: number) => number,
	kind: GraphMarker | undefined,
	x: number,
	side: "left" | "right",
	span: Span,
): DataMarker[] {
	if (kind === undefined || kind === "none") return [];
	const y = f(x);
	const value = Number.isFinite(y) ? y : limitFrom(f, x, side, span);
	const dot = marker(x, value, kind === "open");
	return dot ? [dot] : [];
}

/* ------------------------------------------------------------- steps */

/** Options of a staircase. */
export interface StepOptions {
	side: StepSide;
	/** The inputs the value changes at. Default: every multiple of `width`. */
	breaks?: readonly number[];
	/** Spacing of the default breakpoints. */
	width?: number;
	/** Join neighbouring plateaus with vertical risers. */
	risers: boolean;
}

/** One level of a staircase: `level` held from `from` to `to` (`from < to`). */
export interface Plateau {
	from: number;
	to: number;
	level: number;
}

function breakpoints(span: Span, options: StepOptions): number[] {
	if (options.breaks) {
		return [...new Set(options.breaks.filter(Number.isFinite))].sort(
			(a, b) => a - b,
		);
	}
	const width =
		options.width !== undefined && options.width > 0
			? options.width
			: DEFAULT_STEP_WIDTH;
	const first = Math.ceil(span.low / width);
	const last = Math.floor(span.high / width);
	const points: number[] = [];
	for (let k = first; k <= last; k++) points.push(k * width);
	return points;
}

/**
 * The plateaus of the staircase of `f` over `span`, left to right. Each level
 * is one exact evaluation of `f`, so a corner sits exactly on its breakpoint.
 */
export function stepPlateaus(
	f: (x: number) => number,
	span: Span,
	options: StepOptions,
): Plateau[] {
	const { low, high } = span;
	if (!(high > low) || !Number.isFinite(high - low)) return [];
	const points = breakpoints(span, options);
	const tolerance = (high - low) * EDGE_TOLERANCE;

	if (options.side === "center") {
		const centres = points.filter((x) => x >= low && x <= high);
		if (centres.length === 0) {
			return [{ from: low, to: high, level: f((low + high) / 2) }];
		}
		const edges = [low];
		for (let i = 1; i < centres.length; i++) {
			edges.push((centres[i - 1] + centres[i]) / 2);
		}
		edges.push(high);
		return centres
			.map((centre, i) => ({
				from: edges[i],
				to: edges[i + 1],
				level: f(centre),
			}))
			.filter((plateau) => plateau.to - plateau.from > tolerance);
	}

	const edges = [low];
	for (const x of points) {
		if (x > low + tolerance && x < high - tolerance) edges.push(x);
	}
	edges.push(high);
	const plateaus: Plateau[] = [];
	for (let i = 0; i + 1 < edges.length; i++) {
		const level = f(options.side === "after" ? edges[i] : edges[i + 1]);
		plateaus.push({ from: edges[i], to: edges[i + 1], level });
	}
	return plateaus;
}

/** The staircase's outline as runs in data coordinates, left to right. */
export function plateauRuns(
	plateaus: readonly Plateau[],
	risers: boolean,
): Point[][] {
	const runs: Point[][] = [];
	let run: Point[] = [];
	const flush = () => {
		if (run.length > 1) runs.push(run);
		run = [];
	};
	for (const plateau of plateaus) {
		if (!Number.isFinite(plateau.level)) {
			flush();
			continue;
		}
		const start = { x: plateau.from, y: plateau.level };
		const end = { x: plateau.to, y: plateau.level };
		if (!risers) flush();
		run.push(start, end);
	}
	flush();
	return runs;
}

/**
 * The dots at the joins of a staircase. `jumps` is `true` for every join where
 * the level changes, or a list of inputs (with their own markers) to mark
 * whether the level changes there or not. The default markers follow the
 * side: `"before"` closes the left and opens the right, the others the reverse.
 */
export function stepJumpMarkers(
	plateaus: readonly Plateau[],
	jumps: boolean | readonly GraphJumpInput[] | undefined,
	side: StepSide,
	span: Span,
): DataMarker[] {
	if (!jumps) return [];
	const defaults: readonly [GraphMarker, GraphMarker] =
		side === "before" ? ["closed", "open"] : ["open", "closed"];
	const tolerance = (span.high - span.low) * EDGE_TOLERANCE;
	const markers: DataMarker[] = [];
	for (let i = 0; i + 1 < plateaus.length; i++) {
		const left = plateaus[i];
		const right = plateaus[i + 1];
		const x = left.to;
		let jump: Omit<GraphJump, "x"> | undefined;
		if (jumps === true) {
			if (left.level !== right.level) jump = {};
		} else {
			for (const input of jumps) {
				const entry = typeof input === "number" ? { x: input } : input;
				if (Math.abs(entry.x - x) <= tolerance) jump = entry;
			}
		}
		if (jump) {
			markers.push(...jumpMarkers(x, left.level, right.level, jump, defaults));
		}
	}
	return markers;
}
