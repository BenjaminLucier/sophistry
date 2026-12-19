/**
 * Drag projections: what is being dragged (a point, number, angle or path
 * parameter). `pointParam` is the identity. `pathParam` and `alongPath` look the
 * same on screen; the first writes `t`, the second a `Point`.
 */

import type { ArcTable, Point, Polyline } from "../geometry/index.js";
import { pointAtT } from "../geometry/index.js";
import type {
	NumberConstraint,
	Readable,
	TrackScale,
} from "../reactive/index.js";
import { isReadable } from "../reactive/index.js";
import {
	decimalPlaces,
	gridPoint,
	roundTo,
	snapToStep,
} from "../reactive/snap.js";
import { arcTableFor, closestPointOnTable } from "./constrain.js";
import type { DragParam } from "./drag.js";

export { snapToStep };

/**
 * A polyline given outright, or one that changes (an animating graph): a
 * `Readable` or a getter, read afresh on every move.
 *
 * @category Interaction
 */
export type LineSource = Polyline | Readable<Polyline> | (() => Polyline);

function readLine(line: LineSource): Polyline {
	if (typeof line === "function") return line();
	if (isReadable(line)) return (line as Readable<Polyline>).peek();
	return line;
}

/** Wraps into `(−π, π]`, the shortest way round. */
function wrap(angle: number): number {
	return angle - 2 * Math.PI * Math.floor((angle + Math.PI) / (2 * Math.PI));
}

/**
 * The grid point `count` steps from `value` in the direction `sign`: the
 * nearest one beyond `value` when it sits between points, so one key press is
 * one snap.
 */
function stepOnGrid(
	value: number,
	sign: 1 | -1,
	step: number,
	from: number,
	count = 1,
): number {
	const position = (value - from) / step;
	const nearest = Math.round(position);
	const onGrid = Math.abs(position - nearest) < 1e-9;
	const index = onGrid
		? nearest + sign * count
		: (sign > 0 ? Math.ceil(position) : Math.floor(position)) +
			sign * (count - 1);
	return gridPoint(index, step, from);
}

/** Whole grid steps an arrow key of `amount` is worth: at least one. */
function stepCount(amount: number, step: number): number {
	return Math.max(1, Math.round(amount / step));
}

/** `value + sign * amount` without float noise in the sum. */
/** @internal */
export function addAmount(value: number, sign: 1 | -1, amount: number): number {
	const places = Math.max(
		decimalPlaces(amount),
		Math.min(decimalPlaces(value), 12),
	);
	return roundTo(value + sign * amount, places);
}

function quantize(value: number, step: number | undefined): number {
	return step && step > 0 ? snapToStep(value, step) : value;
}

/**
 * Snaps `value` to `lo + k * step`, counting steps from `lo` so `lo` is always
 * reachable, then clamps into the range so rounding never overshoots `hi`.
 * Unclamped params snap but are not clamped.
 */
function quantizeRange(
	lo: number,
	hi: number,
	value: number,
	step: number | undefined,
	clamped: boolean,
): number {
	if (!step || !(step > 0)) return value;
	const snapped = snapToStep(value, step, lo);
	if (!clamped) return snapped;
	const min = Math.min(lo, hi);
	const max = Math.max(lo, hi);
	return Math.min(max, Math.max(min, snapped));
}

/**
 * The identity: the value *is* the position. `draggable`'s default, and the
 * case every constraint in `constrain.ts` was written against.
 *
 * @returns A {@link DragParam} over {@link Point}.
 *
 * @category Interaction
 */
export function pointParam(): DragParam<Point> {
	return {
		toValue: (at) => at,
		toPoint: (value) => value,
	};
}

/** @category Interaction */
export interface AngleParamOptions {
	/**
	 * How far from the pivot the handle sits, for the value → point direction.
	 * In local scene units. Defaults to wherever the grab began, which is what a
	 * handle on a ring wants and costs nothing to measure.
	 */
	radius?: number;
	/**
	 * Snap to a multiple of this many radians. Also the arrow-key step: one key
	 * press is one snap.
	 */
	step?: number;
	/**
	 * Snap to the nearest of these angles in radians (each also matches one full
	 * turn either side), instead of to multiples of `step`. An arrow key moves to
	 * the next listed angle.
	 */
	snapTo?: number[];
	/** Keep the angle within `[min, max]` radians, after unwrapping (so a range beyond ±π is allowed). */
	clamp?: [number, number];
}

