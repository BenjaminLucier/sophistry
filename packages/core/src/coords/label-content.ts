import type { CompositeContext } from "../scene/composite.js";
import type { LabelBindings } from "../scene/label-content.js";
import type { ShapeProps } from "../scene/shape.js";
import { rawProp } from "../shapes/forward.js";

export * from "../scene/label-content.js";

/** What a label shares with the annotation that owns it: paint order, opacity and reveal. */
export function labelBindings<P extends object>(
	owner: CompositeContext<P>,
): LabelBindings {
	const ctx = owner as unknown as CompositeContext<ShapeProps>;
	return {
		zIndex: rawProp(ctx, "zIndex"),
		opacity: rawProp(ctx, "opacity"),
		progress: rawProp(ctx, "progress"),
	};
}
