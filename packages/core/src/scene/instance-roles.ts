/**
 * The roles of instance channel props: which only style an item, which
 * reveal it along its outline, and which only move it.
 */

import { Invalidate } from "./context.js";
import type { ShapeProps } from "./shape.js";
import type { PropsDescriptor } from "./types.js";

/**
 * The props that only style an item (everything else may place or shape it).
 *
 * @internal
 */
export const STYLE_KEYS: ReadonlySet<string> = new Set([
	"fill",
	"fillOpacity",
	"stroke",
	"strokeWidth",
	"opacity",
	"dashOffset",
]);

/**
 * The channel that reveals items along their outlines (it neither places nor
 * styles them, but a partly revealed layer is drawn from outlines).
 *
 * @internal
 */
export const REVEAL_KEY = "progress";

/** Whether `key` only moves an item (`TRANSFORM` without `GEOMETRY`). */
export function isMoveProp(
	descriptor: PropsDescriptor<ShapeProps>,
	key: string,
): boolean {
	const invalidates =
		(descriptor as Record<string, { invalidates?: number } | undefined>)[key]
			?.invalidates ?? 0;
	return (
		(invalidates & Invalidate.TRANSFORM) !== 0 &&
		(invalidates & Invalidate.GEOMETRY) === 0
	);
}
