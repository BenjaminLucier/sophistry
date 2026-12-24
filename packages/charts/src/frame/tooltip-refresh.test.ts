/**
 * An open tooltip stays true to its item when the mark is drawn again under a
 * still pointer: the same item's text at its new place, or closed when the
 * item is gone.
 */

import type { SceneNode, ScenePointerEvent } from "@sophistry/core";
import { describe, expect, it, vi } from "vitest";
import { bars } from "../bars/bars.js";
import { bullet } from "../bars/bullet.js";
import { candlestick } from "../bars/candlestick.js";
import { funnel } from "../bars/funnel.js";
import { ruleY } from "../bars/rules.js";
import { chart } from "../chart.js";
import { cells } from "../grids/cells.js";
import { tripcolor } from "../grids/tripcolor.js";
import { circlePack } from "../hierarchy/circle-pack.js";
import { icicle } from "../hierarchy/icicle.js";
import { mosaic } from "../hierarchy/mosaic.js";
import { sankey } from "../hierarchy/sankey.js";
import { sunburst } from "../hierarchy/sunburst.js";
import { tree } from "../hierarchy/tree.js";
import { treemap } from "../hierarchy/treemap.js";
import {
	itemTooltipHandlers,
	listItemsOf,
	markItemsOf,
} from "../item-tooltip.js";
import { parallelCoordinates } from "../multiview/parallel-coordinates.js";
import { links } from "../points/links.js";
import { rects } from "../points/rects.js";
import { rug } from "../points/rug.js";
import { scatter } from "../points/scatter.js";
import { strip } from "../points/strip.js";
import { tickX } from "../points/ticks.js";
import { chord } from "../radial/chord.js";
import { gauge } from "../radial/gauge.js";
import { radialBarChart } from "../radial/radial-bar-chart.js";
import { waffle } from "../radial/waffle.js";
import { mount } from "../test-harness.js";
import { createTooltipState } from "../tooltip.js";

interface ItemHandlers {
	onEnter?: (event: ScenePointerEvent) => void;
	onTap?: (event: ScenePointerEvent) => void;
	itemLabel?: (item: number) => string | undefined;
}

/** The current handlers of every node under `node` that has any. */
function handlersOf(node: SceneNode): ItemHandlers[] {
	const read = (key: string): unknown => {
		try {
			return node.get(key as never);
		} catch {
			return undefined;
		}
	};
	const shared = read("shared") as ItemHandlers | undefined;
	const own = shared?.onTap
		? [shared]
		: read("onTap")
			? [
					{
						onEnter: read("onEnter") as ItemHandlers["onEnter"],
						onTap: read("onTap") as ItemHandlers["onTap"],
						itemLabel: read("itemLabel") as ItemHandlers["itemLabel"],
					},
				]
			: [];
	const children = (node as { children?: readonly SceneNode[] }).children ?? [];
	return [...own, ...children.flatMap(handlersOf)];
}

/** Taps the item whose tooltip starts with `text`; false when there is none. */
function tap(node: SceneNode, text: string): boolean {
	for (const handlers of handlersOf(node)) {
		for (let item = 0; item < 200; item++) {
			if (!handlers.itemLabel?.(item)?.startsWith(text)) continue;
			handlers.onTap?.({
				pointerId: 1,
				item,
				stopPropagation() {},
			} as unknown as ScenePointerEvent);
			return true;
		}
	}
	return false;
}

/** What is written, and where. */
const written = (scene: ReturnType<typeof mount>) =>
	scene
		.texts()
		.filter((spec) => spec.text)
		.map(({ text, at }) => ({
			text,
			x: Math.round(at.x * 1e6) / 1e6,
			y: Math.round(at.y * 1e6) / 1e6,
		}));

const row = (id: number, v: number) => ({
	id,
	k: `k${id}`,
	other: `o${id}`,
	v,
	high: v + 1,
	next: id + 1,
	x: [0, 4, 2, 5][id] as number,
	y: [0, 0, 3, 4][id] as number,
});
type Row = ReturnType<typeof row>;
const before = [row(0, 3), row(1, 5), row(2, 2), row(3, 4)];
const changed = [row(0, 4), row(1, 7), row(2, 2), row(3, 4)];
const reordered = [row(3, 4), row(1, 7), row(2, 2), row(0, 6)];
const shorter = [row(2, 2), row(0, 3), row(3, 4)];
const size = { width: 6, height: 4 };
const tooltip = (d: Row) => `${d.k}=${d.v}`;