const TURN = 2 * Math.PI;

/** The listed angle (plus whole turns) closest to `angle`. */
function nearestAngle(angle: number, angles: readonly number[]): number {
	let best = angle;
	let bestGap = Number.POSITIVE_INFINITY;
	for (const listed of angles) {
		const candidate = listed + Math.round((angle - listed) / TURN) * TURN;
		const gap = Math.abs(candidate - angle);
		if (gap < bestGap) {
			best = candidate;
			bestGap = gap;
		}
	}
	return best;
}

/** The next listed angle strictly past `angle` in the direction `sign`. */
function nextAngle(
	angle: number,
	sign: 1 | -1,
	angles: readonly number[],
): number {
	let best = angle;
	let bestGap = Number.POSITIVE_INFINITY;
	for (const listed of angles) {
		const turns = Math.round((angle - listed) / TURN);
		for (const k of [turns - 1, turns, turns + 1]) {
			const candidate = listed + k * TURN;
			const gap = (candidate - angle) * sign;
			if (gap > 1e-9 && gap < bestGap) {
				best = candidate;
				bestGap = gap;
			}
		}
	}
	return best;
}

/**
 * Drag to radians about `pivot`, for rotation handles. Turns accumulate (three
 * laps is about 6π), measured counter-clockwise from +x. Use one instance per
 * handle.
 *
 * @param pivot - The point the handle rotates about, in local units.
 * @param options - Radius, snap step, snap angles and clamp; see {@link AngleParamOptions}.
 * @returns A {@link DragParam} whose value is the angle in radians.
 *
 * @category Interaction
 */
export function angleParam(
	pivot: Point,
	options: AngleParamOptions = {},
): DragParam<number> {
	let session: Point | null = null;
	let base = 0;
	let previous = 0;
	let total = 0;
	let radius = options.radius ?? 1;

	return {
		toValue(at, ctx) {
			if (session !== ctx.start) {
				session = ctx.start;
				base = ctx.origin;
				// The first proposed point is `toPoint(origin)`, whose angle is the
				// origin whatever the radius — so seeding the unwrap with the origin
				// itself makes the opening frame a zero delta and keeps the radius
				// out of the accumulation entirely.
				previous = ctx.origin;
				total = 0;
				if (options.radius === undefined) {
					const grabbed = Math.hypot(
						ctx.start.x - pivot.x,
						ctx.start.y - pivot.y,
					);
					radius = grabbed > 0 ? grabbed : 1;
				}
			}
			const raw = Math.atan2(at.y - pivot.y, at.x - pivot.x);
			total += wrap(raw - previous);
			previous = raw;

			let angle = base + total;
			angle =
				options.snapTo && options.snapTo.length > 0
					? nearestAngle(angle, options.snapTo)
					: quantize(angle, options.step);
			if (options.clamp) {
				angle = Math.min(options.clamp[1], Math.max(options.clamp[0], angle));
			}
			return angle;
		},
		toPoint: (value) => ({
			x: pivot.x + radius * Math.cos(value),
			y: pivot.y + radius * Math.sin(value),
		}),
		step: options.step,
		range: options.clamp,
		valueText: (value) =>
			`${Number(((value * 180) / Math.PI).toFixed(1))} degrees`,
		nudge(value, direction, amount) {
			// Left and Up turn counter-clockwise (the angle grows), Right and
			// Down clockwise: the keys move along the arc, not in screen x/y.
			const sign = direction.y - direction.x > 0 ? 1 : -1;
			const snaps = options.snapTo && options.snapTo.length > 0;
			let target: number;
			if (snaps) {
				target = nextAngle(value, sign, options.snapTo as number[]);
			} else if (options.step && options.step > 0) {
				const count = stepCount(amount, options.step);
				target = stepOnGrid(value, sign, options.step, 0, count);
			} else {
				target = addAmount(value, sign, amount);
			}
			return options.clamp
				? Math.min(options.clamp[1], Math.max(options.clamp[0], target))
				: target;
		},
	};
}

