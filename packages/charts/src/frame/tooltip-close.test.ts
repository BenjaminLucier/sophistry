/**
 * An item's tooltip closes: when the pointer leaves after the mark was drawn
 * again (new data, an animated prop), and when the mark is removed.
 */

import type { SceneNode, ScenePointerEvent } from "@sophistry/core";
import { describe, expect, it } from "vitest";
import { bars } from "../bars/bars.js";
import { bullet } from "../bars/bullet.js";
import { candlestick } from "../bars/candlestick.js";
import { funnel } from "../bars/funnel.js";
import { ruleY } from "../bars/rules.js";
import { chart } from "../chart.js";
import { cells } from "../grids/cells.js";
import { links } from "../points/links.js";
import { rug } from "../points/rug.js";
import { scatter } from "../points/scatter.js";
import { strip } from "../points/strip.js";
import { tickX } from "../points/ticks.js";
import { chord } from "../radial/chord.js";
import { radialBarChart } from "../radial/radial-bar-chart.js";
import { waffle } from "../radial/waffle.js";
import { mount } from "../test-harness.js";

interface ItemHandlers {
	onEnter?: (event: ScenePointerEvent) => void;
	onLeave?: (event: ScenePointerEvent) => void;
	itemLabel?: (item: number) => string | undefined;
}

/** The current handlers of the first batched node under `node` that has any. */
function handlersOf(node: SceneNode): ItemHandlers | undefined {
	const read = (key: string): unknown => {
		try {
			return node.get(key as never);
		} catch {
			return undefined;
		}
	};
	const shared = read("shared") as ItemHandlers | undefined;
	if (shared?.onEnter) return shared;
	if (read("onEnter"))
		return {
			onEnter: read("onEnter") as ItemHandlers["onEnter"],
			onLeave: read("onLeave") as ItemHandlers["onLeave"],
			itemLabel: read("itemLabel") as ItemHandlers["itemLabel"],
		};
	for (const child of (node as { children?: readonly SceneNode[] }).children ??
		[]) {
		const found = handlersOf(child);
		if (found) return found;
	}
	return undefined;
}

/** Puts the mouse on the first item with a tooltip. */
function hover(node: SceneNode): void {
	const handlers = handlersOf(node);
	const item = [0, 1, 2, 3, 4, 5].find((i) => handlers?.itemLabel?.(i));
	handlers?.onEnter?.(mouseOn(item));
}

const mouseOn = (item: number | undefined) =>
	({
		pointerId: 1,
		native: { pointerType: "mouse" },
		item,
	}) as unknown as ScenePointerEvent;

const row = (id: number, v: number) => ({
	id,
	k: `k${id}`,
	other: `o${id}`,
	v,
	high: v + 1,
	next: id + 1,
});
const before = [row(0, 3), row(1, 5), row(2, 2)];
const after = [row(0, 4), row(1, 5), row(2, 2)];
const size = { width: 6, height: 4 };

type Row = (typeof before)[number];
type Make = (data: Row[]) => SceneNode;

const layers: Record<string, Make> = {
	bars: (data) =>
		bars.create({ data, category: "k", value: "v", tooltip: true }),
	cells: (data) =>
		cells.create({ data, x: "k", y: "other", value: "v", tooltip: true }),
	ruleY: (data) => ruleY.create({ data, y: "v", tooltip: true }),
	candlestick: (data) =>
		candlestick.create({
			data,
			x: "id",
			open: "v",
			high: "high",
			low: "v",
			close: "high",
			tooltip: true,
		}),
	scatter: (data) => scatter.create({ data, x: "id", y: "v", tooltip: true }),
	strip: (data) =>
		strip.create({ data, value: "v", category: "k", tooltip: true }),
	tickX: (data) => tickX.create({ data, x: "v", y: "k", tooltip: true }),
	rug: (data) => rug.create({ data, value: "v", tooltip: true }),
	links: (data) =>
		links.create({
			data,
			x1: "id",
			y1: "v",
			x2: "next",
			y2: "high",
			tooltip: true,
		}),
};

const presets: Record<string, Make> = {
	funnel: (data) =>
		funnel.create({ ...size, data, value: "v", label: "k", tooltip: true }),
	bullet: (data) =>
		bullet.create({ ...size, data, value: "v", label: "k", tooltip: true }),
	waffle: (data) =>
		waffle.create({ data, value: "v", label: "k", tooltip: true }),
	radialBarChart: (data) =>
		radialBarChart.create({ data, value: "v", label: "k", tooltip: true }),
	chord: (data) =>
		chord.create({
			data,
			source: "k",
			target: "other",
			value: "v",
			tooltip: true,
		}),
};

const inChart = (layer: SceneNode) =>
	chart.create({ ...size, children: [layer] });

describe("an item's tooltip", () => {
	it.each([
		...Object.entries(layers).map(([name, make]) => ({ name, make, inChart })),
		...Object.entries(presets).map(([name, make]) => ({
			name,
			make,
			inChart: (node: SceneNode) => node,
		})),
	])("of $name closes when the pointer leaves after a redraw", (mark) => {
		const node = mark.make(before);
		const scene = mount(mark.inChart(node));
		const count = () => scene.texts().filter((spec) => spec.text).length;
		const closed = count();

		hover(node);
		scene.commit();
		expect(count()).toBeGreaterThan(closed);

		node.set("data" as never, after as never);
		scene.commit();
		handlersOf(node)?.onLeave?.(mouseOn(0));
		scene.advance(5);
		const fresh = mount(mark.inChart(mark.make(after)));
		expect(count()).toBe(fresh.texts().filter((spec) => spec.text).length);
	});

	it.each(Object.entries(layers))("of %s closes with its mark", (_, make) => {
		const node = make(before);
		const plot = inChart(node);
		const scene = mount(plot);
		hover(node);
		scene.commit();
		plot.set("children", []);
		scene.advance(5);
		const empty = mount(chart.create({ ...size, children: [] }));
		expect(scene.texts()).toHaveLength(empty.texts().length);
	});
});
