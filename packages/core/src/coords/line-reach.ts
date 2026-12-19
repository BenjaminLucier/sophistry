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

/**
 * Which way a label sits from the point where a line leaves `areas`, so that
 * it stays inside them (a clipped area would cut it off): back along the line
 * and to the side of it that faces the middle of the areas (above a level
 * line). `null` when the line has no length.
 *
 * @param ends - Where the line enters and leaves.
 * @param atStart - Whether the label is at `from` rather than `to`.
 * @param areas - The areas the line is drawn in.
 */
export function labelDirectionInside(
	ends: { from: Point; to: Point },
	atStart: boolean,
	areas: readonly ShapeArea[],
): Point | null {
	const dx = ends.to.x - ends.from.x;
	const dy = ends.to.y - ends.from.y;
	const length = Math.hypot(dx, dy);
	if (!(length > 0)) return null;
	const heading = { x: dx / length, y: dy / length };
	const inward = atStart ? heading : { x: -heading.x, y: -heading.y };
	const edge = atStart ? ends.from : ends.to;
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const area of areas) {
		for (const ring of area.rings) {
			for (const point of ring) {
				minX = Math.min(minX, point.x);
				minY = Math.min(minY, point.y);
				maxX = Math.max(maxX, point.x);
				maxY = Math.max(maxY, point.y);
			}
		}
	}
	const middle = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
	let side = { x: -heading.y, y: heading.x };
	const towards = side.x * (middle.x - edge.x) + side.y * (middle.y - edge.y);
	if (towards < 0 || (towards === 0 && side.y < 0)) {
		side = { x: -side.x, y: -side.y };
	}
	// Mostly back along the line, so a wide label does not reach past the edge.
	const x = 2 * inward.x + side.x;
	const y = 2 * inward.y + side.y;
	const size = Math.hypot(x, y);
	return { x: x / size, y: y / size };
}
