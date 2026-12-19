/**
 * The area a node is drawn in, in the units of its own space: the clip
 * regions it is painted through, or, with none, the scene's visible frame.
 * What a shape or composite that reaches to the edge of its surroundings
 * (a line through a point) cuts itself to.
 */

import type { Bounds } from "../geometry/index.js";
import { applyToPoint, invert } from "../geometry/transform.js";
import type { ShapeArea } from "./shape.js";
import type { Space } from "./types.js";

/**
 * The regions `space` clips to, brought back from scene units into the
 * units of the space (its matrix undone); the `frame` as one box when it
 * clips nothing.
 *
 * @param space - The space a node lives in.
 * @param frame - The visible frame, in scene units.
 * @returns Regions whose intersection is the area.
 */
export function areasOfSpace(
	space: Pick<Space, "matrix" | "clip">,
	frame: Bounds,
): ShapeArea[] {
	const back = invert(space.matrix);
	if (space.clip) {
		return space.clip.map((region) => ({
			rings: region.rings.map((ring) =>
				ring.map((point) => applyToPoint(back, point)),
			),
		}));
	}
	return [
		{
			rings: [
				[
					{ x: frame.minX, y: frame.minY },
					{ x: frame.maxX, y: frame.minY },
					{ x: frame.maxX, y: frame.maxY },
					{ x: frame.minX, y: frame.maxY },
				].map((point) => applyToPoint(back, point)),
			],
		},
	];
}
