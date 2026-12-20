/**
 * Small helpers the guides share for keeping child nodes across updates.
 * A guide keeps its nodes for as long as what they stand for exists, hiding
 * one with `visible: false` (no spec) when it is not shown, and writes only the props whose values changed. Internal to the
 * guides.
 */

import type { SceneNode, TextNodeProps } from "@sophistry/core";
import { text } from "@sophistry/core";
import type { Point } from "@sophistry/core/geometry";
import { deepEqual } from "../util.js";

/**
 * Writes the props of `next` that differ by value from `node`'s current
 * ones (points and point lists compared by structure), so a guide's update
 * re-bakes only the children it moved.
 */
export function write<P extends object>(
	node: SceneNode<P>,
	next: Partial<P>,
): void {
	for (const key of Object.keys(next) as (keyof P)[]) {
		const value = next[key] as P[keyof P];
		if (deepEqual(node.get(key), value)) continue;
		node.set(key, value);
	}
}

/** Options for a guide's title line. */
export interface TitleOptions {
	text: string;
	/** Absolute top-left anchor. */
	at: Point;
	fontSize: number;
	color: string;
	opacity: number;
	zIndex?: number;
	visible: boolean;
}

/**
 * Updates a guide's title node, creating it on first use, or removes it when
 * `options` is undefined. Returns the node list to append (empty or one node).
 */
export function titleNode(
	state: { title: SceneNode<TextNodeProps> | undefined },
	options: TitleOptions | undefined,
): SceneNode<TextNodeProps>[] {
	if (!options) {
		state.title = undefined;
		return [];
	}
	const next: Partial<TextNodeProps> = {
		text: options.text,
		x: options.at.x,
		y: options.at.y,
		align: "left",
		fontSize: options.fontSize,
		color: options.color,
		opacity: options.opacity,
		zIndex: options.zIndex,
		visible: options.visible,
	};
	if (state.title) write(state.title, next);
	else state.title = text.create(next as TextNodeProps);
	return [state.title];
}
