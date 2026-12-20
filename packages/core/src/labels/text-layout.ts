/**
 * The node kind behind the label definitions that lay out several text nodes
 * from measured text (`decimalNumber`, `variable`, `paragraph`, `title`): a
 * container whose `UPDATE` stage rebuilds its children from its props through
 * last-input caches, and whose handle is its own measured box.
 *
 * It is not a `defineComposite` because layouts depend on the enclosing space
 * and handles report boxes children do not cover.
 */

import type { Bounds, Polyline } from "../geometry/index.js";
import { BaseContainer } from "../scene/container.js";
import { Invalidate, themeContext } from "../scene/context.js";
import { fontEpochContext, watchFontLoads } from "../scene/fonts.js";
import type { SceneGraph } from "../scene/graph.js";
import { ANY_CONTEXT, BaseNode } from "../scene/node.js";
import type { ContextKey, InvalidateBits, SceneNode } from "../scene/types.js";
import { SpaceChange } from "../scene/types.js";

/**
 * A box's four corners, `minX..maxX` by `minY..maxY`, as one closed polyline.
 *
 * @param minX - Left edge.
 * @param minY - Bottom edge.
 * @param maxX - Right edge.
 * @param maxY - Top edge.
 * @returns The corners, counter-clockwise from the bottom left.
 */
export function boxPolyline(
	minX: number,
	minY: number,
	maxX: number,
	maxY: number,
): Polyline {
	return [
		{ x: minX, y: minY },
		{ x: maxX, y: minY },
		{ x: maxX, y: maxY },
		{ x: minX, y: maxY },
	];
}

/**
 * Where a run's left edge sits relative to its anchor, for an alignment.
 *
 * @param width - The run's width.
 * @param align - The alignment of the run on its anchor.
 * @returns The left edge's offset from the anchor.
 */
export function leftEdgeOf(width: number, align: CanvasTextAlign): number {
	if (align === "left" || align === "start") return 0;
	if (align === "right" || align === "end") return -width;
	return -width / 2;
}

/**
 * A container that lays its children out from measured text.
 *
 * @typeParam P - The node's props.
 *
 * @category Text & numbers
 */
export abstract class TextLayoutNode<
	P extends object = object,
> extends BaseContainer<P> {
	/**
	 * Which `SpaceChange` fields rerun the layout. Default: the matrix and
	 * opacity, which the measuring font and the children's style fold in.
	 */
	protected readonly spaceFields: number =
		SpaceChange.MATRIX | SpaceChange.OPACITY;

	/**
	 * Rebuilds the children from the current props, space and context. Keep
	 * returning the same nodes (and the same array while they are unchanged):
	 * the children are reconciled by identity.
	 *
	 * @param dirty - The pending stage bits: always `UPDATE`, plus whatever
	 *   else the props, space or context that changed asked for (a subclass
	 *   may use `GEOMETRY` to mark what needs re-measuring).
	 */
	protected abstract layout(dirty: InvalidateBits): readonly SceneNode[];

	protected override run(dirty: InvalidateBits): void {
		if (dirty & Invalidate.UPDATE) this.setChildren(this.layout(dirty));
	}

	protected override stagesForSpace(change: number): InvalidateBits {
		return change & this.spaceFields ? Invalidate.UPDATE : 0;
	}

	protected override stagesForContext(
		key: ContextKey<unknown>,
	): InvalidateBits {
		// The theme gives the default font; a font load changes what it measures.
		return key === themeContext ||
			key === fontEpochContext ||
			key === ANY_CONTEXT
			? Invalidate.UPDATE | Invalidate.GEOMETRY
			: 0;
	}

	/** Joining a graph starts its font-load subscription (once per graph). */
	override attach(graph: SceneGraph): void {
		super.attach(graph);
		if (!graph.fontWatch) watchFontLoads(graph);
	}

	/**
	 * The measured box (`localOutline` placed by `localMatrix`), not the union
	 * of the children's boxes.
	 */
	override bounds(): Bounds | null {
		return BaseNode.prototype.bounds.call(this);
	}

	override localBounds(): Bounds | null {
		return BaseNode.prototype.localBounds.call(this);
	}
}
