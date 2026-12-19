/**
 * `<Each>`: a keyed list of scene components, as React's own keyed children.
 */

import type { Readable } from "@sophistry/core";
import { isReadable } from "@sophistry/core";
import { createElement, Fragment, type ReactNode, useMemo } from "react";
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
	of: readonly T[] | Readable<readonly T[]>;
	/**
	 * Identity of an item across changes of `of`. Keys must be unique.
	 * @default the item itself
	 */
	itemKey?: (item: T, index: number) => string | number;
	/** Makes the nodes of one item. A key that stays keeps its element and its state. */
	children: (item: T, index: number) => ReactNode;
}

/**
 * A node (or several) per item of a list, made and disposed by key: a key that stays keeps its
 * nodes and their state. It maps `of` to elements with React's `key`, named `itemKey` here
 * because `key` is React's own, and accepts a `Readable` for `of`, so a list that grows every
 * sample is one `track` write.
 *
 * @example
 * ```tsx
 * import { track } from "@sophistry/core";
 * import { Axes, Dot, Each, Stage } from "@sophistry/react";
 *
 * const samples = track([{ id: 0, x: 1, y: 2 }]);
 *
 * export const Figure = () => (
 * 	<Stage>
 * 		<Axes xRange={[0, 10]} yRange={[0, 10]} width={8} height={5}>
 * 			<Each of={samples} itemKey={(sample) => sample.id}>
 * 				{(sample) => <Dot center={{ x: sample.x, y: sample.y }} />}
 * 			</Each>
 * 		</Axes>
 * 	</Stage>
 * );
 * ```
 *
 * @see {@link Dots} for thousands of plain points
 *
 * @category Bindings
 */
export function Each<T>(props: EachProps<T>): ReactNode {
	const { of, itemKey, children } = props;
	const fixed = useMemo<Readable<readonly T[]>>(
		() => ({
			peek: () => of as readonly T[],
			subscribe: () => () => {},
		}),
		[of],
	);
	const items = useTrackValue(
		isReadable(of) ? (of as Readable<readonly T[]>) : fixed,
	);
	return items.map((item, index) =>
		createElement(
			Fragment,
			{ key: itemKey ? itemKey(item, index) : index },
			children(item, index),
		),
	);
}
