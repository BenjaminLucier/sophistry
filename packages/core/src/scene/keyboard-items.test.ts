// @vitest-environment happy-dom
/**
 * The keyboard's current item on a mounted scene whose items change: it is
 * the item, not its place in the data, that stays current.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rect } from "../shapes/rect.js";
import { instances } from "./instances.js";
import type { Scene } from "./scene.js";
import { createScene } from "./scene.js";
import type { DomHarness } from "./test-dom.js";
import { installDom, mountPoint } from "./test-dom.js";

interface Item {
	id: string;
	x: number;
}

let dom: DomHarness;
let scene: Scene | null = null;

beforeEach(() => {
	dom = installDom({ width: 1000, height: 500 });
});

afterEach(() => {
	scene?.dispose();
	scene = null;
	dom.restore();
});

const frames = () => dom.drain();

/** Keyed squares with the keyboard on the leftmost one, and what they hear. */
function squares(items: Item[]) {
	const host = mountPoint();
	scene = createScene({ host, units: 10 });
	let data = items;
	const log: string[] = [];
	const node = instances(rect, {
		data,
		key: (d) => d.id,
		channels: { center: (d) => ({ x: d.x, y: 0 }) },
		shared: {
			width: 1,
			height: 1,
			fill: "#f00",
			label: "Squares",
			focusable: true,
			itemLabel: (item: number) => data[item]?.id ?? "none",
		},
	});
	node.onItem("enter", (e) => log.push(`enter ${e.key} at ${e.item}`));
	node.onItem("leave", (e) => log.push(`leave ${e.key} at ${e.item}`));
	node.onItem("tap", (e) => log.push(`tap ${e.key} at ${e.item ?? "no item"}`));
	scene.add(node);
	frames();
	const list = host.querySelector<HTMLElement>("[data-vis-focus]");
	if (!list) throw new Error("no tab stop");
	const press = (key: string) =>
		list.dispatchEvent(
			new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
		);
	list.focus();
	press("Home");
	const change = (next: Item[]) => {
		data = next;
		node.set("data", next);
		frames();
	};
	const option = () =>
		list.getAttribute("aria-activedescendant") === null
			? null
			: list.querySelector('[role="option"]')?.textContent;
	return { log, press, change, option };
}

describe("the keyboard's current item when the items change", () => {
	const a = { id: "a", x: 0 };
	const b = { id: "b", x: 3 };

	it("stays current at another index, without a leave or an enter", () => {
		const { log, press, change, option } = squares([a, b]);
		expect(option()).toBe("a");
		change([b, a]);
		expect(option()).toBe("a");
		press("Enter");
		expect(log).toEqual(["enter a at 0", "tap a at 1"]);
	});

	it("is left by its key when it is gone and another has its index", () => {
		const { log, press, change, option } = squares([a, b]);
		change([b]);
		expect(option()).toBeNull();
		expect(log).toEqual(["enter a at 0", "leave a at 0"]);
		// With no current item, Enter taps the node, not the item now at the index.
		press("Enter");
		expect(log.slice(2)).toEqual(["tap null at no item"]);
	});

	it("is left when it is gone and nothing has its index", () => {
		const { log, change, option } = squares([b, a]);
		change([b]);
		expect(option()).toBeNull();
		expect(log).toEqual(["enter a at 1", "leave a at 1"]);
	});
});
