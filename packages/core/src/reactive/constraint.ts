/**
 * The constraint a track puts on its own value: a range, a step grid, excluded
 * values and a scale, for numbers; per-axis ranges and steps and a list of
 * points to snap to, for points. `track` builds one from its options; this
 * module is the arithmetic and the readable surface.
 *
 * Two strengths of write exist. A *settled* write (`set`: a drag, a key, an
 * assignment, an animation landing) clamps, snaps to the step and avoids the
 * excluded values. A *frame* write (`setFrame`: the in-between samples of a
 * tween) only clamps, so a value gliding from 0 to 1 over a step of 0.25 is
 * not made to stair-step on the way and does not jump across an excluded
 * value, and the final landing is snapped.
 */

import type { Readable } from "./readable.js";
import { isReadable } from "./readable.js";
import { gridPoint, roundTo } from "./snap.js";

/**
 * A value given outright, or one that changes: a {@link Readable} (a `track`,
 * a `derive`).
 *
 * @category Reactivity
 */
export type Source<T> = T | Readable<T>;

/**
 * How a number track spaces its values.
 *
 * - `"linear"`: equal differences; a step is added.
 * - `"log"`: equal ratios; a step is a factor (`2` doubles, `10` is a decade),
 *   counted from the low end of the range, which must be positive.
 *
 * @category Reactivity
 */
export type TrackScale = "linear" | "log";

/**
 * The constraint options of a number track. Every option is optional, and
 * `range`, `step` and `exclude` may each be a {@link Readable}, so one track's
 * range can follow another's value.
 *
 * @example
 * ```ts
 * import { derive, track } from "@sophistry/core";
 *
 * const low = track(2, { range: [0, 10], step: 1 });
 * // Ordered handles: `high` may not go below `low`.
 * const high = track(8, { range: derive(low, (value) => [value, 10]), step: 1 });
 * ```
 *
 * @category Reactivity
 */
export interface NumberConstraintOptions {
	/**
	 * The values the track may hold, `[min, max]` inclusive. A range given
	 * backwards is read as if sorted. Without one the track is unbounded.
	 */
	range?: Source<readonly [number, number]>;
	/**
	 * The grid a settled value snaps to, counted from `range[0]` (from `0`
	 * without a range) so the low end is always on the grid. For
	 * `scale: "log"` the step is a factor greater than 1. A step of zero or less
	 * is ignored.
	 */
	step?: Source<number>;
	/** Values the track never settles on (for instance `[0]` for a divisor); a write there moves one step towards where it came from. */
	exclude?: Source<readonly number[]>;
	/**
	 * `"log"` makes steps ratios and tells bound controls to use
	 * {@link NumberConstraint.position} (a 0..1 slider position, even in log
	 * space).
	 * @default "linear"
	 */
	scale?: TrackScale;
}

/**
 * A per-axis value for a point track: one for `x`, one for `y`, either left
 * off to leave that axis free.
 *
 * @category Reactivity
 */
export interface AxisPair<T> {
	x?: Source<T>;
	y?: Source<T>;
}

/**
 * The constraint options of a point track.
 *
 * @category Reactivity
 */
export interface PointConstraintOptions {
	/** A rectangle: each axis' `[min, max]`. */
	range?: AxisPair<readonly [number, number]>;
	/** The grid a settled point snaps to: one number for both axes, or one per axis. */
	step?: Source<number> | AxisPair<number>;
	/**
	 * A list of points; a settled value snaps to the nearest one (after the
	 * range clamps it), instead of to the `step` grid.
	 */
	snapTo?: Source<readonly TrackPoint[]>;
}

/** Requires at least one key of `T`, so `track(1, {})` is not a constrained track. */
type AtLeastOne<T> = {
	[K in keyof T]-?: Required<Pick<T, K>> & Partial<Omit<T, K>>;
}[keyof T];

/** @internal */
export type NumberConstraintInit = AtLeastOne<NumberConstraintOptions>;
/** @internal */
export type PointConstraintInit = AtLeastOne<PointConstraintOptions>;

/**
 * What a number track exposes about its constraint, as readable values a
 * control can follow. `range` is `undefined` for an unbounded track and
 * `step` for a continuous one.
 *
 * @category Reactivity
 */
