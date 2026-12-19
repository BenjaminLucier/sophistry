/**
 * `playOnChange`: runs an animation each time a {@link Readable} changes,
 * cancelling the run before it.
 */

import type { Readable } from "../reactive/index.js";
import type { Clock } from "../tween/clock.js";
import { defaultClock } from "../tween/clock.js";
import type { Animation } from "./animation.js";
import type { PlayContext } from "./timeline.js";
import { play } from "./timeline.js";

/**
 * Options for {@link playOnChange}: the {@link PlayContext} its runs use
 * (clock, reduced motion, motion kind), plus whether to run for the first
 * value.
 *
 * @category Animation composition & timelines
 */
export interface PlayOnChangeOptions extends Omit<PlayContext, "signal"> {
	/**
	 * Also run the animation for the value the source holds now. By default
	 * only later changes play.
	 * @default false
	 */
	immediate?: boolean;
}

/**
 * Plays `animate(value, previous)` each time `source` changes, aborting the
 * run still in flight first (its leaves get `abort()`, so a grow preset snaps
 * back to rest, and a track it was driving stops where it stands for the next
 * run to start from).
 *
 * A change is noticed at the next step of the clock, so several writes in one
 * frame play once, for the value that is there then; a value equal (by
 * `Object.is`) to the one last played is ignored. On a paused clock nothing
 * plays until it resumes.
 *
 * @example
 * ```ts
 * import { moveTo, playOnChange, trackPoint, track } from "@sophistry/core";
 *
 * const target = track({ x: 0, y: 0 });
 * const marker = trackPoint(0, 0);
 * const stop = playOnChange(target, (point) => moveTo(marker, point, { duration: 0.4 }));
 * target.set({ x: 2, y: 1 }); // the marker glides there
 * stop();
 * ```
 *
 * @param source - What to watch.
 * @param animate - Builds the animation for a new value; also gets the one before.
 * @param options - See {@link PlayOnChangeOptions}.
 * @returns A function that stops watching and aborts the run in flight.
 *
 * @category Animation composition & timelines
 */
export function playOnChange<T>(
	source: Readable<T>,
	animate: (value: T, previous: T) => Animation,
	options: PlayOnChangeOptions = {},
): () => void {
	const { immediate, ...context } = options;
	const clock: Clock = context.clock ?? defaultClock;
	let last = source.peek();
	let flight: AbortController | null = null;
	let stopTick: (() => void) | null = null;
	let stopped = false;

	const run = (value: T, previous: T) => {
		flight?.abort();
		const controller = new AbortController();
		flight = controller;
		void play(animate(value, previous), {
			...context,
			clock,
			signal: controller.signal,
		});
	};

	const flush = () => {
		stopTick?.();
		stopTick = null;
		if (stopped) return;
		const next = source.peek();
		if (Object.is(next, last)) return;
		const previous = last;
		last = next;
		run(next, previous);
	};

	const stopSource = source.subscribe(() => {
		// Only mark: the value is read, and the animation started, on a clock step.
		if (!stopped && !stopTick) stopTick = clock.onTick(flush);
	});

	if (immediate) run(last, last);

	return () => {
		stopped = true;
		stopSource();
		stopTick?.();
		stopTick = null;
		flight?.abort();
		flight = null;
	};
}
