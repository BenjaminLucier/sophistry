/**
 * The keys of a batched node's items, for the pointer driver: hover follows an
 * item by its key, so it holds when the item changes its index.
 */

import type { InteractionRecord } from "./types.js";

const readers = new WeakMap<InteractionRecord, (item: number) => unknown>();

/** Gives `record` the key of each of its node's items. */
export function provideItemKeys(
	record: InteractionRecord,
	keyAt: (item: number) => unknown,
): void {
	readers.set(record, keyAt);
}

/** The key of item `item` of `record`'s node; the index itself for items without keys. */
export function itemKey(
	record: InteractionRecord | undefined,
	item: number | null,
): unknown {
	if (record === undefined || item === null) return item;
	const keyAt = readers.get(record);
	return keyAt ? keyAt(item) : item;
}

/** Whether `record`'s node has keyed items. */
export function hasItemKeys(record: InteractionRecord | undefined): boolean {
	return record !== undefined && readers.has(record);
}
