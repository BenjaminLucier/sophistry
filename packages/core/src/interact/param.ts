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
			if (hi === lo) t = 0;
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
