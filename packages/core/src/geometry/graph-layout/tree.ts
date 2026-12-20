import type { Point } from "../path/types.js";
import type { GraphLayout } from "./shared.js";
import { finish, orient, pickRoots, prepare } from "./shared.js";

/** @internal */
export interface TidyNode {
	parent: number;
	children: number[];
	/** Position among siblings — `moveSubtree` divides a shift by this gap. */
	number: number;
	x: number;
	mod: number;
	thread: number;
	ancestor: number;
	change: number;
	shift: number;
	depth: number;
}

/** Fresh per-vertex state for {@link tidyTree}; built once and shared by every root, since subtrees are disjoint. */
/** @internal */
export function buildTidyNodes(
	children: number[][],
	parent: number[],
): TidyNode[] {
	const nodes: TidyNode[] = children.map((kids, i) => ({
		parent: parent[i],
		children: kids,
		number: 0,
		x: 0,
		mod: 0,
		thread: -1,
		ancestor: i,
		change: 0,
		shift: 0,
		depth: 0,
	}));
	for (const node of nodes) {
		node.children.forEach((child, at) => {
			nodes[child].number = at;
		});
	}
	return nodes;
}

/**
 * Reingold-Tilford with Buchheim, Jünger and Leipert's linear-time improvement.
 * Forests are packed side by side; explicit stacks instead of recursion, so very
 * deep trees don't overflow.
 */
export function tidyTree(
	root: number,
	nodes: TidyNode[],
	separation: number | ((left: number, right: number) => number),
): TidyNode[] {
	const distance =
		typeof separation === "function" ? separation : () => separation;
	const left = (v: number) =>
		nodes[v].thread >= 0
			? nodes[v].thread
			: nodes[v].children.length > 0
				? nodes[v].children[0]
				: -1;
	const right = (v: number) =>
		nodes[v].thread >= 0
			? nodes[v].thread
			: nodes[v].children.length > 0
				? nodes[v].children[nodes[v].children.length - 1]
				: -1;
	const leftBrother = (v: number) => {
		const p = nodes[v].parent;
		if (p < 0 || nodes[v].number === 0) return -1;
		return nodes[p].children[nodes[v].number - 1];
	};
	const lmostSibling = (v: number) => {
		const p = nodes[v].parent;
		if (p < 0 || nodes[v].number === 0) return -1;
		return nodes[p].children[0];
	};

	const moveSubtree = (wl: number, wr: number, shift: number) => {
		const subtrees = nodes[wr].number - nodes[wl].number;
		if (subtrees === 0) return;
		nodes[wr].change -= shift / subtrees;
		nodes[wr].shift += shift;
		nodes[wl].change += shift / subtrees;
		nodes[wr].x += shift;
		nodes[wr].mod += shift;
	};

	const executeShifts = (v: number) => {
		let shift = 0;
		let change = 0;
		const kids = nodes[v].children;
		for (let i = kids.length - 1; i >= 0; i--) {
			const w = kids[i];
			nodes[w].x += shift;
			nodes[w].mod += shift;
			change += nodes[w].change;
			shift += nodes[w].shift + change;
		}
	};

	const ancestorOf = (vil: number, v: number, fallback: number) =>
		nodes[nodes[vil].ancestor].parent === nodes[v].parent
			? nodes[vil].ancestor
			: fallback;

	const apportion = (v: number, fallback: number): number => {
		const w = leftBrother(v);
		if (w < 0) return fallback;
		let defaultAncestor = fallback;
		let vir = v;
		let vor = v;
		let vil = w;
		let vol = lmostSibling(v);
		if (vol < 0) vol = v;
		let sir = nodes[v].mod;
		let sor = nodes[v].mod;
		let sil = nodes[vil].mod;
		let sol = nodes[vol].mod;

		while (right(vil) >= 0 && left(vir) >= 0) {
			vil = right(vil);
			vir = left(vir);
			vol = left(vol);
			vor = right(vor);
			nodes[vor].ancestor = v;
			const shift =
				nodes[vil].x + sil - (nodes[vir].x + sir) + distance(vil, vir);
			if (shift > 0) {
				moveSubtree(ancestorOf(vil, v, defaultAncestor), v, shift);
				sir += shift;
				sor += shift;
			}
			sil += nodes[vil].mod;
			sir += nodes[vir].mod;
			sol += nodes[vol].mod;
			sor += nodes[vor].mod;
		}

		if (right(vil) >= 0 && right(vor) < 0) {
			nodes[vor].thread = right(vil);
			nodes[vor].mod += sil - sor;
		} else {
			if (left(vir) >= 0 && left(vol) < 0) {
				nodes[vol].thread = left(vir);
				nodes[vol].mod += sir - sol;
			}
			defaultAncestor = v;
		}
		return defaultAncestor;
	};

	// First walk: preliminary x and mod, post-order, with `apportion` run on each
	// child the moment its own subtree is finished — which is exactly where the
	// recursive form calls it.
	const defaultAncestor = new Int32Array(nodes.length).fill(-1);
	const cursor = new Int32Array(nodes.length).fill(0);
	const stack = [root];
	while (stack.length > 0) {
		const v = stack[stack.length - 1];
		const node = nodes[v];
		if (cursor[v] === 0 && node.children.length > 0)
			defaultAncestor[v] = node.children[0];
		if (cursor[v] < node.children.length) {
			stack.push(node.children[cursor[v]++]);
			continue;
		}
		stack.pop();

		if (node.children.length === 0) {
			const brother = leftBrother(v);
			node.x = brother >= 0 ? nodes[brother].x + distance(brother, v) : 0;
		} else {
			executeShifts(v);
			const first = node.children[0];
			const last = node.children[node.children.length - 1];
			const midpoint = (nodes[first].x + nodes[last].x) / 2;
			const brother = leftBrother(v);
			if (brother >= 0) {
				node.x = nodes[brother].x + distance(brother, v);
				node.mod = node.x - midpoint;
			} else {
				node.x = midpoint;
			}
		}

		if (node.parent >= 0)
			defaultAncestor[node.parent] = apportion(v, defaultAncestor[node.parent]);
	}

	// Second walk: fold the accumulated `mod` down the tree into real positions.
	const pending: { v: number; m: number; depth: number }[] = [
		{ v: root, m: 0, depth: 0 },
	];
	while (pending.length > 0) {
		const item = pending.pop();
		if (!item) break;
		const node = nodes[item.v];
		node.x += item.m;
		node.depth = item.depth;
		for (const child of node.children)
			pending.push({ v: child, m: item.m + node.mod, depth: item.depth + 1 });
	}

	return nodes;
}

