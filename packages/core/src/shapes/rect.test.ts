/**
 * `rect` and `square`: positioned by their centre, matching `bake()` for the
 * same outline placed by `x`/`y`.
 */

import { describe, expect, it } from "vitest";
import { polylineToCurvePath, rectPolyline } from "../geometry/index.js";
import { themeContext } from "../scene/context.js";
import { SceneGraph } from "../scene/graph.js";
import { bake, plainShapeSpec } from "../spec/bake.js";
import type { ShapeSpec } from "../spec/types.js";
import { resolveTheme } from "../themes/index.js";
import { openRing, rect, square } from "./rect.js";

const theme = resolveTheme({ mode: "dark" });

function manualGraph() {
	const graph = new SceneGraph({ schedule: () => {} });
	graph.root.provide(themeContext, theme);
	return { graph, commit: () => graph.commit() };
}

function resolved(spec: ShapeSpec) {
	const { local: _local, id: _id, ...rest } = plainShapeSpec(spec);
	return rest;
}

describe("rect", () => {
	it("matches bake() for a box about the origin placed by x/y", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			rect.create({
				width: 4,
				height: 2,
				center: { x: 1, y: 2 },
				fill: "#00f",
			}),
		);
		commit();
		const geometry = {
			closed: true,
			curvePaths: [
				polylineToCurvePath(openRing(rectPolyline(-2, -1, 4, 2, 0)), true),
			],
		};
		const expected = bake(
			geometry,
			{ matrix: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, opacity: 1 },
			{ fill: "#00f" },
			theme,
			{ id: node.id, x: 1, y: 2 },
		);
		expect({ ...resolved(node.spec as ShapeSpec), id: node.id }).toEqual(
			expected,
		);
		expect(node.bounds()).toEqual({ minX: -1, minY: 1, maxX: 3, maxY: 3 });
	});

	it("rounds its corners with cornerRadius", () => {
		const { graph, commit } = manualGraph();
		const sharp = graph.root.add(rect.create({ width: 2, height: 2 }));
		const round = graph.root.add(
			rect.create({ width: 2, height: 2, cornerRadius: 0.5 }),
		);
		commit();
		const segments = (node: typeof sharp) =>
			(node.spec as ShapeSpec).local?.curvePaths?.[0]?.segments.length ?? 0;
		expect(segments(sharp)).toBe(3);
		expect(segments(round)).toBeGreaterThan(4);
	});

	it("openRing drops a repeated closing point only", () => {
		const ring = [
			{ x: 0, y: 0 },
			{ x: 1, y: 0 },
			{ x: 0, y: 0 },
		];
		expect(openRing(ring)).toHaveLength(2);
		expect(openRing(ring.slice(0, 2))).toHaveLength(2);
		expect(openRing([])).toEqual([]);
	});
});

describe("square", () => {
	it("draws the rect of equal sides", () => {
		const { graph, commit } = manualGraph();
		const a = graph.root.add(
			square.create({ size: 2, center: { x: 1, y: 0 }, cornerRadius: 0.2 }),
		);
		const b = graph.root.add(
			rect.create({
				width: 2,
				height: 2,
				center: { x: 1, y: 0 },
				cornerRadius: 0.2,
			}),
		);
		commit();
		expect(resolved(a.spec as ShapeSpec)).toEqual(
			resolved(b.spec as ShapeSpec),
		);
		expect(square.name).toBe("Square");
	});
});

describe("cornerRadii", () => {
	it("rounds only the corners given and overrides cornerRadius", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			rect.create({
				width: 4,
				height: 2,
				cornerRadius: 0.5,
				cornerRadii: [0.5, 0, 0, 0],
			}),
		);
		commit();
		const segments = (node.spec as ShapeSpec).local?.curvePaths?.[0]?.segments;
		// The bottom and right edges, the shortened top edge and the curved
		// corner; closePath draws the left edge.
		expect(segments).toHaveLength(4);
		expect(segments?.[3]?.to).toEqual({ x: -2, y: 0.5 });
	});
});

describe("rect from two corners", () => {
	it("spans the corners, in either order", () => {
		const { graph, commit } = manualGraph();
		const ordered = graph.root.add(
			rect.create({ from: { x: 1, y: 2 }, to: { x: 4, y: 6 } }),
		);
		const reversed = graph.root.add(
			rect.create({ from: { x: 4, y: 6 }, to: { x: 1, y: 2 } }),
		);
		commit();
		const box = { minX: 1, minY: 2, maxX: 4, maxY: 6 };
		expect(ordered.bounds()).toEqual(box);
		expect(reversed.bounds()).toEqual(box);
	});

	it("ignores center, width and height once both corners are given", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			rect.create({
				from: { x: 0, y: 0 },
				to: { x: 2, y: 2 },
				center: { x: 9, y: 9 },
				width: 50,
				height: 50,
			}),
		);
		commit();
		expect(node.bounds()).toEqual({ minX: 0, minY: 0, maxX: 2, maxY: 2 });
	});

	it("follows a corner that moves, and falls back to center and size without one", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			rect.create({ from: { x: 0, y: 0 }, to: { x: 2, y: 2 } }),
		);
		commit();
		node.update({ to: { x: 4, y: 1 } });
		commit();
		expect(node.bounds()).toEqual({ minX: 0, minY: 0, maxX: 4, maxY: 1 });
		const sized = graph.root.add(
			rect.create({ center: { x: 1, y: 1 }, width: 2, height: 4 }),
		);
		commit();
		expect(sized.bounds()).toEqual({ minX: 0, minY: -1, maxX: 2, maxY: 3 });
	});
});
