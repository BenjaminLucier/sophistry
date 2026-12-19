import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { moveTo, valueTo } from "../anim/move.js";
import { trackPoint } from "../tween/track.js";
import { constraintOf } from "./index.js";
import { derive, track } from "./track.js";

describe("number track constraints", () => {
	it("clamps to the range on construction and on every write", () => {
		const t = track(50, { range: [1, 10] });
		expect(t.peek()).toBe(10);
		t.set(-3);
		expect(t.peek()).toBe(1);
		t.set(4.2);
		expect(t.peek()).toBe(4.2);
	});

	it("reads a range given backwards as sorted", () => {
		const t = track(0, { range: [10, 1] });
		expect(t.peek()).toBe(1);
		expect(t.constraint.range.peek()).toEqual([1, 10]);
	});

	it("snaps to the step from the low end, float-exact", () => {
		const t = track(0, { range: [-4, 4], step: 0.1 });
		t.set(2.0000000000000004);
		expect(t.peek()).toBe(2);
		t.set(0.30000000000000004);
		expect(t.peek()).toBe(0.3);
		t.set(0.07);
		expect(t.peek()).toBe(0.1);
		const offset = track(0, { range: [0.05, 1], step: 0.1 });
		offset.set(0.31);
		expect(offset.peek()).toBe(0.35);
	});

	it("snaps from zero without a range, and never past the range end", () => {
		const free = track(0, { step: 0.25 });
		free.set(1.13);
		expect(free.peek()).toBe(1.25);
		const odd = track(0, { range: [0, 10], step: 4 });
		odd.set(9.9);
		expect(odd.peek()).toBe(8);
		odd.set(10);
		expect(odd.peek()).toBe(10);
	});

	it("ignores a step of zero or less", () => {
		const t = track(0, { step: 0 });
		t.set(0.123);
		expect(t.peek()).toBe(0.123);
		expect(t.constraint.step.peek()).toBeUndefined();
	});

	it("follows a range that is a Readable, and tells subscribers when it moves the value", () => {
		const low = track(2, { range: [0, 10], step: 1 });
		const high = track(8, {
			range: derive(low, (value) => [value, 10] as const),
			step: 1,
		});
		const onStale = vi.fn();
		high.subscribe(onStale);
		high.set(1);
		expect(high.peek()).toBe(2);
		low.set(5);
		expect(onStale).toHaveBeenCalled();
		expect(high.peek()).toBe(5);
		low.set(1);
		// The range opening up does not move the value back.
		expect(high.peek()).toBe(5);
		high.set(3);
		expect(high.peek()).toBe(3);
	});

	it("survives two tracks bounding each other", () => {
		const a: ReturnType<typeof track<number>> = track(1);
		const b = track(5, { range: derive(a, (value) => [value, 10] as const) });
		const c = track(3, { range: derive(b, (value) => [0, value] as const) });
		expect(c.peek()).toBe(3);
		a.set(6);
		expect(b.peek()).toBe(6);
		expect(c.peek()).toBe(3);
		const first = track(5, { range: [0, 10] });
		const second = track(5, {
			range: derive(first, (value) => [value, 10] as const),
		});
		const loop = track(5, {
			range: derive(second, (value) => [0, value] as const),
		});
		expect(loop.peek()).toBe(5);
	});

	it("follows a step that is a Readable", () => {
		const step = track(1);
		const t = track(0, { range: [0, 10], step });
		t.set(3.4);
		expect(t.peek()).toBe(3);
		step.set(0.5);
		t.set(3.4);
		expect(t.peek()).toBe(3.5);
	});

	it("steps off an excluded value towards where the write came from", () => {
		const t = track(1, { range: [-5, 5], step: 1, exclude: [0] });
		t.set(0.2);
		expect(t.peek()).toBe(1);
		t.set(-0.2);
		expect(t.peek()).toBe(-1);
		t.set(0);
		expect(t.peek()).toBe(1);
	});

	it("steps over several excluded values and falls back to the other side at the range end", () => {
		const t = track(5, { range: [0, 5], step: 1, exclude: [4, 5] });
		expect(t.peek()).toBe(3);
		const walled = track(0, { range: [0, 3], step: 1, exclude: [0, 1] });
		expect(walled.peek()).toBe(2);
	});

	it("moves a continuous track a sliver off an excluded value", () => {
		const t = track(1, { range: [-1, 1], exclude: [0] });
		t.set(0);
		expect(t.peek()).toBeGreaterThan(0);
		expect(t.peek()).toBeLessThan(1e-3);
	});

	it("lets a tween pass through an excluded value and snaps its landing", () => {
		const t = track(-1, { range: [-1, 1], step: 0.25, exclude: [0] });
		const move = valueTo(t, 0.9);
		move.begin?.();
		move.seek(0.5);
		// In flight: clamped only, so it is not on the 0.25 grid.
		expect(t.peek()).not.toBe(Math.round(t.peek() * 4) / 4);
		move.seek(1);
		expect(t.peek()).toBe(1);
	});

	it("does not snap a tween's in-between samples", () => {
		const t = track(0, { range: [0, 10], step: 1 });
		const move = valueTo(t, 4);
		move.begin?.();
		const seen = new Set<number>();
		for (const time of [0.1, 0.3, 0.45, 0.7, 1]) {
			move.seek(time);
			seen.add(t.peek());
		}
		expect([...seen].some((value) => !Number.isInteger(value))).toBe(true);
		expect(t.peek()).toBe(4);
	});

	it("clamps a tween aimed outside the range", () => {
		const t = track(0, { range: [0, 1] });
		const move = valueTo(t, 5);
		move.begin?.();
		move.seek(0.5);
		expect(t.peek()).toBeLessThanOrEqual(1);
		move.seek(1);
		expect(t.peek()).toBe(1);
	});

	it("exposes its constraint readably", () => {
		const t = track(1, { range: [1, 10], step: 1, scale: "linear" });
		expect(t.constraint.range.peek()).toEqual([1, 10]);
		expect(t.constraint.step.peek()).toBe(1);
		expect(t.constraint.exclude.peek()).toEqual([]);
		expect(constraintOf(t)).toBe(t.constraint);
		expect(constraintOf(track(1))).toBeUndefined();
		expect(constraintOf("x")).toBeUndefined();
		const unbounded = track(1, { step: 1 });
		expect(unbounded.constraint.range.peek()).toBeUndefined();
	});

	it("is a plain track when no constraint option is given", () => {
		const t = track(3, { equals: false });
		expect("constraint" in t).toBe(false);
		t.set(3.14159);
		expect(t.peek()).toBe(3.14159);
	});

	it("notifies only when the settled value changes", () => {
		const t = track(0, { range: [0, 10], step: 1 });
		const onStale = vi.fn();
		t.subscribe(onStale);
		t.set(0.2);
		expect(onStale).not.toHaveBeenCalled();
		t.set(0.7);
		expect(onStale).toHaveBeenCalledTimes(1);
	});

	it("stops following its range after the last unsubscribe", () => {
		const bound = track(5);
		const t = track(0, { range: derive(bound, (v) => [0, v] as const) });
		const onStale = vi.fn();
		const stop = t.subscribe(onStale);
		stop();
		bound.set(6);
		expect(onStale).not.toHaveBeenCalled();
	});
});

