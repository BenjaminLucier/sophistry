// @vitest-environment happy-dom
/**
 * `createScene` end to end: the DOM it builds, the whole pipeline (nodes,
 * graph commit, renderer) painting through the scene's view matrix, framing,
 * theme and background, cameras, headless scenes, the idle cost and disposal.
 *
 *
 * happy-dom has no 2D context, so `getContext` is a recorder and frames are
 * run by hand (`test-dom.ts`). What is asserted is the sequence of calls the
 * canvas received: the painted order and the transform it was painted under.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BLUE, parseColor, toCss } from "../color/index.js";
import { track } from "../reactive/index.js";
import { rect } from "../shapes/rect.js";
import { resolveTheme } from "../themes/theme.js";
import { stepFrame } from "../tween/frame-loop.js";
import { frameContext, themeContext } from "./context.js";
import type { Scene } from "./scene.js";
import { createScene, pointerDriver, sceneInternals } from "./scene.js";
import type { Call, DomHarness } from "./test-dom.js";
import { installDom, mountPoint, paintedXs } from "./test-dom.js";

let dom: DomHarness;
const scenes: Scene[] = [];

beforeEach(() => {
	dom = installDom({ width: 1000, height: 500 });
});

afterEach(() => {
	for (const scene of scenes.splice(0)) scene.dispose();
	dom.restore();
});

/** A scene mounted into a fresh element, disposed after the test. */
function mount(options: Parameters<typeof createScene>[0] = {}): Scene {
	const scene = createScene({ host: mountPoint(), ...options });
	scenes.push(scene);
	return scene;
}

/** Runs the queued frames and returns the canvas calls they made. */
function paint(): Call[] {
	dom.takeCalls();
	dom.drain();
	return dom.takeCalls();
}

const unitRect = (x: number, extra: Record<string, unknown> = {}) =>
	rect.create({ center: { x, y: 0 }, width: 1, height: 1, ...extra });

/** The scale of each non-identity view matrix installed, in order. */
const viewScales = (made: Call[]) =>
	made
		.filter(
			(call) =>
				call.op === "setTransform" &&
				(call.args as number[])[0] !== 1 &&
				(call.args as number[])[0] !== 0,
		)
		.map((call) => (call.args as number[])[0] as number);

const fills = (made: Call[]) => made.filter((call) => call.op === "fillRect");
const fillStyles = (made: Call[]) =>
	made
		.filter((call) => call.op === "set:fillStyle")
		.map((call) => call.args[0]);

