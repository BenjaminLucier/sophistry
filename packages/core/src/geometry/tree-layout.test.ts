import { describe, expect, it } from "vitest";
import type { Bounds, Point } from "./path/types.js";
import { random } from "./random.js";
import type { Size, TreeLayoutNode } from "./tree-layout.js";
import { layoutTree } from "./tree-layout.js";

const small: Size = { width: 0.6, height: 0.6 };

function leaf(
	id: string,
	size: Size = small,
	edgeLabel?: Size,
): TreeLayoutNode {
	return { id, size, edgeLabel, children: [] };
}

function branch(
	id: string,
	children: TreeLayoutNode[],
	size: Size = small,
	edgeLabel?: Size,
): TreeLayoutNode {
	return { id, size, edgeLabel, children };
}

function box(center: Point, size: Size): Bounds {
	return {
		minX: center.x - size.width / 2,
		maxX: center.x + size.width / 2,
		minY: center.y - size.height / 2,
		maxY: center.y + size.height / 2,
	};
}

function overlap(a: Bounds, b: Bounds, tolerance = 1e-9): boolean {
	return (
		a.minX < b.maxX - tolerance &&
		b.minX < a.maxX - tolerance &&
		a.minY < b.maxY - tolerance &&
		b.minY < a.maxY - tolerance
	);
}

function walk(node: TreeLayoutNode, visit: (node: TreeLayoutNode) => void) {
	visit(node);
	for (const child of node.children) walk(child, visit);
}

/** Every box and label of a layout, for pairwise overlap checks. */
function boxesOf(root: TreeLayoutNode, layout: ReturnType<typeof layoutTree>) {
	const boxes: { name: string; bounds: Bounds }[] = [];
	walk(root, (node) => {
		boxes.push({
			name: `node ${node.id}`,
			bounds: box(layout.positions.get(node.id) as Point, node.size),
		});
		const label = layout.edgeLabels.get(node.id);
		if (node.edgeLabel && label) {
			boxes.push({
				name: `label ${node.id}`,
				bounds: box(label, node.edgeLabel),
			});
		}
	});
	return boxes;
}

function expectNoOverlap(
	root: TreeLayoutNode,
	layout: ReturnType<typeof layoutTree>,
) {
	const boxes = boxesOf(root, layout);
	for (let i = 0; i < boxes.length; i++) {
		for (let j = i + 1; j < boxes.length; j++) {
			const a = boxes[i] as (typeof boxes)[number];
			const b = boxes[j] as (typeof boxes)[number];
			expect(overlap(a.bounds, b.bounds), `${a.name} overlaps ${b.name}`).toBe(
				false,
			);
		}
	}
}

