/**
 * `each`: one node per item of a list, created and removed by key. A node whose key stays is
 * kept, with its state, between changes of the list.
 */

import { defineComposite } from "./composite.js";
import { Invalidate } from "./context.js";
import type { PropsDescriptor, SceneNode } from "./types.js";

/**
 * Props of {@link each}.
 *
 * @typeParam T - The item type.
 *
 * @category Scene graph
 */
export interface EachProps<T = unknown> {
	/** The items. Write a new array (or a `Track` of one) to add, remove or reorder them. */
	of: readonly T[];
	/**
	 * Identity of an item across changes of `of`. Keys must be unique.
	 * @default the item itself
	 */
	key?: (item: T, index: number) => unknown;
	/**
	 * Makes the node of an item (a `group` for several). Called once when the item's key first
	 * appears; the node is kept while the key stays. Bind its props to tracks, or give `update`,
	 * to follow the item.
	 */
	render: (item: T, index: number) => SceneNode;
	/** Called for a kept key with its latest item and index, after every change of `of`. */
	update?: (node: SceneNode, item: T, index: number) => void;
}

// biome-ignore lint/suspicious/noExplicitAny: the item type is the caller's
const props: PropsDescriptor<EachProps<any>> = {
	of: { invalidates: Invalidate.UPDATE },
	key: { invalidates: Invalidate.UPDATE },
	render: { invalidates: Invalidate.UPDATE },
	update: { invalidates: Invalidate.UPDATE },
};

/**
 * A list of nodes made from a list of items, kept by key: a new key makes a node with `render`,
 * a key that stays keeps its node (and whatever state it holds), a key that goes away disposes
 * its node. Nodes are in the items' order and keep the enclosing space, so inside an `axes` their
 * positions are data units.
 *
 * @example
 * ```ts
 * import { createScene, dot, each, track } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const samples = track([{ id: 1, x: 0, y: 0 }]);
 * scene.add(
 * 	each.create({
 * 		of: samples,
 * 		key: (sample) => sample.id,
 * 		render: (sample) => dot.create({ center: { x: sample.x, y: sample.y } }),
 * 	}),
 * );
 * samples.set([...samples.peek(), { id: 2, x: 1, y: 1 }]);
 * ```
 *
 * @see {@link dots}
 *
 * @category Structure and layout
 */
// biome-ignore lint/suspicious/noExplicitAny: the item type is the caller's
export const each = defineComposite<EachProps<any>>({
	name: "Each",
	props,
	positions: "through",
	setup: (ctx) => build(ctx),
	update: (_changed, ctx) => build(ctx),
});

function build(ctx: {
	// biome-ignore lint/suspicious/noExplicitAny: the item type is the caller's
	props: Readonly<EachProps<any>>;
	list: (
		slot: string,
		items: readonly unknown[],
		options: {
			key?: (item: unknown, index: number) => unknown;
			create: (item: unknown, index: number) => SceneNode;
			update?: (node: SceneNode, item: unknown, index: number) => void;
		},
	) => SceneNode[];
}): SceneNode[] {
	const { of, key, render, update } = ctx.props;
	return ctx.list("each", of ?? [], {
		...(key ? { key } : {}),
		create: render,
		...(update ? { update } : {}),
	});
}