describe("the DOM a scene builds", () => {
	it("creates a positioned box holding one hidden canvas inside the host", () => {
		const host = mountPoint();
		const scene = createScene({ host });
		scenes.push(scene);
		const box = scene.element as HTMLElement;
		expect(box.parentElement).toBe(host);
		expect(box.tagName).toBe("DIV");
		expect(box.className).toBe("w-full overflow-hidden rounded-xl");
		expect(box.style.position).toBe("relative");
		expect(box.style.width).toBe("100%");
		expect(box.style.overflow).toBe("hidden");
		expect(box.querySelectorAll("canvas").length).toBe(1);
		const canvas = scene.canvas as HTMLCanvasElement;
		expect(canvas.parentElement).toBe(box);
		expect(canvas.getAttribute("aria-hidden")).toBe("true");
		expect(canvas.style.width).toBe("100%");
		expect(canvas.style.height).toBe("100%");
	});

	it("sizes the backing store to the box times devicePixelRatio", () => {
		window.devicePixelRatio = 2;
		const scene = mount();
		expect(scene.size.peek()).toEqual({ width: 2000, height: 1000 });
		expect(scene.dpr.peek()).toBe(2);
		expect(scene.canvas?.width).toBe(2000);
	});

	it("keeps the box's shape where a side would pass the canvas limit", () => {
		window.devicePixelRatio = 2;
		const scene = mount();
		for (const [width, height] of [
			[500, 16384],
			[16384, 4096],
			[32768, 32768],
		] as const) {
			dom.setRect(width, height);
			dom.resizes[0]?.callback([]);
			const size = scene.size.peek();
			expect(Math.max(size.width, size.height)).toBe(16384);
			expect(size.width / size.height).toBeCloseTo(width / height, 6);
			// The density in force, so CSS pixels are still what they are.
			expect(scene.width.peek()).toBeCloseTo(width, 6);
			expect(scene.dpr.peek()).toBeCloseTo(size.height / height, 6);
			// The backing store follows in the next frame's commit, right before its paint.
			paint();
			expect(scene.canvas?.width).toBe(size.width);
			expect(scene.canvas?.height).toBe(size.height);
		}
		dom.setRect(1000, 500);
		dom.resizes[0]?.callback([]);
		expect(scene.dpr.peek()).toBe(2);
		expect(scene.size.peek()).toEqual({ width: 2000, height: 1000 });
	});

	it("takes the devicePixelRatio of a host created detached, as Solid does", () => {
		window.devicePixelRatio = 2;
		// Solid clones elements from template content, whose document has no
		// window in a browser. happy-dom gives it one, so the test pins it to null.
		const detached = document.implementation.createHTMLDocument();
		Object.defineProperty(detached, "defaultView", { get: () => null });
		const host = detached.createElement("div");
		expect(host.ownerDocument.defaultView).toBeNull();
		const scene = createScene({ host });
		scenes.push(scene);
		expect(scene.dpr.peek()).toBe(2);
		expect(scene.size.peek()).toEqual({ width: 2000, height: 1000 });
		mountPoint().append(host);
		window.devicePixelRatio = 3;
		dom.resizes[0]?.callback([]);
		expect(scene.dpr.peek()).toBe(3);
		expect(scene.size.peek()).toEqual({ width: 3000, height: 1500 });
	});

	it("shows nothing at zero size, and is whole once it has one", () => {
		dom.setRect(0, 0);
		const scene = mount({ units: 10 });
		scene.add(unitRect(1));
		expect(viewScales(paint())).toEqual([]);
		dom.setRect(400, 200);
		window.devicePixelRatio = 2;
		dom.resizes[0]?.callback([]);
		const shown = paint();
		expect(scene.canvas?.width).toBe(800);
		expect(scene.canvas?.height).toBe(400);
		expect(new Set(viewScales(shown))).toEqual(new Set([80]));
		expect(paintedXs(shown)).toContain(0.5);
		// Hidden and shown again, at another ratio.
		dom.setRect(0, 0);
		dom.resizes[0]?.callback([]);
		paint();
		dom.setRect(400, 200);
		window.devicePixelRatio = 1;
		dom.resizes[0]?.callback([]);
		expect(new Set(viewScales(paint()))).toEqual(new Set([40]));
		expect(scene.canvas?.width).toBe(400);
	});

	it("a resize, a new pixel ratio and a moving node share one paint", () => {
		const scene = mount({ units: 10 });
		const center = track({ x: 0, y: 0 });
		scene.add(rect.create({ center, width: 1, height: 1 }));
		paint();
		center.set({ x: 2, y: 0 });
		dom.setRect(500, 500);
		window.devicePixelRatio = 2;
		dom.resizes[0]?.callback([]);
		const made = paint();
		expect(fills(made).map((call) => call.args)).toEqual([[0, 0, 1000, 1000]]);
		expect(new Set(viewScales(made))).toEqual(new Set([100]));
		expect(new Set(paintedXs(made))).toEqual(new Set([1.5]));
	});

	it("uses a given canvas and observes its parent", () => {
		const parent = mountPoint();
		const canvas = document.createElement("canvas");
		parent.append(canvas);
		const scene = createScene({ canvas });
		scenes.push(scene);
		expect(scene.canvas).toBe(canvas);
		expect(scene.element).toBe(parent);
		expect(dom.resizes[0]?.targets).toEqual([parent]);
		scene.dispose();
		// A canvas it did not create stays where it was.
		expect(canvas.parentElement).toBe(parent);
	});

	it("re-measures when the devicePixelRatio changes, re-arming the query", () => {
		const queries: { query: string; listeners: Set<() => void> }[] = [];
		window.matchMedia = ((query: string) => {
			const entry = { query, listeners: new Set<() => void>() };
			queries.push(entry);
			return {
				matches: false,
				addEventListener: (_: string, listener: () => void) =>
					entry.listeners.add(listener),
				removeEventListener: (_: string, listener: () => void) =>
					entry.listeners.delete(listener),
			};
		}) as unknown as typeof window.matchMedia;
		const scene = mount();
		const first = queries.find((entry) => entry.query.includes("resolution"));
		expect(first?.query).toBe("(resolution: 1dppx)");
		window.devicePixelRatio = 3;
		for (const listener of [...(first?.listeners ?? [])]) listener();
		expect(scene.dpr.peek()).toBe(3);
		expect(first?.listeners.size).toBe(0);
		expect(queries.at(-1)?.query).toBe("(resolution: 3dppx)");
		scene.dispose();
		expect(queries.at(-1)?.listeners.size).toBe(0);
	});
});

