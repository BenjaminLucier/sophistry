import type { Readable } from "../reactive/index.js";
import { derive } from "../reactive/index.js";
import type { Changes, CompositeContext } from "../scene/composite.js";
import type { ShapeProps } from "../scene/shape.js";
import type { SceneNode } from "../scene/types.js";
import { forwardHandlers, rawProp } from "../shapes/forward.js";
import { UNDER_AXES_Z_INDEX } from "./coords.js";

/** A composite's prop as set, with `fallback` deciding an unset one. */
export function defaulted<P, K extends keyof P, T>(
	ctx: CompositeContext<P>,
	key: K,
	fallback: (value: P[K]) => T,
): Readable<T> {
	return derive(rawProp(ctx, key), fallback);
}

/** `(zIndex ?? 0) + UNDER_AXES_Z_INDEX`, live: areas paint under the axes they fill against. */
export function underAxes<P extends ShapeProps>(
	ctx: CompositeContext<P>,
): Readable<number> {
	return defaulted(ctx, "zIndex", (z) => (z ?? 0) + UNDER_AXES_Z_INDEX);
}

/**
 * Keyed reconciliation of one optional child: the node while `present`,
 * nothing otherwise, kept across updates.
 */
export function optional<N extends SceneNode>(
	ctx: CompositeContext<object>,
	slot: string,
	present: unknown,
	create: () => N,
	update: (node: N) => void,
): N[] {
	return ctx.list(slot, present ? [slot] : [], {
		create: () => {
			const node = create();
			update(node);
			return node;
		},
		update: (node) => update(node),
	});
}

/** Sets the changed handlers on every child of an annotation. */
export function forwardHandlersToChildren<P>(
	changed: Changes<P>,
	ctx: CompositeContext<P>,
): void {
	for (const child of ctx.node.children) forwardHandlers(changed, ctx, child);
}
