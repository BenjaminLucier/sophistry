/**
 * `lens` and `at`: writable views onto a {@link Track}, so a handle can read and write one entry of
 * an array track, or a value computed from several, without the track being split up.
 */

import type { Track } from "./track.js";
import { derive } from "./track.js";

/**
 * A writable view of part of a track: reads `get(source)` and writes
 * `set(source, value)` back to the track. Subscribers follow the source, and
 * `peek` keeps its value identity until the source moves. If the source
 * constrains itself, the lens reads back what the source settled on.
 *
 * @example
 * ```ts
 * import { lens, track } from "@sophistry/core";
 *
 * const box = track({ width: 4, height: 2 });
 * const width = lens(
 * 	box,
 * 	(value) => value.width,
 * 	(value, width) => ({ ...value, width }),
 * );
 * width.set(6);
 * box.peek(); // { width: 6, height: 2 }
 * ```
 *
 * @param source - The track viewed.
 * @param get - Reads the part from the source's value.
 * @param set - The source's next value when the part becomes `value`. Return a new value; do not
 * mutate `current`.
 * @returns A writable view.
 * @category Reactivity
 */
export function lens<S, T>(
	source: Track<S>,
	get: (current: S) => T,
	set: (current: S, value: T) => S,
): Track<T> {
	const view = derive(source, get);
	const write = (value: T) => source.set(set(source.peek(), value));
	const frame = (source as { setFrame?: (value: S) => void }).setFrame;
	const out: Track<T> = {
		peek: view.peek,
		subscribe: view.subscribe,
		set: write,
	};
	if (frame) {
		(out as { setFrame?: (value: T) => void }).setFrame = (value) =>
			frame.call(source, set(source.peek(), value));
	}
	return out;
}

/** The indexes of an array type: any whole number for an array, each position of a tuple. */
export type EntryIndex<A extends readonly unknown[]> =
	number extends A["length"]
		? number
		: keyof A extends infer P
			? P extends `${infer N extends number}`
				? N
				: never
			: never;

/**
 * A writable view of one entry of an array or tuple track: reads `index` and
 * writes a copy with only that entry replaced. Writing past the end throws
 * `RangeError`; reading past the end gives `undefined`.
 *
 * @param source - A track of an array.
 * @param index - A whole number from 0.
 * @returns A writable view of that entry.
 * @throws RangeError if `index` is not a non-negative whole number.
 * @category Reactivity
 */
export function at<A extends readonly unknown[], K extends EntryIndex<A>>(
	source: Track<A>,
	index: K,
): Track<A[K]> {
	if (!Number.isInteger(index) || index < 0) {
		throw new RangeError(`at(): ${index} is not a whole number from 0.`);
	}
	return lens<A, A[K]>(
		source,
		(current) => current[index] as A[K],
		(current, value) => {
			if (index >= current.length) {
				throw new RangeError(
					`at(): index ${index} is past the end of an array of ${current.length}.`,
				);
			}
			const next = [...current];
			next[index] = value;
			return next as unknown as A;
		},
	);
}
