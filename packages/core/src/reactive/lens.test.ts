/**
 * `lens` and `at`: writable views of a track, including under `draggable`.
 */

import { describe, expect, expectTypeOf, it } from "vitest";
import { draggable } from "../interact/drag.js";
import { scalarParam } from "../interact/param.js";
import type { ScenePointerEvent } from "../interact/types.js";
import { at, lens } from "./lens.js";
import { isReadable } from "./readable.js";
import type { Track } from "./track.js";
import { track } from "./track.js";

function ev(x: number, y: number): ScenePointerEvent {
	return {
		native: { clientX: x, clientY: y, target: null },
		pointerId: 1,
		canonical: { x, y },
		scene: { x, y },
		local: { x, y },
		camera: 0,
		id: 1,
		pick: () => null,
		stopPropagation: () => {},
	} as unknown as ScenePointerEvent;
}

describe("lens", () => {
	const box = () => track({ width: 4, height: 2 });
	const widthOf = (source: Track<{ width: number; height: number }>) =>
		lens(
			source,
			(value) => value.width,
			(value, width) => ({ ...value, width }),
		);

	it("reads a part and writes it back through the source", () => {
		const source = box();
		const width = widthOf(source);
		expect(width.peek()).toBe(4);
		width.set(6);
		expect(source.peek()).toEqual({ width: 6, height: 2 });
		expect(width.peek()).toBe(6);
		source.set({ width: 1, height: 9 });
		expect(width.peek()).toBe(1);
	});

	it("is a Readable that is told when the source changes", () => {
		const source = box();
		const width = widthOf(source);
		expect(isReadable(width)).toBe(true);
		let told = 0;
		const stop = width.subscribe(() => told++);
		source.set({ width: 5, height: 2 });
		width.set(7);
		expect(told).toBe(2);
		stop();
		source.set({ width: 8, height: 2 });
		expect(told).toBe(2);
	});

	it("keeps the identity of a value read until the source moves", () => {
		const source = track({ a: { n: 1 }, b: 2 });
		const a = lens(
			source,
			(value) => value.a,
			(value, next) => ({ ...value, a: next }),
		);
		expect(a.peek()).toBe(a.peek());
		const first = a.peek();
		a.set({ n: 2 });
		expect(a.peek()).not.toBe(first);
	});

	it("can combine several values, and lenses compose", () => {
		const x = track(1);
		const y = track(3);
		const source = track([x.peek(), y.peek()] as const);
		const mean = lens(
			source,
			([a, b]) => (a + b) / 2,
			([a, b], value) =>
				[a + (value - (a + b) / 2), b + (value - (a + b) / 2)] as const,
		);
		expect(mean.peek()).toBe(2);
		mean.set(5);
		expect(source.peek()).toEqual([4, 6]);
		const half = lens(
			mean,
			(value) => value / 2,
			(_, value) => value * 2,
		);
		half.set(1);
		expect(source.peek()).toEqual([1, 3]);
	});

	it("passes setFrame and the source's own settling through", () => {
		const source = track(5, { range: [0, 10], step: 1 });
		const doubled = lens(
			source,
			(value) => value * 2,
			(_, value) => value / 2,
		);
		doubled.set(30);
		expect(source.peek()).toBe(10);
		doubled.set(7);
		expect(source.peek()).toBe(4);
		expect(doubled.peek()).toBe(8);
		const frame = (doubled as { setFrame?: (value: number) => void }).setFrame;
		frame?.(7);
		expect(source.peek()).toBe(3.5);
		expect(
			lens(
				track(1),
				(v) => v,
				(_, v) => v,
			),
		).not.toHaveProperty("setFrame");
	});

	it("is typed by the part it views", () => {
		const width = widthOf(box());
		expectTypeOf(width).toEqualTypeOf<Track<number>>();
		lens(
			box(),
			(value) => value.width,
			// @ts-expect-error the setter must return the source's value
			(_, width) => width,
		);
	});
});

describe("at", () => {
	it("reads and writes one entry, copying the array", () => {
		const heights = track([3, 5, 2]);
		const second = at(heights, 1);
		const before = heights.peek();
		expect(second.peek()).toBe(5);
		second.set(8);
		expect(heights.peek()).toEqual([3, 8, 2]);
		expect(heights.peek()).not.toBe(before);
		expect(before).toEqual([3, 5, 2]);
	});

	it("follows the array when it is replaced", () => {
		const heights = track([1, 2, 3]);
		const last = at(heights, 2);
		heights.set([7, 8, 9]);
		expect(last.peek()).toBe(9);
	});

	it("reads undefined past the end and refuses to write there", () => {
		const heights = track([1]);
		const missing = at(heights, 3);
		expect(missing.peek()).toBeUndefined();
		expect(() => missing.set(1)).toThrow(RangeError);
		expect(() => at(heights, -1)).toThrow(RangeError);
		expect(() => at(heights, 0.5)).toThrow(RangeError);
	});

	it("types each entry of a tuple", () => {
		const pair = track(["name", 4] as [string, number]);
		expectTypeOf(at(pair, 0)).toEqualTypeOf<Track<string>>();
		expectTypeOf(at(pair, 1)).toEqualTypeOf<Track<number>>();
		expectTypeOf(at(track([1, 2]), 0)).toEqualTypeOf<Track<number>>();
		// @ts-expect-error a pair has no third entry
		at(pair, 2);
	});

	it("is dragged one entry at a time with draggable", () => {
		const heights = track([3, 5, 2]);
		const entry = at(heights, 1);
		const slider = scalarParam(
			{ x: 0, y: 0 },
			{ x: 10, y: 0 },
			{ range: [0, 10], step: 1 },
		);
		const { drag, keyboard } = draggable(entry, {
			param: slider,
			threshold: 0,
		});
		expect(drag.start(ev(5, 0))).toBe(true);
		drag.move(ev(8, 0));
		drag.end(ev(8, 0), false);
		expect(heights.peek()).toEqual([3, 8, 2]);
		keyboard.nudge({ x: 1, y: 0 }, false);
		expect(heights.peek()).toEqual([3, 9, 2]);
		// A cancelled drag puts the entry back.
		drag.start(ev(9, 0));
		drag.move(ev(2, 0));
		expect(heights.peek()).toEqual([3, 2, 2]);
		drag.end(ev(2, 0), true);
		expect(heights.peek()).toEqual([3, 9, 2]);
	});

	it("is dragged as a combination of two values with a lens", () => {
		const low = track(2);
		const high = track(8);
		const range = track({ low: low.peek(), high: high.peek() });
		const centre = lens(
			range,
			(value) => (value.low + value.high) / 2,
			(value, next) => {
				const half = (value.high - value.low) / 2;
				return { low: next - half, high: next + half };
			},
		);
		const slider = scalarParam(
			{ x: 0, y: 0 },
			{ x: 10, y: 0 },
			{ range: [0, 10] },
		);
		const { drag } = draggable(centre, { param: slider, threshold: 0 });
		drag.start(ev(5, 0));
		drag.move(ev(7, 0));
		drag.end(ev(7, 0), false);
		expect(range.peek()).toEqual({ low: 4, high: 10 });
	});
});
