/**
 * Small helpers the chart components share: value equality for memo
 * boundaries and last-value caches. The numeric helpers are re-exported from
 * `@sophistry/core/geometry`, the single source of truth. Internal; not
 * exported from the package entry.
 */

import {
	clampNonNegative,
	finiteOrZero,
	finiteValues,
	lowerBound,
	maxOf,
	minOf,
	mix,
	mixPoint,
} from "@sophistry/core/geometry";

export {
	clampNonNegative,
	finiteOrZero,
	finiteValues,
	lowerBound,
	maxOf,
	minOf,
	mix,
	mixPoint,
};

/**
 * The power of two that brings the largest magnitude in `values` close to 1,
 * so sums and squares of the scaled values neither overflow nor vanish.
 * A power of two moves only a number's exponent: arithmetic on the scaled
 * values rounds as it does on the values, and dividing by it is exact.
 */
export function unitScale(values: readonly number[]): number {
	let largest = 0;
	for (const v of values) {
		const size = Math.abs(v);
		if (size > largest && size < Number.POSITIVE_INFINITY) largest = size;
	}
	if (largest === 0) return 1;
	// Both ends stay normal numbers, where scaling back is exact.
	const exponent = Math.min(
		1022,
		Math.max(-1022, Math.ceil(Math.log2(largest))),
	);
	return 2 ** -exponent;
}

/** The median of the finite values (unsorted input), or `undefined` when none are finite. */
export function medianOf(values: readonly number[]): number | undefined {
	const finite = finiteValues(values);
	if (finite.length === 0) return undefined;
	const sorted = finite.toSorted((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 0
		? (sorted[mid - 1] + sorted[mid]) / 2
		: sorted[mid];
}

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