type Make = (data: Row[]) => SceneNode;
type Place = (node: SceneNode) => SceneNode;
const inChart: Place = (layer) => chart.create({ ...size, children: [layer] });
const alone: Place = (node) => node;

/** Marks that tell their items apart by something in the data. */
const keyed: Record<string, [Make, Place]> = {
	bars: [
		(data) =>
			bars.create({ data, category: "k", value: "v", key: "k", tooltip }),
		inChart,
	],
	cells: [
		(data) => cells.create({ data, x: "k", y: "other", value: "v", tooltip }),
		inChart,
	],
	chord: [
		(data) =>
			chord.create({
				data,
				source: "k",
				target: "other",
				value: "v",
				tooltip,
			}),
		alone,
	],
	sankey: [
		(data) =>
			sankey.create({
				...size,
				data,
				source: "k",
				target: "other",
				value: "v",
				tooltip,
			}),
		alone,
	],
	mosaic: [
		(data) =>
			mosaic.create({
				...size,
				data,
				x: "k",
				y: "other",
				value: "v",
				tooltip,
			}),
		alone,
	],
};

/** Marks whose items are the places in the data. */
const indexed: Record<string, [Make, Place]> = {
	ruleY: [(data) => ruleY.create({ data, y: "v", tooltip }), inChart],
	candlestick: [
		(data) =>
			candlestick.create({
				data,
				x: "id",
				open: "v",
				high: "high",
				low: "v",
				close: "high",
				tooltip,
			}),
		inChart,
	],
	scatter: [
		(data) => scatter.create({ data, x: "id", y: "v", tooltip }),
		inChart,
	],
	strip: [
		(data) => strip.create({ data, value: "v", category: "k", tooltip }),
		inChart,
	],
	tickX: [(data) => tickX.create({ data, x: "v", y: "k", tooltip }), inChart],
	rug: [(data) => rug.create({ data, value: "v", tooltip }), inChart],
	rects: [
		(data) =>
			rects.create({
				data,
				x1: "id",
				x2: "next",
				y1: "v",
				y2: "high",
				tooltip,
			}),
		inChart,
	],
	links: [
		(data) =>
			links.create({
				data,
				x1: "id",
				y1: "v",
				x2: "next",
				y2: "high",
				tooltip,
			}),
		inChart,
	],
	funnel: [
		(data) => funnel.create({ ...size, data, value: "v", label: "k", tooltip }),
		alone,
	],
	waffle: [
		(data) => waffle.create({ data, value: "v", label: "k", tooltip }),
		alone,
	],
	bullet: [
		(data) => bullet.create({ ...size, data, value: "v", label: "k", tooltip }),
		alone,
	],
	radialBarChart: [
		(data) => radialBarChart.create({ data, value: "v", label: "k", tooltip }),
		alone,
	],
	parallelCoordinates: [
		(data) =>
			parallelCoordinates.create({
				...size,
				data,
				axes: [{ value: "id" }, { value: "v" }, { value: "high" }],
				tooltip,
			}),
		alone,
	],
};

/** Opens `text`'s tooltip, sets `next`, and returns what is then written. */
function redraw([make, place]: [Make, Place], text: string, next: Row[]) {
	const node = make(before);
	const scene = mount(place(node));
	expect(tap(node, text)).toBe(true);
	scene.commit();
	expect(written(scene).map((t) => t.text)).toContain(text);
	node.set("data" as never, next as never);
	scene.advance(5);
	return written(scene);
}

/** What a new chart of `data` writes, with `text`'s tooltip open if given. */
function fresh([make, place]: [Make, Place], data: Row[], text?: string) {
	const node = make(data);
	const scene = mount(place(node));
	if (text !== undefined) expect(tap(node, text)).toBe(true);
	scene.advance(5);
	return written(scene);
}

