/**
 * Small helpers the chart components share: value equality for memo
 * boundaries, point mixing, bisection. Internal; not exported from the
 * package entry.
 */

import type { Point } from "@sophistry/core/geometry";

/**
 * Whether two values are equal one level deep: the same value, or arrays
 * (or plain objects) whose members are identical (`Object.is`).
 */
export function shallowEqual(a: unknown, b: unknown): boolean {
	if (Object.is(a, b)) return true;
	if (
		typeof a !== "object" ||
		typeof b !== "object" ||
		a === null ||
		b === null
	)
		return false;
	if (Array.isArray(a)) {
		if (!Array.isArray(b) || a.length !== b.length) return false;
		for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
		return true;
	}
	if (Array.isArray(b)) return false;
	const aKeys = Object.keys(a);
	const bKeys = Object.keys(b);
	if (aKeys.length !== bKeys.length) return false;
	for (const key of aKeys) {
		if (
			!Object.is(
				(a as Record<string, unknown>)[key],
				(b as Record<string, unknown>)[key],
			)
		)
			return false;
	}
	return true;
}

/**
 * Whether two values are equal by structure (arrays, plain objects,
 * primitives; functions and class instances by identity). For reports and
 * other small configuration values, never for large data.
 */
export function deepEqual(a: unknown, b: unknown): boolean {
	if (Object.is(a, b)) return true;
	if (
		typeof a !== "object" ||
		typeof b !== "object" ||
		a === null ||
		b === null
	)
		return false;
	if (Array.isArray(a)) {
		if (!Array.isArray(b) || a.length !== b.length) return false;
		for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
		return true;
	}
	if (Array.isArray(b)) return false;
	const aProto = Object.getPrototypeOf(a);
	if (aProto !== Object.prototype && aProto !== null) return false;
	if (Object.getPrototypeOf(b) !== aProto) return false;
	const aKeys = Object.keys(a);
	const bKeys = Object.keys(b);
	if (aKeys.length !== bKeys.length) return false;
	for (const key of aKeys) {
		if (
			!deepEqual(
				(a as Record<string, unknown>)[key],
				(b as Record<string, unknown>)[key],
			)
		)
			return false;
	}
	return true;
}

/** `a + (b − a)·t`. */
export function mix(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

/** Two points mixed by `t`. */
export function mixPoint(a: Point, b: Point, t: number): Point {
	return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** The first index of sorted `values` whose value is `>= target`. */
export function lowerBound(values: readonly number[], target: number): number {
	let lo = 0;
	let hi = values.length;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if ((values[mid] as number) < target) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

/**
 * A last-value cache by equality: returns the previous value while
 * `equals(previous, next)` holds, so identity-keyed caches downstream hit.
 */
export function stableValue<T>(
	equals: (a: T, b: T) => boolean = shallowEqual,
): (next: T) => T {
	let last: { value: T } | null = null;
	return (next) => {
		if (last && equals(last.value, next)) return last.value;
		last = { value: next };
		return next;
	};
}

/**
 * A last-input cache over a dependency list: `make()` runs only when `deps`
 * differ (shallowly) from the last call's, else the last result is returned.
 */
export function keyedMemo<T>(): (deps: readonly unknown[], make: () => T) => T {
	let last: { deps: readonly unknown[]; value: T } | null = null;
	return (deps, make) => {
		if (last && shallowEqual(last.deps, deps)) return last.value;
		const value = make();
		last = { deps, value };
		return value;
	};
}

/**
 * Largest of `values` (and `floor`, if given), via a loop rather than
 * `Math.max(...values)`, whose spread throws `RangeError` for ~100k+ elements.
 * Returns `-Infinity` for an empty array with no `floor`.
 */
export function maxOf(
	values: readonly number[],
	floor = Number.NEGATIVE_INFINITY,
): number {
	let result = floor;
	for (const v of values) if (v > result) result = v;
	return result;
}

/**
 * Smallest of `values`; the loop counterpart of `Math.min(...values)`.
 * `Infinity` when empty.
 */
export function minOf(values: readonly number[]): number {
	let result = Number.POSITIVE_INFINITY;
	for (const v of values) if (v < result) result = v;
	return result;
}

/**
 * Drops non-finite entries. Every sampling and statistics module
 * (`histogramBins`, `boxplotStats`, `violinRing`/`gaussianKde`, `ecdfSteps`,
 * `autoRange`) drops `NaN` before the real work: there is no meaningful bin,
 * quantile or density for it.
 */
export function finiteValues(values: readonly number[]): number[] {
	return values.filter((value) => Number.isFinite(value));
}

/**
 * The value when finite, otherwise 0: a missing or non-finite contribution
 * counts as nothing instead of poisoning a running total with `NaN`. Negatives
 * are kept.
 */
export function finiteOrZero(value: number | undefined): number {
	return value !== undefined && Number.isFinite(value) ? value : 0;
}

/**
 * `value` floored at 0, and 0 when non-finite: for values that cannot sensibly
 * be negative (a wedge's value, a bubble's size), so one bad entry draws
 * nothing instead of throwing.
 */
export function clampNonNegative(value: number): number {
	return Number.isFinite(value) ? Math.max(0, value) : 0;
}