/** @category Interaction */
export interface ScalarParamOptions {
	/**
	 * The values at `from` and at `to`. Without one, the range of the track
	 * being dragged (`track(value, { range })`), else `[0, 1]`.
	 */
	range?: [number, number];
	/**
	 * Snap to `range[0] + k * step`, in value units rather than in distance; never
	 * past the range when clamped. Also the arrow-key step: one key press is one
	 * snap. Without it, the dragged track's step, else a key press moves a
	 * twentieth of the range. With `scale: "log"` the step is a factor.
	 */
	step?: number;
	/**
	 * Keep the value between the endpoints.
	 * @default true
	 */
	clamp?: boolean;
	/**
	 * How the segment maps to values: `"log"` spaces the values geometrically
	 * (the segment's middle is the geometric mean), which needs a positive
	 * range. Without one, the dragged track's scale, else `"linear"`.
	 */
	scale?: TrackScale;
}

/**
 * Drag → a number along the segment `from`→`to`. The slider, and the thing a
 * scrubber is built from: point the value at a timeline's `t` and the scene
 * scrubs because the timeline reads the same cell.
 *
 * `range`, `step` and `scale` left out are taken from the track the param is
 * dragging (`draggable(track(1, { range: [1, 10], step: 1 }), { param })`), so a
 * value's constraint is stated once, on the track. The track's range may be a
 * `Readable`; it is read on every move. Use one instance per handle.
 *
 * Off-axis pointer movement is projected onto the segment rather than ignored,
 * so the knob keeps up with a finger that wanders — the behaviour every native
 * slider has and the one people miss immediately when it is absent.
 *
 * @param from - The segment's start, in local scene units (value `range[0]`).
 * @param to - The segment's end, in local scene units (value `range[1]`).
 * @param options - Value range, snap step and clamping; see {@link ScalarParamOptions}.
 * @returns A {@link DragParam} whose value is a number.
 *
 * @category Interaction
 */
export function scalarParam(
	from: Point,
	to: Point,
	options: ScalarParamOptions = {},
): DragParam<number> {
	let inherited: NumberConstraint | undefined;
	const clamped = options.clamp ?? true;
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const lengthSquared = dx * dx + dy * dy;

	const limit = (t: number) => (clamped ? Math.min(1, Math.max(0, t)) : t);
	const bounds = (): [number, number] => {
		if (options.range) return options.range;
		const own = inherited?.range.peek();
		return own ? [own[0], own[1]] : [0, 1];
	};
	const stepNow = (): number | undefined => {
		const value = options.step ?? inherited?.step.peek();
		return value && value > 0 ? value : undefined;
	};
	/**
	 * The dragged track's constraint when it moves between stops and the param
	 * has no range of its own: stops sit evenly along the segment.
	 */
	const stopped = (): NumberConstraint | undefined =>
		!options.range && inherited?.stops.peek() ? inherited : undefined;
	/** Geometric spacing needs a positive range; anything else is linear. */
	const logged = (lo: number, hi: number): boolean =>
		(options.scale ?? inherited?.scale) === "log" && lo > 0 && hi > 0;

	return {
		inherit(constraint) {
			inherited = constraint;
		},
		toValue(at) {
			const [lo, hi] = bounds();
			// A degenerate segment has no direction to project onto; answering with
			// the low end is the only choice that is not a NaN.
			if (lengthSquared === 0) return lo;
			const t = limit(
				((at.x - from.x) * dx + (at.y - from.y) * dy) / lengthSquared,
			);
			const onStops = stopped();
			if (onStops) return onStops.valueAt(t);
			const step = stepNow();
			if (logged(lo, hi)) {
				const value = lo * (hi / lo) ** t;
				if (!step || step <= 1) return value;
				const snapped = Number(
					(
						lo *
						step ** Math.round(Math.log(value / lo) / Math.log(step))
					).toPrecision(12),
				);
				return clamped
					? Math.min(Math.max(lo, hi), Math.max(Math.min(lo, hi), snapped))
					: snapped;
			}
			return quantizeRange(lo, hi, lo + (hi - lo) * t, step, clamped);
		},
		toPoint(value) {
			const [lo, hi] = bounds();
			let t: number;
			const onStops = stopped();
			if (onStops) t = limit(onStops.position(value));
			else if (hi === lo) t = 0;
			else if (logged(lo, hi))
				t = limit(Math.log(value / lo) / Math.log(hi / lo));
			else t = limit((value - lo) / (hi - lo));
			return { x: from.x + dx * t, y: from.y + dy * t };
		},
		get step() {
			const [lo, hi] = bounds();
			return stepNow() ?? Math.abs(hi - lo) / 20;
		},
		get range() {
			const [lo, hi] = bounds();
			return [Math.min(lo, hi), Math.max(lo, hi)] as const;
		},
		orientation: Math.abs(dx) >= Math.abs(dy) ? "horizontal" : "vertical",
		nudge(value, direction, amount) {
			const [lo, hi] = bounds();
			// Along the segment the value grows towards `to` (or away from it when
			// the range runs backwards); keys across it do nothing.
			const along =
				(direction.x * dx + direction.y * dy) * (Math.sign(hi - lo) || 1);
			if (Math.abs(along) < 1e-9 * Math.sqrt(lengthSquared)) return value;
			const sign = along > 0 ? 1 : -1;
			const onStops = stopped();
			if (onStops) return onStops.neighbourStop(value, sign);
			const keyStep = stepNow();
			let next: number;
			if (logged(lo, hi)) {
				// A key moves one factor (the step), or a twentieth of the range's ratio.
				const factor = keyStep && keyStep > 1 ? keyStep : (hi / lo) ** (1 / 20);
				const moved = sign > 0 ? value * factor : value / factor;
				next = keyStep && keyStep > 1 ? Number(moved.toPrecision(12)) : moved;
			} else {
				next = keyStep
					? stepOnGrid(value, sign, keyStep, lo, stepCount(amount, keyStep))
					: addAmount(value, sign, amount);
			}
			if (!clamped) return next;
			return Math.min(Math.max(lo, hi), Math.max(Math.min(lo, hi), next));
		},
	};
}