describe("log scale", () => {
	it("steps are factors counted from the low end", () => {
		const t = track(1, { range: [1, 1000], step: 10, scale: "log" });
		t.set(30);
		expect(t.peek()).toBe(10);
		t.set(40);
		expect(t.peek()).toBe(100);
		t.set(0.001);
		expect(t.peek()).toBe(1);
		const doubling = track(1, { range: [0.5, 64], step: 2, scale: "log" });
		doubling.set(5);
		expect(doubling.peek()).toBe(4);
	});

	it("maps values to a 0..1 position and back evenly in log space", () => {
		const t = track(10, { range: [1, 100], scale: "log" });
		const { position, valueAt } = t.constraint;
		expect(position(1)).toBe(0);
		expect(position(10)).toBeCloseTo(0.5, 12);
		expect(position(100)).toBe(1);
		expect(position(1000)).toBe(1);
		expect(valueAt(0.5)).toBeCloseTo(10, 9);
		expect(valueAt(2)).toBeCloseTo(100, 9);
	});

	it("is linear when the range has no positive low end", () => {
		const t = track(0, { range: [0, 10], step: 2, scale: "log" });
		t.set(5.1);
		expect(t.peek()).toBe(6);
		expect(t.constraint.position(5)).toBe(0.5);
	});

	it("steps off an excluded value along the grid", () => {
		const t = track(1, {
			range: [1, 1000],
			step: 10,
			scale: "log",
			exclude: [100],
		});
		t.set(90);
		expect(t.peek()).toBe(10);
		t.set(110);
		expect(t.peek()).toBe(1000);
	});
});

