/**
 * The animation model: an `Animation` is data plus a sampler with a known
 * duration, not a running process. A runner (`timeline.ts`) samples the whole
 * script at one absolute time per clock step, which keeps composition exact and
 * makes fast-forward and scrubbing work. No canvas, no clock here.
 */

import { clamp } from "../geometry/lerp.js";
import type { Easing } from "../tween/easing.js";
import { resolveEasing } from "../tween/easing.js";

/**
 * Floating-point slack, in seconds, when comparing absolute times. Child
 * offsets are sums of floats (`0.1 + 0.2`), so a child that "should" be exactly
 * finished can land a few ulps short; without slack its last frame would be
 * left at 0.99999999 of the way.
 */
export const EPSILON = 1e-9;

/**
 * A lazy, seekable animation with a known length. Nothing runs when you build
 * one; a runner ({@link timeline}, {@link play}) samples it. Implement the
 * members only for a custom leaf (see {@link animation}).
 *
 * `seek(t)` writes the state for local time `t` and must not depend on what
 * time was seen before. Composites restore children that are now ahead of the
 * seek time to their start ({@link Animation.restore}), and where animations
 * overlap on a track they let the one that ends last win ({@link parallel}).
 * {@link Animation.begin} runs the first time a child is entered, seeing the
 * world as of its own start time, so relative animations capture what the
 * previous step left; restoring does not re-arm. `repeat` and `forever`
 * re-enter each cycle.
 *
 * @see {@link https://sophistry.dev/tours/animated-explainer/a-timeline-to-scrub/}
 * @see {@link https://sophistry.dev/reference/extending-and-export/}
 * @category Animation composition & timelines
 */
export interface Animation {
	/**
	 * Length in seconds of timeline time, including any leading `delay`.
	 * `Infinity` is allowed (`forever`); a runner then never finishes on its own.
	 */
	readonly duration: number;
	/**
	 * The local time a reduced-motion run jumps to instead of playing: the
	 * state the animation comes to rest in. Defaults to {@link
	 * Animation.duration} when that is finite and to `0` when it is infinite
	 * (an endless loop holds its starting state). {@link compose} derives it
	 * from its children, so `sequence(fadeIn(a), forever(spin(b)))` rests at
	 * the end of the fade with the spin held at its start.
	 */
	readonly restAt?: number;
	/**
	 * Called when the animation is armed: the first time it is entered, and
	 * again for each fresh run (a new `repeat` cycle, a `timeline` replay).
	 * Capture start values here, with `peek()`.
	 * It is **not** called again when the animation is merely re-entered after
	 * a {@link Animation.restore}; the earlier capture stays valid.
	 */
	begin?(): void;
	/**
	 * Writes the state for local time `t` (clamped to `[0, duration]` by the
	 * composites and by {@link animation}).
	 */
	seek(t: number): void;
	/**
	 * Optional: writes the start state (what `seek(0)` would write for a leaf
	 * with no leading hold) **and keeps whatever {@link Animation.begin}
	 * captured**. Composites call it instead of `seek(0)` when a scrub rewinds
	 * to before the animation's start, and then skip `begin()` on re-entry. It
	 * matters for zero-length leaves (whose `seek` can only report the final
	 * value) and for `from`-style leaves (whose start state would otherwise be
	 * mistaken for the rest value). Does nothing if the animation was never
	 * entered. When omitted, composites fall back to `seek(0)` and re-arm the
	 * animation with `begin()` on re-entry (the pre-`restore` behaviour).
	 */
	restore?(): void;
	/**
	 * Optional cleanup when the run is aborted while this animation is active
	 * (entered but not finished). The grow presets use it to snap back to rest.
	 * Presets that simply stop where they stand leave it undefined.
	 */
	abort?(): void;
}

/** The time a reduced-motion run of `animation` jumps to; see {@link Animation.restAt}. */
export function restTime(animation: Animation): number {
	return (
		animation.restAt ??
		(Number.isFinite(animation.duration) ? animation.duration : 0)
	);
}