/**
 * Drag → normalized arc-length position along a polyline.
 *
 * The projection is the same one `alongPath` performs; only the value differs.
 * See this module's header for which to reach for. `line` may be a `Readable` or a getter,
 * so a point can be dragged along a curve that is itself animating; the arc
 * table is memoised on the polyline's identity, so a still curve measures once.
 *
 * @param line - The polyline (or a `Readable` or getter for one), in local scene units.
 * @returns A {@link DragParam} whose value is the normalized arc-length `t`, 0 at
 * the start of the line and 1 at its end.
 *
 * @category Interaction
 */
export function pathParam(line: LineSource): DragParam<number> {
	const table = (): ArcTable => arcTableFor(readLine(line));
	return {
		toValue: (at) => closestPointOnTable(table(), at).t,
		toPoint: (value) => pointAtT(table(), value),
		range: [0, 1],
	};
}

/* ------------------------------------------------------------ in data space */

/** @category Interaction */
export interface GraphParamOptions {
	/**
	 * Keep `x` within `[min, max]`. Unbounded without it.
	 */
	range?: [number, number];
	/**
	 * Snap `x` to `range[0] + k * step` (to `k * step` without a range), and
	 * move it by this much per arrow key. Without it, a key press moves a
	 * twentieth of the range, or 0.25 on an unbounded one.
	 */
	step?: number;
}

/**
 * Drag a point along the graph `y = f(x)`: the value is `x`, the point is
 * `(x, f(x))`. The pointer sets `x` and `f` sets where the point sits, so a
 * handle follows the curve however the pointer wanders. Written in the units
 * the node lives in: inside axes, data units.
 *
 * Arrow keys step `x` by `step` (left and down decrease it, right and up
 * increase it).
 *
 * @example
 * ```ts
 * import { dot, draggable, graphParam, track } from "@sophistry/core";
 *
 * const x = track(1);
 * const f = (t: number) => t * t;
 * const handle = dot.create({
 * 	center: { x: 1, y: f(1) },
 * 	label: "point on the parabola",
 * 	...draggable(x, { param: graphParam(f, { range: [-2, 2], step: 0.1 }) }),
 * });
 * ```
 *
 * @param f - The graph, in the units the node is placed in.
 * @param options - Range and step; see {@link GraphParamOptions}.
 * @returns A {@link DragParam} whose value is `x`.
 *
 * @category Interaction
 */