describe("layoutTree", () => {
	it("centres a parent over its children and keeps levels in rows", () => {
		const root = branch("r", [leaf("a"), leaf("b")]);
		const { positions } = layoutTree(root);
		const r = positions.get("r") as Point;
		const a = positions.get("a") as Point;
		const b = positions.get("b") as Point;
		expect(r.x).toBeCloseTo((a.x + b.x) / 2);
		expect(a.y).toBeCloseTo(b.y);
		expect(a.y).toBeLessThan(r.y);
		expect(b.x - a.x).toBeCloseTo(0.6 + 0.4);
	});

	it("is centred across", () => {
		const root = branch("r", [leaf("a"), leaf("b"), leaf("c")]);
		const { bounds } = layoutTree(root);
		expect(bounds.minX + bounds.maxX).toBeCloseTo(0);
	});

	it("gives wide nodes the room they measure", () => {
		const wide: Size = { width: 2.4, height: 0.6 };
		const root = branch("r", [leaf("a", wide), leaf("b", wide), leaf("c")]);
		const layout = layoutTree(root);
		expectNoOverlap(root, layout);
		const a = layout.positions.get("a") as Point;
		const b = layout.positions.get("b") as Point;
		expect(b.x - a.x).toBeGreaterThanOrEqual(2.4 + 0.4 - 1e-9);
	});

	it("separates subtrees of different widths (cousins) by their size", () => {
		const root = branch("r", [
			branch("a", [leaf("a1", { width: 2, height: 0.6 }), leaf("a2")]),
			branch("b", [leaf("b1", { width: 2, height: 0.6 }), leaf("b2")]),
		]);
		expectNoOverlap(root, layoutTree(root));
	});

	it("makes each level as deep as its tallest box", () => {
		const tall: Size = { width: 0.6, height: 2 };
		const root = branch("r", [leaf("a", tall), leaf("b")]);
		const { positions } = layoutTree(root, { levelGap: 0.5 });
		const r = positions.get("r") as Point;
		const a = positions.get("a") as Point;
		// Root bottom to the tallest child's top is the gap.
		expect(r.y - 0.3 - (a.y + 1)).toBeCloseTo(0.5);
		expect((positions.get("b") as Point).y).toBeCloseTo(a.y);
	});

	it("grows in every direction with the same shape", () => {
		const root = branch("r", [leaf("a"), branch("b", [leaf("c"), leaf("d")])]);
		const down = layoutTree(root, { direction: "down" });
		const up = layoutTree(root, { direction: "up" });
		const right = layoutTree(root, { direction: "right" });
		const left = layoutTree(root, { direction: "left" });
		for (const id of ["a", "b", "c", "d"]) {
			const d = down.positions.get(id) as Point;
			expect((up.positions.get(id) as Point).y).toBeCloseTo(-d.y);
			expect((right.positions.get(id) as Point).x).toBeCloseTo(-d.y);
			expect((left.positions.get(id) as Point).x).toBeCloseTo(d.y);
		}
		expect((right.positions.get("a") as Point).y).toBeGreaterThan(
			(right.positions.get("b") as Point).y,
		);
		expectNoOverlap(root, right);
		expectNoOverlap(root, left);
	});

	it("uses height as breadth in a sideways tree", () => {
		const tall: Size = { width: 0.6, height: 2 };
		const root = branch("r", [leaf("a", tall), leaf("b", tall)]);
		const { positions } = layoutTree(root, { direction: "right" });
		const a = positions.get("a") as Point;
		const b = positions.get("b") as Point;
		expect(Math.abs(a.y - b.y)).toBeCloseTo(2 + 0.4);
	});

	it("centres edge labels on their edge, clear of boxes and each other", () => {
		const label: Size = { width: 1.2, height: 0.5 };
		const root = branch("r", [
			leaf("a", small, label),
			leaf("b", small, label),
			leaf("c", small, label),
		]);
		const layout = layoutTree(root);
		expectNoOverlap(root, layout);
		expect(layout.edgeLabels.size).toBe(3);
		const top = layout.positions.get("r") as Point;
		for (const id of ["a", "b", "c"]) {
			const child = layout.positions.get(id) as Point;
			const at = layout.edgeLabels.get(id) as Point;
			expect(at.x).toBeCloseTo((top.x + child.x) / 2);
			expect(at.y).toBeLessThan(top.y - 0.3);
			expect(at.y).toBeGreaterThan(child.y + 0.3);
		}
	});

	it("widens the gap between levels for a tall edge label", () => {
		const root = branch("r", [leaf("a", small, { width: 0.4, height: 1.6 })]);
		const { positions } = layoutTree(root, { levelGap: 0.2 });
		const r = positions.get("r") as Point;
		const a = positions.get("a") as Point;
		expect(r.y - a.y).toBeGreaterThan(0.6 + 1.6);
	});

	it("handles a single node", () => {
		const { positions, bounds } = layoutTree(leaf("only"));
		expect((positions.get("only") as Point).x).toBeCloseTo(0);
		expect((positions.get("only") as Point).y).toBeCloseTo(0);
		expect(bounds.maxX - bounds.minX).toBeCloseTo(0.6);
	});

	it("never overlaps, for random trees of varied label sizes", () => {
		const rng = random(7);
		const sizeOf = (): Size => ({
			width: 0.3 + rng() * 2,
			height: 0.3 + rng() * 0.8,
		});
		for (const direction of ["down", "right"] as const) {
			for (let trial = 0; trial < 150; trial++) {
				let counter = 0;
				const build = (depth: number): TreeLayoutNode => {
					const count = depth >= 4 ? 0 : Math.floor(rng() * 4);
					const children = Array.from({ length: count }, () =>
						build(depth + 1),
					);
					return {
						id: `n${counter++}`,
						size: sizeOf(),
						edgeLabel: depth > 0 && rng() < 0.6 ? sizeOf() : undefined,
						children,
					};
				};
				const root = build(0);
				expectNoOverlap(root, layoutTree(root, { direction }));
			}
		}
	});
});
