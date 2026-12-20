import { createResolver } from "../resolver.js";
import {
	circularLayout,
	explicitLayout,
	gridLayout,
	partiteLayout,
	shellLayout,
} from "./layouts.js";
import type { GraphLayout } from "./shared.js";
import { springLayout } from "./spring.js";
import { treeLayout } from "./tree.js";

/**
 * The named layouts. A string prop is looked up here and nowhere else, so a
 * built-in reaches `<NetworkGraph>` by exactly the route your own function
 * does.
 *
 * Keys: `circular`, `explicit`, `grid`, `partite`, `shell`, `spring`, `tree`.
 *
 * @category Graph layouts
 */
export const graphLayouts = Object.freeze({
	circular: circularLayout,
	explicit: explicitLayout,
	grid: gridLayout,
	partite: partiteLayout,
	shell: shellLayout,
	spring: springLayout,
	tree: treeLayout,
} satisfies Record<string, GraphLayout>);

/**
 * Name of a built-in layout, e.g. `"spring"` or `"tree"`.
 *
 * @category Graph layouts
 */
export type GraphLayoutName = keyof typeof graphLayouts;
/**
 * A layout function, or the name of a built-in layout.
 *
 * @category Graph layouts
 */
export type GraphLayoutSpec = GraphLayout | GraphLayoutName;

const graphLayoutResolver = createResolver<GraphLayout>(
	"graph layout",
	graphLayouts,
);

/**
 * A name is sugar for a function — `resolveEasing`, for layouts.
 *
 * @param layout - A layout function, a built-in name, or undefined.
 * @param fallback - Used when `layout` is undefined. Defaults to the spring layout.
 * @returns The layout function. An unknown name throws, listing the valid ones.
 *
 * @category Graph layouts
 */
export function resolveGraphLayout(
	layout: GraphLayoutSpec | undefined,
	fallback: GraphLayout = graphLayouts.spring,
): GraphLayout {
	if (!layout) return fallback;
	return graphLayoutResolver.resolve(layout);
}
