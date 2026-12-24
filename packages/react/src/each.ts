/**
 * `<Each>`: a keyed list of scene components, as React's own keyed children.
 */

import type { MaybeReadable } from "@sophistry/core";
import { createElement, Fragment, type ReactNode } from "react";
import { useTrackValue } from "./hooks.js";

/**
 * Props of {@link Each}.
 *
 * @typeParam T - The item type.
 *
 * @category Bindings
 */
export interface EachProps<T> {
	/** The items: an array, or a `Readable` of one (a `Track<T[]>`), which the list follows. */
	of: MaybeReadable<readonly T[]>;
	/**
	 * Identity of an item across changes of `of`. Keys must be unique.
	 * @default the item itself
	 */
	itemKey?: (item: T, index: number) => string | number;
	/** Makes the nodes of one item. A key that stays keeps its element and its state. */
	children: (item: T, index: number) => ReactNode;
}

/**
 * A node (or several) per item of a list, made and disposed by key: a key that
 * stays keeps its nodes and their state. `of` may be a `Readable` list, and
 * `itemKey` gives identity where it is not the item itself.
 *
 * @see {@link Dots} for thousands of plain points
 *
 * @category Bindings
 */
export function Each<T>(props: EachProps<T>): ReactNode {
	const { of, itemKey, children } = props;
	const items = useTrackValue(of);
	const keyOf = itemKey ?? identityKeys();
	return items.map((item, index) =>
		createElement(Fragment, { key: keyOf(item, index) }, children(item, index)),
	);
}

const objectIds = new WeakMap<object, number>();
let nextObjectId = 0;

/**
 * Keys for one pass over a list whose items are their own identity: an object
 * by reference, a primitive by type and value. A repeated item also gets its
 * occurrence, since React needs unique keys.
 */
function identityKeys(): (item: unknown) => string {
	const seen = new Map<string, number>();
	return (item) => {
		const key = identityOf(item);
		const occurrence = seen.get(key) ?? 0;
		seen.set(key, occurrence + 1);
		return `${occurrence}:${key}`;
	};
}

function identityOf(item: unknown): string {
	if (
		(typeof item !== "object" || item === null) &&
		typeof item !== "function"
	) {
		return `${typeof item}:${String(item)}`;
	}
	let id = objectIds.get(item);
	if (id === undefined) {
		id = nextObjectId++;
		objectIds.set(item, id);
	}
	return `object:${id}`;
}