describe("a mounted scene", () => {
	it("paints in tree order for equal z, through the scene's view matrix", () => {
		const scene = mount({ units: 10 });
		scene.add(unitRect(1));
		scene.add(unitRect(2));
		scene.add(unitRect(3));
		const made = paint();
		// Rect outlines start at the lower-left corner: cx - 0.5.
		expect(paintedXs(made)).toEqual([0.5, 1.5, 2.5]);
		expect(viewScales(made).length).toBeGreaterThan(0);
	});

	it("a node inserted later paints where it is placed in the tree", () => {
		const scene = mount({ units: 10 });
		scene.add(unitRect(1));
		const last = scene.add(unitRect(3));
		expect(paintedXs(paint())).toEqual([0.5, 2.5]);
		const middle = scene.root.add(unitRect(2), last);
		expect(paintedXs(paint())).toEqual([0.5, 1.5, 2.5]);
		middle.dispose();
		expect(paintedXs(paint())).toEqual([0.5, 2.5]);
	});

	it("reordering the children reorders painting", () => {
		const scene = mount({ units: 10 });
		const nodes = [1, 2, 3].map((x) => scene.add(unitRect(x)));
		expect(paintedXs(paint())).toEqual([0.5, 1.5, 2.5]);
		const [a, b, c] = nodes;
		scene.root.setChildren([c, a, b] as typeof nodes);
		expect(paintedXs(paint())).toEqual([2.5, 0.5, 1.5]);
	});

	it("z still wins over tree order", () => {
		const scene = mount({ units: 10 });
		scene.add(unitRect(1, { zIndex: 2 }));
		scene.add(unitRect(2));
		scene.add(unitRect(3, { zIndex: 1 }));
		expect(paintedXs(paint())).toEqual([1.5, 2.5, 0.5]);
	});

	it("animating a bound prop repaints with the new geometry", () => {
		const scene = mount({ units: 10 });
		const center = track({ x: 1, y: 0 });
		scene.add(rect.create({ center, width: 1, height: 1 }));
		expect(paintedXs(paint())).toEqual([0.5]);
		center.set({ x: 4, y: 0 });
		expect(paintedXs(paint())).toEqual([3.5]);
	});

	it("zooming repaints the same geometry through a new matrix, without recomputing nodes", () => {
		const scene = mount({ units: 10 });
		scene.add(unitRect(1));
		const first = paint();
		const graph = sceneInternals(scene)?.graph;
		const refreshes = graph?.stats.refreshes;
		scene.setView({ units: 5 });
		const second = paint();
		expect(paintedXs(second)).toEqual(paintedXs(first));
		expect(viewScales(second)[0]).toBeCloseTo(
			(viewScales(first)[0] ?? 0) * 2,
			9,
		);
		expect(graph?.stats.refreshes).toBe(refreshes);
	});

	it("a bound units track zooms", () => {
		const units = track(10);
		const scene = mount({ units });
		scene.add(unitRect(1));
		const first = paint();
		units.set(20);
		expect(viewScales(paint())[0]).toBeCloseTo(
			(viewScales(first)[0] ?? 0) / 2,
			9,
		);
		scene.setView({ units: 5 });
		units.set(40); // unbound by the plain value
		expect(scene.frame.peek().maxX).toBe(2.5);
	});
});

