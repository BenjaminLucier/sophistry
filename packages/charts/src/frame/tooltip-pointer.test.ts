// @vitest-environment happy-dom
/**
 * Tooltips on a mounted chart, through the pointer driver: next to a still
 * mouse, its enter and leave and the mark's own refresh agree on the item the
 * tooltip is for; under a finger, only taps open and close it.
 *
 * `test-dom.ts` stubs the canvas and runs frames by hand: every box is
 * 1000 × 500 CSS px, so a 10-unit scene is 100 px per unit, origin (500, 250).
 */

import type { Scene, SceneNode } from "@sophistry/core";
import { circle, createScene, defineComposite, group } from "@sophistry/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bars } from "../bars/bars.js";
import { chart } from "../chart.js";
import { sunburst } from "../hierarchy/sunburst.js";
import type { DomHarness } from "../multiview/test-dom.js";
import { installDom, mountPoint } from "../multiview/test-dom.js";
import { scatter } from "../points/scatter.js";
import { gauge } from "../radial/gauge.js";
import type { TooltipState } from "../tooltip.js";
import { createTooltipState, tooltipContext } from "../tooltip.js";
import { tooltipOverlay } from "./tooltip-overlay.js";

let dom: DomHarness;
let scene: Scene;

beforeEach(() => {
	dom = installDom({ width: 1000, height: 500 });
});

afterEach(() => {
	scene.dispose();
	dom.restore();
});

interface Row {
	id: string;
	slot: "left" | "right";
	v: number;
}
const a: Row = { id: "a", slot: "left", v: 8 };
const b: Row = { id: "b", slot: "right", v: 6 };

/** The tooltips the last of the queued frames draws: each text, and the canvas transform and position it is drawn at. */
function lastDrawn() {
	let calls = dom.takeCalls();
	for (let now = 1000; dom.queue.length > 0 && now < 2000; now += 16) {
		dom.runFrame(now);
		const frame = dom.takeCalls();
		if (frame.length > 0) calls = frame;
	}
	const found: { text: string; at: unknown[] }[] = [];
	let transform: unknown[] = [];
	for (const { op, args } of calls) {
		if (op === "setTransform") transform = args;
		if (op === "fillText" && /^[a-z]: \d/.test(String(args[0])))
			found.push({
				text: String(args[0]),
				at: [...transform, ...args.slice(1)],
			});
	}
	return found;
}

/** Mounts bars of `data` in two fixed slots, with the mouse at rest on the left one. */
function hoverLeft(data: Row[]) {
	const layer = bars.create({
		data,
		key: "id",
		category: "slot",
		value: "v",
		tooltip: (d: Row) => `${d.id}: ${d.v}`,
	});
	scene = createScene({ host: mountPoint(), units: 10 });
	scene.add(
		chart.create({
			width: 6,
			height: 4,
			xAxis: { categories: ["left", "right"] },
			yRange: [0, 10],
			children: [layer],
		}),
	);
	dom.drain();
	scene.canvas?.dispatchEvent(
		new PointerEvent("pointermove", {
			pointerId: 1,
			pointerType: "mouse",
			clientX: 350,
			clientY: 300,
			bubbles: true,
		}),
	);
	return {
		opened: lastDrawn(),
		change: (next: Row[]) => {
			layer.set("data", next);
			return lastDrawn();
		},
	};
}

describe("a tooltip next to a still mouse", () => {
	it("stays next to the mouse when its item changes value and index", () => {
		const { opened, change } = hoverLeft([a, b]);
		expect(opened).toMatchObject([{ text: "a: 8" }]);
		expect(change([b, { ...a, v: 9 }])).toEqual([
			{ text: "a: 9", at: opened[0]?.at },
		]);
	});

	it.each<[string, Row[]]>([
		[
			"at the index it had",
			[
				{ ...b, slot: "left" },
				{ ...a, slot: "right" },
			],
		],
		[
			"at its own index",
			[
				{ ...a, slot: "right" },
				{ ...b, slot: "left" },
			],
		],
		["in place of a removed one", [{ ...b, slot: "left" }]],
	])("changes to another item that comes under the mouse %s", (_name, next) => {
		const { opened, change } = hoverLeft([a, b]);
		expect(opened).toMatchObject([{ text: "a: 8" }]);
		expect(change(next)).toEqual([{ text: "b: 6", at: opened[0]?.at }]);
	});

	it("closes when its item moves away and leaves nothing under the mouse", () => {
		const { opened, change } = hoverLeft([a]);
		expect(opened).toHaveLength(1);
		expect(change([{ ...a, slot: "right" }])).toEqual([]);
	});
});

