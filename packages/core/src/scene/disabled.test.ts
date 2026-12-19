// @vitest-environment happy-dom
/**
 * `disabled` on interactive nodes: never hit (a press falls through to what
 * lies beneath), not a tab stop, no cursor, `aria-disabled` in the mirror,
 * and live when bound to a `Readable`. `draggable`'s bag carries its own
 * `disabled` option onto the node.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draggable } from "../interact/drag.js";
import { track } from "../reactive/index.js";
import { rect } from "../shapes/rect.js";
import { trackPoint } from "../tween/track.js";
import type { Scene } from "./scene.js";
import { createScene, sceneInternals } from "./scene.js";
import type { DomHarness } from "./test-dom.js";
import { installDom, mountPoint } from "./test-dom.js";

let dom: DomHarness;
const scenes: Scene[] = [];

beforeEach(() => {
	dom = installDom({ width: 1000, height: 500 });
});

afterEach(() => {
	vi.useRealTimers();
	for (const scene of scenes.splice(0)) scene.dispose();
	dom.restore();
});

function mount(): Scene {
	const scene = createScene({ host: mountPoint(), units: 10 });
	scenes.push(scene);
	return scene;
}

const square = (x: number, extra: Record<string, unknown> = {}) =>
	rect.create({
		center: { x, y: 0 },
		width: 1,
		height: 1,
		fill: "#f00",
		...extra,
	});

function fire(scene: Scene, type: string, x: number, y: number): void {
	(scene.canvas as HTMLCanvasElement).dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			cancelable: true,
			pointerId: 1,
			pointerType: "mouse",
			button: 0,
			clientX: 500 + x * 100,
			clientY: 250 - y * 100,
		}),
	);
}

const tap = (scene: Scene, x: number, y: number) => {
	fire(scene, "pointerdown", x, y);
	fire(scene, "pointerup", x, y);
};

const frames = () => dom.drain();

describe("disabled nodes", () => {
	it("a disabled node is never hit, and the press falls through to what lies beneath", () => {
		const scene = mount();
		const log: string[] = [];
		scene.add(square(0, { onTap: () => log.push("below") }));
		scene.add(
			square(0, { zIndex: 1, disabled: true, onTap: () => log.push("above") }),
		);
		frames();
		tap(scene, 0, 0);
		expect(log).toEqual(["below"]);
	});

	it("an enabled node taps; disabling it stops that, enabling it again restores it", () => {
		const scene = mount();
		const taps: number[] = [];
		const node = scene.add(square(0, { onTap: () => taps.push(1) }));
		frames();
		tap(scene, 0, 0);
		node.set("disabled", true);
		frames();
		tap(scene, 0, 0);
		node.set("disabled", false);
		frames();
		tap(scene, 0, 0);
		expect(taps).toHaveLength(2);
	});

	it("follows a Readable live", () => {
		const scene = mount();
		const off = track(true);
		const taps: number[] = [];
		scene.add(square(0, { onTap: () => taps.push(1), disabled: off }));
		frames();
		tap(scene, 0, 0);
		expect(taps).toHaveLength(0);
		off.set(false);
		frames();
		tap(scene, 0, 0);
		expect(taps).toHaveLength(1);
		off.set(true);
		frames();
		tap(scene, 0, 0);
		expect(taps).toHaveLength(1);
	});

	it("is not a hit candidate, however pointerEvents is set", () => {
		const scene = mount();
		const registry = sceneInternals(scene)?.registry;
		const node = scene.add(
			square(0, { onTap: () => {}, pointerEvents: "all", disabled: true }),
		);
		frames();
		expect(registry?.candidates().get(node.id)?.pointerEvents).toBe("none");
	});

	it("shows no cursor, and the canvas never takes one from it", () => {
		const scene = mount();
		const registry = sceneInternals(scene)?.registry;
		const canvas = scene.canvas as HTMLCanvasElement;
		const node = scene.add(
			square(0, { cursor: "pointer", onTap: () => {}, disabled: true }),
		);
		frames();
		expect(registry?.find(node.id)?.cursor()).toBeNull();
		fire(scene, "pointermove", 0, 0);
		expect(canvas.style.cursor).not.toBe("pointer");
		node.set("disabled", false);
		frames();
		expect(registry?.find(node.id)?.cursor()).toBe("pointer");
		fire(scene, "pointermove", 0.1, 0);
		expect(canvas.style.cursor).toBe("pointer");
	});

	it("is not a tab stop, but the mirror still lists it", () => {
		const scene = mount();
		const registry = sceneInternals(scene)?.registry;
		const off = track(true);
		const node = scene.add(
			square(0, { label: "save", onTap: () => {}, disabled: off }),
		);
		frames();
		expect(registry?.focusable().map((r) => r.id)).toEqual([]);
		expect(registry?.mirrored?.().map((r) => r.id)).toEqual([node.id]);
		off.set(false);
		frames();
		expect(registry?.focusable().map((r) => r.id)).toEqual([node.id]);
	});

	it("is announced as aria-disabled and kept out of the tab order", () => {
		const scene = mount();
		const off = track(true);
		scene.add(square(0, { label: "save", onTap: () => {}, disabled: off }));
		frames();
		const element = () =>
			document.querySelector<HTMLElement>(
				'[data-vis-focus][aria-label="save"]',
			);
		expect(element()?.getAttribute("aria-disabled")).toBe("true");
		expect(element()?.tabIndex).toBe(-1);
		off.set(false);
		frames();
		expect(element()?.getAttribute("aria-disabled")).toBeNull();
		expect(element()?.tabIndex).toBe(0);
	});

	it("a node that was never interactive stays unregistered", () => {
		const scene = mount();
		const registry = sceneInternals(scene)?.registry;
		scene.add(square(0));
		frames();
		expect(registry?.records()).toEqual([]);
		expect(registry?.mirrored?.()).toEqual([]);
	});

	it("a disabled node with no handler or label is not mirrored", () => {
		const scene = mount();
		const registry = sceneInternals(scene)?.registry;
		scene.add(square(0, { disabled: true, cursor: "pointer" }));
		frames();
		expect(registry?.mirrored?.()).toEqual([]);
	});
});

describe("disabled draggables", () => {
	it("the bag carries the option: never hit, not dragged, not focusable, no cursor", () => {
		const scene = mount();
		const registry = sceneInternals(scene)?.registry;
		const position = trackPoint(0, 0);
		const disabled = track(true);
		const node = scene.add(
			rect.create({
				center: position,
				width: 1,
				height: 1,
				fill: "#f00",
				label: "handle",
				...draggable(position, { threshold: 0, disabled }),
			}),
		);
		frames();
		fire(scene, "pointerdown", 0, 0);
		fire(scene, "pointermove", 1, 0);
		fire(scene, "pointerup", 1, 0);
		expect(position.peek().x).toBe(0);
		expect(registry?.focusable()).toEqual([]);
		expect(registry?.find(node.id)?.cursor()).toBeNull();

		disabled.set(false);
		frames();
		expect(registry?.focusable().map((r) => r.id)).toEqual([node.id]);
		expect(registry?.find(node.id)?.cursor()).toBe("grab");
		fire(scene, "pointerdown", 0, 0);
		fire(scene, "pointermove", 1, 0);
		fire(scene, "pointerup", 1, 0);
		expect(position.peek().x).toBeCloseTo(1, 9);
	});

	it("a plain boolean disables from the start", () => {
		const scene = mount();
		const position = trackPoint(0, 0);
		const bag = draggable(position, { disabled: true });
		expect(bag.disabled.peek()).toBe(true);
		const node = scene.add(
			rect.create({ center: position, width: 1, height: 1, ...bag }),
		);
		frames();
		expect(node.get("disabled")).toBe(true);
	});

	it("a draggable that is not disabled reports false", () => {
		expect(draggable(trackPoint(0, 0)).disabled.peek()).toBe(false);
	});
});
