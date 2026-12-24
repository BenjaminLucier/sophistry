/**
 * Properties of playback over random animation trees: playing to a time, by
 * any steps, and scrubbing to it by any route give the state of one direct
 * seek there.
 *
 * Children that overlap in time drive different tracks: which of two
 * animations of one track is left standing depends on the order they finish.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Random } from "../geometry/random.js";
import { random } from "../geometry/random.js";
import type { Track } from "../reactive/index.js";
import { derive, track } from "../reactive/index.js";
import type { Clock } from "../tween/clock.js";
import { createClock } from "../tween/clock.js";
import { resetFrameLoop, stepFrame } from "../tween/frame-loop.js";
import type { Animation, CycleStart } from "./animation.js";
import { circumscribe, indicate, wiggle } from "./emphasis.js";
import { growFromCenter } from "./growing.js";
import { valueTo } from "./move.js";
import { hold, lagged, parallel, repeat, sequence } from "./sequence.js";
import { changeSpeed } from "./speed.js";
import { follow, springTo } from "./spring.js";
import type { Timeline } from "./timeline.js";
import { timeline } from "./timeline.js";

beforeEach(() => {
	resetFrameLoop();
	vi.stubGlobal("requestAnimationFrame", () => 0);
	vi.stubGlobal("cancelAnimationFrame", () => {});
});
afterEach(() => vi.unstubAllGlobals());

const SEEDS = Array.from({ length: 400 }, (_, i) => i + 1);

function leaf(
	rng: Random,
	target: Track<number>,
	start: CycleStart,
): Animation {
	const timing = {
		duration: rng.pick([0.25, 1 / 3, 0.5, 1]),
		delay: rng.chance(0.25) ? 0.25 : 0,
		easing: rng.pick(["linear", "smooth", "backOut"] as const),
	};
	const value = rng.int(1, 9);
	const verbs = [
		() => valueTo(target, value, timing),
		() => valueTo(target, (from) => from + value, timing),
		() => springTo(target, value, { delay: timing.delay, restDelta: 0.05 }),
		() => indicate(target, timing),
		() => wiggle(target, timing),
	];
	// Rewound to before they began, these show their own start state and not the
	// value they found, so they are left out of the trees that are scrubbed.
	if (start === "continue") {
		verbs.push(
			() => growFromCenter(target, timing),
			() => circumscribe(target, timing),
		);
	}
	return (rng.pick(verbs) as () => Animation)();
}

function tree(
	rng: Random,
	tracks: Track<number>[],
	depth: number,
	start: CycleStart,
): Animation {
	const target = rng.pick(tracks);
	if (!target) return hold(rng.pick([0, 0.25, 0.5]) as number);
	if (depth === 0) return leaf(rng, target, start);
	const count = rng.int(1, 3);
	const below = (available = tracks) => tree(rng, available, depth - 1, start);
	const apart = () =>
		Array.from({ length: count }, (_, i) =>
			below(tracks.filter((_, k) => k % count === i)),
		);
	switch (rng.int(0, 5)) {
		case 0:
		case 1:
			return sequence(...rng.repeat(count, () => below()));
		case 2:
			return parallel(...apart());
		case 3:
			return lagged(apart(), { lagRatio: rng.pick([0, 0.5, 1]) });
		case 4:
			return repeat(below(), rng.pick([1, 2, 2.5]), { start });
		default:
			return changeSpeed(
				below(),
				rng.chance(0.5) ? 2 : { 0: 1, 0.5: 0.3, 1: 2 },
			);
	}
}

function scene(seed: number, start: CycleStart) {
	const rng = random(seed);
	const tracks = [track(1), track(2), track(3)];
	const clock = createClock();
	const tl = timeline(tree(rng, tracks, rng.int(1, 3), start), { clock });
	return { tl, clock, values: () => tracks.map((t) => t.peek()) };
}

function expectDirectSeek(
	seed: number,
	start: CycleStart,
	tl: Timeline,
	values: number[],
) {
	const direct = scene(seed, start);
	const time = tl.time.peek();
	direct.tl.seek(time);
	direct.values().forEach((value, i) => {
		expect(values[i], `seed ${seed}, track ${i} at ${time}`).toBeCloseTo(
			value,
			6,
		);
	});
}

/** Plays with frames of uneven length, some past the 1/15 s a clock allows. */
function playFrames(rng: Random, tl: Timeline, frames: number) {
	void tl.play();
	let now = 0;
	stepFrame(now);
	for (let i = 0; i < frames && tl.playing.peek(); i++) {
		now += rng.pick([4, 1000 / 60, 50, 400]) as number;
		stepFrame(now);
	}
}

