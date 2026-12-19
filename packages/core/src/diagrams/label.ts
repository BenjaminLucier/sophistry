/**
 * Labels of a diagram: plain text, or a scene node (a `mathTex`) placed on the
 * label's anchor.
 */

import type { Point } from "../geometry/index.js";
import type { Readable } from "../reactive/index.js";
import { derive } from "../reactive/index.js";
import { group } from "../scene/group.js";
import { text } from "../scene/text.js";
import type { ContainerNode, SceneNode } from "../scene/types.js";
import type { TextAnchor } from "../spec/anchor.js";

/**
 * What a diagram's label can be: a string, or a scene node placed at the label's
 * anchor (the node's own origin sits there).
 *
 * @category Diagrams
 */
export type DiagramLabel = string | SceneNode;

/** Which kind of node a label makes, so a node is only reused for the same kind. */
export function labelKind(
	content: DiagramLabel | Readable<string>,
): "text" | "node" {
	return typeof content === "string" || "peek" in content ? "text" : "node";
}

/** Options for {@link placeLabel}. */
export interface PlaceLabelOptions {
	anchor: TextAnchor;
	fontSize?: number;
	/** A node of the same kind from before, updated in place. */
	existing?: SceneNode;
}

/**
 * The node showing `content` at `at`: a `text` for a string or a `Readable`
 * string, a `group` holding the node otherwise. Pass back the node it made as
 * `existing` to update it.
 */
export function placeLabel(
	content: DiagramLabel | Readable<string>,
	at: Readable<Point>,
	options: PlaceLabelOptions,
): SceneNode {
	if (labelKind(content) === "text") {
		const props = {
			at,
			text: content as string | Readable<string>,
			anchor: options.anchor,
			fontSize: options.fontSize,
		};
		if (options.existing) {
			options.existing.update(props as never);
			return options.existing;
		}
		return text.create(props);
	}
	const props = {
		x: derive(at, (point) => point.x),
		y: derive(at, (point) => point.y),
	};
	const holder = (options.existing ?? group.create({})) as ContainerNode;
	holder.update(props as never);
	holder.setChildren([content as SceneNode]);
	return holder;
}
