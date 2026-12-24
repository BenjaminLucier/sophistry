import { describe, expect, it } from "vitest";
import { random } from "../geometry/random.js";
import type { Track } from "../reactive/index.js";
import { track } from "../reactive/index.js";
import { createClock } from "../tween/clock.js";
import { trackPoint } from "../tween/index.js";
import type { Animation } from "./animation.js";
import { fadeInFrom } from "./fade.js";
import { growFromCenter, growFromPoint, spinInFromNothing } from "./growing.js";
import { moveBy, valueTo } from "./move.js";
import { forever, hold, lagged, repeat, sequence } from "./sequence.js";
import { changeSpeed } from "./speed.js";
import { springTo } from "./spring.js";
import { timeline, timelineInternals } from "./timeline.js";

const linear = { easing: "linear" } as const;

/** Every tenth of a second of a run, played from the start or replayed from the end. */
function playThrough(
	build: () => { animation: Animation; tracks: Track<unknown>[] },
	runs: number,
): unknown[][] {
	const clock = createClock();
	const { animation, tracks } = build();
	const tl = timeline(animation, { clock });
	return Array.from({ length: runs }, () => {
		void tl.play();
		const seen = [tracks.map((t) => t.peek())];
		while (tl.playing.peek()) {
			clock.advance(0.1);
			seen.push(tracks.map((t) => t.peek()));
		}
		return seen;
	});
}

describe("a replay matches the first run", () => {
	const cases: Record<
		string,
		() => { animation: Animation; tracks: Track<unknown>[] }
	> = {
		growFromCenter: () => {
			const scale = track(1);
			return { animation: growFromCenter(scale), tracks: [scale] };
		},
		"growFromPoint after a hold": () => {
			const scale = track(2);
			const position = trackPoint(3, 1);
			return {
				animation: sequence(
					hold(0.5),
					growFromPoint(scale, position, { x: 0, y: 0 }),
				),
				tracks: [scale, position],
			};
		},
		"spinInFromNothing at another speed": () => {
			const scale = track(1);
			const rotation = track(0.5);
			return {
				animation: changeSpeed(spinInFromNothing(scale, rotation), 2),
				tracks: [scale, rotation],
			};
		},
		fadeInFrom: () => {
			const opacity = track(0);
			const position = trackPoint(0, 0);
			return {
				animation: fadeInFrom(opacity, position, { x: 1, y: 0 }),
				tracks: [opacity, position],
			};
		},
		"a repeated relative move": () => {
			const position = trackPoint(0, 0);
			return {
				animation: repeat(moveBy(position, { x: 1, y: 0 }, linear), 3),
				tracks: [position],
			};
		},
		"a repeated relative spring": () => {
			const x = track(0);
			return {
				animation: repeat(
					springTo(x, (from) => from + 1),
					2,
				),
				tracks: [x],
			};
		},
	};
	for (const [name, build] of Object.entries(cases)) {
		it(name, () => {
			const [first, second, third] = playThrough(build, 3);
			expect(second).toEqual(first);
			expect(third).toEqual(first);
		});
	}

	it("random nested compositions", () => {
		for (let seed = 1; seed <= 200; seed++) {
			const build = () => {
				const rng = random(seed);
				const tracks = [track(1), track(2), track(3)];
				const make = (depth: number): Animation => {
					const target = rng.pick(tracks) as Track<number>;
					const options = {
						duration: rng.int(0, 4) / 4,
						delay: rng.chance(0.2) ? 0.25 : 0,
						...linear,
					};
					const children = () =>
						rng.repeat(rng.int(1, 3), () => make(depth - 1));
					switch (depth === 0 ? rng.int(0, 2) : rng.int(3, 6)) {
						case 0:
							return growFromCenter(target, options);
						case 1:
							return valueTo(target, rng.int(0, 9), options);
						case 2:
							return valueTo(target, (from) => from + 1, options);
						case 3:
							return sequence(...children());
						case 4:
							return lagged(children(), { lag: 0.25 });
						case 5:
							return repeat(make(depth - 1), rng.int(1, 3));
						default:
							return changeSpeed(make(depth - 1), rng.uniform(0.5, 2));
					}
				};
				return { animation: make(3), tracks };
			};
			const [first, second] = playThrough(build, 2);
			expect(second, `seed ${seed}`).toEqual(first);
		}
	});
});

describe("forgetting an export", () => {
	it("returns a from-style preset's tracks to where they stood", () => {
		const scale = track(1);
		const tl = timeline(growFromCenter(scale));
		const internals = timelineInternals(tl);
		internals?.scrub(0.5);
		internals?.reset();
		expect(scale.peek()).toBe(1);
	});
});

describe("scrubbing a repeat that accumulates", () => {
	it("lands on the same value each time it returns to the furthest cycle", () => {
		const x = track(0);
		const step = valueTo(x, (from) => from + 1, { duration: 1, ...linear });
		for (const animation of [repeat(step, 3), forever(step)]) {
			x.set(0);
			const tl = timeline(animation);
			for (let pass = 0; pass < 4; pass++) {
				tl.seek(2.5);
				expect(x.peek()).toBeCloseTo(2.5, 9);
				tl.seek(0.5);
			}
		}
	});
});
