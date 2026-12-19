/**
 * The constraint a track puts on its own value: a range, a step grid, excluded
 * values and a scale, for numbers; per-axis ranges and steps and a list of
 * points to snap to, for points. `track` builds one from its options; this
 * module is the arithmetic and the readable surface.
 *
 * Two strengths of write exist. A *settled* write (`set`: a drag, a key, an
 * assignment, an animation landing) clamps to the range, snaps to the step (or
 * to the nearest stop), avoids the excluded values and last passes through the
 * track's `keep` rule, which sees the value it replaces. A *frame* write (`setFrame`: the in-between samples of a
 * tween) only clamps, so a value gliding from 0 to 1 over a step of 0.25 is
 * not made to stair-step on the way and does not jump across an excluded
 * value, and the final landing is snapped.
 */

import type { Readable } from "./readable.js";
import { constant, isReadable } from "./readable.js";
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
	/**
	 * A rule every settled value passes through last, after the range has
	 * clamped it, the step has snapped it and the excluded values have been
	 * avoided: `keep(next, previous)` returns the value to hold, given the one
	 * proposed and the one it replaces. Because it sees `previous` it can be
	 * direction-aware ("at least one step in the drag's direction"). It runs on
	 * every settled write however it arrives (`set`, a drag, a key,
	 * `useTrackControl`), never on an animation's in-between samples. Its result
	 * is held as returned, so a rule that can leave the range should clamp itself.
	 * `Math.round` is a valid rule (whole numbers on a log track).
	 */
	keep?: NumberKeep;
}

/**
 * A rule a number track applies to every settled write: the proposed value
 * (already clamped and snapped) and the value it replaces, answering the value
 * to hold.
 *
 * @category Reactivity
 */
export type NumberKeep = (next: number, previous: number) => number;

/**
 * As {@link NumberKeep}, for a point track.
 *
 * @category Reactivity
 */
export type PointKeep = (next: TrackPoint, previous: TrackPoint) => TrackPoint;

/**
 * The options of a number track that moves between listed values. A write
 * snaps to the nearest stop, an arrow key moves one stop, and
 * {@link NumberConstraint.position} spreads the stops evenly along 0..1
 * whatever their spacing, so a slider over positions moves one stop per notch.
 *
 * The stops *are* the constraint, so `range`, `step`, `exclude` and `scale`
 * are not accepted alongside them (the range is the first and last stop);
 * `keep` is. Stops are read in ascending order.
 *
 * @example
 * ```ts
 * import { track } from "@sophistry/core";
 *
 * const size = track(1, { stops: [1, 2 ** 0.25, 2 ** 0.5, 2 ** 0.75, 2] });
 * size.set(1.3); // 2 ** 0.25
 * ```
 *
 * @category Reactivity
 */
export interface NumberStopsOptions {
	/** The values the track may hold, or a {@link Readable} of them. */
	stops: Source<readonly number[]>;
	/** See {@link NumberConstraintOptions.keep}. */
	keep?: NumberKeep;
	range?: never;
	step?: never;
	exclude?: never;
	scale?: never;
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
	/**
	 * A rule every settled point passes through last (after the range, the grid
	 * or the snap points): `keep(next, previous)` returns the point to hold.
	 */
	keep?: PointKeep;
}

/** Requires at least one key of `T`, so `track(1, {})` is not a constrained track. */
type AtLeastOne<T> = {
	[K in keyof T]-?: Required<Pick<T, K>> & Partial<Omit<T, K>>;
}[keyof T];

/** @internal */
export type NumberConstraintInit =
	| AtLeastOne<NumberConstraintOptions>
	| NumberStopsOptions;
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
	/** The listed values in ascending order for a track made with `stops`, else `undefined`. */
	readonly stops: Readable<readonly number[] | undefined>;
	/**
	 * Applies the constraint to `value`.
	 *
	 * @param value - The proposed value.
	 * @param settled - `true` (the default) to snap (or settle on a stop), avoid excluded values and run `keep`, as well as clamp; `false` to only clamp.
	 * @param previous - The value being replaced, which `keep` sees. Defaults to `value`.
	 */
	coerce(value: number, settled?: boolean, previous?: number): number;
	/**
	 * The index of the stop nearest `value`, or `-1` for a track without stops.
	 */
	stopIndex(value: number): number;
	/**
	 * The stop one place past `value` in `direction` (the end stop stays put),
	 * for a track with stops; `value` itself for one without.
	 */
	neighbourStop(value: number, direction: 1 | -1): number;
	/**
	 * A value's place along the range as 0..1: linear for a linear track,
	 * logarithmic for `scale: "log"`, the index over the last index for a track
	 * with stops. A slider driven by it moves evenly in log space, or one stop
	 * per notch. `0` without a finite range.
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
	coerce(
		value: TrackPoint,
		settled?: boolean,
		previous?: TrackPoint,
	): TrackPoint;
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
	coerce(value: number, settled: boolean, previous?: number): number;
}

function makeAxis(
	rangeSource: Source<readonly [number, number]> | undefined,
	stepSource: Source<number> | undefined,
	excludeSource: Source<readonly number[]> | undefined,
	scale: TrackScale,
	keep?: NumberKeep,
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

	function coerce(value: number, settled: boolean, previous = value): number {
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
		return keep ? keep(result, previous) : result;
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

/** The stops sorted ascending, memoised on the source's identity. */
function sortedStops(
	source: Readable<readonly number[] | undefined>,
): Readable<readonly number[] | undefined> {
	let input: readonly number[] | undefined;
	let output: readonly number[] | undefined;
	let seen = false;
	return {
		peek() {
			const next = source.peek();
			if (!seen || next !== input) {
				input = next;
				output = next
					? [...next].filter(Number.isFinite).sort((a, b) => a - b)
					: undefined;
				seen = true;
			}
			return output;
		},
		subscribe: (onStale) => source.subscribe(onStale),
	};
}