describe("framing", () => {
	it("frame is units wide about center, as tall as the canvas aspect makes it", () => {
		const scene = mount({ units: 10, center: { x: 1, y: 2 } });
		// 1000 x 500 canvas: 10 units wide, 5 tall.
		expect(scene.frame.peek()).toEqual({
			minX: -4,
			minY: -0.5,
			maxX: 6,
			maxY: 4.5,
		});
		expect(scene.add(unitRect(0)).context(frameContext)).toBe(scene.frame);
		const seen: number[] = [];
		const stop = scene.frame.subscribe(() =>
			seen.push(scene.frame.peek().maxX),
		);
		scene.setView({ center: { x: 0, y: 0 } });
		expect(seen.at(-1)).toBe(5);
		stop();
	});

	it("canonical view maps scene units to device pixels", () => {
		const scene = mount({ units: 10 });
		const view = scene.canonicalView.peek();
		// 100 px per unit, origin at the centre, y up.
		expect(view.a).toBe(100);
		expect(view.d).toBe(-100);
		expect(view.e).toBe(500);
		expect(view.f).toBe(250);
		scene.setView({ yUp: false });
		expect(scene.canonicalView.peek().d).toBe(100);
	});
});

describe("view region", () => {
	const region = { minX: 2, maxX: 12, minY: -1, maxY: 4 };

	it("shows exactly the region when the canvas has its proportions", () => {
		// 1000 x 500 is 2:1, the region 10 x 5.
		const scene = mount({ view: region });
		expect(scene.frame.peek()).toEqual({
			minX: 2,
			minY: -1,
			maxX: 12,
			maxY: 4,
		});
		const view = scene.canonicalView.peek();
		expect(view.a).toBe(100);
		expect(view.e).toBe(500 - 700);
	});

	it("takes the box's aspect from the region unless an aspect says otherwise", () => {
		const scene = mount({ view: { minX: 0, maxX: 4, minY: 0, maxY: 2 } });
		expect(
			Number.parseFloat(scene.element?.style.aspectRatio ?? ""),
		).toBeCloseTo(2);
		const given = mount({
			view: { minX: 0, maxX: 4, minY: 0, maxY: 2 },
			aspect: 1,
		});
		expect(Number.parseFloat(given.element?.style.aspectRatio ?? "")).toBe(1);
	});

	it("keeps the whole region visible, centred, when the canvas is wider or taller", () => {
		// A 2:1 canvas showing a 5 x 10 region: the height governs, the width grows.
		const tall = mount({ view: { minX: 0, maxX: 5, minY: 0, maxY: 10 } });
		const frame = tall.frame.peek();
		expect(frame.maxY - frame.minY).toBeCloseTo(10);
		expect(frame.maxX - frame.minX).toBeCloseTo(20);
		expect((frame.minX + frame.maxX) / 2).toBeCloseTo(2.5);
		expect((frame.minY + frame.maxY) / 2).toBeCloseTo(5);
		// A 2:1 canvas showing a 40 x 5 region: the width governs, the height grows.
		const wide = mount({ view: { minX: 0, maxX: 40, minY: 0, maxY: 5 } });
		const box = wide.frame.peek();
		expect(box.maxX - box.minX).toBeCloseTo(40);
		expect(box.maxY - box.minY).toBeCloseTo(20);
		expect((box.minY + box.maxY) / 2).toBeCloseTo(2.5);
	});

	it("is replaced by units or center set later, and replaces them when set", () => {
		const scene = mount({ view: region });
		scene.setView({ units: 10 });
		expect(scene.frame.peek()).toEqual({
			minX: -5,
			minY: -2.5,
			maxX: 5,
			maxY: 2.5,
		});
		scene.setView({ region });
		expect(scene.frame.peek()).toEqual({
			minX: 2,
			minY: -1,
			maxX: 12,
			maxY: 4,
		});
		scene.setView({ center: { x: 0, y: 0 } });
		expect(scene.frame.peek().minX).toBe(-5);
	});

	it("follows a bound region, repainting without recomputing nodes", () => {
		const shown = track(region);
		const scene = mount({ view: shown });
		scene.add(unitRect(3));
		const first = paint();
		shown.set({ minX: 0, maxX: 5, minY: 0, maxY: 2.5 });
		expect(scene.frame.peek()).toEqual({
			minX: 0,
			minY: 0,
			maxX: 5,
			maxY: 2.5,
		});
		expect(viewScales(paint())[0]).toBeCloseTo(
			(viewScales(first)[0] ?? 0) * 2,
			9,
		);
	});

	it("ignores units and center while a region is shown", () => {
		const scene = mount({ view: region, units: 3, center: { x: 9, y: 9 } });
		expect(scene.frame.peek()).toEqual({
			minX: 2,
			minY: -1,
			maxX: 12,
			maxY: 4,
		});
	});

	it("is the same region with y down, the lower number still minY", () => {
		const scene = mount({ view: region, yUp: false });
		expect(scene.frame.peek()).toEqual({
			minX: 2,
			minY: -1,
			maxX: 12,
			maxY: 4,
		});
		expect(scene.canonicalView.peek().d).toBe(100);
	});
});

