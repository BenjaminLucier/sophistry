import type { Changes } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type {
	ShapeInstanceable,
	ShapeNode,
	ShapeProps,
} from "../scene/shape.js";
import { defineShape, shapeProps } from "../scene/shape.js";
import type { Definition, PropsDescriptor, SceneNode } from "../scene/types.js";
import { forwardedProps } from "../shapes/forward.js";
import type { ShapeGeometry } from "../spec/bake.js";

/**
 * Props of {@link outline}: the shape props plus a ready-made outline.
 *
 * @internal
 */
export interface OutlineProps extends ShapeProps {
	/** The outline, already in the shape's own units. Absent draws nothing. */
	outline?: ShapeGeometry;
}

export const EMPTY_OUTLINE: ShapeGeometry = { polylines: [], closed: false };

/**
 * @internal The one shape the graphs, annotations and fields draw: whatever
 * outline its composite computed. The
 * outline is handed over as a prop, so it keeps its identity until the
 * composite computes a new one.
 */
export const outline: Definition<
	OutlineProps,
	ShapeNode<OutlineProps>,
	ShapeInstanceable
> = defineShape<OutlineProps, ShapeInstanceable>({
	name: "Outline",
	props: {
		...shapeProps,
		outline: { invalidates: Invalidate.GEOMETRY },
	},
	geometry: (props) => props.outline ?? EMPTY_OUTLINE,
});

/**
 * @internal The {@link ShapeProps} as a composite forwarding them to the
 * shape it draws sees them (see `shapes/forward.ts`).
 */
export const forwardedShapeProps: PropsDescriptor<ShapeProps> =
	forwardedProps(shapeProps);

/** @internal Every {@link ShapeProps} key. */
export const SHAPE_KEYS = Object.freeze(
	Object.keys(shapeProps),
) as readonly (keyof ShapeProps)[];

/** @internal The {@link ShapeProps} keys of kind `"event"`. */
const SHAPE_EVENT_KEYS: readonly string[] = Object.freeze(
	SHAPE_KEYS.filter((key) => shapeProps[key].kind === "event"),
);

/**
 * @internal Whether anything other than a forwarded handler changed: a prop
 * the composite computes from, or a context key it read.
 */
export function needsRebuild<P extends object>(
	changed: Changes<P>,
	eventKeys: readonly string[] = SHAPE_EVENT_KEYS,
): boolean {
	for (const key of changed) {
		if (typeof key !== "string" || !eventKeys.includes(key)) return true;
	}
	return false;
}

/** @internal The first child, which a one-shape composite created in `setup`. */
export function onlyChild<N extends SceneNode>(ctx: {
	node: { children: readonly SceneNode[] };
}): N {
	return ctx.node.children[0] as N;
}