describe("random animation trees", () => {
	it("playing to a time equals seeking to it, whatever the frames", () => {
		for (const seed of SEEDS) {
			const { tl, values } = scene(seed, "continue");
			const rng = random(seed).fork();
			playFrames(rng, tl, rng.chance(0.5) ? rng.int(1, 60) : 10_000);
			expectDirectSeek(seed, "continue", tl, values());
		}
	});

	it("scrubbing there by any route equals seeking to it", () => {
		for (const seed of SEEDS) {
			const { tl, values } = scene(seed, "fixed");
			const rng = random(seed).fork();
			// Twelfths land on many of the children's own boundaries.
			for (let i = 0; i < 8; i++) tl.seek((rng.int(0, 12) / 12) * tl.duration);
			expectDirectSeek(seed, "fixed", tl, values());
		}
	});

	it("two runs with the same frames give identical values", () => {
		for (const seed of SEEDS.slice(0, 100)) {
			const run = () => {
				const { tl, values } = scene(seed, "continue");
				playFrames(random(seed).fork(), tl, 40);
				return values();
			};
			expect(run()).toEqual(run());
		}
	});
});

describe("follow", () => {
	it("is where the exact solution is, whatever steps the clock takes", () => {
		for (const seed of SEEDS.slice(0, 50)) {
			const rng = random(seed);
			const options = {
				stiffness: rng.uniform(20, 300),
				damping: rng.uniform(2, 40),
			};
			const goal = rng.uniform(-10, 10);
			const start = (clock: Clock) => {
				const x = track(0);
				follow(x, track(goal), options, { clock });
				return x;
			};
			const stepped = createClock();
			const jumped = createClock();
			const x = start(stepped);
			const y = start(jumped);
			for (let i = 0; i < 20; i++) stepped.advance(rng.uniform(0.001, 1 / 15));
			jumped.advance(stepped.time.peek());
			expect(x.peek(), `seed ${seed}`).toBeCloseTo(y.peek(), 9);
		}
	});
});

describe("random derive graphs", () => {
	it("read the current value everywhere, tell each reader once per write, and let go", () => {
		for (const seed of SEEDS.slice(0, 100)) {
			const rng = random(seed);
			const sources = [track(1), track(2), track(3)];
			const nodes: { peek(): number; subscribe(f: () => void): () => void }[] =
				[...sources];
			const models: (() => number)[] = sources.map((s) => () => s.peek());
			for (let i = 0; i < 8; i++) {
				const a = rng.int(0, nodes.length - 1);
				const b = rng.int(0, nodes.length - 1);
				nodes.push(derive([nodes[a], nodes[b]], (p, q) => p + 2 * q + i));
				models.push(() => models[a]() + 2 * models[b]() + i);
			}
			const told = nodes.map(() => 0);
			const stops = nodes.map((node, i) => node.subscribe(() => told[i]++));
			for (let write = 0; write < 10; write++) {
				told.fill(0);
				const source = rng.pick(sources) as Track<number>;
				source.set(source.peek() + rng.int(1, 5));
				expect(Math.max(...told)).toBe(1);
				nodes.forEach((node, i) => {
					expect(node.peek(), `seed ${seed}, node ${i}`).toBe(models[i]());
				});
			}
			for (const stop of stops) stop();
			told.fill(0);
			for (const source of sources) source.set(source.peek() + 1);
			expect(told.every((count) => count === 0)).toBe(true);
		}
	});
});
