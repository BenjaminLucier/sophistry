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
	return items.map((item, index) =>
		createElement(
			Fragment,
			{ key: itemKey ? itemKey(item, index) : index },
			children(item, index),
		),
	);
}
