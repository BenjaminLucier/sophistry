/**
 * Seeded random numbers, so a scene that samples (a simulation, a cloud of points, a shuffle) is
 * still a pure function of its inputs: the same seed draws the same numbers on every visit, in
 * every browser, and in tests.
 *
 * The generator is mulberry32: 32 bits of state, fast, and plenty for pictures and teaching
 * simulations. It is not for cryptography.
 */

/**
 * A seeded source of random numbers. Call it for a number in $[0, 1)$; its methods draw from the
 * common distributions. Every draw advances the one sequence, so the order of draws matters.
 *
 * @category Random
 */
export interface Random {
	/** A number uniform in $[0, 1)$. */
	(): number;
	/** A number uniform in $[\text{min}, \text{max})$. */
	uniform(min: number, max: number): number;
	/** A whole number uniform from `min` to `max`, both included: `int(1, 6)` is a die. */
	int(min: number, max: number): number;
	/** Whether an event of probability `p` happened. */
	chance(p: number): boolean;
	/** A draw from the normal distribution (Box–Muller). */
	normal(mean?: number, standardDeviation?: number): number;
	/** A draw from the exponential distribution with this rate (mean `1 / rate`). */
	exponential(rate?: number): number;
	/** One of `items`, each equally likely; `undefined` for none. */
	pick<T>(items: readonly T[]): T | undefined;
	/** A shuffled copy of `items` (Fisher–Yates); `items` is left as it was. */
	shuffle<T>(items: readonly T[]): T[];
	/**
	 * `count` calls of `draw`, in order: `rng.repeat(100, () => rng.int(1, 6))`. The callback takes
	 * no arguments, so a method of the generator can be passed as it is.
	 */
	repeat<T>(count: number, draw: () => T): T[];
	/** `count` draws from the normal distribution, in order. */
	normals(count: number, mean?: number, standardDeviation?: number): number[];
	/**
	 * A new generator seeded from this one's next draw: an independent stream for one part of a
	 * scene, so adding draws to another part doesn't change it.
	 */
	fork(): Random;
}

/** A string seed as 32 bits (FNV-1a), so `random("houses")` is as stable as a number. */
function hash(seed: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < seed.length; i++) {
		h ^= seed.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return h >>> 0;
}

/**
 * A seeded random number generator. The same seed gives the same sequence everywhere, so a
 * sampled figure is the same on every visit: draw once, outside the scene's reactive code, and
 * keep the result.
 *
 * @example
 * ```ts
 * import { random } from "@sophistry/core";
 *
 * const rng = random(42);
 * const rolls = rng.repeat(60, () => rng.int(1, 6));
 * const heights = rng.normals(200, 170, 8);
 * const order = rng.shuffle(["a", "b", "c", "d"]);
 * ```
 *
 * @param seed - Any number (its 32 low bits are used) or string.
 * @returns The generator.
 * @category Random
 */
export function random(seed: number | string): Random {
	let state = (typeof seed === "string" ? hash(seed) : seed) >>> 0;
	const next = (() => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	}) as Random;
	next.uniform = (min, max) => min + (max - min) * next();
	next.int = (min, max) => {
		const low = Math.ceil(Math.min(min, max));
		const high = Math.floor(Math.max(min, max));
		return low + Math.floor(next() * (high - low + 1));
	};
	next.chance = (p) => next() < p;
	next.normal = (mean = 0, standardDeviation = 1) => {
		// 1 - u keeps the logarithm finite: next() can be 0, never 1.
		const u = 1 - next();
		const v = next();
		return (
			mean +
			standardDeviation *
				Math.sqrt(-2 * Math.log(u)) *
				Math.cos(2 * Math.PI * v)
		);
	};
	next.exponential = (rate = 1) => -Math.log(1 - next()) / rate;
	next.pick = (items) =>
		items.length === 0 ? undefined : items[Math.floor(next() * items.length)];
	next.shuffle = (items) => {
		const out = [...items];
		for (let i = out.length - 1; i > 0; i--) {
			const j = Math.floor(next() * (i + 1));
			[out[i], out[j]] = [
				out[j] as (typeof out)[number],
				out[i] as (typeof out)[number],
			];
		}
		return out;
	};
	next.repeat = (count, draw) =>
		Array.from({ length: Math.max(0, Math.floor(count)) }, () => draw());
	next.normals = (count, mean = 0, standardDeviation = 1) =>
		next.repeat(count, () => next.normal(mean, standardDeviation));
	next.fork = () => random(Math.floor(next() * 4294967296));
	return next;
}

// `fieldJitter` (`./field`) and `hash01` (`color/random.ts`) are separate hashes on purpose:
// their outputs are pinned by tests and baselines.
/**
 * A number in `[0, 1)` from `key` and `seed`, the same every time: a 32-bit
 * FNV-1a hash of the key's text, finished with a murmur3-style mix so nearby
 * keys (`"a1"`, `"a2"`, `0`, `1`) land far apart. Integer-only arithmetic, so
 * bit-identical on every engine.
 *
 * @param key - What to hash: a string or a number.
 * @param seed - Varies the whole sequence. Defaults to 0.
 * @returns A uniform-looking number in `[0, 1)`.
 *
 * @category Random
 */
export function hashUnit(key: string | number, seed = 0): number {
	const text = `${seed}\u0000${key}`;
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	h ^= h >>> 16;
	h = Math.imul(h, 0x85ebca6b);
	h ^= h >>> 13;
	h = Math.imul(h, 0xc2b2ae35);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}