describe("point track constraints", () => {
	it("clamps and snaps each axis on its own", () => {
		const t = track(
			{ x: 0, y: 0 },
			{ range: { x: [0, 10], y: [-1, 1] }, step: { x: 1, y: 0.1 } },
		);
		t.set({ x: 3.6, y: 0.30000000000000004 });
		expect(t.peek()).toEqual({ x: 4, y: 0.3 });
		t.set({ x: 99, y: -9 });
		expect(t.peek()).toEqual({ x: 10, y: -1 });
	});

	it("takes one step for both axes and leaves unranged axes free", () => {
		const t = track({ x: 0, y: 0 }, { step: 0.5, range: { x: [0, 2] } });
		t.set({ x: 5, y: 7.3 });
		expect(t.peek()).toEqual({ x: 2, y: 7.5 });
	});

	it("follows a per-axis range that is a Readable", () => {
		const cap = track(4);
		const t = track(
			{ x: 0, y: 0 },
			{ range: { x: derive(cap, (v) => [0, v] as const) } },
		);
		t.set({ x: 3, y: 0 });
		cap.set(2);
		expect(t.peek()).toEqual({ x: 2, y: 0 });
	});

	it("snaps to the nearest listed point", () => {
		const t = track(
			{ x: 0, y: 0 },
			{
				snapTo: [
					{ x: 0, y: 0 },
					{ x: 4, y: 0 },
					{ x: 4, y: 4 },
				],
			},
		);
		t.set({ x: 3, y: 1 });
		expect(t.peek()).toEqual({ x: 4, y: 0 });
		t.set({ x: 3.9, y: 3 });
		expect(t.peek()).toEqual({ x: 4, y: 4 });
	});

	it("lets a tween glide between lattice points and lands on one", () => {
		const t = track(
			{ x: 0, y: 0 },
			{
				snapTo: [
					{ x: 0, y: 0 },
					{ x: 4, y: 0 },
				],
			},
		);
		const move = moveTo(t, { x: 4, y: 0 });
		move.begin?.();
		move.seek(0.5);
		expect(t.peek().x).toBeGreaterThan(0);
		expect(t.peek().x).toBeLessThan(4);
		move.seek(1);
		expect(t.peek()).toEqual({ x: 4, y: 0 });
	});

	it("works with trackPoint-made tracks untouched", () => {
		const p = trackPoint(1, 2);
		p.set({ x: 100, y: 100 });
		expect(p.peek()).toEqual({ x: 100, y: 100 });
	});
});

describe("constraint typing", () => {
	it("accepts constraints on numbers and points only", () => {
		expectTypeOf(track(1, { range: [0, 1] }).constraint.scale).toEqualTypeOf<
			"linear" | "log"
		>();
		expectTypeOf(
			track({ x: 0, y: 0 }, { snapTo: [] }).constraint.snapTo,
		).not.toBeAny();
		// @ts-expect-error a string track has no range
		track("a", { range: [0, 1] });
		// @ts-expect-error a boolean track has no step
		track(true, { step: 1 });
		// @ts-expect-error a number track takes a single range
		track(1, { range: { x: [0, 1] } });
		// @ts-expect-error a point track has no exclude
		track({ x: 0, y: 0 }, { exclude: [0] });
		expectTypeOf(track(1)).not.toHaveProperty("constraint");
	});
});