/** One capture made while an animation ran, and how to put back what it found. */
export interface Entry {
	/** When the capture was made, as {@link stampCapture} counts. */
	at: number;
	undo: () => void;
}

let captures = 0;

/** Orders captures across a whole tree of animations. */
export function stampCapture(): number {
	return ++captures;
}

/** Key of the hook behind {@link entriesOf}; internal, so not on {@link Animation}. */
const ENTRIES = Symbol("sophistry.entries");

type WithEntries = Animation & { [ENTRIES]?: (at: number) => Entry[] };

/** Gives `animation` its {@link entriesOf} hook. */
export function withEntries(
	animation: Animation,
	entries: (at: number) => Entry[],
): Animation {
	return Object.assign(animation, { [ENTRIES]: entries });
}

/**
 * The captures `animation` holds now. An animation without the hook is one
 * capture made at `at`, undone by writing its start state.
 */
export function entriesOf(animation: Animation, at: number): Entry[] {
	const entries = (animation as WithEntries)[ENTRIES];
	if (entries) return entries(at);
	const undo = () => {
		if (animation.restore) animation.restore();
		else animation.seek(0);
	};
	return [{ at, undo }];
}

/**
 * Puts every target back as it was before the captures were made.
 *
 * {@link Animation.restore} cannot do this: it writes the *start* state, which
 * for a `from`-style leaf is not the state it found, and arming the leaf again
 * there would capture the start as its rest value. Latest first, because a
 * later capture may have found an earlier animation's work.
 */
export function undoEntries(entries: readonly Entry[]): void {
	for (const entry of entries.toSorted((a, b) => b.at - a.at)) entry.undo();
}

/**
 * Normalises a requested seek time into `[0, duration]`, always finite.
 *
 * `NaN` and `-Infinity` mean the start (`0`); a finite or `+Infinity` time is
 * clamped to `duration`. `+Infinity` on an *endless* animation has no end to
 * land on, so it lands on `rest` (the reduced-motion rest state, finite by
 * construction). Every `seek` path goes through this so a non-finite time can
 * never reach arithmetic like `Infinity - Infinity`.
 */
export function sampleTime(t: number, duration: number, rest = 0): number {
	if (!(t > 0)) return 0;
	if (t === Number.POSITIVE_INFINITY && duration === Number.POSITIVE_INFINITY) {
		return Number.isFinite(rest) && rest > 0 ? rest : 0;
	}
	return t > duration ? duration : t;
}

/** Non-finite, negative and NaN lengths collapse to `fallback`. */
function seconds(value: number | undefined, fallback: number): number {
	return value !== undefined && Number.isFinite(value) && value >= 0
		? value
		: fallback;
}

/**
 * Builds a custom leaf {@link Animation}.
 *
 * `seek` always receives a time clamped to `[0, duration]`, and `duration` is
 * sanitised (negative or NaN becomes 0; `Infinity` is allowed). Use it for
 * anything the track-driving builders ({@link driveTrack}, {@link driveProgress})
 * do not cover.
 *
 * @param spec - The members of {@link Animation}.
 * @returns The animation.
 * @category Composition and playback
 */
export function animation(spec: Animation): Animation {
	const duration = Number.isNaN(spec.duration) ? 0 : Math.max(0, spec.duration);
	return {
		duration,
		restAt: spec.restAt,
		begin: spec.begin ? () => spec.begin?.() : undefined,
		seek: (t) => spec.seek(sampleTime(t, duration, restTime(spec))),
		restore: spec.restore ? () => spec.restore?.() : undefined,
		abort: spec.abort ? () => spec.abort?.() : undefined,
	};
}

