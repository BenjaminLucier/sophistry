/**
 * A layered drawing of a directed graph (Sugiyama): nodes in rows by longest
 * path, long edges broken into one waypoint per row they cross, rows ordered
 * by the barycentre heuristic to cut crossings, and coordinates assigned by
 * pulling each node toward its neighbours without letting boxes touch.
 *
 * Nodes and edge labels have sizes. An edge's label becomes a box of its own in
 * the middle row of the edge, so the label has room and its row is as tall as
 * the label.
 */

import type { GraphDirection } from "./graph-layout.js";
import type { Bounds, Point } from "./path/types.js";
import type { Size } from "./tree-layout.js";
import { extentsOf, orient } from "./tree-layout.js";

/**
 * A node of the graph handed to {@link layoutLayered}.
 *
 * @category Graph layouts
 */
export interface LayeredNode {
	/** Unique within the graph. */
	id: string | number;
	/** Size of the node's box. */
	size: Size;
}

/**
 * An edge of the graph handed to {@link layoutLayered}.
 *
 * @category Graph layouts
 */
export interface LayeredEdge {
	/** Id of the node the edge leaves. */
	source: string | number;
	/** Id of the node the edge enters. */
	target: string | number;
	/** Size of the edge's label. Absent for no label. */
	label?: Size;
}

/**
 * Settings of {@link layoutLayered}.
 *
 * @category Graph layouts
 */
export interface LayeredLayoutOptions {
	/**
	 * Which way the edges point.
	 * @default "down"
	 */
	direction?: GraphDirection;
	/**
	 * Clear space between neighbouring boxes of one row.
	 * @default 0.5
	 */
	nodeGap?: number;
	/**
	 * Clear space between a row and the next.
	 * @default 0.9
	 */
	layerGap?: number;
	/**
	 * Clear space around an edge label.
	 * @default 0.08
	 */
	edgeLabelGap?: number;
	/**
	 * Rounds of barycentre reordering (each is a pass down and a pass up). 0 keeps the
	 * order the graph was declared in.
	 * @default 24
	 */
	sweeps?: number;
}

/**
 * What {@link layoutLayered} returns, in scene units (y up).
 *
 * @category Graph layouts
 */
export interface LayeredLayout {
	/** Centre of each node's box. */
	positions: Map<string | number, Point>;
	/**
	 * Per input edge: the points it passes through, from the source's centre to the
	 * target's, with one waypoint in each row between. Empty for a self-loop.
	 */
	routes: Point[][];
	/** Per input edge: the centre of its label, if it has one. */
	edgeLabels: (Point | undefined)[];
	/** Per input edge: whether the edge points against the layering (it closes a cycle). */
	reversed: boolean[];
	/** Node ids by row, in order along the row. */
	layers: (string | number)[][];
	/** Index into `layers` of each node's row. */
	layerOf: Map<string | number, number>;
	/** Pairs of edges that cross between adjacent rows, with waypoints counted. */
	crossings: number;
	/** Everything the layout places: boxes and labels. */
	bounds: Bounds;
}

const DEFAULT_NODE_GAP = 0.5;
const DEFAULT_LAYER_GAP = 0.9;
const DEFAULT_EDGE_LABEL_GAP = 0.08;
const DEFAULT_SWEEPS = 24;
/** Coordinate-assignment rounds. */
const PLACEMENT_ROUNDS = 10;
/** Edge weights when pulling a node toward its neighbours: straight long edges win. */
const WEIGHT_REAL = 1;
const WEIGHT_MIXED = 2;
const WEIGHT_DUMMY = 8;

/** A node of the layered graph: a real node, or a waypoint of a long edge. */
interface Slot {
	/** Index into the input nodes; -1 for a waypoint. */
	real: number;
	layer: number;
	breadth: number;
	depth: number;
	/** Edges to the next row and from the previous one, as slot indices. */
	down: number[];
	up: number[];
}

/**
 * Lays out a directed graph in layers: edges point down (or along `direction`)
 * unless they close a cycle, and `routes` keeps every edge clear of the boxes in
 * the rows it crosses.
 *
 * @example
 * ```ts
 * import { layoutLayered } from "@sophistry/core/geometry";
 *
 * const size = { width: 0.8, height: 0.5 };
 * const { layers } = layoutLayered(
 * 	[
 * 		{ id: "x", size },
 * 		{ id: "w", size },
 * 		{ id: "dot", size },
 * 		{ id: "loss", size },
 * 	],
 * 	[
 * 		{ source: "x", target: "dot" },
 * 		{ source: "w", target: "dot" },
 * 		{ source: "dot", target: "loss" },
 * 	],
 * );
 * layers; // [["x", "w"], ["dot"], ["loss"]]
 * ```
 *
 * @param nodes - The nodes, in the order they are placed when nothing says otherwise.
 * @param edges - The edges. Ids that match no node are ignored.
 * @param options - Direction, gaps and effort.
 * @returns Positions, edge routes and the rows.
 * @category Graph layouts
 */
