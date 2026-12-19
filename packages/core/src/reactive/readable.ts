/**
 * The `Readable` contract and its guard, kept apart from `track` so the
 * constraint arithmetic can use them without importing it.
 */

/**
 * A value that can be read and watched. {@link Track}s and {@link derive}d
 * values are Readables; a node prop given a Readable follows it.
 *
 * @typeParam T - The value type.
 *
 * @category Reactivity
 */
export interface Readable<T> {
	/** The current value. Never subscribes the caller. */
	peek(): T;
	/**
	 * Calls `onStale` whenever the value may have changed. `onStale` must not
	 * compute or write; it should only mark something for the next commit
	 * and read with {@link Readable.peek} then.
	 *
	 * @returns A function that ends the subscription.
	 */
	subscribe(onStale: () => void): () => void;
}

/** Marks objects built by this module, so {@link isReadable} need not guess from shape. */
export const READABLE = Symbol("sophistry.readable");

/**
 * Whether `value` is a {@link Readable}: something built by `track` or
 * `derive`, or any object with `peek` and `subscribe` methods.
 *
 * The guard narrows by the argument's type: a `Track<number> | number`
 * becomes `Track<number>` (and `number` otherwise), and `filter(isReadable)`
 * keeps the Readables' types. Anything not typed as a Readable (`unknown`)
 * narrows to `Readable<unknown>`.
 *
 * @param value - Anything.
 * @returns True for a Readable.
 * @category Reactivity
 */
export function isReadable<T>(
	value: T,
): value is [Extract<T, Readable<unknown>>] extends [never]
	? T & Readable<unknown>
	: Extract<T, Readable<unknown>> {
	if (typeof value !== "object" || value === null) return false;
	if (READABLE in value) return true;
	const candidate = value as Partial<Readable<unknown>>;
	return (
		typeof candidate.peek === "function" &&
		typeof candidate.subscribe === "function"
	);
}

/**
 * A plain value or a {@link Readable} of it: what a prop, or an input of
 * {@link derive} and {@link combine}, takes.
 *
 * @typeParam T - The value type.
 *
 * @category Reactivity
 */
export type MaybeReadable<T> = T | Readable<T>;

/**
 * The value type of a {@link MaybeReadable}: `T` for a `Readable<T>`, the
 * type itself for a plain value.
 *
 * @category Reactivity
 */
export type ReadableValue<M> = M extends Readable<infer T> ? T : M;

/**
 * The current value of a {@link MaybeReadable}: `peek()` for a Readable, the
 * value itself otherwise. Never subscribes.
 *
 * @example
 * ```ts
 * import { constant, readValue } from "@sophistry/core";
 *
 * readValue(3); // 3
 * readValue(constant(3)); // 3
 * ```
 *
 * @param value - A plain value or a Readable.
 * @returns What it currently holds.
 * @category Reactivity
 */
export function readValue<T>(value: MaybeReadable<T>): T {
	return isReadable(value) ? (value as Readable<T>).peek() : (value as T);
}

/**
 * A {@link Readable} that never changes: `subscribe` registers nothing and
 * allocates nothing per call.
 *
 * @example
 * ```ts
 * import { constant } from "@sophistry/core";
 *
 * const unit = constant(1);
 * unit.peek(); // 1
 * ```
 *
 * @param value - The value it always holds.
 * @returns The Readable.
 * @category Reactivity
 */
export function constant<T>(value: T): Readable<T> {
	return {
		[READABLE]: true,
		peek: () => value,
		subscribe: () => noop,
	} as Readable<T>;
}

const noop = (): void => {};
