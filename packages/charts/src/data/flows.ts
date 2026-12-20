/**
 * Node and flow resolution shared by the flow charts (`chord`, `sankey`):
 * node ids and labels through the `nodeId`/`nodeLabel` channels, and each
 * flow's endpoints and value against the node order. Internal; not exported
 * from the package entry.
 */

import type { SankeyId } from "../math/sankey.js";
import type { Channel } from "./channels.js";
import { identity, numberValues, resolveChannel } from "./channels.js";

/** Resolved nodes: ids in order, labels by id, and whether `nodes` was given. */
export interface NodeList {
	ids: SankeyId[];
	labels: Map<SankeyId, string>;
	given: boolean;
}

/**
 * Reads the node list through `nodeId` and `nodeLabel`. Without `nodes`,
 * returns an empty list with `given: false`.
 */
export function resolveNodeList(
	nodes: readonly unknown[] | undefined,
	nodeId: unknown,
	nodeLabel: unknown,
): NodeList {
	const ids: SankeyId[] = [];
	const labels = new Map<SankeyId, string>();
	if (nodes === undefined) return { ids, labels, given: false };
	const id = resolveChannel<unknown, SankeyId>(
		nodeId as Channel<unknown, SankeyId> | undefined,
		identity,
		"nodeId",
	);
	const label = resolveChannel(
		nodeLabel as Channel<unknown, string> | undefined,
		undefined,
		"nodeLabel",
	);
	nodes.forEach((d, i) => {
		ids.push(id(d, i));
		if (label) labels.set(ids[i] as SankeyId, label(d, i));
	});
	return { ids, labels, given: true };
}

/** One flow resolved to its endpoints, value and node-order indices. */
export interface ResolvedFlow {
	source: SankeyId;
	target: SankeyId;
	value: number;
	sourceIndex: number;
	targetIndex: number;
}

/** Resolved flow endpoints and values, with the node order they index. */
export interface ResolvedFlows {
	order: SankeyId[];
	flows: ResolvedFlow[];
}

/**
 * Reads `source`, `target` and `value` across `data`, and places each
 * endpoint in the node order: given nodes first, else first-seen. Throws the
 * chart's `missing` error when `nodes` was given and a flow names an id
 * absent from it.
 */
export function resolveFlows(
	data: readonly unknown[],
	sourceChannel: unknown,
	targetChannel: unknown,
	valueChannel: unknown,
	nodes: NodeList,
	missing: (source: SankeyId, target: SankeyId, id: SankeyId) => Error,
): ResolvedFlows {
	const readSource = resolveChannel(
		sourceChannel as Channel<unknown, SankeyId>,
		undefined,
		"source",
	);
	const readTarget = resolveChannel(
		targetChannel as Channel<unknown, SankeyId>,
		undefined,
		"target",
	);
	const values = numberValues(
		data,
		valueChannel as Channel<unknown, number>,
		undefined,
		"value",
	);
	const order = [...nodes.ids];
	const position = new Map<SankeyId, number>(order.map((id, i) => [id, i]));
	const indexOf = (id: SankeyId, source: SankeyId, target: SankeyId) => {
		let i = position.get(id);
		if (i === undefined) {
			if (nodes.given) throw missing(source, target, id);
			i = order.length;
			order.push(id);
			position.set(id, i);
		}
		return i;
	};
	const flows = data.map((d, i) => {
		const source = readSource(d, i) as SankeyId;
		const target = readTarget(d, i) as SankeyId;
		return {
			source,
			target,
			value: values[i] as number,
			sourceIndex: indexOf(source, source, target),
			targetIndex: indexOf(target, source, target),
		};
	});
	return { order, flows };
}

/** A chord matrix and the first datum behind each cell. */
export interface FlowMatrix {
	matrix: number[][];
	first: (number | undefined)[][];
}

/**
 * Sums the resolved flows into a square matrix in node order, recording the
 * first datum behind each cell (for tooltips and colour channels).
 */
export function flowMatrixOf(resolved: ResolvedFlows): FlowMatrix {
	const n = resolved.order.length;
	const matrix = Array.from({ length: n }, () => new Array<number>(n).fill(0));
	const first = Array.from({ length: n }, () =>
		new Array<number | undefined>(n).fill(undefined),
	);
	resolved.flows.forEach(({ sourceIndex: s, targetIndex: t, value }, i) => {
		const row = matrix[s] as number[];
		if (Number.isFinite(value) && value > 0)
			row[t] = (row[t] as number) + value;
		const firstRow = first[s] as (number | undefined)[];
		firstRow[t] ??= i;
	});
	return { matrix, first };
}