export function graphParam(
	f: (x: number) => number,
	options: GraphParamOptions = {},
): DragParam<number> {
	const range = options.range;
	const lo = range ? Math.min(range[0], range[1]) : Number.NEGATIVE_INFINITY;
	const hi = range ? Math.max(range[0], range[1]) : Number.POSITIVE_INFINITY;
	const keyStep = options.step && options.step > 0 ? options.step : undefined;
	const limit = (x: number) => Math.min(hi, Math.max(lo, x));
	const from = range ? lo : 0;
	return {
		toValue(at) {
			const x = Number.isFinite(at.x) ? limit(at.x) : range ? lo : 0;
			return keyStep ? limit(snapToStep(x, keyStep, from)) : x;
		},
		toPoint: (x) => ({ x, y: f(x) }),
		step: keyStep ?? (range ? (hi - lo) / 20 : undefined),
		nudge(value, direction, amount) {
			const along = direction.x !== 0 ? direction.x : direction.y;
			if (along === 0) return value;
			const sign = along > 0 ? 1 : -1;
			const next = keyStep
				? stepOnGrid(value, sign, keyStep, from, stepCount(amount, keyStep))
				: addAmount(value, sign, amount);
			return limit(next);
		},
	};
}

/** @category Interaction */
export interface CurveParamOptions {
	/**
	 * Snap `t` to `t0 + k * step`, and move it by this much per arrow key.
	 * Without it, a key press moves a fiftieth of the parameter range.
	 */
	step?: number;
	/**
	 * How many samples the nearest-point search starts from; raise it for a
	 * curve that winds closely on itself.
	 * @default 240
	 */
	samples?: number;
}

