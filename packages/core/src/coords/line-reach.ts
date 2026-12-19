/**
 * How far a line reaches inside a composite: the area its parts are drawn
 * in, followed as it changes, and where a line leaves it. Internal.
 */

import type { Point } from "../geometry/index.js";
import type { CompositeContext } from "../scene/composite.js";
import { frameContext } from "../scene/context.js";
import type { ShapeArea } from "../scene/shape.js";
import { areasOfSpace } from "../scene/space-area.js";
import { SpaceChange } from "../scene/types.js";
import type { PointAndDirection } from "../shapes/line-extent.js";
import { lineExtent, pointAlong } from "../shapes/line-extent.js";

/** The subscriptions to the visible frame, by composite: made once, ended on dispose. */
const followed = new WeakSet<object>();

/**
 * The area the composite's parts are drawn in, in their own units: the
 * regions they are clipped to (an `axes`' plotting area, a clipping group),
 * else the visible frame. Reading it reruns the composite's `update` when a
 * clip or its matrix changes, and, without a clip, when the frame does, with
 * `reason` among the changes.
 *
 * @param ctx - The composite's context.
 * @param reason - The prop name `update` sees when the frame moves.
 */
export function visibleAreas<P extends object>(
	ctx: CompositeContext<P>,
	reason: keyof P,
): ShapeArea[] {
	const space = ctx.space(SpaceChange.CLIP | SpaceChange.MATRIX);
	const frame = ctx.context(frameContext);
	if (!space.clip && !followed.has(ctx.node)) {
		followed.add(ctx.node);
		ctx.onDispose(
			frame.subscribe(() => {
				if (!ctx.node.disposed) ctx.invalidate(reason);
			}),
		);
	}
	return areasOfSpace(space, frame.peek());
}

/** The two points where `line` leaves `areas`, in the direction's order; `null` when it misses them. */
export function reachOfLine(
	line: PointAndDirection,
	areas: readonly ShapeArea[],
): { from: Point; to: Point } | null {
	if (areas.length === 0) return null;
	const reach = lineExtent(line, areas);
	return reach
		? { from: pointAlong(line, reach[0]), to: pointAlong(line, reach[1]) }
		: null;
}