/** Timing common to every eased leaf. */
export interface LeafTiming {
	/**
	 * Seconds of eased motion; 0 lands immediately.
	 * @default 1
	 */
	duration?: number;
	/**
	 * Seconds of leading hold inside the animation's own duration.
	 * @default 0
	 */
	delay?: number;
	/**
	 * Easing curve name or function.
	 * @default `"smooth"`
	 */
	easing?: Easing;
}

/** What an eased leaf does at each sampled progress. */
export interface LeafHooks {
	/** Capture start values (via `peek`). */
	begin?: () => void;
	/**
	 * Write state for eased progress `eased` (raw progress `raw`, uneased,
	 * 0..1).
	 */
	apply: (eased: number, raw: number) => void;
	/** Cleanup when aborted while active. Only called if the leaf has begun. */
	abort?: () => void;
	/**
	 * Write the start state (progress 0) for the whole leading `delay` too,
	 * instead of staying silent until the delay ends. The grow presets use it
	 * so a delayed grow is hidden during its delay. Without it a delaying leaf
	 * does not touch the track until the delay is over (so it cannot clobber a
	 * concurrent animation of the same track), except to restore the start
	 * when it is rewound.
	 */
	holdStart?: boolean;
}

/**
 * The silent start of a leaf with a `delay`: it holds its captured start value
 * but writes nothing, so whatever else drives the target shows through.
 */
export interface Lead {
	/** Seconds from the leaf's start to its first write. */
	seconds: number;
	/** Notes what the first write is about to replace; the result puts it back. */
	note: () => () => void;
}

const leads = new WeakMap<Animation, Lead>();

/** The silent start of `animation`, if it has one. */
export function leadOf(animation: Animation): Lead | undefined {
	return leads.get(animation);
}

/** Replaces how a delayed `leaf` notes what its first write replaces. */
export function noteWith(leaf: Animation, note: Lead["note"]): void {
	const lead = leads.get(leaf);
	if (lead) lead.note = note;
}

/**
 * The shared eased leaf: `[delay][duration of eased progress]`.
 *
 * Handles delay, zero-length animations (a zero-length `seek` reports only the
 * final value; {@link Animation.restore} writes the start), easing, and lazy
 * `begin` so a leaf can be seeked directly in a test without a composite
 * around it.
 */
export function easedLeaf(timing: LeafTiming, hooks: LeafHooks): Animation {
	const length = seconds(timing.duration, 1);
	const delay = seconds(timing.delay, 0);
	const ease = resolveEasing(timing.easing);
	let began = false;
	// Whether this leaf has written since it was last armed; a rewind into the
	// delay then has something to restore.
	let written = false;

	const begin = () => {
		began = true;
		written = false;
		hooks.begin?.();
	};

	const leaf: Animation = {
		duration: delay + length,
		begin,
		seek(t) {
			if (!began) begin();
			const local = sampleTime(t, delay + length);
			if (local < delay) {
				if (hooks.holdStart || written) {
					hooks.apply(ease(0), 0);
					written = true;
				}
				return;
			}
			const raw = length === 0 ? 1 : Math.min(1, (local - delay) / length);
			hooks.apply(ease(raw), raw);
			written = true;
		},
		restore() {
			// Only a leaf that has written (or holds its start) has anything to undo.
			if (!began || !(written || hooks.holdStart)) return;
			hooks.apply(ease(0), 0);
			written = false;
		},
		abort: () => {
			if (began) hooks.abort?.();
		},
	};
	if (delay > 0 && !hooks.holdStart) {
		const rewind = () => hooks.apply(ease(0), 0);
		leads.set(leaf, { seconds: delay, note: () => rewind });
	}
	return leaf;
}

/**
 * Where each cycle of a `repeat`/`forever` takes its start values from.
 *
 * - `"continue"`: from wherever the previous cycle left the tracks (the
 *   default). Relative animations accumulate.
 * - `"fixed"`: from one capture taken when the repeat is first entered; every
 *   cycle restarts from it. Scrubbing is exact in both directions.
 *
 * @category Animation composition & timelines
 */