/** A pointer event on the canvas at a scene point. */
function fire(type: string, pointerType: string, x: number, y: number) {
	scene.canvas?.dispatchEvent(
		new PointerEvent(type, {
			pointerId: pointerType === "touch" ? 2 : 1,
			pointerType,
			clientX: 500 + 100 * x,
			clientY: 250 - 100 * y,
			bubbles: true,
		}),
	);
}

type At = readonly [x: number, y: number];

/** What a browser sends for a finger's tap: it has no place once it lifts. */
function tap([x, y]: At, held = () => {}) {
	fire("pointerdown", "touch", x, y);
	held();
	fire("pointerup", "touch", x, y);
	fire("pointerleave", "touch", x, y);
}

/** Mounts `nodes` with a tooltip state the test can read. */
function touchable(...nodes: SceneNode[]) {
	const tooltip: TooltipState = createTooltipState();
	scene = createScene({ host: mountPoint(), units: 10 });
	const host = group.create({});
	host.provide(tooltipContext, tooltip);
	for (const node of nodes) host.add(node);
	host.add(
		tooltipOverlay.create({
			state: tooltip,
			active: tooltip.active,
			pointer: scene.pointer,
		} as never),
	);
	scene.add(host);
	dom.drain();
	return () => {
		dom.drain();
		return tooltip.active.peek()?.text ?? null;
	};
}

const people = {
	name: "all",
	children: [
		{ name: "p", size: 1 },
		{ name: "q", size: 1 },
	],
};

const touched: Record<
	string,
	{ make: () => SceneNode[]; on: At; other: At; background: At }
> = {
	"a batched mark": {
		make: () => [
			sunburst.create({
				data: people,
				value: "size",
				label: "name",
				radius: 2,
				tooltip: true,
			} as never),
		],
		on: [1.4, 0],
		other: [-1.4, 0],
		background: [4, 2],
	},
	"single nodes": {
		make: () =>
			[-2.5, 2.5].map((x, i) =>
				gauge.create({
					value: 10,
					max: 10,
					radius: 1.5,
					center: { x, y: 0 },
					tooltip: () => `gauge ${i}`,
				} as never),
			),
		on: [-2.5, 1.35],
		other: [2.5, 1.35],
		background: [0, -2],
	},
};

describe.each(Object.entries(touched))("a finger on %s", (_, spot) => {
	it("opens the tooltip with a tap, moves it with another, closes it with a second", () => {
		const tip = touchable(...spot.make());
		tap(spot.on, () => expect(tip()).toBeNull());
		const first = tip();
		expect(first).not.toBeNull();
		tap(spot.other, () => void tip());
		const second = tip();
		expect(second).not.toBeNull();
		expect(second).not.toBe(first);
		tap(spot.other, () => void tip());
		expect(tip()).toBeNull();
		tap(spot.on);
		tap(spot.on);
		expect(tip()).toBeNull();
	});

	it.each([
		["slow", true],
		["within one frame", false],
	])("closes it with a tap on the background, %s", (_speed, slow) => {
		const tip = touchable(...spot.make());
		tap(spot.on);
		expect(tip()).not.toBeNull();
		tap(spot.background, () => void (slow && tip()));
		expect(tip()).toBeNull();
	});

	it("opens nothing by dragging across it", () => {
		const tip = touchable(...spot.make());
		const [x, y] = spot.on;
		fire("pointerdown", "touch", x, y);
		fire("pointermove", "touch", x + 1, y);
		expect(tip()).toBeNull();
		fire("pointercancel", "touch", x + 1, y);
		fire("pointerleave", "touch", x + 1, y);
		expect(tip()).toBeNull();
	});

	it("hands it over to a mouse, which opens it on entering and closes it on leaving", () => {
		const tip = touchable(...spot.make());
		tap(spot.on);
		const text = tip();
		fire("pointermove", "mouse", ...spot.on);
		expect(tip()).toBe(text);
		fire("pointermove", "mouse", ...spot.background);
		expect(tip()).toBeNull();
		fire("pointermove", "mouse", ...spot.on);
		expect(tip()).toBe(text);
		tap(spot.background);
		expect(tip()).toBeNull();
	});
});

