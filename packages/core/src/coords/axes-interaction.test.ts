// @vitest-environment happy-dom
/**
 * Pointer events and drags on children of `axes`: the event carries data
 * coordinates next to scene and local ones, and a draggable child moves in
 * data units, with keyboard steps in data units too. The canvas measures
 * 1000x500 CSS pixels over 10 scene units: 100 px per unit, origin at
 * (500, 250), y up.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { draggable } from "../interact/drag.js";
import type { ScenePointerEvent } from "../interact/types.js";
import type { Scene } from "../scene/scene.js";
import { createScene } from "../scene/scene.js";
import type { DomHarness } from "../scene/test-dom.js";
import { installDom, mountPoint } from "../scene/test-dom.js";
import { dot } from "../shapes/dot.js";
import { trackPoint } from "../tween/track.js";
import { axes } from "./axes.js";

let dom: DomHarness;
const scenes: Scene[] = [];

beforeEach(() => {
	dom = installDom({ width: 1000, height: 500 });
});

afterEach(() => {
	for (const scene of scenes.splice(0)) scene.dispose();
	dom.restore();
});

function mount(): Scene {
	const scene = createScene({ host: mountPoint(), units: 10 });
	scenes.push(scene);
	return scene;
}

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

const frames = () => dom.drain();

/** An axes over the whole stage: data x 0..10 across, data y 0..100 up. */
function plot(
	children: Parameters<typeof axes.create>[0]["children"],
	extra: Partial<Parameters<typeof axes.create>[0]> = {},
) {
	return axes.create({
		xRange: [0, 10],
		yRange: [0, 100],
		width: 10,
		height: 5,
		axis: { numbers: false },
		children,
		...extra,
	});
}

describe("pointer events inside axes", () => {
	it("report data coordinates next to scene and local ones", () => {
		const scene = mount();
		let seen: ScenePointerEvent | null = null;
		scene.add(
			plot([
				dot.create({
					center: { x: 5, y: 50 },
					radius: 0.5,
					onTap: (event: ScenePointerEvent) => {
						seen = event;
					},
				}),
			]),
		);
		frames();
		fire(scene, "pointerdown", 0.1, 0.25);
		fire(scene, "pointerup", 0.1, 0.25);
		const event = seen as ScenePointerEvent | null;
		expect(event?.scene.x).toBeCloseTo(0.1, 6);
		expect(event?.data?.x).toBeCloseTo(5.1, 6);
		expect(event?.data?.y).toBeCloseTo(55, 6);
	});

	it("report data on a logarithmic axis", () => {
		const scene = mount();
		let seen: ScenePointerEvent | null = null;
		scene.add(
			plot(
				[
					dot.create({
						center: { x: 100, y: 50 },
						radius: 0.5,
						onTap: (event: ScenePointerEvent) => {
							seen = event;
						},
					}),
				],
				{ xRange: [1, 10000], xAxis: { scale: "log", numbers: false } },
			),
		);
		frames();
		// Two of the four decades across: x = 100 is at the middle, scene 0.
		fire(scene, "pointerdown", 0, 0);
		fire(scene, "pointerup", 0, 0);
		const event = seen as ScenePointerEvent | null;
		expect(event?.data?.x).toBeCloseTo(100, 4);
	});

	it("have no data outside an axes", () => {
		const scene = mount();
		let seen: ScenePointerEvent | null = null;
		scene.add(
			dot.create({
				center: { x: 0, y: 0 },
				radius: 0.5,
				onTap: (event: ScenePointerEvent) => {
					seen = event;
				},
			}),
		);
		frames();
		fire(scene, "pointerdown", 0, 0);
		fire(scene, "pointerup", 0, 0);
		expect((seen as ScenePointerEvent | null)?.data).toBeUndefined();
	});
});

describe("dragging inside axes", () => {
	it("moves the child in data units", () => {
		const scene = mount();
		const position = trackPoint(5, 50);
		scene.add(
			plot([
				dot.create({
					center: position,
					radius: 0.3,
					...draggable(position, { threshold: 0 }),
				}),
			]),
		);
		frames();
		fire(scene, "pointerdown", 0.1, 0);
		fire(scene, "pointermove", 1.1, 0.5);
		// One scene unit across is one data unit; half a unit up is ten.
		expect(position.peek().x).toBeCloseTo(6, 6);
		expect(position.peek().y).toBeCloseTo(60, 6);
		fire(scene, "pointerup", 1.1, 0.5);
	});

	it("moves the child along a log axis by orders of magnitude", () => {
		const scene = mount();
		const position = trackPoint(100, 50);
		scene.add(
			plot(
				[
					dot.create({
						center: position,
						radius: 0.3,
						...draggable(position, { threshold: 0 }),
					}),
				],
				{ xRange: [1, 10000], xAxis: { scale: "log", numbers: false } },
			),
		);
		frames();
		fire(scene, "pointerdown", 0, 0);
		// A quarter of the width (one decade of four) to the right: 100 → 1000.
		fire(scene, "pointermove", 2.5, 0);
		expect(position.peek().x).toBeCloseTo(1000, 3);
		fire(scene, "pointerup", 2.5, 0);
	});

	it("steps by the track's step in data units from the keyboard", () => {
		const scene = mount();
		const position = trackPoint(5, 50);
		scene.add(
			plot([
				dot.create({
					center: position,
					radius: 0.3,
					label: "handle",
					...draggable(position, { step: { x: 2, y: 10 } }),
				}),
			]),
		);
		frames();
		fire(scene, "pointerdown", 0, 0);
		const proxy = document.activeElement as HTMLElement;
		fire(scene, "pointerup", 0, 0);
		const press = (key: string) =>
			proxy.dispatchEvent(
				new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
			);
		press("ArrowRight");
		expect(position.peek().x).toBeCloseTo(7, 9);
		press("ArrowUp");
		expect(position.peek().y).toBeCloseTo(60, 9);
		press("ArrowLeft");
		press("ArrowLeft");
		expect(position.peek().x).toBeCloseTo(3, 9);
	});

	it("steps toward the screen side on a reversed axis", () => {
		const scene = mount();
		const position = trackPoint(5, 50);
		scene.add(
			plot(
				[
					dot.create({
						center: position,
						radius: 0.3,
						label: "handle",
						...draggable(position, { step: { x: 2, y: 10 } }),
					}),
				],
				{ xRange: [10, 0] },
			),
		);
		frames();
		fire(scene, "pointerdown", 0, 0);
		const proxy = document.activeElement as HTMLElement;
		fire(scene, "pointerup", 0, 0);
		proxy.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "ArrowRight",
				bubbles: true,
				cancelable: true,
			}),
		);
		// Right on screen is toward smaller x when the axis runs 10 → 0.
		expect(position.peek().x).toBeCloseTo(3, 9);
	});
});
