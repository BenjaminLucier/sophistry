/**
 * Picking an `instances` layer against picking the same items as separate
 * nodes, over random layers and points: the item under a point is the topmost
 * node under it.
 */

import { describe, expect, it } from "vitest";
import { type Random, random } from "../geometry/random.js";
import { hitSpec, hitTest, itemAt } from "../interact/hit.js";
import type { HitCandidate } from "../interact/types.js";
import { circle } from "../shapes/circle.js";
import { polygon } from "../shapes/polygon.js";
import { rect } from "../shapes/rect.js";
import type { DrawSpec, MarksSpec } from "../spec/types.js";
import { resolveTheme } from "../themes/index.js";
import { themeContext } from "./context.js";
import { SceneGraph } from "./graph.js";
import { group } from "./group.js";
import { instances } from "./instances.js";
import type { BaseNode } from "./node.js";
import type { Definition, SceneNode } from "./types.js";

type Item = Record<string, unknown>;

const TRIANGLE = [
	{ x: -0.5, y: -0.4 },
	{ x: 0.8, y: -0.2 },
	{ x: 0, y: 0.9 },
];

const painted = (id: number): HitCandidate => ({
	id,
	pointerEvents: "painted",
	hitArea: null,
});

const SHAPES = [
	{ name: "circle", definition: circle, shared: {} },
	{ name: "rect", definition: rect, shared: {} },
	{ name: "polygon", definition: polygon, shared: { points: TRIANGLE } },
] as const;

/** Random items of one shape; only some channels vary, so every spec kind comes up. */
function randomItems(r: Random, shape: string): Item[] {
	const varies = {
		stroke: r() < 0.5,
		width: r() < 0.5,
		opacity: r() < 0.3,
		rotation: shape !== "circle" && r() < 0.4,
		progress: r() < 0.3,
	};
	const sharedStroke = r() < 0.4 ? "none" : "#0f0";
	return Array.from({ length: r.int(1, 6) }, () => {
		const stroke = varies.stroke ? (r() < 0.5 ? "none" : "#00f") : sharedStroke;
		// A hollow circle or rect in a batch is picked as a solid target, so a
		// stroked one is always filled here; polygons are picked exactly.
		const hollow = r() < 0.4 && (shape === "polygon" || stroke === "none");
		const item: Item = {
			x: r.uniform(-3, 3),
			y: r.uniform(-3, 3),
			fill: hollow ? "none" : "#f00",
			stroke,
			strokeWidth: varies.width ? r.uniform(0, 0.6) : 0.2,
		};
		if (varies.opacity) item.opacity = r() < 0.3 ? 0 : r();
		if (varies.rotation) item.rotation = r.uniform(0, 6);
		if (varies.progress) item.progress = r() < 0.3 ? 0 : r();
		if (shape === "circle") item.radius = r.uniform(0.2, 1.2);
		if (shape === "rect") {
			item.width = r.uniform(0.2, 2);
			item.height = r.uniform(0.2, 2);
		}
		return item;
	});
}

describe("picking an instances layer", () => {
	it.each(SHAPES)("agrees with separate $name nodes", (shape) => {
		const definition = shape.definition as unknown as Definition<
			Item,
			BaseNode<Item>
		>;
		const misses: string[] = [];
		for (let seed = 1; seed <= 100; seed++) {
			const r = random(seed);
			const items = randomItems(r, shape.name);
			// Half unrotated, where a rect layer keeps its rect items.
			const rotation = seed % 2 ? 0 : r.uniform(0, 1);
			const space = { x: 1, y: -1, rotation, scale: 1.5 };
			const graph = new SceneGraph({ schedule: () => {} });
			graph.root.provide(themeContext, resolveTheme({ mode: "dark" }));
			const nodes = items.map((item) =>
				definition.create({ ...shape.shared, ...item }),
			);
			const layer = instances(
				definition as never,
				{
					data: items,
					key: (_: Item, index: number) => index,
					shared: shape.shared,
					channels: Object.fromEntries(
						Object.keys(items[0] as Item).map((key) => [
							key,
							(item: Item) => item[key],
						]),
					),
				} as never,
			) as unknown as BaseNode;
			graph.root.add(
				group.create({ ...space, children: nodes as readonly SceneNode[] }),
			);
			graph.root.add(group.create({ ...space, children: [layer] }));
			graph.commit();

			const spec = layer.spec as MarksSpec | null;
			const specs = nodes.flatMap((node) =>
				node.spec ? [node.spec as DrawSpec] : [],
			);
			const candidates = new Map(nodes.map((n) => [n.id, painted(n.id)]));
			for (let k = 0; k < 100; k++) {
				const at = { x: r.uniform(-6, 8), y: r.uniform(-8, 6) };
				const nodeAt = (dx: number, dy: number) => {
					const near = { x: at.x + dx, y: at.y + dy };
					const id = hitTest(specs, candidates, near);
					return nodes.findIndex((node) => node.id === id);
				};
				const item =
					spec && hitSpec(spec, painted(layer.id), at) ? itemAt(spec, at) : -1;
				if (item === nodeAt(0, 0)) continue;
				// A node's round outline is a polygon just inside the true curve, so a
				// point on the edge may differ; one step to a side it may not.
				const e = 0.01;
				const near = [nodeAt(e, 0), nodeAt(-e, 0), nodeAt(0, e), nodeAt(0, -e)];
				if (!near.includes(item ?? -1))
					misses.push(`seed ${seed}: ${item}, not ${nodeAt(0, 0)}`);
			}
		}
		expect(misses).toEqual([]);
	});
});
