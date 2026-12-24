/**
 * Segment timing of the instance bank: resolved tween and spring timing, the
 * per-item stagger delay and a component's velocity at elapsed time.
 */

import type { EasingFunction } from "../tween/easing.js";
import { easings, resolveEasing } from "../tween/easing.js";
import type {
	SpringOptions,
	SpringSpec,
	SpringState,
} from "../tween/spring.js";
import {
	naturalFrequency,
	spring,
	springAt,
	springDefaults,
	springRestDelta,
} from "../tween/spring.js";
import type { InstanceTiming } from "./instances.js";

/**
 * A segment's timing, resolved: what a slot moves with.
 *
 * @internal
 */
export interface ResolvedTiming {
	/** Seconds (tweens). */
	readonly duration: number;
	/** Tweens' curve. */
	readonly easing: EasingFunction;
	/** A spring instead of a tween, or null. */
	readonly spring: SpringSpec | null;
	/** The spring's natural frequency (`sqrt(stiffness / mass)`). */
	readonly omega: number;
	/** Springs: settled once within this fraction of the move. */
	readonly restDelta: number;
	/** Springs: start velocity of an item at rest, in progress units per second. */
	readonly velocity: number;
	/** Seconds before the segment starts. */
	readonly delay: number;
	/** Extra delay per item, by position among the items starting together. */
	readonly stagger: number | ((index: number, count: number) => number);
}

/** The delay of the item at `position` of `count` starting together. */
export function staggered(
	timing: ResolvedTiming,
	position: number,
	count: number,
): number {
	const stagger = timing.stagger;
	const extra =
		typeof stagger === "function"
			? stagger(position, count)
			: stagger * position;
	return timing.delay + (Number.isFinite(extra) ? extra : 0);
}

/**
 * A component's velocity `elapsed` seconds into a segment: the spring's
 * exact velocity, or a tween's slope (a central difference of its easing).
 */
export function velocityAt(
	timing: ResolvedTiming,
	from: number,
	to: number,
	startVelocity: number,
	elapsed: number,
	basisA: SpringState,
	basisB: SpringState,
): number {
	if (!(elapsed > 0)) return timing.spring ? startVelocity : 0;
	if (timing.spring) {
		const unitX = springAt(timing.spring, 1, 0, elapsed, basisA);
		const unitV = springAt(timing.spring, 0, 1, elapsed, basisB);
		return (from - to) * unitX.velocity + startVelocity * unitV.velocity;
	}
	const duration = timing.duration;
	if (!(elapsed < duration)) return 0;
	const t = elapsed / duration;
	const h = Math.min(1e-4, t, 1 - t);
	if (!(h > 0)) return 0;
	const slope = (timing.easing(t + h) - timing.easing(t - h)) / (2 * h);
	return ((to - from) * slope) / duration;
}

/** The tween length when a transition gives none. */
const DEFAULT_DURATION = 0.4;

/**
 * Resolves `base` overlaid with `override` into a segment timing.
 *
 * @internal
 */
export function resolveTiming(
	base: InstanceTiming | undefined,
	override?: InstanceTiming,
): ResolvedTiming {
	const pick = <K extends keyof InstanceTiming>(key: K): InstanceTiming[K] =>
		override?.[key] !== undefined ? override[key] : base?.[key];
	// A duration or an easing describes a tween, so it replaces a base spring.
	const tweens =
		override?.duration !== undefined || override?.easing !== undefined;
	const springInput = tweens ? override.spring : pick("spring");
	let spec: SpringSpec | null = null;
	let restDelta: number = springDefaults.restDelta;
	let velocity = 0;
	if (springInput) {
		if ((springInput as SpringSpec).type === "spring")
			spec = springInput as SpringSpec;
		else {
			const options = springInput as SpringOptions;
			spec = spring(options);
			restDelta = springRestDelta(options);
			velocity = options.velocity ?? 0;
		}
	}
	const duration = pick("duration") ?? DEFAULT_DURATION;
	return {
		duration: duration > 0 ? duration : 0,
		easing: resolveEasing(pick("easing"), easings.smooth),
		spring: spec,
		omega: spec ? naturalFrequency(spec) : 1,
		restDelta,
		velocity,
		delay: Math.max(0, pick("delay") ?? 0),
		stagger: pick("stagger") ?? 0,
	};
}