describe("theme and background", () => {
	it("fills the whole canvas with the theme background by default", () => {
		const scene = mount({ palette: "catppuccin", mode: "dark" });
		scene.add(unitRect(0));
		const made = paint();
		expect(fills(made)[0]?.args).toEqual([0, 0, 1000, 500]);
		expect(fillStyles(made)[0]).toBe("#1e1e2e");
	});

	it('"transparent" clears without filling, so the canvas keeps its alpha', () => {
		const scene = mount({ background: "transparent" });
		scene.add(unitRect(0));
		const made = paint();
		expect(made.some((call) => call.op === "clearRect")).toBe(true);
		expect(fills(made)).toEqual([]);
	});

	it("accepts a Color object and a CSS string, and changes", () => {
		const scene = mount({ background: parseColor(BLUE), mode: "dark" });
		scene.add(unitRect(0));
		expect(fillStyles(paint())[0]).toBe(toCss(parseColor(BLUE)));
		scene.setBackground("theme");
		expect(fillStyles(paint())[0]).toBe("#1e1e2e");
	});

	it("provides the theme to nodes and follows setTheme", () => {
		const scene = mount({ mode: "dark" });
		const node = scene.add(unitRect(0));
		expect(node.context(themeContext)).toBe(resolveTheme({ mode: "dark" }));
		scene.setTheme({ mode: "light" });
		scene.commit();
		expect(node.context(themeContext)).toBe(resolveTheme({ mode: "light" }));
		expect(scene.theme.peek()).toBe(resolveTheme({ mode: "light" }));
	});

	it("follows the page's colour mode when the theme is the default", async () => {
		document.documentElement.dataset.mode = "dark";
		const scene = mount();
		// The attribute observer is a MutationObserver: its records arrive on a microtask.
		document.documentElement.dataset.mode = "light";
		await Promise.resolve();
		expect(scene.theme.peek()).toBe(resolveTheme({ mode: "light" }));
		document.documentElement.dataset.mode = "dark";
		await Promise.resolve();
		expect(scene.theme.peek()).toBe(resolveTheme({ mode: "dark" }));
	});
});