/** Index of the stop nearest `value`; the lower one on a tie. */
function nearestStop(value: number, list: readonly number[]): number {
	let best = 0;
	let bestGap = Number.POSITIVE_INFINITY;
	for (let i = 0; i < list.length; i++) {
		const gap = Math.abs((list[i] as number) - value);
		if (gap < bestGap) {
			best = i;
			bestGap = gap;
		}
	}
	return best;
}

/** The constraint of a number track made with `stops`. */
function stopsConstraint(options: NumberStopsOptions): {
	constraint: NumberConstraint;
	readables: readonly Readable<unknown>[];
} {
	const input = sourced(options.stops);
	const stops = sortedStops(input.readable);
	const keep = options.keep;
	const range: Readable<readonly [number, number] | undefined> = {
		peek() {
			const list = stops.peek();
			return list && list.length > 0
				? [list[0] as number, list[list.length - 1] as number]
				: undefined;
		},
		subscribe: (onStale) => stops.subscribe(onStale),
	};
	let memo: readonly [number, number] | undefined;
	const steadyRange: typeof range = {
		peek() {
			const next = range.peek();
			if (next && memo && next[0] === memo[0] && next[1] === memo[1]) {
				return memo;
			}
			memo = next;
			return next;
		},
		subscribe: range.subscribe,
	};
	const noStep: Readable<number | undefined> = {
		peek: () => undefined,
		subscribe: () => () => {},
	};
	const noExclude: Readable<readonly number[]> = {
		peek: () => NO_VALUES,
		subscribe: () => () => {},
	};
	const neighbourStop = (value: number, direction: 1 | -1): number => {
		const list = stops.peek();
		if (!list || list.length === 0) return value;
		if (direction > 0) {
			for (const stop of list)
				if (stop > value && !same(stop, value)) return stop;
			return list[list.length - 1] as number;
		}
		for (let i = list.length - 1; i >= 0; i--) {
			const stop = list[i] as number;
			if (stop < value && !same(stop, value)) return stop;
		}
		return list[0] as number;
	};
	const constraint: NumberConstraint = {
		range: steadyRange,
		step: noStep,
		exclude: noExclude,
		scale: "linear",
		stops,
		coerce(value, settled = true, previous = value) {
			const list = stops.peek();
			if (!Number.isFinite(value) || !list || list.length === 0) return value;
			const result = settled
				? (list[nearestStop(value, list)] as number)
				: clamp(value, list[0] as number, list[list.length - 1] as number);
			return settled && keep ? keep(result, previous) : result;
		},
		stopIndex(value) {
			const list = stops.peek();
			return list && list.length > 0 ? nearestStop(value, list) : -1;
		},
		neighbourStop,
		position(value) {
			const list = stops.peek();
			if (!list || list.length < 2) return 0;
			return nearestStop(value, list) / (list.length - 1);
		},
		valueAt(at) {
			const list = stops.peek();
			if (!list || list.length === 0) return at;
			const index = Math.round(clamp(at, 0, 1) * (list.length - 1));
			return list[index] as number;
		},
	};
	return { constraint, readables: input.dynamic ? [stops] : [] };
}

/**
 * Builds the readable constraint of a number track.
 *
 * @internal
 */
export function numberConstraint(
	options: NumberConstraintOptions | NumberStopsOptions,
): {
	constraint: NumberConstraint;
	readables: readonly Readable<unknown>[];
} {
	if ("stops" in options && options.stops !== undefined) {
		return stopsConstraint(options);
	}
	options = options as NumberConstraintOptions;
	const scale = options.scale ?? "linear";
	const axis = makeAxis(
		options.range,
		options.step,
		options.exclude,
		scale,
		options.keep,
	);
	const logged = (bounds: readonly [number, number] | undefined) =>
		scale === "log" && bounds !== undefined && bounds[0] > 0;
	const constraint: NumberConstraint = {
		range: axis.range,
		step: axis.step,
		exclude: axis.exclude,
		scale,
		stops: NO_STOPS,
		coerce: (value, settled = true, previous = value) =>
			axis.coerce(value, settled, previous),
		stopIndex: () => -1,
		neighbourStop: (value) => value,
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

const NO_STOPS: Readable<undefined> = {
	peek: () => undefined,
	subscribe: () => () => {},
};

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
		coerce(value, settled = true, previous = value) {
			const listed = settled ? snapTo.peek() : undefined;
			// With a list the grid is not used: the axes only clamp.
			const nx = x.coerce(value.x, settled && !listed);
			const ny = y.coerce(value.y, settled && !listed);
			const landed =
				listed && listed.length > 0
					? nearestPoint({ x: nx, y: ny }, listed)
					: nx === value.x && ny === value.y
						? value
						: { x: nx, y: ny };
			return settled && options.keep ? options.keep(landed, previous) : landed;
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
	"keep",
	"stops",
] as const;
