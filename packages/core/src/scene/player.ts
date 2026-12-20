/**
 * The shared player contract and dispatch behind the bindings' `usePlayer`:
 * options, context merging and running on a scene or the default clock.
 */

import type { Animation } from "../anim/animation.js";
import type { PlayContext, PlayResult, Timeline } from "../anim/timeline.js";
import {
	anySignal,
	play,
	splitPlayArguments,
	timeline,
} from "../anim/timeline.js";
import type { Clock } from "../tween/clock.js";
import type { Scene } from "./scene.js";

/**
 * `play` and `timeline` bound to a scene and a cancellation signal. Returned
 * by each binding's `usePlayer`.
 *
 * @category Animation composition & timelines
 */
export interface Player {
	/** The clock the player runs on (the enclosing stage's, else the provided one, else `defaultClock`). */
	readonly clock: Clock;
	/** Aborts every run started from this player (on cleanup, or `options.signal`). */
	readonly signal: AbortSignal;
	/**
	 * `scene.play` with this player's signal. A trailing {@link PlayContext}
	 * overrides the scene's settings for that call and adds a signal: the run
	 * aborts when either the player's or the call's signal does.
	 */
	play(
		...args: Animation[] | [...Animation[], PlayContext]
	): Promise<PlayResult>;
	/** `scene.timeline` with this player's signal; `context` merges as for `play`. */
	timeline(animation: Animation, context?: PlayContext): Timeline;
}

/**
 * Options shared by every binding's `usePlayer`.
 *
 * @category Animation composition & timelines
 */
export interface PlayerOptions {
	/** An additional signal that aborts the player's runs. */
	signal?: AbortSignal;
}

/**
 * Merges a call's {@link PlayContext} with the player's signal.
 *
 * @param signal - The player's abort signal.
 * @param context - The call's context, if any.
 * @returns The call's context with its signal combined with the player's.
 * @category Animation composition & timelines
 */
export function mergePlayContext(
	signal: AbortSignal,
	context: PlayContext = {},
): PlayContext {
	return {
		...context,
		signal: anySignal(signal, context.signal),
	};
}

/**
 * Runs `play` on the scene when present, else on the default clock with the
 * player's signal.
 *
 * @param scene - The scene to run on, or null.
 * @param clock - The clock to use without a scene.
 * @param signal - The player's abort signal.
 * @param args - Animations and an optional trailing {@link PlayContext}.
 * @returns A promise of how the run ended.
 * @category Animation composition & timelines
 */
export function playerPlay(
	scene: Scene | null,
	clock: Clock,
	signal: AbortSignal,
	args: Animation[] | [...Animation[], PlayContext],
): Promise<PlayResult> {
	const { animations, context } = splitPlayArguments(args);
	const merged = mergePlayContext(signal, context);
	return scene
		? scene.play(...animations, merged)
		: play(...animations, { clock, ...merged });
}

/**
 * Runs `timeline` on the scene when present, else on the default clock with
 * the player's signal.
 *
 * @param scene - The scene to run on, or null.
 * @param clock - The clock to use without a scene.
 * @param signal - The player's abort signal.
 * @param animation - The animation to run.
 * @param context - Overrides for this timeline, if any.
 * @returns The timeline.
 * @category Animation composition & timelines
 */
export function playerTimeline(
	scene: Scene | null,
	clock: Clock,
	signal: AbortSignal,
	animation: Animation,
	context?: PlayContext,
): Timeline {
	const merged = mergePlayContext(signal, context);
	return scene
		? scene.timeline(animation, merged)
		: timeline(animation, { clock, ...merged });
}