export interface NumberConstraint {
	/** The allowed `[min, max]` (sorted), or `undefined` when unbounded. */
	readonly range: Readable<readonly [number, number] | undefined>;
	/** The step (a factor when {@link scale} is `"log"`), or `undefined`. */
	readonly step: Readable<number | undefined>;
	/** The values that are never settled on. */
	readonly exclude: Readable<readonly number[]>;
	/** How steps are spaced. */
	readonly scale: TrackScale;
	/**
	 * Applies the constraint to `value`.
	 *
	 * @param value - The proposed value.
	 * @param settled - `true` (the default) to snap and avoid excluded values as well as clamp; `false` to only clamp.
	 */
	coerce(value: number, settled?: boolean): number;
	/**
	 * A value's place along the range as 0..1: linear for a linear track,
	 * logarithmic for `scale: "log"`. A slider driven by it moves evenly in
	 * log space. `0` without a finite range.
	 */
	position(value: number): number;
	/** The inverse of {@link position}: the value at slider position `at` (0..1, clamped), before snapping. */
	valueAt(at: number): number;
}

/**
 * What a point track exposes about its constraint.
 *
 * @category Reactivity
 */
export interface PointConstraint {
	/** Each axis' allowed `[min, max]`, or `undefined` when that axis is free. */
	readonly range: {
		readonly x: Readable<readonly [number, number] | undefined>;
		readonly y: Readable<readonly [number, number] | undefined>;
	};
	/** Each axis' step, or `undefined` when continuous. */
	readonly step: {
		readonly x: Readable<number | undefined>;
		readonly y: Readable<number | undefined>;
	};
	/** The points a settled value snaps to, or `undefined` for none. */
	readonly snapTo: Readable<readonly TrackPoint[] | undefined>;
	/** As {@link NumberConstraint.coerce}, for a point. */
	coerce(value: TrackPoint, settled?: boolean): TrackPoint;
}

/**
 * A point as a track holds it: structurally core's `Point`. (The reactive
 * layer sits below geometry, so it states the shape itself.)
 *
 * @category Reactivity
 */
export interface TrackPoint {
	x: number;
	y: number;
}

/** A readable constant: never stale. */
function constant<T>(value: T): Readable<T> {
	return { peek: () => value, subscribe: () => () => {} };
}

/** Whether a readable is a source that can move (as opposed to a constant). @internal */
export interface Sourced<T> {
	readonly readable: Readable<T>;
	readonly dynamic: boolean;
}

function sourced<T>(value: Source<T> | undefined): Sourced<T | undefined> {
	if (value !== undefined && isReadable(value)) {
		return { readable: value as Readable<T>, dynamic: true };
	}
	return { readable: constant(value as T | undefined), dynamic: false };
}

function sortRange(
	range: readonly [number, number] | undefined,
): readonly [number, number] | undefined {
	if (!range) return undefined;
	if (range[0] <= range[1]) return range;
	return [range[1], range[0]];
}

/** Memoises `sortRange` on identity so a stable range reads as one object. */
function sortedRange(
	source: Readable<readonly [number, number] | undefined>,
): Readable<readonly [number, number] | undefined> {
	let input: readonly [number, number] | undefined;
	let output: readonly [number, number] | undefined;
	let seen = false;
	return {
		peek() {
			const next = source.peek();
			if (!seen || next !== input) {
				input = next;
				output = sortRange(next);
				seen = true;
			}
			return output;
		},
		subscribe: (onStale) => source.subscribe(onStale),
	};
}

/** Nearest listed point to `value`. */
function nearestPoint(
	value: TrackPoint,
	points: readonly TrackPoint[],
): TrackPoint {
	let best = value;
	let bestGap = Number.POSITIVE_INFINITY;
	for (const point of points) {
		const gap = (point.x - value.x) ** 2 + (point.y - value.y) ** 2;
		if (gap < bestGap) {
			best = point;
			bestGap = gap;
		}
	}
	return best;
}

const clamp = (value: number, lo: number, hi: number): number =>
	value < lo ? lo : value > hi ? hi : value;