export const treeLayout: GraphLayout = (graph, options = {}) => {
	const prepared = prepare(graph);
	const n = prepared.ids.length;
	if (n === 0) return new Map();

	const roots = pickRoots(options, prepared);
	const parent = new Array<number>(n).fill(-1);
	const children: number[][] = prepared.ids.map(() => []);
	const visited = new Array<boolean>(n).fill(false);

	for (const root of roots) {
		if (visited[root]) continue;
		visited[root] = true;
		const queue = [root];
		for (let head = 0; head < queue.length; head++) {
			const at = queue[head];
			for (const next of prepared.neighbors[at]) {
				if (visited[next]) continue;
				visited[next] = true;
				parent[next] = at;
				children[at].push(next);
				queue.push(next);
			}
		}
	}

	const direction = options.direction ?? "down";
	const siblingGap = options.siblingGap ?? 1;
	const levelGap = options.levelGap ?? 1;
	const raw = new Array<Point>(n).fill({ x: 0, y: 0 });

	const nodes = buildTidyNodes(children, parent);
	const placed = new Set<number>();
	let cursor = 0;
	for (const root of roots) {
		// A later root already swallowed by an earlier root's component is a
		// descendant, not a tree of its own; placing it again would overwrite.
		if (parent[root] !== -1 || placed.has(root)) continue;
		placed.add(root);
		tidyTree(root, nodes, 1);
		// Only this root's own subtree was walked; the rest of `nodes` is inert.
		const members: number[] = [];
		const walk = [root];
		while (walk.length > 0) {
			const at = walk.pop();
			if (at === undefined) break;
			members.push(at);
			for (const child of children[at]) walk.push(child);
		}
		let low = Number.POSITIVE_INFINITY;
		let high = Number.NEGATIVE_INFINITY;
		for (const at of members) {
			low = Math.min(low, nodes[at].x);
			high = Math.max(high, nodes[at].x);
		}
		const offset = cursor - low;
		for (const at of members)
			raw[at] = orient(
				(nodes[at].x + offset) * siblingGap,
				nodes[at].depth * levelGap,
				direction,
			);
		cursor += high - low + 1;
	}

	return finish(prepared.ids, raw, options);
};