/** A point's squared distance to another. */
function distanceSquared(a: Point, b: Point): number {
	return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

const GOLDEN = (Math.sqrt(5) - 1) / 2;

/**
 * Drag a point along any parametric curve by its own parameter: the value is
 * `t` in `[t0, t1]`, the point is `curve(t)`. The pointer is projected onto
 * the curve by a nearest-`t` search (a coarse scan, then a golden-section
 * refinement), so the handle stays on the curve whichever way it is pulled.
 * Where the curve crosses itself or comes back close to itself, the nearest
 * branch wins. Written in the units the node lives in: inside axes, data
 * units.
 *
 * Arrow keys move `t` along the way the key points (the sign of the key
 * direction against the curve's velocity).
 *
 * @example
 * ```ts
 * import { dot, draggable, curveParam, track } from "@sophistry/core";
 *
 * const t = track(0);
 * const lissajous = (s: number) => ({ x: Math.sin(3 * s), y: Math.sin(2 * s) });
 * const handle = dot.create({
 * 	center: lissajous(0),
 * 	label: "point on the curve",
 * 	...draggable(t, { param: curveParam(lissajous, [0, 2 * Math.PI]) }),
 * });
 * ```
 *
 * @param curve - The curve `t => { x, y }`.
 * @param span - The parameter's `[t0, t1]`.
 * @param options - Step and search resolution; see {@link CurveParamOptions}.
 * @returns A {@link DragParam} whose value is `t`.
 *
 * @category Interaction
 */
export function curveParam(
	curve: (t: number) => Point,
	span: [number, number],
	options: CurveParamOptions = {},
): DragParam<number> {
	const lo = Math.min(span[0], span[1]);
	const hi = Math.max(span[0], span[1]);
	const samples = Math.max(8, Math.floor(options.samples ?? 240));
	const keyStep = options.step && options.step > 0 ? options.step : undefined;
	const limit = (t: number) => Math.min(hi, Math.max(lo, t));
	const at = (index: number) => lo + ((hi - lo) * index) / samples;

	const nearest = (target: Point): number => {
		let best = lo;
		let bestIndex = 0;
		let bestGap = Number.POSITIVE_INFINITY;
		for (let i = 0; i <= samples; i++) {
			const point = curve(at(i));
			if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
			const gap = distanceSquared(point, target);
			if (gap < bestGap) {
				bestGap = gap;
				best = at(i);
				bestIndex = i;
			}
		}
		let left = at(Math.max(0, bestIndex - 1));
		let right = at(Math.min(samples, bestIndex + 1));
		const gapAt = (t: number) => {
			const point = curve(t);
			return Number.isFinite(point.x) && Number.isFinite(point.y)
				? distanceSquared(point, target)
				: Number.POSITIVE_INFINITY;
		};
		let a = right - GOLDEN * (right - left);
		let b = left + GOLDEN * (right - left);
		let gapA = gapAt(a);
		let gapB = gapAt(b);
		for (let i = 0; i < 40 && right - left > (hi - lo) * 1e-12; i++) {
			if (gapA < gapB) {
				right = b;
				b = a;
				gapB = gapA;
				a = right - GOLDEN * (right - left);
				gapA = gapAt(a);
			} else {
				left = a;
				a = b;
				gapA = gapB;
				b = left + GOLDEN * (right - left);
				gapB = gapAt(b);
			}
		}
		const refined = (left + right) / 2;
		return gapAt(refined) <= bestGap ? refined : best;
	};

	return {
		toValue(point) {
			const t = limit(nearest(point));
			return keyStep ? limit(snapToStep(t, keyStep, lo)) : t;
		},
		toPoint: (t) => curve(limit(t)),
		step: keyStep ?? (hi - lo) / 50,
		nudge(value, direction, amount) {
			const h = (hi - lo) * 1e-4;
			const before = curve(limit(value - h));
			const after = curve(limit(value + h));
			const along =
				direction.x * (after.x - before.x) + direction.y * (after.y - before.y);
			if (!(Math.abs(along) > 0)) return value;
			const sign = along > 0 ? 1 : -1;
			const next = keyStep
				? stepOnGrid(value, sign, keyStep, lo, stepCount(amount, keyStep))
				: addAmount(value, sign, amount);
			return limit(next);
		},
	};
}

/** @category Interaction */
export interface LineParamOptions {
	/**
	 * Keep the value within `[min, max]`. Unbounded without it.
	 */
	range?: [number, number];
	/**
	 * Snap the value to `k * step`, and move it by this much per arrow key.
	 * Without it, a key press moves a tenth.
	 */
	step?: number;
}

/** A point, a getter for one, or one that moves. */
type MovingPoint = Point | Readable<Point> | (() => Point);

function readPoint(source: MovingPoint): Point {
	if (typeof source === "function") return source();
	if (isReadable(source)) return (source as Readable<Point>).peek();
	return source;
}

/**
 * Drag a point along a line: the value is `t` in `through + t * direction`.
 * With `direction` of length 1 it is the distance from `through`; with a
 * `direction` that is a step along the line (`{ x: 1, y: slope }`), `t` is
 * the `x` offset. The pointer is projected onto the line. Written in the
 * units the node lives in: inside axes, data units. `through` and
 * `direction` may move (a `Readable` or a getter): they are read afresh on
 * every move.
 *
 * Arrow keys move `t` the way the key points along the line.
 *
 * @example
 * ```ts
 * import { dot, draggable, lineParam, track } from "@sophistry/core";
 *
 * const offset = track(0);
 * const through = { x: 0, y: 1 };
 * const direction = { x: 1, y: 2 };
 * const handle = dot.create({
 * 	center: through,
 * 	label: "point on the line",
 * 	...draggable(offset, { param: lineParam(through, direction, { range: [-2, 2] }) }),
 * });
 * ```
 *
 * @param through - A point on the line.
 * @param direction - Which way `t` runs, and how far one unit of it goes.
 * @param options - Range and step; see {@link LineParamOptions}.
 * @returns A {@link DragParam} whose value is `t`.
 *
 * @category Interaction
 */
export function lineParam(
	through: MovingPoint,
	direction: MovingPoint,
	options: LineParamOptions = {},
): DragParam<number> {
	const range = options.range;
	const lo = range ? Math.min(range[0], range[1]) : Number.NEGATIVE_INFINITY;
	const hi = range ? Math.max(range[0], range[1]) : Number.POSITIVE_INFINITY;
	const keyStep = options.step && options.step > 0 ? options.step : undefined;
	const limit = (t: number) => Math.min(hi, Math.max(lo, t));
	return {
		toValue(at) {
			const origin = readPoint(through);
			const way = readPoint(direction);
			const length = way.x * way.x + way.y * way.y;
			// No direction to project onto: the point itself.
			if (length === 0) return limit(0);
			const t = limit(
				((at.x - origin.x) * way.x + (at.y - origin.y) * way.y) / length,
			);
			return keyStep ? limit(snapToStep(t, keyStep)) : t;
		},
		toPoint(t) {
			const origin = readPoint(through);
			const way = readPoint(direction);
			return { x: origin.x + way.x * t, y: origin.y + way.y * t };
		},
		step: keyStep ?? 0.1,
		nudge(value, key, amount) {
			const way = readPoint(direction);
			const along = key.x * way.x + key.y * way.y;
			if (!(Math.abs(along) > 0)) return value;
			const sign = along > 0 ? 1 : -1;
			const next = keyStep
				? stepOnGrid(value, sign, keyStep, 0, stepCount(amount, keyStep))
				: addAmount(value, sign, amount);
			return limit(next);
		},
	};
}
