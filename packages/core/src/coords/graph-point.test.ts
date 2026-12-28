// @vitest-environment happy-dom
/**
 * A point on a graph: placed by x in data units, dragged along the graph (x
 * written to the track, kept in range and on the step), stepped from the
 * keyboard in data units, hidden where the graph is undefined, labelled.
 * The canvas measures 1000x500 CSS pixels over 10 scene units: 100 px per
 * unit, origin at (500, 250), y up.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { derive, track } from "../reactive/index.js";
import type { Scene } from "../scene/scene.js";
import { createScene } from "../scene/scene.js";
import type { DomHarness } from "../scene/test-dom.js";
import { installDom, mountPoint } from "../scene/test-dom.js";
import { axes } from "./axes.js";
import { graphPoint } from "./graph-point.js";

let dom: DomHarness;
const scenes: Scene[] = [];

beforeEach(() => {
	dom = installDom({ width: 1000, height: 500 });
});

afterEach(() => {
	for (const scene of scenes.splice(0)) scene.dispose();
	dom.restore();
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

/** Data x 0..10 across the 10 units, y 0..100 up the 5. The graph is y = 10x: scene (x - 5, x / 2 - 2.5). */
const line = (x: number) => 10 * x;

function mount(
	children: Parameters<typeof axes.create>[0]["children"],
	extra: Partial<Parameters<typeof axes.create>[0]> = {},
): Scene {
	const scene = createScene({ host: mountPoint(), units: 10 });
	scenes.push(scene);
	scene.add(
		axes.create({
			xRange: [0, 10],
			yRange: [0, 100],
			width: 10,
			height: 5,
			axis: { numbers: false },
			children,
			...extra,
		}),
	);
	dom.drain();
	return scene;
}

