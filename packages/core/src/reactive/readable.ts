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