describe("a tooltip open while the data change", () => {
	it.each(Object.entries({ ...keyed, ...indexed }))(
		"of %s shows the item's new value at its new place",
		(_, mark) => {
			expect(redraw(mark, "k1=5", changed)).toEqual(
				fresh(mark, changed, "k1=7"),
			);
		},
	);

	it.each(Object.entries(keyed))(
		"of %s stays with an item that moves to another index",
		(_, mark) => {
			expect(redraw(mark, "k0=3", reordered)).toEqual(
				fresh(mark, reordered, "k0=6"),
			);
		},
	);

	it.each(Object.entries(keyed))(
		"of %s closes when its item is gone",
		(_, mark) => {
			expect(redraw(mark, "k1=5", shorter)).toEqual(fresh(mark, shorter));
		},
	);

	it.each(Object.entries(indexed))(
		"of %s closes when the data no longer reach its item",
		(_, mark) => {
			const less = before.slice(0, 3);
			expect(redraw(mark, "k3=4", less)).toEqual(fresh(mark, less));
		},
	);

	it.each(Object.entries({ ...keyed, ...indexed }))(
		"of %s closes when the mark's tooltip is turned off",
		(_, [make, place]) => {
			const node = make(before);
			const scene = mount(place(node));
			const closed = written(scene);
			tap(node, "k1=5");
			scene.commit();
			node.set("tooltip" as never, false as never);
			scene.advance(5);
			expect(written(scene)).toEqual(closed);
		},
	);

	it("names a chord's group and a sankey's node by id", () => {
		const flows = (data: Row[]) => ({
			data,
			source: "k",
			target: "other",
			value: "v",
			tooltip: true,
		});
		const marks: [Make, Place][] = [
			[(data) => chord.create(flows(data) as never), alone],
			[(data) => sankey.create({ ...size, ...flows(data) } as never), alone],
		];
		for (const mark of marks) {
			expect(redraw(mark, "k0: 3", reordered)).toEqual(
				fresh(mark, reordered, "k0: 6"),
			);
			expect(redraw(mark, "k1: 5", shorter)).toEqual(fresh(mark, shorter));
		}
	});

	it("stays with a chord whose larger end changes sides", () => {
		const pair = (there: number, back: number) => [
			{ from: "a", to: "b", v: there },
			{ from: "b", to: "a", v: back },
		];
		const make = (data: unknown) =>
			chord.create({
				data,
				source: "from",
				target: "to",
				value: "v",
				tooltip: true,
			} as never);
		const node = make(pair(5, 2));
		const scene = mount(node);
		expect(tap(node, "a → b: 5")).toBe(true);
		scene.commit();
		node.set("data" as never, pair(5, 9) as never);
		scene.commit();
		expect(written(scene).map((t) => t.text)).toContain("b → a: 9 · a → b: 5");
	});

	it("of tripcolor shows the triangle's new value", () => {
		const make = (data: Row[]) =>
			tripcolor.create({ data, x: "x", y: "y", value: "v", tooltip });
		const mark: [Make, Place] = [make, inChart];
		const node = make(before);
		mount(inChart(node));
		const first = handlersOf(node)[0]?.itemLabel?.(0) as string;
		const id = Number(first.slice(1, 2));
		const next = before.map((d) => (d.id === id ? { ...d, v: 9 } : d));
		expect(redraw(mark, first, next)).toEqual(fresh(mark, next, `k${id}=9`));
	});

	it("of a gauge shows the new value at the new end of the arc", () => {
		const open = (value: number) => {
			const node = gauge.create({ value, max: 10, tooltip: true } as never);
			const scene = mount(node);
			handlersOf(node)[0]?.onTap?.({
				pointerId: 1,
				stopPropagation() {},
			} as unknown as ScenePointerEvent);
			scene.commit();
			return { node, scene };
		};
		const { node, scene } = open(3);
		node.set("value" as never, 8 as never);
		scene.advance(5);
		expect(written(scene)).toEqual(written(open(8).scene));
	});
});

interface Node {
	name: string;
	size?: number;
	children?: Node[];
}
const nodes = (b: number, extra: Node[] = []): Node => ({
	name: "root",
	children: [
		...extra,
		{ name: "a", children: [{ name: "a1", size: 4 }] },
		{ name: "b", size: b },
		{ name: "c", size: 6 },
	],
});