export function layoutLayered(
	nodes: readonly LayeredNode[],
	edges: readonly LayeredEdge[],
	options: LayeredLayoutOptions = {},
): LayeredLayout {
	const direction = options.direction ?? "down";
	const nodeGap = options.nodeGap ?? DEFAULT_NODE_GAP;
	const layerGap = options.layerGap ?? DEFAULT_LAYER_GAP;
	const labelGap = options.edgeLabelGap ?? DEFAULT_EDGE_LABEL_GAP;
	const asked = options.sweeps ?? DEFAULT_SWEEPS;
	const sweeps = Number.isFinite(asked) ? asked : DEFAULT_SWEEPS;

	const indexOf = new Map<string | number, number>();
	nodes.forEach((node, index) => {
		indexOf.set(node.id, index);
	});

	/* Edges as indices; a self-loop or an unknown end draws no route. */
	interface Link {
		input: number;
		from: number;
		to: number;
		reversed: boolean;
	}
	const links: Link[] = [];
	edges.forEach((edge, input) => {
		const from = indexOf.get(edge.source);
		const to = indexOf.get(edge.target);
		if (from === undefined || to === undefined || from === to) return;
		links.push({ input, from, to, reversed: false });
	});

	/* Cycle removal: an edge into a node still being explored points backwards. */
	const outgoing: number[][] = nodes.map(() => []);
	links.forEach((link, i) => {
		(outgoing[link.from] as number[]).push(i);
	});
	const state = new Uint8Array(nodes.length);
	for (let root = 0; root < nodes.length; root++) {
		if (state[root] !== 0) continue;
		const stack: { node: number; next: number }[] = [{ node: root, next: 0 }];
		state[root] = 1;
		while (stack.length > 0) {
			const top = stack[stack.length - 1] as (typeof stack)[number];
			const out = outgoing[top.node] as number[];
			if (top.next >= out.length) {
				state[top.node] = 2;
				stack.pop();
				continue;
			}
			const link = links[out[top.next++] as number] as Link;
			if (state[link.to] === 1) {
				link.reversed = true;
			} else if (state[link.to] === 0) {
				state[link.to] = 1;
				stack.push({ node: link.to, next: 0 });
			}
		}
	}
	// Effective direction of each link in the acyclic graph.
	const effective = links.map((link) =>
		link.reversed
			? { from: link.to, to: link.from }
			: { from: link.from, to: link.to },
	);

	/* Layering: longest path from the sources, then sources pulled toward their targets. */
	const incoming: number[][] = nodes.map(() => []);
	const forward: number[][] = nodes.map(() => []);
	effective.forEach((edge, i) => {
		(incoming[edge.to] as number[]).push(i);
		(forward[edge.from] as number[]).push(i);
	});
	const remaining = incoming.map((list) => list.length);
	const topological: number[] = [];
	const ready: number[] = [];
	remaining.forEach((count, node) => {
		if (count === 0) ready.push(node);
	});
	while (ready.length > 0) {
		const node = ready.shift() as number;
		topological.push(node);
		for (const edge of forward[node] as number[]) {
			const next = (effective[edge] as (typeof effective)[number]).to;
			remaining[next] = (remaining[next] as number) - 1;
			if (remaining[next] === 0) ready.push(next);
		}
	}
	const layer = new Array<number>(nodes.length).fill(0);
	for (const node of topological) {
		for (const edge of forward[node] as number[]) {
			const next = (effective[edge] as (typeof effective)[number]).to;
			layer[next] = Math.max(
				layer[next] as number,
				(layer[node] as number) + 1,
			);
		}
	}
	for (let i = topological.length - 1; i >= 0; i--) {
		const node = topological[i] as number;
		const out = forward[node] as number[];
		if ((incoming[node] as number[]).length > 0 || out.length === 0) continue;
		const nearest = Math.min(
			...out.map(
				(edge) =>
					layer[(effective[edge] as (typeof effective)[number]).to] as number,
			),
		);
		layer[node] = Math.max(layer[node] as number, nearest - 1);
	}
	// Edge labels become boxes in the middle row of their edge, so every edge needs
	// a row to spare.
	const anyLabel = links.some((link) => edges[link.input]?.label !== undefined);
	if (anyLabel) {
		for (let i = 0; i < layer.length; i++) layer[i] = (layer[i] as number) * 2;
	}
	const rowGap = anyLabel ? layerGap / 2 : layerGap;

	/* Slots: the nodes, then one waypoint per row an edge crosses. */
	const slots: Slot[] = nodes.map((_, i) => ({
		real: i,
		layer: layer[i] as number,
		breadth: 0,
		depth: 0,
		down: [],
		up: [],
	}));
	const sizeOf: Size[] = nodes.map((node) => node.size);
	const chains: number[][] = [];
	links.forEach((link, i) => {
		const edge = effective[i] as (typeof effective)[number];
		const label = edges[link.input]?.label;
		const first = layer[edge.from] as number;
		const last = layer[edge.to] as number;
		const chain = [edge.from];
		for (let row = first + 1; row < last; row++) {
			const labelled = label !== undefined && row === (first + last) / 2;
			slots.push({
				real: -1,
				layer: row,
				breadth: 0,
				depth: 0,
				down: [],
				up: [],
			});
			sizeOf.push(
				labelled && label
					? {
							width: label.width + 2 * labelGap,
							height: label.height + 2 * labelGap,
						}
					: { width: 0, height: 0 },
			);
			chain.push(slots.length - 1);
		}
		chain.push(edge.to);
		for (let k = 0; k + 1 < chain.length; k++) {
			const upper = chain[k] as number;
			const lower = chain[k + 1] as number;
			(slots[upper] as Slot).down.push(lower);
			(slots[lower] as Slot).up.push(upper);
		}
		chains.push(chain);
	});

	const rowCount = Math.max(0, ...slots.map((slot) => slot.layer)) + 1;
	const breadthExtent = (slot: number): number =>
		extentsOf(sizeOf[slot] as Size, direction).breadth;
	const apart = (left: number, right: number): number => {
		const waypoint =
			(slots[left] as Slot).real < 0 || (slots[right] as Slot).real < 0;
		return (
			(breadthExtent(left) + breadthExtent(right)) / 2 +
			(waypoint ? nodeGap / 2 : nodeGap)
		);
	};

	/* Ordering: discovery order first, then barycentre sweeps, keeping the best. */
	const rows: number[][] = Array.from({ length: rowCount }, () => []);
	const seen = new Uint8Array(slots.length);
	const discover = (start: number) => {
		const stack = [start];
		while (stack.length > 0) {
			const slot = stack.pop() as number;
			if (seen[slot]) continue;
			seen[slot] = 1;
			(rows[(slots[slot] as Slot).layer] as number[]).push(slot);
			const down = (slots[slot] as Slot).down;
			for (let i = down.length - 1; i >= 0; i--) stack.push(down[i] as number);
		}
	};
	for (let i = 0; i < nodes.length; i++) discover(i);
	for (let i = 0; i < slots.length; i++) discover(i);

	const position = new Int32Array(slots.length);
	const indexRows = () => {
		for (const row of rows) {
			row.forEach((slot, at) => {
				position[slot] = at;
			});
		}
	};
	indexRows();

	const crossingsBetween = (upper: number): number => {
		const pairs: [number, number][] = [];
		for (const slot of rows[upper] as number[]) {
			for (const next of (slots[slot] as Slot).down) {
				pairs.push([position[slot] as number, position[next] as number]);
			}
		}
		let count = 0;
		for (let a = 0; a < pairs.length; a++) {
			for (let b = a + 1; b < pairs.length; b++) {
				const x = pairs[a] as [number, number];
				const y = pairs[b] as [number, number];
				if ((x[0] - y[0]) * (x[1] - y[1]) < 0) count++;
			}
		}
		return count;
	};
	const totalCrossings = (): number => {
		let sum = 0;
		for (let row = 0; row + 1 < rowCount; row++) sum += crossingsBetween(row);
		return sum;
	};

	const reorder = (row: number, neighbours: "up" | "down") => {
		const list = rows[row] as number[];
		const keyed = list.map((slot) => {
			const adjacent = (slots[slot] as Slot)[neighbours];
			const key =
				adjacent.length === 0
					? (position[slot] as number)
					: adjacent.reduce(
							(sum, other) => sum + (position[other] as number),
							0,
						) / adjacent.length;
			return { slot, key, at: position[slot] as number };
		});
		keyed.sort((a, b) => a.key - b.key || a.at - b.at);
		keyed.forEach((item, at) => {
			list[at] = item.slot;
			position[item.slot] = at;
		});
	};

	/** Swaps neighbours in a row while that lowers the crossings around them. */
	const transpose = () => {
		let improved = true;
		let guard = 0;
		while (improved && guard++ < 8) {
			improved = false;
			for (let row = 0; row < rowCount; row++) {
				const list = rows[row] as number[];
				for (let at = 0; at + 1 < list.length; at++) {
					const before = localCrossings(row);
					swap(list, at);
					if (localCrossings(row) < before) improved = true;
					else swap(list, at);
				}
			}
		}
	};
	const swap = (list: number[], at: number) => {
		const left = list[at] as number;
		const right = list[at + 1] as number;
		list[at] = right;
		list[at + 1] = left;
		position[right] = at;
		position[left] = at + 1;
	};
	const localCrossings = (row: number): number =>
		(row > 0 ? crossingsBetween(row - 1) : 0) +
		(row + 1 < rowCount ? crossingsBetween(row) : 0);

	let best = rows.map((row) => row.slice());
	let bestCount = totalCrossings();
	for (let sweep = 0; sweep < sweeps && bestCount > 0; sweep++) {
		for (let row = 1; row < rowCount; row++) reorder(row, "up");
		for (let row = rowCount - 2; row >= 0; row--) reorder(row, "down");
		transpose();
		const count = totalCrossings();
		if (count < bestCount) {
			bestCount = count;
			best = rows.map((row) => row.slice());
		}
	}
	for (let row = 0; row < rowCount; row++)
		rows[row] = (best[row] as number[]).slice();
	indexRows();

	/* Breadth: pull each slot toward its neighbours, row by row, never overlapping. */
	for (const row of rows) {
		let cursor = 0;
		row.forEach((slot, at) => {
			if (at > 0) cursor += apart(row[at - 1] as number, slot);
			(slots[slot] as Slot).breadth = cursor;
		});
		const middle =
			row.length > 0
				? (slots[row[row.length - 1] as number] as Slot).breadth / 2
				: 0;
		for (const slot of row) (slots[slot] as Slot).breadth -= middle;
	}
	const weight = (a: number, b: number): number => {
		const dummies =
			Number((slots[a] as Slot).real < 0) + Number((slots[b] as Slot).real < 0);
		return dummies === 2
			? WEIGHT_DUMMY
			: dummies === 1
				? WEIGHT_MIXED
				: WEIGHT_REAL;
	};
	const settle = (row: number, neighbours: "up" | "down" | "both") => {
		const list = rows[row] as number[];
		const wanted = list.map((slot) => {
			const adjacent: number[] = [];
			if (neighbours !== "down") adjacent.push(...(slots[slot] as Slot).up);
			if (neighbours !== "up") adjacent.push(...(slots[slot] as Slot).down);
			if (adjacent.length === 0) return (slots[slot] as Slot).breadth;
			let total = 0;
			let sum = 0;
			for (const other of adjacent) {
				const w = weight(slot, other);
				total += w;
				sum += w * (slots[other] as Slot).breadth;
			}
			return sum / total;
		});
		const spots = nearestOrdered(
			wanted,
			list.slice(1).map((slot, at) => apart(list[at] as number, slot)),
		);
		list.forEach((slot, at) => {
			(slots[slot] as Slot).breadth = spots[at] as number;
		});
	};
	for (let round = 0; round < PLACEMENT_ROUNDS; round++) {
		for (let row = 1; row < rowCount; row++) settle(row, "up");
		for (let row = rowCount - 2; row >= 0; row--) settle(row, "down");
	}
	for (let row = 0; row < rowCount; row++) settle(row, "both");

	/* Depth: every row as thick as its thickest box. */
	const thickness = new Array<number>(rowCount).fill(0);
	slots.forEach((slot, i) => {
		thickness[slot.layer] = Math.max(
			thickness[slot.layer] as number,
			extentsOf(sizeOf[i] as Size, direction).depth,
		);
	});
	const rowDepth = new Array<number>(rowCount).fill(0);
	for (let row = 1; row < rowCount; row++) {
		rowDepth[row] =
			(rowDepth[row - 1] as number) +
			(thickness[row - 1] as number) / 2 +
			rowGap +
			(thickness[row] as number) / 2;
	}
	for (const slot of slots) slot.depth = rowDepth[slot.layer] as number;

	// Centre across on the boxes of the real nodes and labels.
	let low = Number.POSITIVE_INFINITY;
	let high = Number.NEGATIVE_INFINITY;
	slots.forEach((slot, i) => {
		const extent = breadthExtent(i);
		if (slot.real < 0 && extent === 0) return;
		low = Math.min(low, slot.breadth - extent / 2);
		high = Math.max(high, slot.breadth + extent / 2);
	});
	const shift = Number.isFinite(low) ? -(low + high) / 2 : 0;

	const pointOf = (slot: number): Point => {
		const item = slots[slot] as Slot;
		return orient(item.breadth + shift, item.depth, direction);
	};

	const positions = new Map<string | number, Point>();
	nodes.forEach((node, i) => {
		positions.set(node.id, pointOf(i));
	});
	const routes: Point[][] = edges.map(() => []);
	const edgeLabels: (Point | undefined)[] = edges.map(() => undefined);
	const reversed: boolean[] = edges.map(() => false);
	links.forEach((link, i) => {
		const chain = chains[i] as number[];
		const points = chain.map(pointOf);
		routes[link.input] = link.reversed ? points.reverse() : points;
		reversed[link.input] = link.reversed;
		if (edges[link.input]?.label) {
			const middle = chain[(chain.length - 1) / 2] as number;
			edgeLabels[link.input] = pointOf(middle);
		}
	});

	const boxes: Bounds[] = [];
	const boxOf = (center: Point, size: Size): Bounds => ({
		minX: center.x - size.width / 2,
		maxX: center.x + size.width / 2,
		minY: center.y - size.height / 2,
		maxY: center.y + size.height / 2,
	});
	nodes.forEach((node) => {
		boxes.push(boxOf(positions.get(node.id) as Point, node.size));
	});
	edges.forEach((edge, i) => {
		const at = edgeLabels[i];
		if (at && edge.label) boxes.push(boxOf(at, edge.label));
	});

	// Rows that hold a node: the rows between are for waypoints and labels only.
	const occupied = rows
		.map((_, row) => row)
		.filter((row) =>
			(rows[row] as number[]).some((slot) => (slots[slot] as Slot).real >= 0),
		);

	return {
		positions,
		routes,
		edgeLabels,
		reversed,
		layers: occupied.map((row) =>
			(rows[row] as number[])
				.filter((slot) => (slots[slot] as Slot).real >= 0)
				.map((slot) => (nodes[(slots[slot] as Slot).real] as LayeredNode).id),
		),
		layerOf: new Map(
			nodes.map((node, i) => [
				node.id,
				occupied.indexOf((slots[i] as Slot).layer),
			]),
		),
		crossings: bestCount,
		bounds:
			boxes.length === 0
				? { minX: 0, maxX: 0, minY: 0, maxY: 0 }
				: {
						minX: Math.min(...boxes.map((box) => box.minX)),
						maxX: Math.max(...boxes.map((box) => box.maxX)),
						minY: Math.min(...boxes.map((box) => box.minY)),
						maxY: Math.max(...boxes.map((box) => box.maxY)),
					},
	};
}

/**
 * The positions nearest `wanted` (least squares) that keep each one at least
 * `separation[i]` right of the one before: isotonic regression on the wanted
 * positions less their minimum offsets, by pooling adjacent violators.
 */
function nearestOrdered(
	wanted: readonly number[],
	separation: readonly number[],
): number[] {
	const offsets = [0];
	for (const gap of separation)
		offsets.push((offsets[offsets.length - 1] as number) + gap);
	const blocks: { sum: number; count: number }[] = [];
	wanted.forEach((value, i) => {
		blocks.push({ sum: value - (offsets[i] as number), count: 1 });
		while (blocks.length > 1) {
			const last = blocks[blocks.length - 1] as (typeof blocks)[number];
			const before = blocks[blocks.length - 2] as (typeof blocks)[number];
			if (before.sum / before.count <= last.sum / last.count) break;
			blocks.pop();
			before.sum += last.sum;
			before.count += last.count;
		}
	});
	const result: number[] = [];
	for (const block of blocks) {
		for (let i = 0; i < block.count; i++) {
			result.push(block.sum / block.count + (offsets[result.length] as number));
		}
	}
	return result;
}
