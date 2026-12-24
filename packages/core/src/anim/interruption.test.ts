import { describe, expect, it } from "vitest";
import { track } from "../reactive/index.js";
import { createClock } from "../tween/clock.js";
import { lensTarget } from "../tween/target.js";
import { growFromCenter } from "./growing.js";
import { valueTo } from "./move.js";
import { parallel } from "./sequence.js";
import { play, timeline } from "./timeline.js";
import { driveProgress } from "./types.js";

const linear = { easing: "linear" } as const;

describe("a run that takes over a busy track", () => {
	it("keeps it when the new run is over at once", async () => {
		for (const context of [{}, { reducedMotion: "reduce" }] as const) {
			const clock = createClock();
			const x = track(0);
			void play(valueTo(x, 10, { duration: 2, ...linear }), { clock });
			clock.advance(1);
			const duration = "reducedMotion" in context ? 1 : 0;
			await play(valueTo(x, 0, { duration }), { clock, ...context });
			clock.advance(0.5);
			expect(x.peek()).toBe(0);
			clock.advance(5);
			expect(x.peek()).toBe(0);
		}
	});

	it("keeps it when the new run finishes on another clock between two steps", () => {
		const slow = createClock();
		const fast = createClock();
		const x = track(0);
		void play(valueTo(x, 10, { duration: 2, ...linear }), { clock: slow });
		slow.advance(1);
		void play(valueTo(x, -1, { duration: 0.1 }), { clock: fast });
		fast.advance(0.1);
		slow.advance(0.5);
		expect(x.peek()).toBe(-1);
	});

	it("is not undone when the older grow preset is aborted", async () => {
		const clock = createClock();
		const scale = track(1);
		const older = new AbortController();
		const grown = play(growFromCenter(scale, { duration: 5 }), {
			clock,
			signal: older.signal,
		});
		clock.advance(1);
		void play(valueTo(scale, 2, { duration: 0.5, ...linear }), { clock });
		clock.advance(0.5);
		expect(scale.peek()).toBe(2);
		older.abort();
		await expect(grown).resolves.toBe("aborted");
		expect(scale.peek()).toBe(2);
	});

	it("an aborted grow preset nothing took over still snaps to rest", () => {
		const clock = createClock();
		const scale = track(1);
		const tl = timeline(growFromCenter(scale), { clock });
		void tl.play();
		clock.advance(0.2);
		tl.abort();
		expect(scale.peek()).toBe(1);
	});
});

describe("stopping a run from its own first sample", () => {
	it("abort() leaves nothing playing", async () => {
		const clock = createClock();
		const stop = new AbortController();
		let samples = 0;
		const tl = timeline(
			driveProgress(() => {
				samples++;
				stop.abort();
			}),
			{ clock, signal: stop.signal },
		);
		await expect(tl.play()).resolves.toBe("aborted");
		expect(tl.playing.peek()).toBe(false);
		clock.advance(0.5);
		expect(samples).toBe(1);
	});

	it("pause() holds until play() resumes", async () => {
		const clock = createClock();
		let value = 0;
		const tl = timeline(
			valueTo(
				lensTarget(
					() => value,
					(next) => {
						value = next;
						if (next === 0) tl.pause();
					},
				),
				1,
				linear,
			),
			{ clock },
		);
		const run = tl.play();
		expect(tl.playing.peek()).toBe(false);
		clock.advance(0.5);
		expect(value).toBe(0);
		void tl.play();
		clock.advance(1);
		await expect(run).resolves.toBe("done");
		expect(value).toBe(1);
	});
});

describe("an animation that throws", () => {
	const failing = (at: number) =>
		driveProgress(
			(t) => {
				if (t >= at) throw new Error("sample failed");
			},
			{ duration: 1, ...linear },
		);

	it("ends its run, so the promise settles and the clock is let go", async () => {
		const clock = createClock();
		const scale = track(1);
		const tl = timeline(
			parallel(growFromCenter(scale, { duration: 2 }), failing(0.5)),
			{ clock },
		);
		const run = tl.play();
		clock.advance(0.25);
		expect(() => clock.advance(0.5)).toThrow("sample failed");
		await expect(
			Promise.race([run, Promise.resolve().then(() => "pending")]),
		).resolves.toBe("aborted");
		expect(tl.playing.peek()).toBe(false);
		expect(scale.peek()).toBe(1);
		expect(() => clock.advance(0.5)).not.toThrow();
	});

	it("throws from play() when the first sample fails, and leaves nothing playing", () => {
		for (const reducedMotion of ["no-preference", "reduce"] as const) {
			const clock = createClock();
			const tl = timeline(failing(0), { clock, reducedMotion });
			expect(() => tl.play()).toThrow("sample failed");
			expect(tl.playing.peek()).toBe(false);
			expect(() => clock.advance(0.5)).not.toThrow();
		}
	});
});
