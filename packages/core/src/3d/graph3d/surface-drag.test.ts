// @vitest-environment happy-dom
/**
 * A `surfacePoint3D` dragged with real pointer events through a mounted
 * scene: the point ends up under the pointer, on the surface.
 *
 * The canvas measures 1000x500 CSS pixels at dpr 1 and the scene is 10 units
 * wide: 100 px per unit, scene origin at (500, 250), y up. The DOM stubs are
 * a trimmed copy of the orbit-control tests' (happy-dom has no 2D context,
 * layout or frames).
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createProjected } from "../../geometry3d/camera.js";
import { track } from "../../reactive/track.js";
import { createScene, type Scene } from "../../scene/scene.js";
import { resetFrameLoop } from "../../tween/frame-loop.js";
import type { Camera3DValue } from "../context.js";
import type { PlanePoint } from "./function-graph3d.js";
import { surfaceGraph3D } from "./surface-graph3d.js";
import { surfacePoint3D } from "./surface-point3d.js";

const saddle = (x: number, y: number) => x * x - y * y;

let restoreDom: () => void = () => {};
let frameQueue: FrameRequestCallback[] = [];
const scenes: Scene[] = [];

beforeEach(() => {
	resetFrameLoop();
	frameQueue = [];
	const globals = globalThis as Record<string, unknown>;
	const saved = {
		getContext: HTMLCanvasElement.prototype.getContext,
		rect: HTMLElement.prototype.getBoundingClientRect,
		raf: globals.requestAnimationFrame,
		caf: globals.cancelAnimationFrame,
		dpr: window.devicePixelRatio,
	};
	const context = new Proxy(
		{},
		{
			get: (_, prop) =>
				prop === "measureText" ? () => ({ width: 10 }) : () => {},
			set: () => true,
		},
	);
	HTMLCanvasElement.prototype.getContext = (() =>
		context) as unknown as typeof HTMLCanvasElement.prototype.getContext;
	HTMLElement.prototype.getBoundingClientRect = () =>
		({
			left: 0,
			top: 0,
			right: 1000,
			bottom: 500,
			x: 0,
			y: 0,
			width: 1000,
			height: 500,
		}) as DOMRect;
	globals.requestAnimationFrame = (callback: FrameRequestCallback) =>
		frameQueue.push(callback);
	globals.cancelAnimationFrame = () => {};
	window.devicePixelRatio = 1;
	restoreDom = () => {
		HTMLCanvasElement.prototype.getContext = saved.getContext;
		HTMLElement.prototype.getBoundingClientRect = saved.rect;
		globals.requestAnimationFrame = saved.raf;
		globals.cancelAnimationFrame = saved.caf;
		window.devicePixelRatio = saved.dpr;
		resetFrameLoop();
		document.body.innerHTML = "";
	};
});

afterEach(() => {
	for (const scene of scenes.splice(0)) scene.dispose();
	restoreDom();
});

function frames(): void {
	for (let ran = 0; frameQueue.length > 0 && ran < 20; ran++) {
		for (const callback of frameQueue.splice(0)) callback(1000 + ran * 16);
	}
}

const client = (x: number, y: number) => ({
	clientX: 500 + x * 100,
	clientY: 250 - y * 100,
});

function fire(scene: Scene, type: string, x: number, y: number): void {
	(scene.canvas as HTMLCanvasElement).dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			cancelable: true,
			pointerId: 1,
			pointerType: "mouse",
			button: 0,
			...client(x, y),
		}),
	);
}

describe("dragging a surfacePoint3D", () => {
	it("moves the point to the surface point under the pointer", () => {
		const host = document.createElement("div");
		document.body.append(host);
		const scene = createScene({ host, units: 10 });
		scenes.push(scene);

		const at = track<PlanePoint>([0.5, 0.4]);
		const moves: PlanePoint[] = [];
		const point = surfacePoint3D.create({
			at,
			draggable: true,
			label: "point",
			stem: false,
			shadow: false,
			onMove: (next) => {
				moves.push(next);
				at.set(next);
			},
		});
		const graph = scene.add(
			surfaceGraph3D.create({
				function: saddle,
				xRange: [-2, 2],
				yRange: [-2, 2],
				resolution: 8,
				children: [point],
			}),
		);
		frames();

		const camera = (
			graph as unknown as { children: { value: Camera3DValue }[] }
		).children[0].value;
		const sceneOf = (x: number, y: number) => {
			const projected = camera
				.ensure()
				.project({ x, y, z: saddle(x, y) }, createProjected());
			if (!projected) throw new Error("behind the eye");
			const origin = camera.origin();
			return { x: origin.x + projected.x, y: origin.y + projected.y };
		};

		const from = sceneOf(0.5, 0.4);
		const to = sceneOf(0.9, 0.1);
		fire(scene, "pointerdown", from.x, from.y);
		// A few moves on the way, as a real drag has.
		for (const t of [0.25, 0.5, 0.75, 1]) {
			fire(
				scene,
				"pointermove",
				from.x + (to.x - from.x) * t,
				from.y + (to.y - from.y) * t,
			);
		}
		fire(scene, "pointerup", to.x, to.y);
		frames();

		expect(moves.length).toBeGreaterThan(0);
		const [x, y] = at.peek();
		expect(x).toBeCloseTo(0.9, 2);
		expect(y).toBeCloseTo(0.1, 2);
	});
});