describe("cameras", () => {
	const clipLefts = (made: Call[]) =>
		made
			.filter((call) => call.op === "rect")
			.map((call) => call.args[0] as number);

	it("layers cameras in creation order, including one added later", () => {
		const scene = mount({ units: 10 });
		scene.add(unitRect(1));
		scene.addCamera({ viewport: { x: 0, y: 0, width: 0.5, height: 1 } });
		const right = scene.addCamera({
			viewport: { x: 0.75, y: 0, width: 0.25, height: 1 },
		});
		expect(clipLefts(paint())).toEqual([0, 750]);
		scene.addCamera({ viewport: { x: 0.5, y: 0, width: 0.25, height: 1 } });
		expect(clipLefts(paint())).toEqual([0, 750, 500]);
		right.dispose();
		expect(clipLefts(paint())).toEqual([0, 500]);
		expect(scene.element?.querySelectorAll("canvas").length).toBe(1);
	});

	it("an empty camera list is the plain single-view case", () => {
		const scene = mount();
		expect(scene.cameraViews.peek()).toEqual([]);
		const camera = scene.addCamera({ units: 4 });
		expect(scene.cameraViews.peek().map((view) => view.units)).toEqual([4]);
		camera.dispose();
		expect(scene.cameraViews.peek()).toEqual([]);
	});

	it("a transparent scene leaves its cameras' viewports unfilled", () => {
		const scene = mount({ background: "transparent" });
		scene.addCamera({ viewport: { x: 0, y: 0, width: 0.5, height: 1 } });
		scene.addCamera({
			viewport: { x: 0.5, y: 0, width: 0.5, height: 1 },
			background: BLUE,
		});
		scene.add(unitRect(0));
		const made = paint();
		// Only the second camera, which asked for a fill of its own, paints one.
		expect(fills(made).map((call) => call.args)).toEqual([[500, 0, 500, 500]]);
		expect(fillStyles(made)[0]).toBe(BLUE);
	});
});

describe("a headless scene", () => {
	it("touches no DOM, commits and reports its frame", () => {
		const before = document.body.innerHTML;
		const scene = createScene({ units: 8, size: { width: 800, height: 200 } });
		scenes.push(scene);
		expect(scene.headless).toBe(true);
		expect(scene.canvas).toBeNull();
		expect(scene.element).toBeNull();
		expect(document.body.innerHTML).toBe(before);
		expect(dom.resizes.length + dom.intersections.length).toBe(0);
		const node = scene.add(unitRect(1));
		expect(scene.commit()).toBe(true);
		expect(scene.snapshot().map((spec) => spec.id)).toEqual([node.id]);
		expect(scene.commit()).toBe(false);
		// 800 x 200 at 8 units: 2 units tall.
		expect(scene.frame.peek()).toEqual({
			minX: -4,
			minY: -1,
			maxX: 4,
			maxY: 1,
		});
		expect(sceneInternals(scene)?.renderer).toBeNull();
	});

	it("without a size takes the frame's height from aspect", () => {
		const scene = createScene({ headless: true, units: 16, aspect: 2 });
		scenes.push(scene);
		expect(scene.frame.peek()).toEqual({
			minX: -8,
			minY: -4,
			maxX: 8,
			maxY: 4,
		});
	});

	it("commits in the frame loop too", () => {
		const scene = createScene();
		scenes.push(scene);
		const node = scene.add(unitRect(1));
		stepFrame(0);
		expect(scene.snapshot().map((spec) => spec.id)).toEqual([node.id]);
	});
});