it("a finger's tap on a bar opens its tooltip in a chart, which a second tap closes", () => {
	scene = createScene({ host: mountPoint(), units: 10 });
	scene.add(
		chart.create({
			width: 6,
			height: 4,
			xAxis: { categories: ["left", "right"] },
			yRange: [0, 10],
			children: [
				bars.create({
					data: [a, b],
					key: "id",
					category: "slot",
					value: "v",
					tooltip: (d: Row) => `${d.id}: ${d.v}`,
				}),
			],
		}),
	);
	dom.drain();
	const texts = () => lastDrawn().map((entry) => entry.text);
	tap([-1.5, -0.5]);
	expect(texts()).toEqual(["a: 8"]);
	tap([1.5, -0.5]);
	expect(texts()).toEqual(["b: 6"]);
	tap([1.5, -0.5]);
	expect(texts()).toEqual([]);
	tap([1.5, -0.5]);
	tap([0, 1.9]);
	expect(texts()).toEqual([]);
});

describe("a finger on a chart with a shared tooltip", () => {
	/** Dots at x 0..4 on a 6 x 4 plot, each drawn 1.5 units from the next. */
	const shared = (...extra: SceneNode[]) => {
		scene = createScene({ host: mountPoint(), units: 10 });
		scene.add(
			chart.create({
				width: 6,
				height: 4,
				xRange: [0, 4],
				yRange: [0, 10],
				xAxis: { tickFormat: () => "" },
				yAxis: { tickFormat: () => "" },
				tooltip: { mode: "x", format: { y: (v) => `v: ${v}` } },
				children: [
					scatter.create({
						data: [0, 1, 2, 3, 4].map((x) => ({ x, y: x + 1 })),
						x: "x",
						y: "y",
					}),
					...extra,
				],
			}),
		);
		dom.drain();
		return () => lastDrawn().map((entry) => entry.text);
	};
	/** Presses at the first place, moves through the rest and ends with `end`. */
	const swipe = (end: "pointerup" | "pointercancel", ...path: At[]) => {
		path.forEach(([x, y], i) => {
			fire(i === 0 ? "pointerdown" : "pointermove", "touch", x, y);
		});
		const [x, y] = path.at(-1) as At;
		fire(end, "touch", x, y);
		fire("pointerleave", "touch", x, y);
	};

	it("keeps it open after a tap, moves it with a press, closes it with one outside", () => {
		const tips = shared();
		tap([-1.4, 0]);
		expect(tips()).toEqual(["v: 2"]);
		tap([1.4, 0], () => expect(tips()).toEqual(["v: 4"]));
		expect(tips()).toEqual(["v: 4"]);
		tap([4.5, 0]);
		expect(tips()).toEqual([]);
	});

	it("keeps it after a tap that shakes a little", () => {
		const tips = shared();
		swipe("pointerup", [-1.4, 0], [-1.4, 0.05]);
		expect(tips()).toEqual(["v: 2"]);
	});

	it("keeps it where a drag along the plot ended", () => {
		const tips = shared();
		swipe("pointerup", [-1.4, 0], [0, 0.1], [1.4, 0.2]);
		expect(tips()).toEqual(["v: 4"]);
	});

	it.each(["pointerup", "pointercancel"] as const)(
		"leaves none open after a scroll that starts on it, ending in %s",
		(end) => {
			const tips = shared();
			tap([1.4, 0]);
			expect(tips()).toEqual(["v: 4"]);
			swipe(end, [-1.4, 0], [-1.4, 0.06], [-1.37, 0.12]);
			expect(tips()).toEqual([]);
		},
	);

	it("hands it over to a mouse, which closes it on leaving", () => {
		const tips = shared();
		tap([-1.4, 0]);
		expect(tips()).toEqual(["v: 2"]);
		fire("pointermove", "mouse", 1.4, 0);
		expect(tips()).toEqual(["v: 4"]);
		fire("pointerleave", "mouse", 1.4, 0);
		expect(tips()).toEqual([]);
	});

	it("gives way to an item's tooltip", () => {
		const own = defineComposite<object>({
			name: "OwnTip",
			props: {},
			setup: (ctx) => {
				const tooltip = ctx.context(tooltipContext);
				return [
					circle.create({
						center: { x: 0, y: 1.5 },
						radius: 0.2,
						fill: "#fff",
						onTap: () => tooltip?.show(own, "i: 1", { x: 0, y: 1.5 }),
					}),
				];
			},
			update: () => undefined,
		});
		const tips = shared(own.create({}));
		tap([0, 1.5]);
		expect(tips()).toEqual(["i: 1"]);
	});
});