describe("graph point placement", () => {
	it("sits at (x, f(x)) in data units and follows its track", () => {
		const x = track(5);
		const point = graphPoint.create({ of: line, x, radius: 0.2 });
		mount([point]);
		const centre = () => {
			const box = point.bounds()!;
			return { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
		};
		expect(centre().x).toBeCloseTo(0, 6);
		expect(centre().y).toBeCloseTo(0, 6);
		x.set(8);
		dom.drain();
		expect(centre().x).toBeCloseTo(3, 6);
		expect(centre().y).toBeCloseTo(1.5, 6);
	});

	it("keeps the label clear of the dot when the radius changes", () => {
		const props = { of: line, x: 5, label: "P" };
		const labelAt = (scene: Scene) =>
			scene.snapshot().find((spec) => spec.kind === "text")?.at;
		const point = graphPoint.create({ ...props, radius: 0.1 });
		const scene = mount([point]);
		point.set("radius", 0.5);
		dom.drain();
		const fresh = mount([graphPoint.create({ ...props, radius: 0.5 })]);
		expect(labelAt(scene)).toBeDefined();
		expect(labelAt(scene)).toEqual(labelAt(fresh));
	});

	it("is hidden where the graph is not a number, and returns", () => {
		const x = track(-1);
		const point = graphPoint.create({ of: Math.sqrt, x });
		mount([point]);
		expect(point.bounds()).toBeNull();
		x.set(4);
		dom.drain();
		expect(point.bounds()).not.toBeNull();
	});
});

describe("dragging a graph point", () => {
	it("writes x, whatever the pointer's y", () => {
		const x = track(5);
		const scene = mount([graphPoint.create({ of: line, x, radius: 0.3 })]);
		fire(scene, "pointerdown", 0, 0);
		fire(scene, "pointermove", 1.5, 2);
		expect(x.peek()).toBeCloseTo(6.5, 6);
		fire(scene, "pointerup", 1.5, 2);
	});

	it("keeps x in the range and on the step", () => {
		const x = track(5);
		const scene = mount([
			graphPoint.create({ of: line, x, radius: 0.3, range: [2, 7], step: 0.5 }),
		]);
		fire(scene, "pointerdown", 0, 0);
		fire(scene, "pointermove", 0.74, 0);
		expect(x.peek()).toBe(5.5);
		fire(scene, "pointermove", 4, 0);
		expect(x.peek()).toBe(7);
		fire(scene, "pointermove", -4, 0);
		expect(x.peek()).toBe(2);
		fire(scene, "pointerup", -4, 0);
	});

	it("cannot be dragged when x is not a writable track", () => {
		const x = track(5);
		const readOnly = derive(x, (value) => value);
		const scene = mount([
			graphPoint.create({ of: line, x: readOnly, radius: 0.3 }),
		]);
		fire(scene, "pointerdown", 0, 0);
		fire(scene, "pointermove", 1.5, 0);
		expect(x.peek()).toBe(5);
		fire(scene, "pointerup", 1.5, 0);
	});

	it("can be switched off", () => {
		const x = track(5);
		const scene = mount([
			graphPoint.create({ of: line, x, radius: 0.3, draggable: false }),
		]);
		fire(scene, "pointerdown", 0, 0);
		fire(scene, "pointermove", 1.5, 0);
		expect(x.peek()).toBe(5);
		fire(scene, "pointerup", 1.5, 0);
	});

	it("keeps following the grab while x changes under it", () => {
		const x = track(5);
		const scene = mount([graphPoint.create({ of: line, x, radius: 0.3 })]);
		fire(scene, "pointerdown", 0.1, 0);
		fire(scene, "pointermove", 1.1, 0);
		dom.drain();
		fire(scene, "pointermove", 2.1, 0);
		expect(x.peek()).toBeCloseTo(7, 6);
		fire(scene, "pointerup", 2.1, 0);
	});
});

describe("stepping a graph point from the keyboard", () => {
	function press(scene: Scene, x: number) {
		fire(scene, "pointerdown", x, 0);
		const proxy = document.activeElement as HTMLElement;
		fire(scene, "pointerup", x, 0);
		return (key: string) =>
			proxy.dispatchEvent(
				new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
			);
	}

	it("moves x by the step in data units, within the range", () => {
		const x = track(5);
		const scene = mount([
			graphPoint.create({
				of: line,
				x,
				radius: 0.3,
				range: [4, 6],
				step: 0.5,
				label: "P",
			}),
		]);
		const key = press(scene, 0);
		key("ArrowRight");
		expect(x.peek()).toBeCloseTo(5.5, 9);
		key("ArrowRight");
		key("ArrowRight");
		expect(x.peek()).toBeCloseTo(6, 9);
		key("ArrowLeft");
		expect(x.peek()).toBeCloseTo(5.5, 9);
		key("ArrowUp");
		expect(x.peek()).toBeCloseTo(6, 9);
	});

	it("steps toward the screen side on a reversed axis", () => {
		const x = track(5);
		const scene = mount(
			[graphPoint.create({ of: line, x, radius: 0.3, step: 1, label: "P" })],
			{ xRange: [10, 0] },
		);
		const key = press(scene, 0);
		key("ArrowRight");
		expect(x.peek()).toBeCloseTo(4, 9);
	});

	it("takes the step the track carries", () => {
		const x = Object.assign(track(5), { step: 2 });
		const scene = mount([
			graphPoint.create({ of: line, x, radius: 0.3, label: "P" }),
		]);
		const key = press(scene, 0);
		key("ArrowRight");
		expect(x.peek()).toBeCloseTo(7, 9);
	});

	it("steps by the step of a constrained track and stops at its range", () => {
		const x = track(5, { range: [4, 6], step: 0.5 });
		const scene = mount([
			graphPoint.create({ of: line, x, radius: 0.3, label: "P" }),
		]);
		const key = press(scene, 0);
		key("ArrowRight");
		expect(x.peek()).toBeCloseTo(5.5, 9);
		key("ArrowRight");
		key("ArrowRight");
		expect(x.peek()).toBeCloseTo(6, 9);
	});

	it("lets an explicit step win over the track's", () => {
		const x = track(5, { range: [0, 10], step: 0.5 });
		const scene = mount([
			graphPoint.create({ of: line, x, radius: 0.3, step: 2, label: "P" }),
		]);
		const key = press(scene, 0);
		key("ArrowRight");
		expect(x.peek()).toBeCloseTo(6, 9);
	});
});

describe("dragging a graph point on a constrained track", () => {
	it("clamps to the track's range and snaps to its step", () => {
		const x = track(3, { range: [2, 7], step: 0.5 });
		const scene = mount([graphPoint.create({ of: line, x, radius: 0.3 })]);
		// x = 3 sits at scene x -2.
		fire(scene, "pointerdown", -2, -2.5 + 1.5);
		fire(scene, "pointermove", 0.1, 0);
		expect(x.peek()).toBeCloseTo(5, 9);
		fire(scene, "pointermove", 1.28, 0);
		expect(x.peek()).toBeCloseTo(6.5, 9);
		fire(scene, "pointermove", 4.9, 0);
		expect(x.peek()).toBeCloseTo(7, 9);
		fire(scene, "pointermove", -4.9, 0);
		expect(x.peek()).toBeCloseTo(2, 9);
		fire(scene, "pointerup", -4.9, 0);
	});
});
