/**
 * `each`: nodes made and disposed by key, kept while their key stays, in the items' order, and
 * placing their positions in data units inside an `axes`.
 */

import { describe, expect, it, vi } from "vitest";
import { axes } from "../coords/axes.js";
import { mount } from "../coords/test-scene.js";
import { boundsOf } from "../geometry/index.js";
import { track } from "../reactive/index.js";
import { dot } from "../shapes/dot.js";
import { each } from "./each.js";
import type { SceneNode } from "./types.js";

interface Item {
	id: number;
	x: number;
}

const items = (...ids: number[]): Item[] => ids.map((id) => ({ id, x: id }));

const childrenOf = (node: SceneNode) =>
	(node as unknown as { children: SceneNode[] }).children;

const render = (item: Item) => dot.create({ center: { x: item.x, y: 0 } });
const centerOf = (node: SceneNode) =>
	(node as ReturnType<typeof dot.create>).get("center") as {
		x: number;
		y: number;
	};

describe("each", () => {
	it("makes one node per item, in the items' order", () => {
		const list = each.create({ of: items(3, 1, 2), render });
		const scene = mount(list);
		const centers = childrenOf(list).map((node) => centerOf(node).x);
		expect(centers).toEqual([3, 1, 2]);
		expect(scene.shapes()).toHaveLength(3);
	});

	it("keeps the node of a key that stays and calls render only for new keys", () => {
		const of = track(items(1, 2));
		const made = vi.fn(render);
		const list = each.create({
			of,
			key: (item: Item) => item.id,
			render: made,
		});
		const scene = mount(list);
		const [first, second] = childrenOf(list);
		expect(made).toHaveBeenCalledTimes(2);

		of.set(items(1, 2, 3));
		scene.commit();
		expect(made).toHaveBeenCalledTimes(3);
		expect(childrenOf(list).slice(0, 2)).toEqual([first, second]);
		expect(childrenOf(list)).toHaveLength(3);
	});

	it("disposes the node of a key that goes away", () => {
		const of = track(items(1, 2, 3));
		const list = each.create({ of, key: (item: Item) => item.id, render });
		const scene = mount(list);
		const [first, second, third] = childrenOf(list) as [
			SceneNode,
			SceneNode,
			SceneNode,
		];

		of.set(items(1, 3));
		scene.commit();
		expect(second.disposed).toBe(true);
		expect(first.disposed).toBe(false);
		expect(childrenOf(list)).toEqual([first, third]);
		expect(scene.shapes()).toHaveLength(2);

		of.set([]);
		scene.commit();
		expect(childrenOf(list)).toHaveLength(0);
		expect(third.disposed).toBe(true);
	});

	it("keeps nodes when the list is reordered, and re-creates a returning key", () => {
		const of = track(items(1, 2, 3));
		const made = vi.fn(render);
		const list = each.create({
			of,
			key: (item: Item) => item.id,
			render: made,
		});
		const scene = mount(list);
		const [a, b, c] = childrenOf(list) as [SceneNode, SceneNode, SceneNode];

		of.set(items(3, 1, 2));
		scene.commit();
		expect(childrenOf(list)).toEqual([c, a, b]);
		expect(made).toHaveBeenCalledTimes(3);

		of.set(items(3));
		scene.commit();
		of.set(items(3, 1));
		scene.commit();
		expect(made).toHaveBeenCalledTimes(4);
		expect(childrenOf(list)[1]).not.toBe(a);
	});

	it("keys by the item itself without a key", () => {
		const one = { id: 1, x: 1 };
		const two = { id: 2, x: 2 };
		const of = track<Item[]>([one]);
		const list = each.create({ of, render });
		const scene = mount(list);
		const [first] = childrenOf(list);
		of.set([one, two]);
		scene.commit();
		expect(childrenOf(list)[0]).toBe(first);
		expect(childrenOf(list)).toHaveLength(2);
	});

	it("tells a kept node its latest item and index", () => {
		const of = track(items(1, 2));
		const seen: [number, number][] = [];
		const list = each.create({
			of,
			key: (item: Item) => item.id,
			render,
			update: (node, item: Item, index) => {
				seen.push([item.id, index]);
				(node as ReturnType<typeof dot.create>).set("center", {
					x: item.x,
					y: index,
				});
			},
		});
		const scene = mount(list);
		of.set([
			{ id: 2, x: 20 },
			{ id: 1, x: 10 },
		]);
		scene.commit();
		expect(seen).toEqual([
			[2, 0],
			[1, 1],
		]);
		const [first] = childrenOf(list);
		expect(centerOf(first as SceneNode)).toEqual({ x: 20, y: 0 });
	});

	it("rejects duplicate keys", () => {
		const list = each.create({
			of: items(1, 1),
			key: (item: Item) => item.id,
			render,
		});
		expect(() => mount(list)).toThrow(/duplicate key/);
	});

	it("handles a list that grows by thousands", () => {
		const of = track<Item[]>([]);
		const list = each.create({ of, key: (item: Item) => item.id, render });
		const scene = mount(list);
		of.set(items(...Array.from({ length: 2000 }, (_, i) => i)));
		scene.commit();
		expect(childrenOf(list)).toHaveLength(2000);
	});

	it("places its nodes in data units inside axes", () => {
		const of = track<Item[]>([{ id: 1, x: 10 }]);
		const scene = mount(
			axes.create({
				xRange: [0, 10],
				yRange: [0, 100],
				width: 10,
				height: 5,
				axis: { numbers: false },
				children: [
					each.create({
						of,
						key: (item: Item) => item.id,
						render: (item: Item) =>
							dot.create({
								center: { x: item.x, y: 100 },
								radius: 0.2,
								zIndex: 11,
							}),
					}),
				],
			}),
		);
		const marked = () => scene.shapes().filter((s) => s.zIndex === 11);
		const center = (shape: ReturnType<typeof marked>[number]) => {
			const box = boundsOf(shape.polylines);
			return { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
		};
		expect(center(marked()[0] as never).x).toBeCloseTo(5, 9);
		expect(center(marked()[0] as never).y).toBeCloseTo(2.5, 9);

		of.set([
			{ id: 1, x: 10 },
			{ id: 2, x: 0 },
		]);
		scene.commit();
		expect(marked()).toHaveLength(2);
		expect(center(marked()[1] as never).x).toBeCloseTo(-5, 9);
	});
});
