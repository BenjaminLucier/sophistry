/**
 * `useTrackControl`: a number track bound to a native range input.
 */

import { render } from "@solidjs/web";
import { derive, track } from "@sophistry/core";
import { flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useTrackControl } from "./hooks.js";
import type { DomHarness } from "./test/dom.js";
import { installDom, mountPoint } from "./test/dom.js";

let dom: DomHarness;
beforeEach(() => {
	dom = installDom();
});
afterEach(() => dom.restore());

function slider(source: Parameters<typeof useTrackControl>[0]) {
	const host = mountPoint();
	let control: ReturnType<typeof useTrackControl> | undefined;
	const dispose = render(() => {
		control = useTrackControl(source);
		return (
			<input
				type="range"
				min={control.min()}
				max={control.max()}
				step={control.step()}
				value={control.value()}
			/>
		);
	}, host);
	if (!control) throw new Error("no control");
	return {
		host,
		control,
		dispose,
		input: () => host.querySelector("input") as HTMLInputElement,
	};
}

describe("useTrackControl", () => {
	it("hands a native range input the track's constraint and value", () => {
		const { input, control } = slider(track(3, { range: [1, 10], step: 0.5 }));
		expect(input().getAttribute("min")).toBe("1");
		expect(input().getAttribute("max")).toBe("10");
		expect(input().getAttribute("step")).toBe("0.5");
		expect(control.value()).toBe(3);
	});

	it("follows writes to the track and writes back through the setter", () => {
		const value = track(3, { range: [1, 10], step: 1 });
		const { control } = slider(value);
		value.set(7);
		flush();
		expect(control.value()).toBe(7);
		control.set(99);
		flush();
		expect(value.peek()).toBe(10);
		expect(control.value()).toBe(10);
		control.set(4.4);
		flush();
		expect(control.value()).toBe(4);
	});

	it("follows a reactive range", () => {
		const cap = track(10);
		const value = track(5, { range: derive(cap, (max) => [0, max] as const) });
		const { control, input } = slider(value);
		expect(control.max()).toBe(10);
		cap.set(3);
		flush();
		expect(control.max()).toBe(3);
		expect(input().getAttribute("max")).toBe("3");
		expect(control.value()).toBe(3);
	});

	it("is continuous and unbounded for a track without a constraint", () => {
		const { control } = slider(track(2));
		expect(control.min()).toBeUndefined();
		expect(control.max()).toBeUndefined();
		expect(control.step()).toBe("any");
		control.setPosition(0.25);
		flush();
		expect(control.value()).toBe(0.25);
	});

	it("moves a log track evenly in log space through position", () => {
		const value = track(1, { range: [1, 1000], scale: "log" });
		const { control } = slider(value);
		expect(control.scale).toBe("log");
		expect(control.step()).toBe("any");
		expect(control.position()).toBe(0);
		control.setPosition(1 / 3);
		flush();
		expect(value.peek()).toBeCloseTo(10, 9);
		expect(control.position()).toBeCloseTo(1 / 3, 9);
		control.setPosition(1);
		flush();
		expect(value.peek()).toBeCloseTo(1000, 9);
	});

	it("snaps a log position to the track's factor step", () => {
		const value = track(1, { range: [1, 1000], step: 10, scale: "log" });
		const { control } = slider(value);
		control.setPosition(0.4);
		flush();
		expect(value.peek()).toBe(10);
	});

	it("gives a native range one notch per stop", () => {
		const stops = [1, 2 ** 0.25, 2 ** 0.5, 2];
		const value = track(1, { stops });
		const { control } = slider(value);
		expect(control.min()).toBe(0);
		expect(control.max()).toBe(3);
		expect(control.step()).toBe(1);
		expect(control.stops()).toEqual(stops);
		expect(control.index()).toBe(0);
		control.setIndex(2);
		flush();
		expect(value.peek()).toBe(2 ** 0.5);
		expect(control.index()).toBe(2);
		control.setIndex(99);
		flush();
		expect(value.peek()).toBe(2);
		control.setIndex(-5);
		flush();
		expect(value.peek()).toBe(1);
		control.setPosition(1 / 3 + 0.01);
		flush();
		expect(control.index()).toBe(1);
		expect(control.position()).toBeCloseTo(1 / 3, 12);
		control.set(1.9);
		flush();
		expect(value.peek()).toBe(2);
	});

	it("has no stops, and an index of -1, for an ordinary track", () => {
		const value = track(3, { range: [0, 9], step: 1 });
		const { control } = slider(value);
		expect(control.stops()).toBeUndefined();
		expect(control.index()).toBe(-1);
		control.setIndex(4);
		flush();
		expect(value.peek()).toBe(3);
	});

	it("sends set, setPosition and setIndex through the track's keep rule", () => {
		const value = track(5, {
			range: [0, 10],
			step: 1,
			keep: (next, previous) => (next === previous ? next : Math.max(next, 2)),
		});
		const { control } = slider(value);
		control.set(0);
		flush();
		expect(value.peek()).toBe(2);
		control.setPosition(0.1);
		flush();
		expect(value.peek()).toBe(2);
		const choices = track(0, { stops: [0, 1, 2], keep: (n) => Math.max(n, 1) });
		const picked = slider(choices).control;
		picked.setIndex(0);
		flush();
		expect(choices.peek()).toBe(1);
	});

	it("keeps a log track whole through setPosition", () => {
		const value = track(50, {
			range: [50, 5000],
			scale: "log",
			keep: Math.round,
		});
		const { control } = slider(value);
		control.setPosition(0.333);
		flush();
		expect(value.peek()).toBe(Math.round(50 * 100 ** 0.333));
		expect(Number.isInteger(value.peek())).toBe(true);
		control.setPosition(1);
		flush();
		expect(value.peek()).toBe(5000);
	});

	it("unsubscribes from the track when disposed", () => {
		const value = track(1, { range: [0, 2] });
		let subscribers = 0;
		const watched = Object.assign(Object.create(value), {
			subscribe(onStale: () => void) {
				subscribers++;
				const stop = value.subscribe(onStale);
				return () => {
					subscribers--;
					stop();
				};
			},
		});
		const { dispose } = slider(watched);
		expect(subscribers).toBeGreaterThan(0);
		dispose();
		expect(subscribers).toBe(0);
	});
});
