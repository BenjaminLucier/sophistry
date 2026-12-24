// @vitest-environment happy-dom
/**
 * A tooltip next to a still mouse, on a mounted chart: the pointer driver's
 * enter and leave and the mark's own refresh agree on the item it is for.
 *
 * `test-dom.ts` stubs the canvas and runs frames by hand: every box is
 * 1000 × 500 CSS px, so a 10-unit scene is 100 px per unit, origin (500, 250).
 */

import type { Scene } from "@sophistry/core";
import { createScene } from "@sophistry/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bars } from "../bars/bars.js";
import { chart } from "../chart.js";
import type { DomHarness } from "../multiview/test-dom.js";
import { installDom, mountPoint } from "../multiview/test-dom.js";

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
