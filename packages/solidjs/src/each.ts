/**
 * `<Each>`: a keyed list of scene components over Solid's own `<For>`.
 */

import type { JSX } from "@solidjs/web";
import type { MaybeReadable } from "@sophistry/core";
import { isReadable } from "@sophistry/core";
import type { Accessor } from "solid-js";
import { createComponent, For, untrack } from "solid-js";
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
	key?: (item: T) => unknown;
	/**
	 * Makes the nodes of one item. Runs once when its key first appears; `item` and `index` are
	 * accessors that follow the list, so write `item().x` where it is read.
	 */
	children: (item: Accessor<T>, index: Accessor<number>) => JSX.Element;
}

/**
 * A node (or several) per item of a list, made and disposed by key: a key that
 * stays keeps its nodes and their state. It is Solid's `<For>` with identity
 * chosen by `key` and a `Readable` accepted for `of`.
 *
 * @see {@link Dots} for thousands of plain points
 *
 * @category Bindings
 */
export function Each<T>(props: EachProps<T>): JSX.Element {
	const source = untrack(() => props.of);
	const items: Accessor<readonly T[]> = isReadable(source)
		? useTrackValue(source)
		: () => props.of as readonly T[];
	return createComponent(For, {
		get each() {
			return items();
		},
		keyed: (item: T) => (props.key ? props.key(item) : item),
		get children() {
			return props.children;
		},
	} as never) as unknown as JSX.Element;
}
