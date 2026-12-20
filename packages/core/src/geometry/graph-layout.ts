/**
 * Network graph layouts (`(graph, options) => Map<id, point>`) as deterministic
 * pure functions, resolved by name through `resolveGraphLayout`.
 *
 * Each layout works in its own space, then is fitted uniformly to `scale` around
 * `center`; no layout throws or emits `NaN`.
 */

export {
	circularLayout,
	explicitLayout,
	gridLayout,
	partiteLayout,
	shellLayout,
} from "./graph-layout/layouts.js";
export type {
	GraphLayoutName,
	GraphLayoutSpec,
} from "./graph-layout/registry.js";
export { graphLayouts, resolveGraphLayout } from "./graph-layout/registry.js";
export type {
	GraphData,
	GraphDirection,
	GraphEdge,
	GraphExtent,
	GraphLayout,
	GraphLayoutOptions,
	VertexId,
} from "./graph-layout/shared.js";
export { edgeKey, pathEdges } from "./graph-layout/shared.js";
export {
	springGrowth,
	springLayout,
	springTrajectory,
} from "./graph-layout/spring.js";
export type { TidyNode } from "./graph-layout/tree.js";
export { buildTidyNodes, tidyTree, treeLayout } from "./graph-layout/tree.js";
