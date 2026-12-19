// @vitest-environment happy-dom
/**
 * Boxes inside a mounted scene whose layout depends on the stage's width:
 * breakpoint resolution, relayout on resize, the stage growing taller when
 * its panels stack, and hit-testing after a relayout.
 *
 * The scenes are 16 units wide over 1920 design pixels; the canvas is
 * measured in CSS pixels at dpr 1, y up, origin at the middle.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Scene } from "../scene/scene.js";
import { createScene } from "../scene/scene.js";
import type { DomHarness } from "../scene/test-dom.js";
import { installDom, mountPoint } from "../scene/test-dom.js";
import { rect } from "../shapes/rect.js";
import { box } from "./box.js";

let dom: DomHarness;
const scenes: Scene[] = [];

beforeEach(() => {
	dom = installDom({ width: 960, height: 540 });
});

afterEach(() => {
	for (const scene of scenes.splice(0)) scene.dispose();
	dom.restore();
});

/** Resizes the stage and lets the frames run. */
function resize(width: number, height: number): void {
	dom.setRect(width, height);
	dom.resizes[0]?.callback([]);
	dom.drain();
}

/** The CSS aspect ratio of the stage's box. */
const aspectOf = (scene: Scene) =>
	Number.parseFloat(scene.element?.style.aspectRatio ?? "");

function panels(onTap?: () => void) {
	const marker = rect.create({
		center: { x: 0, y: 0 },
		width: 1,
		height: 1,
		fill: "#f00",
		onTap,
	});
	const first = box.create({ style: { flex: 1, background: "#123456" } });
	const second = box.create({
		style: { flex: 1, background: "#654321" },
		children: [marker],
	});
	const layout = box.create({
		style: {
			width: "100%",
			height: "100%",
			flexDirection: { base: "column", 600: "row" },
			gap: { base: 0, 600: 160 },
		},
		children: [first, second],
	});
	return { first, second, marker, layout };
}

function mount(aspect: number | { base: number; 600: number }) {
	const scene = createScene({ host: mountPoint(), units: 16, aspect });
	scenes.push(scene);
	const parts = panels();
	scene.add(parts.layout);
	dom.drain();
	return { scene, ...parts };
}

describe("responsive box styles", () => {
	it("lay panels side by side at a wide stage and stacked at a narrow one", () => {
		const { first, second } = mount({ base: 3 / 4, 600: 16 / 9 });
		const a = first.bounds();
		const b = second.bounds();
		expect(a?.minY).toBeCloseTo(b?.minY ?? 0);
		expect(a?.maxX ?? 0).toBeLessThan(b?.minX ?? 0);

		resize(480, 640);
		const stackedA = first.bounds();
		const stackedB = second.bounds();
		expect(stackedA?.minX).toBeCloseTo(stackedB?.minX ?? 0);
		expect(stackedA?.minY).toBeCloseTo(stackedB?.maxY ?? 0);
		expect(stackedA?.maxY ?? 0).toBeGreaterThan(stackedB?.maxY ?? 0);
	});

	it("takes the breakpoint at exactly the threshold width", () => {
		const { first, second } = mount({ base: 3 / 4, 600: 16 / 9 });
		resize(599, 799);
		expect(first.bounds()?.minX).toBeCloseTo(second.bounds()?.minX ?? 0);
		resize(600, 338);
		expect(first.bounds()?.minY).toBeCloseTo(second.bounds()?.minY ?? 0);
	});

	it("lays out again on a resize and not within a breakpoint", () => {
		const { scene, layout } = mount({ base: 3 / 4, 600: 16 / 9 });
		const before = layout.bounds();
		resize(800, 450);
		expect(layout.bounds()).toEqual(before);
		expect(scene.frame.peek().maxY).toBeCloseTo(4.5);
	});

	it("grows the stage taller when the panels stack", () => {
		const { scene, layout } = mount({ base: 3 / 4, 600: 16 / 9 });
		const wide = scene.frame.peek();
		expect(wide.maxY - wide.minY).toBeCloseTo(9);
		expect(aspectOf(scene)).toBeCloseTo(16 / 9);

		resize(480, 640);
		const narrow = scene.frame.peek();
		expect(narrow.maxY - narrow.minY).toBeCloseTo(21.3333, 3);
		expect(aspectOf(scene)).toBeCloseTo(0.75);
		// The root box fills the taller frame, so each panel keeps its width.
		const bounds = layout.bounds();
		expect((bounds?.maxY ?? 0) - (bounds?.minY ?? 0)).toBeCloseTo(21.3333, 3);
	});

	it("keeps hit-testing in step with the layout after a relayout", () => {
		const scene = createScene({
			host: mountPoint(),
			units: 16,
			aspect: { base: 3 / 4, 600: 16 / 9 },
		});
		scenes.push(scene);
		let taps = 0;
		const { marker, layout } = panels(() => {
			taps++;
		});
		scene.add(layout);
		dom.drain();

		const tapAt = (x: number, y: number, width: number, height: number) => {
			const canvas = scene.canvas as HTMLCanvasElement;
			const perUnit = width / 16;
			const at = {
				clientX: width / 2 + x * perUnit,
				clientY: height / 2 - y * perUnit,
			};
			for (const type of ["pointerdown", "pointerup"]) {
				canvas.dispatchEvent(
					new PointerEvent(type, {
						bubbles: true,
						cancelable: true,
						pointerId: 1,
						pointerType: "mouse",
						button: 0,
						...at,
					}),
				);
			}
		};
		const centre = () => {
			const bounds = marker.bounds();
			return {
				x: ((bounds?.minX ?? 0) + (bounds?.maxX ?? 0)) / 2,
				y: ((bounds?.minY ?? 0) + (bounds?.maxY ?? 0)) / 2,
			};
		};

		const wide = centre();
		tapAt(wide.x, wide.y, 960, 540);
		expect(taps).toBe(1);

		resize(480, 640);
		const narrow = centre();
		expect(narrow.y).toBeLessThan(wide.y);
		tapAt(narrow.x, narrow.y, 480, 640);
		expect(taps).toBe(2);
		// Where the marker used to be, nothing answers.
		tapAt(wide.x, wide.y, 480, 640);
		expect(taps).toBe(2);
	});
});

describe("a stage that is not interactive", () => {
	it("takes no pointer input and has no accessibility mirror", () => {
		const scene = createScene({
			host: mountPoint(),
			units: 16,
			interactive: false,
		});
		scenes.push(scene);
		let taps = 0;
		scene.add(
			rect.create({
				width: 2,
				height: 2,
				fill: "#f00",
				onTap: () => {
					taps++;
				},
			}),
		);
		dom.drain();
		const canvas = scene.canvas as HTMLCanvasElement;
		for (const type of ["pointerdown", "pointerup"]) {
			canvas.dispatchEvent(
				new PointerEvent(type, {
					bubbles: true,
					pointerId: 1,
					pointerType: "mouse",
					button: 0,
					clientX: 500,
					clientY: 281,
				}),
			);
		}
		expect(taps).toBe(0);
		expect(scene.element?.querySelector("[tabindex], button")).toBeNull();
	});
});
