import { describe, expect, it } from "vitest";
import { random } from "../geometry/random.js";
import type { Track } from "../reactive/index.js";
import { track } from "../reactive/index.js";
import { createClock } from "../tween/clock.js";
import { trackPoint } from "../tween/index.js";
import type { Animation } from "./animation.js";
import { circumscribe, flash } from "./emphasis.js";
import { fadeInFrom } from "./fade.js";
import { growFromCenter, growFromPoint, spinInFromNothing } from "./growing.js";
import { focusOn, showPassingFlash } from "./indication.js";
import { moveAlong, moveBy, valueTo } from "./move.js";
import { applyFunction } from "./movement.js";
import { forever, hold, lagged, repeat, sequence } from "./sequence.js";
import { changeSpeed } from "./speed.js";
import { springTo } from "./spring.js";
import { play, timeline, timelineInternals } from "./timeline.js";
import { morph } from "./transform.js";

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
		"circumscribe after a hold": () => {
			const progress = track(0.4);
			return {
				animation: sequence(hold(0.5), circumscribe(progress)),
				tracks: [progress],
			};
		},
		"flash after a hold": () => {
			const radius = track(1);
			const opacity = track(0);
			return {
				animation: sequence(hold(0.5), flash(radius, opacity, { from: 0.2 })),
				tracks: [radius, opacity],
			};
		},
		"focusOn after a hold": () => {
			const radius = track(1);
			const opacity = track(0.5);
			return {
				animation: sequence(hold(0.5), focusOn(radius, opacity, { from: 3 })),
				tracks: [radius, opacity],
			};
		},
		"showPassingFlash after a hold": () => {
			const progress = track(1);
			return {
				animation: sequence(hold(0.5), showPassingFlash(progress)),
				tracks: [progress],
			};
		},
		"moveAlong after a hold": () => {
			const position = trackPoint(5, 5);
			const path = [
				{ x: 0, y: 0 },
				{ x: 2, y: 0 },
			];
			return {
				animation: sequence(hold(0.5), moveAlong(position, path)),
				tracks: [position],
			};
		},
		"morph and a repeated applyFunction": () => {
			const square = [
				{ x: 0, y: 0 },
				{ x: 1, y: 0 },
				{ x: 1, y: 1 },
				{ x: 0, y: 1 },
			];
			const triangle = square.slice(0, 3);
			const shape = track(square);
			const moved = track(triangle);
			return {
				animation: sequence(
					morph(shape, triangle),
					repeat(
						applyFunction(moved, (p) => ({ x: p.x + 1, y: p.y })),
						2,
					),
				),
				tracks: [shape, moved] as unknown as Track<unknown>[],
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

describe("the cycles of a fixed repeat are identical", () => {
	const cycles: Record<string, (tracks: Track<number>[]) => Animation> = {
		"around a repeat that accumulates": ([x]) =>
			repeat(
				valueTo(x, (from) => from + 1, { duration: 1, ...linear }),
				2,
			),
		"around one inside a sequence": ([x, y]) =>
			sequence(
				valueTo(y, 4, { duration: 0.5, ...linear }),
				repeat(
					springTo(x, (from) => from + 1),
					2.5,
				),
			),
		"around one a later step writes over": ([x]) =>
			sequence(
				repeat(valueTo(x, 5, { duration: 1, ...linear }), 2),
				valueTo(x, 7, { duration: 1, ...linear }),
			),
		"with a grow preset that starts later": ([x]) =>
			sequence(hold(0.5), growFromCenter(x)),
		"with a circumscribe that starts later": ([x]) =>
			sequence(hold(0.5), circumscribe(x)),
	};
	for (const [name, build] of Object.entries(cycles)) {
		it(name, () => {
			const tracks = [track(1), track(2)];
			const cycle = build(tracks);
			const tl = timeline(repeat(cycle, 4, { start: "fixed" }));
			const sample = (time: number) => {
				tl.seek(time);
				return tracks.map((t) => t.peek());
			};
			const shares = [0.1, 0.3, 0.55, 0.8, 0.95];
			const at = (n: number) =>
				shares.map((share) => sample((n + share) * cycle.duration));
			const first = at(0);
			for (const n of [1, 2, 0, 3, 1]) {
				at(n).forEach((values, i) => {
					values.forEach((value, k) => {
						expect(value, `cycle ${n} at ${shares[i]}`).toBeCloseTo(
							first[i][k],
							9,
						);
					});
				});
			}
		});
	}

	it("and leave a track to the newer run that took it over", () => {
		for (const older of [
			(x: Track<number>) => valueTo(x, 1, { duration: 1, ...linear }),
			(x: Track<number>) => springTo(x, 1, { stiffness: 400, damping: 40 }),
		]) {
			const clock = createClock();
			const x = track(0);
			void play(forever(older(x), { start: "fixed" }), { clock });
			clock.advance(0.1);
			void play(valueTo(x, 10, { duration: 4, ...linear }), { clock });
			const from = x.peek();
			const seen: number[] = [];
			x.subscribe(() => seen.push(x.peek()));
			for (let i = 0; i < 20; i++) clock.advance(0.1);
			expect(x.peek()).toBeCloseTo(from + (10 - from) / 2, 9);
			expect(seen).toEqual(seen.toSorted((a, b) => a - b));
		}
	});

	it("and take their targets from the one capture", () => {
		const x = track(0);
		let asked = 0;
		const tl = timeline(
			repeat(
				valueTo(x, () => ++asked, { duration: 1, ...linear }),
				3,
				{ start: "fixed" },
			),
		);
		for (const time of [0.5, 1.5, 2.5]) tl.seek(time);
		expect(asked).toBe(1);
	});
});