/** The mechanics shared by a number track and each axis of a point track. */
interface Axis {
	readonly range: Readable<readonly [number, number] | undefined>;
	readonly step: Readable<number | undefined>;
	readonly exclude: Readable<readonly number[]>;
	readonly scale: TrackScale;
	readonly readables: readonly Readable<unknown>[];
	coerce(value: number, settled: boolean): number;
}

function makeAxis(
	rangeSource: Source<readonly [number, number]> | undefined,
	stepSource: Source<number> | undefined,
	excludeSource: Source<readonly number[]> | undefined,
	scale: TrackScale,
): Axis {
	const rangeInput = sourced(rangeSource);
	const stepInput = sourced(stepSource);
	const excludeInput = sourced(excludeSource);
	const range = sortedRange(rangeInput.readable);
	const step: Readable<number | undefined> = {
		peek() {
			const value = stepInput.readable.peek();
			return typeof value === "number" && value > 0 && Number.isFinite(value)
				? value
				: undefined;
		},
		subscribe: (onStale) => stepInput.readable.subscribe(onStale),
	};
	const exclude: Readable<readonly number[]> = {
		peek: () => excludeInput.readable.peek() ?? NO_VALUES,
		subscribe: (onStale) => excludeInput.readable.subscribe(onStale),
	};
	const readables: Readable<unknown>[] = [];
	if (rangeInput.dynamic) readables.push(range);
	if (stepInput.dynamic) readables.push(step);
	if (excludeInput.dynamic) readables.push(exclude);

	/** Log scale needs a positive low end; otherwise the axis is linear. */
	const logBase = (bounds: readonly [number, number] | undefined) =>
		scale === "log" && bounds && bounds[0] > 0 ? bounds[0] : undefined;

	/** The grid index of `value`, and the value of an index. */
	function grid(
		bounds: readonly [number, number] | undefined,
		stepValue: number,
	) {
		const base = logBase(bounds);
		if (base !== undefined && stepValue > 1) {
			return {
				index: (v: number) =>
					Math.round(Math.log(v / base) / Math.log(stepValue)),
				at: (k: number) => roundSignificant(base * stepValue ** k),
			};
		}
		const from = bounds ? bounds[0] : 0;
		return {
			index: (v: number) => Math.round((v - from) / stepValue),
			at: (k: number) => gridPoint(k, stepValue, from),
		};
	}

	function snap(
		value: number,
		stepValue: number,
		bounds: readonly [number, number] | undefined,
	): number {
		const { index, at } = grid(bounds, stepValue);
		return at(index(value));
	}

	/** The grid point one step from `from`, on the side `sign`. */
	function neighbour(
		from: number,
		sign: 1 | -1,
		stepValue: number,
		bounds: readonly [number, number] | undefined,
	): number {
		const { index, at } = grid(bounds, stepValue);
		return at(index(from) + sign);
	}

	function coerce(value: number, settled: boolean): number {
		if (!Number.isFinite(value)) return value;
		const bounds = range.peek();
		let result = bounds ? clamp(value, bounds[0], bounds[1]) : value;
		if (!settled) return result;
		const stepValue = step.peek();
		if (stepValue !== undefined) {
			result = snap(result, stepValue, bounds);
			if (bounds) result = clamp(result, bounds[0], bounds[1]);
		}
		const excluded = exclude.peek();
		if (excluded.length > 0 && excluded.some((e) => same(e, result))) {
			result = avoid(result, value, excluded, bounds, stepValue, neighbour);
		}
		return result;
	}

	return { range, step, exclude, scale, readables, coerce };
}

const NO_VALUES: readonly number[] = [];

/** Equal up to float noise. */
function same(a: number, b: number): boolean {
	return Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
}

/** `base * factor ** index`, with the float noise a power leaves rounded off. */
function roundSignificant(value: number): number {
	return Number(value.toPrecision(12));
}

/**
 * Moves `landed` off an excluded value: one step on the side `raw` came from
 * (further, again, if that is excluded too; the other side when the range ends
 * there). Without a step the gap is a millionth of the range (or of one).
 */
