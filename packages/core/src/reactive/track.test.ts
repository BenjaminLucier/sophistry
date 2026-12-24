import { describe, expect, expectTypeOf, it, vi } from "vitest";
import type { Readable, Track } from "./track.js";
import { derive, isReadable, track } from "./track.js";

describe("track", () => {
	it("reads what was written and notifies on change only", () => {
		const t = track(1);
		const onStale = vi.fn();
		t.subscribe(onStale);
		t.set(1);
		expect(onStale).not.toHaveBeenCalled();
		t.set(2);
		expect(t.peek()).toBe(2);
		expect(onStale).toHaveBeenCalledTimes(1);
	});

	it("honours equals: false and custom comparators", () => {
		const always = track(0, { equals: false });
		const loose = track({ x: 1 }, { equals: (a, b) => a.x === b.x });
		const a = vi.fn();
		const b = vi.fn();
		always.subscribe(a);
		loose.subscribe(b);
		always.set(0);
		loose.set({ x: 1 });
		expect(a).toHaveBeenCalledTimes(1);
		expect(b).not.toHaveBeenCalled();
	});

	it("stops notifying after unsubscribe, even mid-notification", () => {
		const t = track(0);
		const later = vi.fn();
		let stopLater = () => {};
		t.subscribe(() => stopLater());
		stopLater = t.subscribe(later);
		t.set(1);
		expect(later).not.toHaveBeenCalled();
	});

	it("keeps a callback subscribed until each of its subscriptions ends", () => {
		const t = track(0);
		const onStale = vi.fn();
		const stopFirst = t.subscribe(onStale);
		const stopSecond = t.subscribe(onStale);
		stopFirst();
		stopFirst();
		t.set(1);
		expect(onStale).toHaveBeenCalledTimes(1);
		stopSecond();
		t.set(2);
		expect(onStale).toHaveBeenCalledTimes(1);
	});

	it("tells a subscriber that subscribes again while being told only once", () => {
		const t = track(0);
		let told = 0;
		let stop = () => {};
		const onStale = () => {
			// Bounded, so a failure is an assertion and not a hang.
			if (++told > 10) return;
			stop();
			stop = t.subscribe(onStale);
		};
		stop = t.subscribe(onStale);
		t.set(1);
		expect(told).toBe(1);
		t.set(2);
		expect(told).toBe(2);
	});
});

describe("derive", () => {
	it("recomputes lazily, once per change of input", () => {
		const t = track(1);
		const compute = vi.fn((value: number) => value * 2);
		const doubled = derive(t, compute);
		expect(compute).not.toHaveBeenCalled();
		expect(doubled.peek()).toBe(2);
		expect(doubled.peek()).toBe(2);
		expect(compute).toHaveBeenCalledTimes(1);
		t.set(2);
		t.set(3);
		expect(doubled.peek()).toBe(6);
		expect(compute).toHaveBeenCalledTimes(2);
	});

	it("combines several sources without glitches", () => {
		const a = track(1);
		const left = derive(a, (v) => v + 1);
		const right = derive(a, (v) => v * 10);
		const sum = derive([left, right], (l, r) => l + r);
		expect(sum.peek()).toBe(12);
		a.set(2);
		expect(sum.peek()).toBe(23);
	});

	it("subscribes through to its sources", () => {
		const a = track(1);
		const b = track(2);
		const onStale = vi.fn();
		const stop = derive([a, b], (x, y) => x + y).subscribe(onStale);
		a.set(5);
		b.set(6);
		expect(onStale).toHaveBeenCalledTimes(2);
		stop();
		a.set(7);
		expect(onStale).toHaveBeenCalledTimes(2);
	});
});

describe("isReadable narrowing", () => {
	it("narrows a union of a Track and its value to the Track, and filters keep the type", () => {
		const narrow = (value: Track<number> | number) => {
			if (isReadable(value)) {
				expectTypeOf(value).toEqualTypeOf<Track<number>>();
				value.set(4);
			} else {
				expectTypeOf(value).toEqualTypeOf<number>();
			}
		};
		narrow(track(3));
		const items: (Track<number> | number)[] = [1, track(2)];
		const tracks = items.filter(isReadable);
		expectTypeOf(tracks).toEqualTypeOf<Track<number>[]>();
		expect(tracks).toHaveLength(1);
		const unknownValue: unknown = track(1);
		if (isReadable(unknownValue)) {
			expectTypeOf(unknownValue).toEqualTypeOf<Readable<unknown>>();
		}
	});
});

describe("isReadable", () => {
	it("recognises tracks, derivations and duck-typed readables", () => {
		expect(isReadable(track(0))).toBe(true);
		expect(isReadable(derive(track(0), (v) => v))).toBe(true);
		expect(isReadable({ peek: () => 1, subscribe: () => () => {} })).toBe(true);
		expect(isReadable({ x: 1 })).toBe(false);
		expect(isReadable(null)).toBe(false);
		expect(isReadable(() => 1)).toBe(false);
	});
});