describe("cost and cleanup", () => {
	it("a scene with nothing dirty does no commit or paint work per frame", () => {
		const scene = mount();
		scene.add(unitRect(1));
		paint();
		const graph = sceneInternals(scene)?.graph;
		const stats = { ...graph?.stats };
		expect(dom.queue.length).toBe(0);
		// Frames caused by something else (here, by hand) find nothing to do.
		dom.takeCalls();
		stepFrame(5000);
		stepFrame(5016);
		expect(dom.takeCalls()).toEqual([]);
		expect(graph?.stats).toEqual(stats);
	});

	it("dispose removes the box, every observer, frame participant and subscription", () => {
		const units = track(10);
		const scene = createScene({ host: mountPoint(), units });
		const camera = track({ x: 0, y: 0 });
		scene.addCamera({ center: camera });
		const node = scene.add(unitRect(1));
		paint();
		let extension = 0;
		sceneInternals(scene)?.onDispose(() => extension++);
		scene.dispose();
		expect(extension).toBe(1);
		expect(document.querySelectorAll("canvas").length).toBe(0);
		expect(dom.resizes.every((observer) => observer.disconnected)).toBe(true);
		expect(dom.intersections.every((observer) => observer.disconnected)).toBe(
			true,
		);
		expect(node.disposed).toBe(true);
		// Nothing listens any more: writes request no frame and paint nothing.
		dom.takeCalls();
		units.set(20);
		camera.set({ x: 1, y: 1 });
		expect(dom.queue.length).toBe(0);
		stepFrame(9000);
		expect(dom.takeCalls()).toEqual([]);
		scene.dispose();
	});

	it("dispose aborts the scene's runs", async () => {
		const scene = mount();
		const x = track(0);
		const run = scene.play({ duration: 10, seek: (t: number) => x.set(t) });
		scene.dispose();
		expect(await run).toBe("aborted");
	});
});

describe("pointerDriver", () => {
	it("is the scene's driver, and null for a headless scene", () => {
		const scene = mount();
		expect(pointerDriver(scene)).not.toBeNull();
		expect(pointerDriver(scene)).toBe(sceneInternals(scene)?.driver);
		const headless = createScene({ headless: true, units: 8, aspect: 2 });
		scenes.push(headless);
		expect(pointerDriver(headless)).toBeNull();
	});
});

describe("figure label and description", () => {
	it("names the box a figure and describes it by a hidden element", () => {
		const scene = mount({
			label: "Parabola",
			description: "Crosses the x-axis at 2.",
		});
		const box = scene.element as HTMLElement;
		expect(box.getAttribute("role")).toBe("figure");
		expect(box.getAttribute("aria-label")).toBe("Parabola");
		const described = box.getAttribute("aria-describedby") as string;
		const text = box.ownerDocument.getElementById(described);
		expect(text?.textContent).toBe("Crosses the x-axis at 2.");
		expect(text?.parentElement).toBe(box);
		expect(scene.canvas?.getAttribute("aria-hidden")).toBe("true");
	});

	it("adds nothing without either", () => {
		const box = mount().element as HTMLElement;
		expect(box.hasAttribute("role")).toBe(false);
		expect(box.hasAttribute("aria-label")).toBe(false);
		expect(box.hasAttribute("aria-describedby")).toBe(false);
	});

	it("updates and removes both live", () => {
		const scene = mount({ label: "A" });
		const box = scene.element as HTMLElement;
		expect(box.hasAttribute("aria-describedby")).toBe(false);
		scene.setLabel("B");
		scene.setDescription("About B");
		expect(box.getAttribute("aria-label")).toBe("B");
		const id = box.getAttribute("aria-describedby") as string;
		scene.setDescription("More");
		expect(box.getAttribute("aria-describedby")).toBe(id);
		expect(box.ownerDocument.getElementById(id)?.textContent).toBe("More");
		scene.setLabel(undefined);
		expect(box.getAttribute("role")).toBe("figure");
		scene.setDescription(undefined);
		expect(box.hasAttribute("role")).toBe(false);
		expect(box.ownerDocument.getElementById(id)).toBeNull();
		expect(box.hasAttribute("aria-describedby")).toBe(false);
	});

	it("gives two scenes distinct description ids", () => {
		const a = mount({ description: "a" }).element as HTMLElement;
		const b = mount({ description: "b" }).element as HTMLElement;
		expect(a.getAttribute("aria-describedby")).not.toBe(
			b.getAttribute("aria-describedby"),
		);
	});

	it("leaves a headless scene alone", () => {
		const scene = createScene({ headless: true, label: "x" });
		scene.setDescription("y");
		expect(scene.element).toBeNull();
		scene.dispose();
	});
});
