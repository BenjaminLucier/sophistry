/**
 * Re-measuring after a web font loads. One `fontLoads` subscription per graph,
 * started lazily by the first text node or text-measuring composite, walks the
 * tree with a new {@link fontEpochContext} epoch and invalidates the renderer.
 */

import { fontLoads } from "../spec/metrics.js";
import type { CompositeContext } from "./composite.js";
import { createContextKey } from "./context.js";
import type { SceneGraph } from "./graph.js";
import type { BaseNode } from "./node.js";
import type { ContextKey } from "./types.js";

/**
 * How many web fonts had finished loading when the scene last heard of one:
 * provided by the scene graph's root, and bumped on each load (see
 * `fontLoads`). Its value means nothing on its own; reading it is how a node
 * or composite that measured text asks to rerun when the measurements may
 * have changed. Text nodes map it to their geometry stage; a composite reads
 * it with {@link measuresText}.
 *
 * @category Text & numbers
 */
export const fontEpochContext: ContextKey<number> = createContextKey<number>(
	"fontEpoch",
	0,
);

/**
 * Starts `graph`'s font-load subscription, once (later calls return at once).
 * On each load the root provides the new epoch under
 * {@link fontEpochContext} and the graph's `onFontLoad` runs. The
 * subscription ends with the graph.
 *
 * @param graph - The scene graph that measures or draws text.
 * @category Text & numbers
 */
export function watchFontLoads(graph: SceneGraph): void {
	if (graph.fontWatch) return;
	graph.fontWatch = fontLoads.subscribe(() => {
		graph.root.provide(fontEpochContext, fontLoads.peek());
		graph.fontLoaded();
	});
}

/**
 * Declares that a composite lays out with measured text: its `update` reruns
 * (with {@link fontEpochContext} in `changed`) after a web font loads so the
 * layout re-measures. Call it in `setup`, before measuring.
 *
 * @example
 * ```ts
 * import {
 * 	type CompositeContext,
 * 	defineComposite,
 * 	text,
 * 	measuresText,
 * 	Invalidate,
 * 	layoutText,
 * 	rect,
 * } from "@sophistry/core";
 *
 * interface CaptionProps {
 * 	text: string;
 * }
 *
 * export const caption = defineComposite<CaptionProps>({
 * 	name: "Caption",
 * 	props: { text: { default: "", invalidates: Invalidate.UPDATE } },
 * 	setup: (ctx) => {
 * 		measuresText(ctx);
 * 		return layout(ctx);
 * 	},
 * 	// `changed` holds `fontEpochContext` after a font load.
 * 	update: (changed, ctx) => layout(ctx),
 * });
 *
 * // The text on a card sized to it, measured with the current font.
 * function layout(ctx: CompositeContext<CaptionProps>) {
 * 	const font = { fontSize: 0.4, fontFamily: "sans-serif", fontWeight: 400, italic: false, letterSpacing: 0 };
 * 	const size = layoutText([{ text: ctx.props.text, font }], { width: 4 });
 * 	return [
 * 		rect.create({ width: size.width + 0.4, height: size.height + 0.4 }),
 * 		text.create({ text: ctx.props.text, width: 4, fontSize: 0.4, fontWeight: 400, fontFamily: "sans-serif" }),
 * 	];
 * }
 * ```
 *
 * @param ctx - The composite's context.
 * @returns The current font epoch.
 * @category Text & numbers
 */
export function measuresText<P>(ctx: CompositeContext<P>): number {
	const graph = (ctx.node as unknown as BaseNode).graph;
	if (graph) watchFontLoads(graph);
	return ctx.context(fontEpochContext);
}