describe("a hierarchy chart's open tooltip", () => {
	const common = {
		value: "size",
		label: "name",
		sort: false,
		tooltip: true,
	};
	const charts = { treemap, icicle, sunburst, circlePack, tree };
	const open = (definition: (typeof charts)["treemap"], data: Node) => {
		const extent =
			definition === (sunburst as unknown) ||
			definition === (circlePack as unknown)
				? { radius: 3 }
				: size;
		const node = definition.create({ ...common, ...extent, data } as never);
		return { node, scene: mount(node) };
	};

	it.each(Object.entries(charts))(
		"of %s stays with its node, by its path of names",
		(_, definition) => {
			const { node, scene } = open(definition as never, nodes(3));
			expect(tap(node, "b: 3")).toBe(true);
			scene.commit();
			const next = nodes(5, [{ name: "z", size: 2 }]);
			node.set("data" as never, next as never);
			scene.advance(5);
			const other = open(definition as never, next);
			expect(tap(other.node, "b: 5")).toBe(true);
			other.scene.advance(5);
			expect(written(scene)).toEqual(written(other.scene));
		},
	);

	it.each(Object.entries(charts))(
		"of %s closes when its node is gone",
		(_, definition) => {
			const { node, scene } = open(definition as never, nodes(3));
			tap(node, "b: 3");
			scene.commit();
			const next = nodes(3);
			next.children?.splice(1, 1);
			node.set("data" as never, next as never);
			scene.advance(5);
			expect(written(scene)).toEqual(
				written(open(definition as never, next).scene),
			);
		},
	);
});

describe("refresh", () => {
	const setup = () => {
		const state = createTooltipState();
		let list = [
			{ id: "a", v: 1 },
			{ id: "b", v: 2 },
		];
		const handlers = itemTooltipHandlers(
			state,
			listItemsOf(
				() => list,
				(a, b) => a.id === b.id,
			),
			(own) => `${own.id}: ${own.v}`,
			(own) => ({ x: own.v, y: 0 }),
			() => "Items",
		);
		const hover = (item: number) =>
			handlers.onEnter?.({
				pointerId: 1,
				native: { pointerType: "mouse" },
				item,
			} as unknown as ScenePointerEvent);
		return {
			state,
			hover,
			handlers,
			set(next: typeof list) {
				list = next;
				handlers.refresh();
			},
		};
	};

	it("keeps the tooltip by the pointer while its item is under it", () => {
		const { state, hover, set } = setup();
		hover(0);
		set([{ id: "a", v: 5 }]);
		expect(state.active.peek()).toMatchObject({
			text: "a: 5",
			at: { x: 5, y: 0 },
			follow: true,
		});
	});

	it("places it at an item without a key once the item has another index", () => {
		const { state, hover, set } = setup();
		hover(0);
		set([
			{ id: "b", v: 2 },
			{ id: "a", v: 1 },
		]);
		expect(state.active.peek()).toMatchObject({ text: "a: 1", follow: false });
	});

	it("keeps it by the pointer for an item with a key at another index", () => {
		const state = createTooltipState();
		let list = [{ key: "a" }, { key: "b" }];
		const handlers = itemTooltipHandlers(
			state,
			markItemsOf({
				itemAt: (index) => list[index ?? -1],
				item: (key) => list.find((own) => own.key === key),
			}),
			(own) => own.key,
			() => ({ x: list.length, y: 0 }),
			() => "Items",
		);
		handlers.onEnter?.({
			pointerId: 1,
			native: { pointerType: "mouse" },
			item: 0,
		} as unknown as ScenePointerEvent);
		list = [{ key: "c" }, { key: "b" }, { key: "a" }];
		handlers.refresh();
		expect(state.active.peek()).toMatchObject({
			text: "a",
			at: { x: 3, y: 0 },
			follow: true,
		});
	});

	it("says nothing when text and place are the same, or none is open", () => {
		const { state, hover, set } = setup();
		const show = vi.spyOn(state, "show");
		set([{ id: "a", v: 1 }]);
		expect(show).not.toHaveBeenCalled();
		hover(0);
		set([{ id: "a", v: 1 }]);
		expect(show).toHaveBeenCalledTimes(1);
	});
});
