import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { track } from "../reactive/index.js";
import { createClock } from "../tween/clock.js";
import { resetFrameLoop } from "../tween/frame-loop.js";
import type { Animation } from "./animation.js";
import { easedLeaf } from "./animation.js";
import { valueTo } from "./move.js";
import { playOnChange } from "./play-on-change.js";

beforeEach(() => {
	resetFrameLoop();
	vi.stubGlobal("requestAnimationFrame", () => 0);
	vi.stubGlobal("cancelAnimationFrame", () => {});
});
afterEach(() => {
	vi.unstubAllGlobals();
});

describe("playOnChange", () => {
	it("plays the animation for each change, on the clock's next step", () => {
		const clock = createClock();
		const target = track(0);
		const x = track(0);
		playOnChange(
			target,
			(value) => valueTo(x, value, { duration: 1, easing: "linear" }),
			{ clock },
		);
		target.set(10);
		expect(x.peek()).toBe(0);
		clock.advance(0.5);
		clock.advance(0.5);
		expect(x.peek()).toBeCloseTo(5);
		clock.advance(0.5);
		expect(x.peek()).toBe(10);
	});

	it("passes the previous value", () => {
		const clock = createClock();
		const source = track("a");
		const seen: [string, string][] = [];
		playOnChange(
			source,
			(value, previous) => {
				seen.push([value, previous]);
				return valueTo(track(0), 1);
			},
			{ clock },
		);
		source.set("b");
		clock.advance(0.1);
		source.set("c");
		clock.advance(0.1);
		expect(seen).toEqual([
			["b", "a"],
			["c", "b"],
		]);
	});

	it("aborts the run in flight when the value changes again", () => {
		const clock = createClock();
		const source = track(0);
		const aborted = vi.fn();
		const x = track(0);
		const built: number[] = [];
		playOnChange(
			source,
			(value): Animation => {
				built.push(value);
				return easedLeaf(
					{ duration: 2 },
					{
						apply: (_, raw) => x.set(value * raw),
						abort: aborted,
					},
				);
			},
			{ clock },
		);
		source.set(1);
		clock.advance(0.1);
		clock.advance(1);
		expect(aborted).not.toHaveBeenCalled();
		source.set(2);
		clock.advance(0.1);
		expect(aborted).toHaveBeenCalledTimes(1);
		expect(built).toEqual([1, 2]);
		// The first run is gone: only the second writes, from its own start.
		clock.advance(1);
		expect(x.peek()).toBeCloseTo(1, 6);
	});

	it("replaces a tween of the same track, starting from where the old one stopped", () => {
		const clock = createClock();
		const source = track(10);
		const x = track(0);
		playOnChange(
			source,
			(value) => valueTo(x, value, { duration: 1, easing: "linear" }),
			{ clock },
		);
		source.set(10);
		clock.advance(0.1);
		expect(x.peek()).toBe(0);
		source.set(20);
		clock.advance(0.01);
		clock.advance(0.5);
		const middle = x.peek();
		expect(middle).toBeGreaterThan(0);
		source.set(0);
		clock.advance(0.01);
		clock.advance(0.5);
		expect(x.peek()).toBeLessThan(middle);
	});

	it("plays once for several writes in one frame, for the last value", () => {
		const clock = createClock();
		const source = track(0);
		const animate = vi.fn((value: number) => valueTo(track(0), value));
		playOnChange(source, animate, { clock });
		source.set(1);
		source.set(2);
		source.set(3);
		clock.advance(0.1);
		expect(animate).toHaveBeenCalledTimes(1);
		expect(animate).toHaveBeenCalledWith(3, 0);
	});

	it("ignores a write back to the last played value", () => {
		const clock = createClock();
		const source = track(0);
		const animate = vi.fn(() => valueTo(track(0), 1));
		playOnChange(source, animate, { clock });
		source.set(1);
		source.set(0);
		clock.advance(0.1);
		expect(animate).not.toHaveBeenCalled();
	});

	it("runs for the current value with immediate", () => {
		const clock = createClock();
		const x = track(0);
		playOnChange(
			track(4),
			(value) => valueTo(x, value, { duration: 1, easing: "linear" }),
			{ clock, immediate: true },
		);
		clock.advance(1);
		expect(x.peek()).toBe(4);
	});

	it("stops watching and aborts the run when stopped", () => {
		const clock = createClock();
		const source = track(0);
		const x = track(0);
		const stop = playOnChange(
			source,
			(value) => valueTo(x, value, { duration: 1, easing: "linear" }),
			{ clock },
		);
		source.set(10);
		clock.advance(0.1);
		clock.advance(0.5);
		const at = x.peek();
		stop();
		clock.advance(1);
		expect(x.peek()).toBe(at);
		source.set(20);
		clock.advance(1);
		expect(x.peek()).toBe(at);
	});

	it("jumps under reduced motion, like any run", () => {
		const clock = createClock({ reducedMotion: "reduce" });
		const source = track(0);
		const x = track(0);
		playOnChange(source, (value) => valueTo(x, value, { duration: 5 }), {
			clock,
		});
		source.set(7);
		clock.advance(0.1);
		expect(x.peek()).toBe(7);
	});
});
