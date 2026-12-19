/**
 * The core's reactive primitives: `track` (a writable value) and `derive` (a
 * value computed from others). They exist for the dependencies that cannot be
 * known ahead of time (a prop bound to user state, a label following a
 * slider); a node's own dependencies are fixed and live in its dirty bits.
 *
 * The model is push-stale, pull-value. `set` tells subscribers synchronously
 * that something *may* have changed; a subscriber only marks (a node puts
 * itself on the scene's dirty list) and never computes. Values are computed
 * when read, by `peek()`, so three writes in a frame cost one recompute and a
 * diamond of derivations never shows a mix of old and new inputs.
 *
 * There is no global graph, no owner tree and no flush: a subscription lives
 * until its `unsubscribe` is called, and `derive` holds no subscriptions of its
 * own, so an unused derivation is garbage like any other object.
 */

import type {
	NumberConstraint,
	NumberConstraintInit,
	NumberConstraintOptions,
	NumberStopsOptions,
	PointConstraint,
	PointConstraintInit,
	PointConstraintOptions,
	TrackPoint,
} from "./constraint.js";
import {
	CONSTRAINT_KEYS,
	numberConstraint,
	pointConstraint,
} from "./constraint.js";
import type { MaybeReadable, Readable, ReadableValue } from "./readable.js";
import { isReadable, READABLE } from "./readable.js";

export type { Readable };
export { isReadable };

/**
 * A writable {@link Readable}. Animations drive tracks (a track is an
 * `Animatable`), and anything bound to one follows it without re-running
 * framework code.
 *
 * @typeParam T - The value type.
 *
 * @category Reactivity
 */
export interface Track<T> extends Readable<T> {
	/** Writes a value; subscribers are told when it differs from the current one. */
	set(value: T): void;
}

/**
 * Options for {@link track}.
 *
 * @category Reactivity
 */
export interface TrackOptions<T> {
	/**
	 * When a write counts as a change. Defaults to `Object.is`; `false`
	 * notifies on every write.
	 */
	equals?: false | ((previous: T, next: T) => boolean);
}

/**
 * A number {@link Track} that constrains its own value. Made by
 * `track(initial, { range, step, ... })`; see {@link NumberConstraintOptions}.
 *
 * `set` settles a value (clamps, snaps to the step, avoids excluded values).
 * `setFrame` only clamps: what a tween writes between its first and last
 * sample, so a glide is smooth and its landing is snapped.
 *
 * @category Reactivity
 */
export interface NumberTrack extends Track<number> {
	/** The readable range, step, exclusions and scale. */
	readonly constraint: NumberConstraint;
	/** Writes a value, clamped to the range but not snapped: the in-between samples of an animation. */
	setFrame(value: number): void;
}

/**
 * A point {@link Track} that constrains its own value: per-axis ranges and
 * steps, or a list of points to snap to. Made by
 * `track(point, { range, step, snapTo })`; see {@link PointConstraintOptions}.
 *
 * @category Reactivity
 */
export interface PointTrack extends Track<TrackPoint> {
	/** The readable per-axis ranges and steps, and the snap points. */
	readonly constraint: PointConstraint;
	/** Writes a point, clamped to the range but not snapped: the in-between samples of an animation. */
	setFrame(value: TrackPoint): void;
}

/**
 * A writable value with subscribers.
 *
 * With constraint options (`range`, `step`, `exclude`, `scale` for a number;
 * `range`, `step`, `snapTo` for a point) the track keeps its value inside
 * them, however it is written:
 *
 * - `set`, a drag, an arrow key, and an animation's last sample settle the
 *   value, in this order: clamp to `range`, snap to the `step` grid
 *   (float-exact, counted from the low end of the range), step off any
 *   `exclude`d value, then apply `keep(next, previous)` if given, which has the
 *   last word and sees the value being replaced. With `stops` the order is:
 *   nearest stop, then `keep`.
 * - An animation's in-between samples only clamp, so a tween is smooth and
 *   does not jump over an excluded value; it lands on the grid.
 * - A `range` (or `step`, `exclude`, `snapTo`) given as a {@link Readable}
 *   follows it. When a range moves past the value the track reads as the
 *   nearest allowed value, and its subscribers are told.
 *
 * - `keep` is a rule of your own for what the track may hold, for the cases a
 *   range and a grid cannot state (a snap that depends on the previous value).
 *   `stops` (mutually exclusive with `range`, `step`, `exclude` and `scale`)
 *   limits a number to a list of values.
 *
 * Constraint options on a track of any other type are a type error.
 *
 * @example
 * ```ts
 * import { derive, track } from "@sophistry/core";
 *
 * const progress = track(0);
 * const stop = progress.subscribe(() => console.log("now", progress.peek()));
 * progress.set(0.5); // logs "now 0.5"
 * stop();
 *
 * const count = track(3, { range: [1, 10], step: 1 });
 * count.set(12.4); // 10
 * count.set(4.6); // 5
 *
 * // Ordered handles: `high` can never go below `low`.
 * const low = track(2, { range: [0, 10], step: 1 });
 * const high = track(8, { range: derive(low, (value) => [value, 10]), step: 1 });
 * ```
 *
 * @param initial - The starting value (settled by the constraint, if any).
 * @param options - See {@link TrackOptions}, {@link NumberConstraintOptions} and {@link PointConstraintOptions}.
 * @returns The track; a {@link NumberTrack} or {@link PointTrack} when constrained.
 * @category Reactivity
 */
