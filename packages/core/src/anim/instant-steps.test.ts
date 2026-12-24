import { describe, expect, it } from "vitest";
import { random } from "../geometry/random.js";
import type { Track } from "../reactive/index.js";
import { track } from "../reactive/index.js";
import type { Animation } from "./animation.js";
import { valueTo } from "./move.js";
import { hold, lagged, parallel, repeat, sequence } from "./sequence.js";
import { changeSpeed } from "./speed.js";
import { timeline } from "./timeline.js";

const linear = { easing: "linear" } as const;
const jump = (x: Track<number>, to: number) => valueTo(x, to, { duration: 0 });
const add = (x: Track<number>, by: number, duration = 1) =>
	valueTo(x, (from) => from + by, { duration, ...linear });

describe("zero-length steps of a sequence", () => {
	it("a step starts from the value a zero-length step before it left", () => {
		const x = track(0);
		const tl = timeline(sequence(jump(x, 5), add(x, 1)));
		tl.seek(0);
		expect(x.peek()).toBe(5);
		tl.seek(0.5);
		expect(x.peek()).toBe(5.5);
		tl.seek(1);
		expect(x.peek()).toBe(6);
	});

	it("holds in the middle, at the end and inside other composites", () => {
		const x = track(0);
		const chain = () => sequence(add(x, 1), jump(x, 10), add(x, 1), jump(x, 3));
		for (const [animation, time, expected] of [
			[chain(), 1.5, 10.5],
			[chain(), 2, 3],
			[parallel(hold(3), chain()), 1.5, 10.5],
			[sequence(hold(1), sequence(jump(x, 4)), add(x, 1)), 1.5, 4.5],
			[changeSpeed(chain(), 2), 0.75, 10.5],
			[repeat(chain(), 2), 3.5, 10.5],
			[lagged([jump(x, 5), add(x, 1)], { lagRatio: 1 }), 0.5, 5.5],
		] as [Animation, number, number][]) {
			x.set(0);
			timeline(animation).seek(time);
			expect(x.peek()).toBeCloseTo(expected, 9);
		}
	});

	it("chains zero-length relative steps", () => {
		const x = track(0);
		timeline(sequence(add(x, 1, 0), add(x, 1, 0), add(x, 1, 0))).seek(0);
		expect(x.peek()).toBe(3);
	});

	it("parallel animations that start together still capture one value", () => {
		const x = track(0);
		const y = track(0);
		timeline(
			parallel(
				jump(x, 5),
				valueTo(y, () => x.peek(), { duration: 1, ...linear }),
			),
		).seek(1);
		expect(y.peek()).toBe(0);
	});

	it("any scrub ends where running the steps by hand does", () => {
		for (let seed = 1; seed <= 300; seed++) {
			const rng = random(seed);
			const steps = rng.repeat(rng.int(1, 6), () => ({
				duration: rng.pick([0, 0, 0.5, 1]) as number,
				by: rng.chance(0.5) ? rng.int(1, 9) : undefined,
				to: rng.int(0, 9),
			}));
			const valueAt = (time: number) => {
				let value = 0;
				let start = 0;
				for (const { duration, by, to } of steps) {
					if (start > time) break;
					const end = by === undefined ? to : value + by;
					const share =
						duration === 0 ? 1 : Math.min(1, (time - start) / duration);
					value += (end - value) * share;
					start += duration;
				}
				return value;
			};
			const x = track(0);
			const tl = timeline(
				sequence(
					...steps.map(({ duration, by, to }) =>
						by === undefined
							? valueTo(x, to, { duration, ...linear })
							: add(x, by, duration),
					),
				),
			);
			for (let i = 0; i < 12; i++) {
				const time = (rng.int(0, 8) / 8) * tl.duration;
				tl.seek(time);
				expect(x.peek(), `seed ${seed} at ${time}`).toBeCloseTo(
					valueAt(time),
					9,
				);
			}
		}
	});
});
