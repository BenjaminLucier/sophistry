/**
 * network: graphs as composites: network graphs, trees and layered graphs.
 */

export type {
	DagEdgeSpec,
	DagNodeSpec,
	DagProps,
} from "./dag.js";
export { dag, dagEdgeKey, dagHandle } from "./dag.js";
export type {
	FromHierarchyOptions,
	HierarchyGraph,
} from "./from-hierarchy.js";
export { fromHierarchy } from "./from-hierarchy.js";
export type {
	GraphEdgeStyle,
	GraphHandle,
	GraphLabel,
	GraphNodeId,
	GraphNodeShape,
	GraphNodeStyle,
	GraphSelfLoop,
	GraphViewProps,
} from "./graph-view.js";
export type {
	EdgeConfig,
	EdgeMap,
	EdgeRender,
	EdgeSpec,
	NetworkGraphHandle,
	NetworkGraphProps,
	VertexConfig,
	VertexMap,
	VertexRender,
} from "./network-graph.js";
export { diGraph, networkGraph, networkHandle } from "./network-graph.js";
export type { TreeNodeSpec, TreeProps } from "./tree.js";
export { tree, treeHandle } from "./tree.js";
