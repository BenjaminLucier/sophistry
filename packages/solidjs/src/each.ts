/**
 * `<Each>`: a keyed list of scene components over Solid's own `<For>`.
 */

import type { JSX } from "@solidjs/web";
import type { Readable } from "@sophistry/core";
import { isReadable } from "@sophistry/core";
import type { Accessor } from "solid-js";
import { createComponent, For } from "solid-js";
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
	key?: (item: T) => unknown;
	/**
	 * Makes the nodes of one item. Runs once when its key first appears; `item` and `index` are
	 * accessors that follow the list, so write `item().x` where it is read.
	 */
	children: (item: Accessor<T>, index: Accessor<number>) => JSX.Element;
}

/**
 * A node (or several) per item of a list, made and disposed by key: a key that stays keeps its
 * nodes and their state. It is Solid's `<For>` with the item's identity chosen by `key` and a
 * `Readable` accepted for `of`, so a list that grows every sample is one `track` write.
 *
 * @example
 * ```tsx
 * import { track } from "@sophistry/core";
 * import { Axes, Dot, Each, Stage } from "@sophistry/solidjs";
 *
 * const samples = track([{ id: 0, x: 1, y: 2 }]);
 *
 * export const Figure = () => (
 * 	<Stage>
 * 		<Axes xRange={[0, 10]} yRange={[0, 10]} width={8} height={5}>
 * 			<Each of={samples} key={(sample) => sample.id}>
 * 				{(sample) => <Dot center={{ x: sample().x, y: sample().y }} />}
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
export function Each<T>(props: EachProps<T>): JSX.Element {
	const source = props.of;
	const items: Accessor<readonly T[]> = isReadable(source)
		? useTrackValue(source as Readable<readonly T[]>)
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