export function track(
	initial: number,
	options: TrackOptions<number> & NumberConstraintInit,
): NumberTrack;
export function track(
	initial: TrackPoint,
	options: TrackOptions<TrackPoint> & PointConstraintInit,
): PointTrack;
export function track<T>(initial: T, options?: TrackOptions<T>): Track<T>;
export function track(
	initial: unknown,
	options: {
		equals?: false | ((previous: never, next: never) => boolean);
	} & (
		| NumberConstraintOptions
		| NumberStopsOptions
		| PointConstraintOptions
	) = {},
): Track<unknown> {
	const equals = (options.equals ?? Object.is) as
		| false
		| ((previous: unknown, next: unknown) => boolean);
	const constrained = CONSTRAINT_KEYS.some((key) => key in options);
	const built = !constrained
		? undefined
		: typeof initial === "number"
			? numberConstraint(
					options as NumberConstraintOptions | NumberStopsOptions,
				)
			: pointConstraint(options as PointConstraintOptions);
	const settle = built
		? (next: unknown, settled: boolean) =>
				(
					built.constraint.coerce as (
						v: unknown,
						s: boolean,
						previous: unknown,
					) => unknown
				)(next, settled, value)
		: undefined;
	const followed = built?.readables ?? [];
	let value: unknown = initial;
	if (settle) value = settle(initial, true);
	// A subscriber that unsubscribes while being notified is simply skipped;
	// a Set keeps unsubscribing O(1).
	const subscribers = new Set<() => void>();
	let reading = false;

	const write = (next: unknown): void => {
		if (equals !== false && equals(value, next)) return;
		value = next;
		for (const onStale of subscribers) onStale();
	};

	const self = {
		[READABLE]: true,
		peek() {
			// Pull-value: a range that moved since the last write clamps the
			// stored value now. `reading` stops two tracks that bound each other
			// from asking one another forever.
			if (settle && followed.length > 0 && !reading) {
				reading = true;
				try {
					const clamped = settle(value, false);
					if (equals === false ? clamped !== value : !equals(value, clamped)) {
						value = clamped;
					}
				} finally {
					reading = false;
				}
			}
			return value;
		},
		set: settle ? (next: unknown) => write(settle(next, true)) : write,
		subscribe(onStale: () => void) {
			subscribers.add(onStale);
			const stops = followed.map((source) => source.subscribe(onStale));
			return () => {
				subscribers.delete(onStale);
				for (const stop of stops) stop();
			};
		},
	};
	if (built && settle) {
		Object.assign(self, {
			constraint: built.constraint,
			setFrame: (next: unknown) => write(settle(next, false)),
		});
	}
	return self as Track<unknown>;
}

/**
 * The constraint of a track made with constraint options, or `undefined` for
 * any other value (a plain track, a `derive`, a lens target).
 *
 * @param target - Anything.
 * @returns The {@link NumberConstraint} or {@link PointConstraint}.
 * @category Reactivity
 */
export function constraintOf(
	target: unknown,
): NumberConstraint | PointConstraint | undefined {
	if (typeof target !== "object" || target === null) return undefined;
	return (target as { constraint?: NumberConstraint | PointConstraint })
		.constraint;
}

/** The values of a tuple of inputs, in order: a Readable's value, or a plain value as it is. */
export type ValuesOf<S extends readonly unknown[]> = {
	[K in keyof S]: ReadableValue<S[K]>;
};

/** The values of an object of inputs, by key. */
export type FieldsOf<S extends Record<string, unknown>> = {
	[K in keyof S]: ReadableValue<S[K]>;
};

