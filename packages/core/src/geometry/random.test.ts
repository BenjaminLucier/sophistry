/**
 * `random.ts`: a seeded generator, the same sequence for the same seed.
 */

import { describe, expect, it } from "vitest";
import { random } from "./random.js";

describe("random", () => {
	it("repeats its sequence for a seed, and differs across seeds", () => {
		const first = random(42);
		const second = random(42);
		const draws = first.repeat(20, () => first());
		expect(second.repeat(20, () => second())).toEqual(draws);
		const other = random(43);
		expect(other.repeat(20, () => other())).not.toEqual(draws);
	});

	it("matches mulberry32, so scenes written against it keep their numbers", () => {
		// The first draws of mulberry32 seeded with 1, as the hand-written copies produced.
		const rng = random(1);
		expect(rng()).toBeCloseTo(0.6270739405881613, 15);
		expect(rng()).toBeCloseTo(0.002735721180215478, 15);
		// A negative seed is the same 32 bits as the hand-written copies' signed state.
		expect(random(-5)()).toBeCloseTo(0.48384718922898173, 15);
	});

	it("calls repeat's callback with no arguments", () => {
		const rng = random(3);
		const seen: unknown[][] = [];
		rng.repeat(3, (...args: unknown[]) => seen.push(args));
		expect(seen).toEqual([[], [], []]);
		const a = random(9);
		const b = random(9);
		expect(a.repeat(5, a.normal)).toEqual(b.repeat(5, () => b.normal()));
		expect(random(1).repeat(-2, () => 1)).toEqual([]);
	});

	it("draws normals in order, with a mean and a standard deviation", () => {
		const a = random(5);
		const b = random(5);
		expect(a.normals(4)).toEqual(b.repeat(4, () => b.normal()));
		const rng = random(6);
		const xs = rng.normals(20000, 10, 3);
		const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
		const variance = xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length;
		expect(mean).toBeCloseTo(10, 1);
		expect(Math.sqrt(variance)).toBeCloseTo(3, 1);
		expect(random(1).normals(0)).toEqual([]);
	});

	it("takes a string seed", () => {
		const a = random("houses");
		const b = random("houses");
		expect(a()).toBe(b());
		expect(random("houses")()).not.toBe(random("cars")());
	});

	it("draws in range", () => {
		const rng = random(7);
		const rolls = rng.repeat(2000, () => rng.int(1, 6));
		expect(new Set(rolls)).toEqual(new Set([1, 2, 3, 4, 5, 6]));
		for (const x of rng.repeat(500, () => rng.uniform(-2, 3))) {
			expect(x).toBeGreaterThanOrEqual(-2);
			expect(x).toBeLessThan(3);
		}
		expect(rng.exponential(2)).toBeGreaterThanOrEqual(0);
		expect(rng.pick([])).toBeUndefined();
	});

	it("has roughly the right moments", () => {
		const rng = random(3);
		const n = 20000;
		const normals = rng.repeat(n, () => rng.normal(5, 2));
		const mean = normals.reduce((s, x) => s + x, 0) / n;
		const variance = normals.reduce((s, x) => s + (x - mean) ** 2, 0) / n;
		expect(mean).toBeCloseTo(5, 1);
		expect(Math.sqrt(variance)).toBeCloseTo(2, 1);
		const waits = rng.repeat(n, () => rng.exponential(4));
		expect(waits.reduce((s, x) => s + x, 0) / n).toBeCloseTo(0.25, 2);
		const heads = rng.repeat(n, () => rng.chance(0.3)).filter(Boolean).length;
		expect(heads / n).toBeCloseTo(0.3, 1);
	});

	it("shuffles a copy, keeping every item", () => {
		const items = [1, 2, 3, 4, 5, 6, 7, 8];
		const shuffled = random(9).shuffle(items);
		expect(items).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
		expect([...shuffled].sort((p, q) => p - q)).toEqual(items);
		expect(shuffled).not.toEqual(items);
	});

	it("forks an independent stream", () => {
		const rng = random(5);
		const fork = rng.fork();
		const again = random(5).fork();
		expect(fork()).toBe(again());
	});
});