function avoid(
	landed: number,
	raw: number,
	excluded: readonly number[],
	bounds: readonly [number, number] | undefined,
	stepValue: number | undefined,
	neighbour: (
		from: number,
		sign: 1 | -1,
		step: number,
		bounds: readonly [number, number] | undefined,
	) => number,
): number {
	const lo = bounds ? bounds[0] : Number.NEGATIVE_INFINITY;
	const hi = bounds ? bounds[1] : Number.POSITIVE_INFINITY;
	const isExcluded = (candidate: number) =>
		excluded.some((e) => same(e, candidate));
	const gap =
		bounds && Number.isFinite(hi - lo) && hi > lo ? (hi - lo) * 1e-6 : 1e-6;
	const next = (from: number, sign: 1 | -1): number =>
		stepValue === undefined
			? roundTo(from + sign * gap, 12)
			: neighbour(from, sign, stepValue, bounds);
	const towards: 1 | -1 = raw >= landed ? 1 : -1;
	for (const sign of [towards, towards === 1 ? -1 : 1] as const) {
		let candidate = landed;
		for (let hops = 0; hops < 64; hops++) {
			candidate = next(candidate, sign);
			if (candidate < lo || candidate > hi) break;
			if (!isExcluded(candidate)) return candidate;
		}
	}
	return landed;
}

/**
 * Builds the readable constraint of a number track.
 *
 * @internal
 */
export function numberConstraint(options: NumberConstraintOptions): {
	constraint: NumberConstraint;
	readables: readonly Readable<unknown>[];
} {
	const scale = options.scale ?? "linear";
	const axis = makeAxis(options.range, options.step, options.exclude, scale);
	const logged = (bounds: readonly [number, number] | undefined) =>
		scale === "log" && bounds !== undefined && bounds[0] > 0;
	const constraint: NumberConstraint = {
		range: axis.range,
		step: axis.step,
		exclude: axis.exclude,
		scale,
		coerce: (value, settled = true) => axis.coerce(value, settled),
		position(value) {
			const bounds = axis.range.peek();
			if (!bounds || !(bounds[1] > bounds[0])) return 0;
			const [lo, hi] = bounds;
			const at = logged(bounds)
				? Math.log(Math.max(value, lo) / lo) / Math.log(hi / lo)
				: (value - lo) / (hi - lo);
			return clamp(at, 0, 1);
		},
		valueAt(at) {
			const bounds = axis.range.peek();
			if (!bounds) return at;
			const [lo, hi] = bounds;
			const t = clamp(at, 0, 1);
			return logged(bounds) ? lo * (hi / lo) ** t : lo + (hi - lo) * t;
		},
	};
	return { constraint, readables: axis.readables };
}

/** Per-axis sources from the `step` option's three shapes. */
function axisSteps(
	step: PointConstraintOptions["step"],
): [Source<number> | undefined, Source<number> | undefined] {
	if (step === undefined) return [undefined, undefined];
	if (typeof step === "number" || isReadable(step)) return [step, step];
	return [step.x, step.y];
}

/**
 * Builds the readable constraint of a point track.
 *
 * @internal
 */
export function pointConstraint(options: PointConstraintOptions): {
	constraint: PointConstraint;
	readables: readonly Readable<unknown>[];
} {
	const [stepX, stepY] = axisSteps(options.step);
	const x = makeAxis(options.range?.x, stepX, undefined, "linear");
	const y = makeAxis(options.range?.y, stepY, undefined, "linear");
	const targets = sourced(options.snapTo);
	const snapTo = targets.readable;
	const readables = [...x.readables, ...y.readables];
	if (targets.dynamic) readables.push(snapTo);
	const constraint: PointConstraint = {
		range: { x: x.range, y: y.range },
		step: { x: x.step, y: y.step },
		snapTo,
		coerce(value, settled = true) {
			const listed = settled ? snapTo.peek() : undefined;
			// With a list the grid is not used: the axes only clamp.
			const nx = x.coerce(value.x, settled && !listed);
			const ny = y.coerce(value.y, settled && !listed);
			if (listed && listed.length > 0) {
				return nearestPoint({ x: nx, y: ny }, listed);
			}
			return nx === value.x && ny === value.y ? value : { x: nx, y: ny };
		},
	};
	return { constraint, readables };
}

/** The option keys that make a track constrained. @internal */
export const CONSTRAINT_KEYS = [
	"range",
	"step",
	"exclude",
	"scale",
	"snapTo",
] as const;