/**
 * A value computed from other Readables, recomputed lazily: reading it peeks
 * its sources and reruns `compute` only when one of them returned something
 * different (by `Object.is`) since the last read. Subscribing to it subscribes
 * to its sources.
 *
 * A tuple may mix Readables and plain values: a plain value is passed to
 * `compute` as it is and is never subscribed to. An array is always read as a
 * tuple of inputs; to derive from one Readable, pass it alone.
 *
 * `compute` should be pure. It always sees a consistent set of inputs, since
 * the inputs are read together at the moment of the read.
 *
 * @example
 * ```ts
 * import { derive, track } from "@sophistry/core";
 *
 * const t = track(0);
 * const label = derive(t, (value) => `t = ${value.toFixed(2)}`);
 * const area = derive([track(2), track(3)], (width, height) => width * height);
 * const scaled = derive([t, 10], (value, factor) => value * factor);
 * ```
 *
 * @param source - One Readable, or a tuple of Readables and plain values (`sources`).
 * @param compute - Maps the source values to the derived value.
 * @returns The derived Readable.
 * @category Reactivity
 */
export function derive<const S extends readonly MaybeReadable<unknown>[], T>(
	sources: S,
	compute: (...values: ValuesOf<S>) => T,
): Readable<T>;
export function derive<S, T>(
	source: Readable<S>,
	compute: (value: S) => T,
): Readable<T>;
export function derive(
	sources: Readable<unknown> | readonly unknown[],
	compute: (...values: never[]) => unknown,
): Readable<unknown> {
	const run = compute as (...values: unknown[]) => unknown;
	if (isReadable(sources)) return deriveOne(sources, run);
	const list = sources as readonly unknown[];
	const readables: Readable<unknown>[] = [];
	for (const entry of list) if (isReadable(entry)) readables.push(entry);
	let inputs: unknown[] | null = null;
	let cached: unknown;
	return {
		[READABLE]: true,
		peek() {
			// Compares in place and builds the argument array only from the first
			// input that moved (the ones before it are the same values): a read
			// whose inputs did not move allocates nothing. Each source is peeked
			// once.
			let next: unknown[] | null = inputs ? null : [];
			for (let i = 0; i < list.length; i++) {
				const entry = list[i];
				const value = isReadable(entry) ? entry.peek() : entry;
				if (next) next[i] = value;
				else if (!Object.is(value, (inputs as unknown[])[i])) {
					next = (inputs as unknown[]).slice(0, i);
					next[i] = value;
				}
			}
			if (next) {
				cached = run(...next);
				inputs = next;
			}
			return cached;
		},
		subscribe(onStale) {
			const stops = readables.map((source) => source.subscribe(onStale));
			return () => {
				for (const stop of stops) stop();
			};
		},
	} as Readable<unknown>;
}

/**
 * Several inputs as one Readable of their values, in the shape they were
 * given: an object gives an object, a tuple a tuple. Inputs may be Readables
 * or plain values; a plain value is never subscribed to. The result is the
 * same object until an input changes (by `Object.is`).
 *
 * @example
 * ```ts
 * import { combine, track } from "@sophistry/core";
 *
 * const x = track(1);
 * const point = combine({ x, y: 2 }); // Readable<{ x: number; y: number }>
 * const pair = combine([x, "label"]); // Readable<readonly [number, string]>
 * ```
 *
 * @param sources - An object or a tuple of Readables and plain values.
 * @returns A Readable of the same shape holding the current values.
 * @category Reactivity
 */
export function combine<const S extends Record<string, unknown>>(
	sources: S,
): Readable<FieldsOf<S>>;
export function combine<const S extends readonly unknown[]>(
	sources: S,
): Readable<ValuesOf<S>>;
export function combine(
	sources: Record<string, unknown> | readonly unknown[],
): Readable<unknown> {
	if (Array.isArray(sources)) {
		return derive(
			sources as readonly unknown[],
			(...values: unknown[]) => values,
		);
	}
	const keys = Object.keys(sources);
	const record = sources as Record<string, unknown>;
	return derive(
		keys.map((key) => record[key]),
		(...values: unknown[]) => {
			const out: Record<string, unknown> = {};
			for (let i = 0; i < keys.length; i++) out[keys[i] as string] = values[i];
			return out;
		},
	);
}

/**
 * `derive` over one source: the common case (a prop following one track),
 * kept free of arrays so a read allocates nothing but what `compute` returns.
 */
function deriveOne(
	source: Readable<unknown>,
	compute: (value: unknown) => unknown,
): Readable<unknown> {
	let computed = false;
	let input: unknown;
	let cached: unknown;
	return {
		[READABLE]: true,
		peek() {
			const value = source.peek();
			if (!computed || !Object.is(value, input)) {
				cached = compute(value);
				input = value;
				computed = true;
			}
			return cached;
		},
		subscribe: (onStale) => source.subscribe(onStale),
	} as Readable<unknown>;
}
