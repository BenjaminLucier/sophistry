import type { EdgeRender, SceneNode, VertexRender } from "@sophistry/core";
import { fromHierarchy, labeledDot, line } from "@sophistry/core";
import { NetworkGraph, Stage, useTheme } from "@sophistry/solidjs";

export const meta = {
	title: "Custom vertices and edges",
	description:
		"renderVertex and renderEdge draw each part of a network graph from core's shape definitions, made once and then updated in place through the previous node. The vertices and edges come from nested data with fromHierarchy; vertices are coloured by depth and edges are dashed.",
};

interface Topic {
	name: string;
	children?: Topic[];
}

const leaves = (prefix: string): Topic[] =>
	[1, 2].map((n) => ({ name: `${prefix}${n}` }));

const root: Topic = {
	name: "R",
	children: [
		{ name: "A", children: leaves("A") },
		{ name: "B", children: leaves("B") },
		{ name: "C", children: leaves("C") },
	],
};

const { vertices, edges } = fromHierarchy(root);

/** How deep each topic sits below the root, by id: its colour. */
const depth = new Map<string | number, number>();
const measure = (topic: Topic, level: number) => {
	depth.set(topic.name, level);
	for (const child of topic.children ?? []) measure(child, level + 1);
};
measure(root, 0);

export default function CustomNetworkNodes() {
	const theme = useTheme();

	// Made once, then updated in place: the node comes back as `previous` the
	// next time the vertex's data changes, so it keeps its identity.
	const renderVertex = (vertex: VertexRender, previous?: SceneNode) => {
		const { series } = theme().palette;
		const dot =
			(previous as ReturnType<typeof labeledDot.create>) ??
			labeledDot.create({ text: "" });
		return dot.update({
			text: vertex.label ?? String(vertex.id),
			center: vertex.at,
			color: series[(depth.get(vertex.id) ?? 0) % series.length],
			minRadius: vertex.radius,
			progress: vertex.progress,
		});
	};

	const renderEdge = (edge: EdgeRender, previous?: SceneNode) => {
		const stroke =
			(previous as ReturnType<typeof line.create>) ?? line.create({});
		return stroke.update({
			from: edge.from,
			to: edge.to,
			stroke: theme().palette.muted,
			strokeWidth: 0.03,
			dash: [0.12, 0.08],
			progress: edge.progress,
		});
	};

	return (
		<Stage units={14}>
			<NetworkGraph
				vertices={vertices}
				edges={edges}
				layout="tree"
				layoutScale={{ width: 10, height: 5 }}
				labels
				renderVertex={renderVertex}
				renderEdge={renderEdge}
			/>
		</Stage>
	);
}