export type CycleStart = "continue" | "fixed";

/** Most whole cycles one seek will replay to bring relative animations up to date. */
const MAX_REPLAYED_CYCLES = 1000;

/**
 * Plays `inner` `times` times; the engine behind `repeat` and `forever`.
 *
 * Each cycle re-enters `inner` and captures start values afresh, so relative
 * moves accumulate; with `start: "fixed"` every cycle replays from the first
 * capture, so relative animations repeat the same move and seeks are exact.
 * Backward scrubbing across a cycle boundary re-samples the earlier cycle with
 * the most recent capture, which stays that of the furthest cycle reached, so
 * scrubbing to and fro does not accumulate.
 */
export function cycles(
	inner: Animation,
	times: number,
	start: CycleStart = "continue",
): Animation {
	const count = Number.isNaN(times) ? 0 : Math.max(0, times);
	const length = inner.duration;
	const duration = length === 0 || count === 0 ? 0 : count * length;
	// Whether `inner` has been entered, and which cycle its captures belong to.
	let armed = false;
	let held = 0;
	let armedAt = 0;
	// The first cycle's captures, kept once a later cycle replaces them and until
	// the repeat is armed afresh: rewinding it does not change what it found.
	let first: Entry[] | undefined;

	// An endless loop is not played under reduced motion; a finite repeat rests
	// at the end of its last cycle like any other animation.
	const restAt = Number.isFinite(duration) ? duration : 0;

	const arm = () => {
		armed = true;
		held = 0;
		first = undefined;
		inner.begin?.();
		armedAt = stampCapture();
	};

	const repeated: Animation = {
		duration,
		restAt,
		begin() {
			if (count > 0) arm();
		},
		restore() {
			if (!armed) return;
			if (first) {
				// Later cycles replaced the first one's captures, so only arming
				// afresh from where it began brings them back.
				undoEntries(first);
				arm();
			} else if (inner.restore) inner.restore();
			else {
				// No restore hook: rewind and re-arm on re-entry.
				inner.seek(0);
				armed = false;
			}
		},
		seek(t) {
			if (count === 0) return;
			if (!armed) arm();
			if (length === 0) {
				inner.seek(0);
				return;
			}
			const now = sampleTime(t, duration, restAt);
			if (!Number.isFinite(length)) {
				inner.seek(now);
				return;
			}
			let cycle = Math.floor((now + EPSILON) / length);
			let local = now - cycle * length;
			// So many cycles that the count overflows: nothing meaningful to land on.
			if (!Number.isFinite(cycle)) {
				cycle = 0;
				local = 0;
			}
			if (now >= duration - EPSILON && Number.isFinite(duration)) {
				// The last cycle ends where the run does, which for a fractional
				// `count` is part-way through it; only a whole cycle lands on `length`.
				cycle = Math.ceil(count) - 1;
				local = duration - cycle * length;
				if (Math.abs(local - length) <= EPSILON) local = length;
			}
			if (start === "fixed") {
				// One capture serves every cycle. A new one starts from what the
				// first found, which is not always the start state `inner` rewinds to.
				if (cycle !== held && inner.restore) {
					const found = entriesOf(inner, armedAt);
					inner.restore();
					undoEntries(found);
				}
				held = cycle;
				inner.seek(clamp(local, 0, length));
				return;
			}
			if (cycle > held) {
				// Counted, not compared: past 2^53 cycles `held++` stops advancing.
				const skipped = Math.min(cycle - held, MAX_REPLAYED_CYCLES);
				for (let n = 0; n < skipped; n++) {
					inner.seek(length);
					first ??= entriesOf(inner, armedAt);
					inner.begin?.();
				}
				held = cycle;
			}
			inner.seek(clamp(local, 0, length));
		},
		abort() {
			if (armed) inner.abort?.();
		},
	};
	return withEntries(
		repeated,
		() => first ?? (armed ? entriesOf(inner, armedAt) : []),
	);
}
