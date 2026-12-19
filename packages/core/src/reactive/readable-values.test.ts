import { describe, expect, expectTypeOf, it, vi } from "vitest";
import {
	combine,
	constant,
	derive,
	isReadable,
	type MaybeReadable,
	type Readable,
	readValue,
	track,
} from "./index.js";

/** A readable that counts its subscriptions. */
function counted<T>(value: T) {
	const source = track(value);
	const stats = { subscribed: 0, active: 0 };
	const readable: Readable<T> & { set(next: T): void } = {
		peek: () => source.peek(),
		set: (next) => source.set(next),
		subscribe(onStale) {
			stats.subscribed++;
			stats.active++;
			const stop = source.subscribe(onStale);
			return () => {
				stats.active--;
				stop();
			};
		},
	};
	return { readable, stats };
}

describe("constant", () => {
	it("holds its value and never notifies", () => {
		const unit = constant(4);
		expect(unit.peek()).toBe(4);
		expect(isReadable(unit)).toBe(true);
		const stop = unit.subscribe(() => {
			throw new Error("constants never change");
		});
		stop();
		expectTypeOf(unit).toEqualTypeOf<Readable<number>>();
	});

	it("shares one unsubscribe function across subscriptions", () => {
		const unit = constant("a");
		expect(unit.subscribe(() => {})).toBe(unit.subscribe(() => {}));
	});
});

describe("readValue", () => {
	it("peeks a readable and passes a plain value through", () => {
		const t = track(2);
		expect(readValue(t)).toBe(2);
		expect(readValue(5)).toBe(5);
		expect(readValue(derive(t, (v) => v * 2))).toBe(4);
		expect(readValue(undefined)).toBeUndefined();
		const flag = true as MaybeReadable<boolean>;
		expectTypeOf(readValue(flag)).toEqualTypeOf<boolean>();
		expectTypeOf(readValue(t)).toEqualTypeOf<number>();
	});

	it("never subscribes", () => {
		const { readable, stats } = counted(1);
		readValue(readable);
		expect(stats.subscribed).toBe(0);
	});
});

describe("derive with plain inputs", () => {
	it("passes plain values through and tracks the readables", () => {
		const t = track(2);
		const scaled = derive([t, 10], (value, factor) => value * factor);
		expect(scaled.peek()).toBe(20);
		t.set(3);
		expect(scaled.peek()).toBe(30);
	});

	it("infers a mixed tuple, in order", () => {
		const t = track(1);
		const name = track("a");
		derive([t, "x", name, { n: 1 }], (a, b, c, d) => {
			expectTypeOf(a).toEqualTypeOf<number>();
			expectTypeOf(b).toEqualTypeOf<"x">();
			expectTypeOf(c).toEqualTypeOf<string>();
			expectTypeOf(d).toEqualTypeOf<{ readonly n: 1 }>();
			return a;
		});
		const result = derive([t, true], (a, b) => (b ? `${a}` : null));
		expectTypeOf(result).toEqualTypeOf<Readable<string | null>>();
		const single = derive(t, (value) => value > 0);
		expectTypeOf(single).toEqualTypeOf<Readable<boolean>>();
	});

	it("never subscribes to plain inputs", () => {
		const { readable, stats } = counted(1);
		const sum = derive([readable, 5, "s"], (a, b) => a + b);
		const stop = sum.subscribe(() => {});
		expect(stats.subscribed).toBe(1);
		stop();
		expect(stats.active).toBe(0);
		const allPlain = derive([1, 2], (a, b) => a + b);
		expect(allPlain.peek()).toBe(3);
		allPlain.subscribe(() => {})();
	});

	it("tells subscribers when a readable input moves", () => {
		const t = track(1);
		const sum = derive([t, 1], (a, b) => a + b);
		const onStale = vi.fn();
		sum.subscribe(onStale);
		t.set(2);
		expect(onStale).toHaveBeenCalledTimes(1);
		expect(sum.peek()).toBe(3);
	});

	it("recomputes only when an input changed", () => {
		const t = track(1);
		const compute = vi.fn((a: number, b: number) => a + b);
		const sum = derive([t, 2], compute);
		sum.peek();
		sum.peek();
		expect(compute).toHaveBeenCalledTimes(1);
		t.set(5);
		sum.peek();
		expect(compute).toHaveBeenCalledTimes(2);
	});

	it("sees no mix of old and new values in a diamond", () => {
		const root = track(1);
		const double = derive(root, (v) => v * 2);
		const triple = derive([root, 3], (v, k) => v * k);
		const seen: [number, number][] = [];
		const both = derive([double, triple, 0], (a, b) => {
			seen.push([a, b]);
			return a + b;
		});
		const onStale = vi.fn();
		both.subscribe(onStale);
		root.set(2);
		root.set(3);
		expect(both.peek()).toBe(15);
		// Two writes, one recompute, from a consistent pair.
		expect(seen).toEqual([[6, 9]]);
		root.set(4);
		expect(both.peek()).toBe(20);
		expect(seen.at(-1)).toEqual([8, 12]);
		expect(onStale).toHaveBeenCalled();
	});

	it("reads an array as a tuple of inputs", () => {
		const list = derive([[1, 2, 3]], (items) => items.length);
		expect(list.peek()).toBe(3);
	});
});

describe("combine", () => {
	it("combines an object of readables and plain values", () => {
		const a = track(1);
		const point = combine({ a, b: 3, label: "p" });
		expectTypeOf(point).toEqualTypeOf<
			Readable<{ readonly a: number; readonly b: 3; readonly label: "p" }>
		>();
		expect(point.peek()).toEqual({ a: 1, b: 3, label: "p" });
		a.set(2);
		expect(point.peek()).toEqual({ a: 2, b: 3, label: "p" });
	});

	it("combines a tuple", () => {
		const a = track("x");
		const pair = combine([a, 7]);
		expectTypeOf(pair).toEqualTypeOf<Readable<readonly [string, 7]>>();
		expect(pair.peek()).toEqual(["x", 7]);
		a.set("y");
		expect(pair.peek()).toEqual(["y", 7]);
	});

	it("keeps the same object until an input changes", () => {
		const a = track(1);
		const point = combine({ a, b: 2 });
		const first = point.peek();
		expect(point.peek()).toBe(first);
		a.set(1);
		expect(point.peek()).toBe(first);
		a.set(2);
		expect(point.peek()).not.toBe(first);
	});

	it("subscribes only to readable fields", () => {
		const { readable, stats } = counted(1);
		const onStale = vi.fn();
		const stop = combine({ a: readable, b: 2, c: [1] }).subscribe(onStale);
		expect(stats.subscribed).toBe(1);
		readable.set(2);
		expect(onStale).toHaveBeenCalledTimes(1);
		stop();
		expect(stats.active).toBe(0);
	});

	it("handles empty inputs", () => {
		expect(combine({}).peek()).toEqual({});
		expect(combine([]).peek()).toEqual([]);
	});

	it("is a Readable usable as an input", () => {
		const a = track(1);
		const label = derive(combine({ a, b: 2 }), ({ a: x, b }) => x + b);
		expect(label.peek()).toBe(3);
		a.set(4);
		expect(label.peek()).toBe(6);
	});
});

describe("prop types", () => {
	it("takes a plain value or a Readable for every key", async () => {
		const { circle } = await import("../index.js");
		type Props = Parameters<typeof circle.create>[0];
		expectTypeOf<{ radius: number }>().toExtend<Props>();
		expectTypeOf<{ radius: Readable<number> }>().toExtend<Props>();
		expectTypeOf<{ radius: MaybeReadable<number> }>().toExtend<Props>();
	});
});
