/**
 * `createLatex` / `mathTex` / `mathTransform` on the framework-free scene
 * graph: a formula is absent until its outline lands (its siblings draw at
 * once), the previous formula stays up while a new one loads, `ready()`
 * waits for the current props, and failures reach `onError` or the next
 * commit. Run against headless scenes. KaTeX cannot
 * lay anything out outside a browser, so `latexOutline` is a controllable
 * fake.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { valueTo } from "../anim/move.js";
import { play } from "../anim/timeline.js";
import { axes } from "../coords/axes.js";
import { writeLagRatio, writePhase } from "../geometry/write-phase.js";
import { derive, track } from "../reactive/track.js";
import type { Scene } from "../scene/scene.js";
import { createScene } from "../scene/scene.js";
import { text } from "../scene/text.js";
import type { ContainerNode } from "../scene/types.js";
import { circle } from "../shapes/circle.js";
import { plainShapeSpec } from "../spec/bake.js";
import { NO_SHIFT, shiftBy } from "../spec/layout.js";
import type { ShapeSpec } from "../spec/types.js";
import { roles } from "../themes/roles.js";
import { resolveTheme } from "../themes/theme.js";
import { createClock } from "../tween/clock.js";
import type { LatexOutline } from "./outline.js";
import { OUTLINE_RATIO } from "./outline-stroke.js";

interface Deferred {
	tex: string;
	resolve: () => void;
	reject: (error: unknown) => void;
}

let pendingRequests: Deferred[] = [];

/** The CSS colour KaTeX paints a character in, as the measured outline reports it. */
let glyphColors: Record<string, string> = {};

/** How far down a character's box reaches: a prime fills the upper quarter of its line. */
const depthOf = (char: string) => (char === "'" ? 0.25 : 1);

/** One glyph per character, each a unit-wide box, so tests can tell formulas apart by width and part count. */
const fake = (tex: string): LatexOutline => ({
	parts: [...tex].map((char, index) => ({
		kind: "glyph" as const,
		box: { minX: index, minY: 0, maxX: index + 1, maxY: depthOf(char) },
		char,
		color: glyphColors[char],
		polylines: [
			[
				{ x: index, y: 0 },
				{ x: index + 1, y: 0 },
				{ x: index + 1, y: depthOf(char) },
				{ x: index, y: depthOf(char) },
			],
		],
	})),
	width: tex.length,
	height: 1,
	baseline: 0.75,
});

vi.mock("./outline.js", () => ({
	latexOutline: vi.fn(
		(tex: string) =>
			new Promise((resolve, reject) => {
				pendingRequests.push({
					tex,
					resolve: () => resolve(fake(tex)),
					reject,
				});
			}),
	),
}));

import { createLatex } from "./latex.js";
import { MathTexNode, mathTex } from "./math-tex.js";
import { mathTransform } from "./math-transform.js";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Settles the oldest unsettled request for `tex`. */
async function land(tex: string) {
	const index = pendingRequests.findIndex((request) => request.tex === tex);
	expect(index, `request for ${tex}`).toBeGreaterThanOrEqual(0);
	pendingRequests.splice(index, 1)[0]?.resolve();
	await tick();
}

/** Fails the oldest unsettled request for `tex`. */
async function fail(tex: string, error: unknown = new Error("boom")) {
	const index = pendingRequests.findIndex((request) => request.tex === tex);
	expect(index, `request for ${tex}`).toBeGreaterThanOrEqual(0);
	pendingRequests.splice(index, 1)[0]?.reject(error);
	await tick();
}

const theme = resolveTheme({ mode: "dark" });
let scene: Scene;

function shapes(): ShapeSpec[] {
	scene.commit();
	return scene
		.snapshot()
		.filter((spec): spec is ShapeSpec => spec.kind === "shape");
}

beforeEach(() => {
	pendingRequests = [];
	glyphColors = {};
	scene = createScene({
		headless: true,
		size: { width: 800, height: 450 },
		units: 10,
		theme,
	});
});
afterEach(() => {
	scene.dispose();
	vi.restoreAllMocks();
});

/** A shape spec's box, from its polylines. */
function boxOf(spec: ShapeSpec) {
	const points = spec.polylines.flat();
	return {
		minX: Math.min(...points.map((p) => p.x)),
		maxX: Math.max(...points.map((p) => p.x)),
		minY: Math.min(...points.map((p) => p.y)),
		maxY: Math.max(...points.map((p) => p.y)),
	};
}

describe("createLatex", () => {
	it("is null until the outline lands, then the placed formula", async () => {
		const placed = createLatex("x");
		const stale = vi.fn();
		placed.subscribe(stale);
		expect(placed.peek()).toBeNull();
		expect(placed.pending()).toBe(true);
		await land("x");
		expect(stale).toHaveBeenCalled();
		expect(placed.peek()?.width).toBe(1);
		expect(placed.status.peek()).toBe("ready");
		placed.dispose();
	});

	it("keeps the previous formula readable and reports pending while a new one loads", async () => {
		const tex = track("ab");
		const placed = createLatex(tex);
		await land("ab");
		expect(placed.peek()?.width).toBe(2);
		expect(placed.pending()).toBe(false);

		tex.set("abcd");
		expect(placed.pending()).toBe(true);
		expect(placed.peek()?.width).toBe(2); // stale stays up
		await land("abcd");
		expect(placed.peek()?.width).toBe(4);
		expect(placed.pending()).toBe(false);
		placed.dispose();
	});

	it("ready() waits for the formula", async () => {
		const placed = createLatex("abc");
		let width = 0;
		const done = placed.ready().then(() => {
			width = placed.peek()?.width ?? -1;
		});
		await tick();
		expect(width).toBe(0);
		await land("abc");
		await done;
		expect(width).toBe(3);
		placed.dispose();
	});

	it("sends a rejection to onError, error() and ready()", async () => {
		const onError = vi.fn();
		const placed = createLatex("\\bad", { onError });
		const outcome = placed.ready().then(
			() => "ok",
			(error: unknown) => String(error),
		);
		await fail("\\bad");
		expect(onError).toHaveBeenCalledTimes(1);
		expect(onError.mock.calls[0]?.[1]).toBe("\\bad");
		expect(String(placed.error())).toContain("boom");
		expect(placed.status.peek()).toBe("failed");
		expect(placed.peek()).toBeNull();
		expect(await outcome).toContain("boom");
		placed.dispose();
	});

	it("a superseded request's failure is not reported", async () => {
		const onError = vi.fn();
		const tex = track("\\bad");
		const placed = createLatex(tex, { onError });
		tex.set("ok");
		placed.peek();
		await fail("\\bad");
		await land("ok");
		expect(onError).not.toHaveBeenCalled();
		expect(placed.peek()?.width).toBe(2);
		placed.dispose();
	});

	it("changing fontSize re-places without typesetting again", async () => {
		const options = track({ fontSize: 1 });
		const placed = createLatex("ab", options);
		await land("ab");
		options.set({ fontSize: 3 });
		expect(placed.peek()?.width).toBe(6);
		expect(pendingRequests).toHaveLength(0);
		placed.dispose();
	});

	it("takes a formula already typeset synchronously", async () => {
		const first = createLatex("ab");
		await land("ab");
		// The fake answers each call with a new promise; share the settled one
		// as the real outline cache does.
		const { latexOutline } = await import("./outline.js");
		const shared = Promise.resolve(fake("ab"));
		vi.mocked(latexOutline)
			.mockReturnValueOnce(shared)
			.mockReturnValueOnce(shared);
		const warm = createLatex("ab");
		await warm.ready();
		warm.dispose();
		const again = createLatex("ab");
		expect(again.pending()).toBe(false);
		expect(again.peek()?.width).toBe(2);
		first.dispose();
		again.dispose();
	});

	it("ready() rejects with an AbortError once disposed", async () => {
		const placed = createLatex("ab");
		const outcome = placed.ready().then(
			() => "resolved",
			(error: DOMException) => error.name,
		);
		placed.dispose();
		expect(await outcome).toBe("AbortError");
	});
});

describe("mathTex doubled backslash", () => {
	it("warns in development when a command's backslash is doubled", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		scene.add(mathTex.create({ tex: "\\\\frac{a}{b}" }));
		scene.commit();
		await tick();
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]?.[0])).toContain("doubled backslash");
	});

	it("stays quiet for a matrix whose rows start with a letter", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		scene.add(
			mathTex.create({
				tex: String.raw`\begin{pmatrix}a&b\\c&d\end{pmatrix}`,
			}),
		);
		scene.commit();
		await tick();
		expect(warn).not.toHaveBeenCalled();
	});

	it("stays quiet for a line break and for a single backslash", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		scene.add(mathTex.create({ tex: "a \\\\ b" }));
		scene.add(mathTex.create({ tex: "\\alpha" }));
		scene.commit();
		await tick();
		expect(warn).not.toHaveBeenCalled();
	});
});

describe("mathTex", () => {
	it("does not blank the scene: siblings draw while the formula loads", async () => {
		const warn = vi.spyOn(console, "warn");
		const error = vi.spyOn(console, "error");
		scene.add(circle.create({ radius: 1 }));
		const formula = scene.add(mathTex.create({ tex: "ab" }));
		expect(formula).toBeInstanceOf(MathTexNode);
		expect(shapes()).toHaveLength(1);
		expect(formula.pending()).toBe(true);
		let ready = false;
		void formula.ready().then(() => {
			ready = true;
		});
		await tick();
		expect(ready).toBe(false);
		await land("ab");
		expect(ready).toBe(true);
		expect(formula.pending()).toBe(false);
		expect(formula.placed()?.width).toBe(2);
		expect(shapes()).toHaveLength(2);
		expect(warn).not.toHaveBeenCalled();
		expect(error).not.toHaveBeenCalled();
	});

	it("keeps the old formula up while tex changes, and reports each typeset", async () => {
		const typeset: number[] = [];
		const tex = track("ab");
		const formula = scene.add(
			mathTex.create({
				tex,
				onTypeset: (placed) => typeset.push(placed.width),
			}),
		);
		scene.commit();
		await land("ab");
		expect(typeset).toEqual([2]);
		const before = shapes()[0];
		expect(before?.write?.pieces).toEqual([0, 1]);

		tex.set("abcd");
		expect(formula.pending()).toBe(false); // not yet pulled
		scene.commit();
		expect(formula.pending()).toBe(true);
		expect(shapes()[0]).toBe(before);
		expect(formula.placed()?.width).toBe(2);
		await land("abcd");
		expect(formula.pending()).toBe(false);
		expect(typeset).toEqual([2, 4]);
		expect(shapes()[0]?.write?.pieces).toEqual([0, 1, 2, 3]);
	});

	it("status, bound to a prop, tracks the wait", async () => {
		const tex = track("ab");
		const formula = mathTex.create({ tex });
		formula.set(
			"opacity",
			derive(formula.status, (status) => (status === "pending" ? 0.4 : 1)),
		);
		scene.add(formula);
		scene.commit();
		await land("ab");
		expect(shapes()[0]?.style.opacity).toBe(1);
		tex.set("abc");
		scene.commit();
		expect(shapes()[0]?.style.opacity).toBe(0.4);
		await land("abc");
		expect(shapes()[0]?.style.opacity).toBe(1);
	});

	it("writes glyph by glyph: one piece per part, the outline sized by fontSize", async () => {
		const progress = track(0.5);
		scene.add(mathTex.create({ tex: "abc", fontSize: 2, progress }));
		scene.commit();
		await land("abc");
		const [spec] = shapes();
		expect(spec?.progress).toBe(0.5);
		expect(spec?.write?.pieces).toEqual([0, 1, 2]);
		expect(spec?.write?.lagRatio).toBe(writeLagRatio(3));
		// Specs are in scene units: the formula's own size, unscaled.
		expect(spec?.write?.outlineWidth).toBeCloseTo(2 * OUTLINE_RATIO);
		progress.set(1);
		expect(shapes()[0]?.progress).toBe(1);
	});

	it("is fill alone in the theme foreground by default", async () => {
		scene.add(mathTex.create({ tex: "a" }));
		scene.commit();
		await land("a");
		const style = shapes()[0]?.style;
		expect(style?.fill).toBe(theme.palette.foreground);
		expect(style?.strokeWidth).toBe(0);
	});

	it("re-places on a new fontSize without typesetting again", async () => {
		const formula = scene.add(mathTex.create({ tex: "ab" }));
		scene.commit();
		await land("ab");
		const typeset = vi.fn();
		formula.update({ fontSize: 2, onTypeset: typeset });
		scene.commit();
		expect(pendingRequests).toHaveLength(0);
		expect(formula.placed()?.width).toBe(4);
		expect(typeset).toHaveBeenCalledTimes(1);
	});

	it("partFill colours parts, one shape each, written as the whole would be", async () => {
		const progress = track(0.4);
		const formula = scene.add(
			mathTex.create({
				tex: "xyz",
				progress,
				fill: "white",
				partFill: { x: "gold", z: "tomato" },
			}),
		);
		scene.commit();
		await land("xyz");
		const specs = shapes();
		expect(specs.map((spec) => spec.style.fill)).toEqual([
			"gold",
			"white",
			"tomato",
		]);
		specs.forEach((spec, index) => {
			const phase = writePhase(0.4, index, 3);
			// A lone piece's write phase is its own progress.
			const own = writePhase(spec.progress, 0, 1);
			expect(own.border).toBeCloseTo(phase.border);
			expect(own.fill).toBeCloseTo(phase.fill);
		});

		// Back to one node once the colouring goes.
		formula.set("partFill", undefined);
		expect(shapes()).toHaveLength(1);
		expect(shapes()[0]?.progress).toBe(0.4);
	});

	it("a part coloured by \\textcolor takes that colour, one shape per part", async () => {
		glyphColors = { b: "rgb(255, 0, 0)" };
		scene.add(mathTex.create({ tex: "abc", fill: "white" }));
		scene.commit();
		await land("abc");
		expect(shapes().map((spec) => spec.style.fill)).toEqual([
			"white",
			"rgb(255, 0, 0)",
			"white",
		]);
	});

	it("a theme role from \\textcolor resolves against the scene's theme and follows a switch", async () => {
		// The sentinel for `highlight` (the eighth slot) as read back from the DOM.
		glyphColors = { b: "rgb(250, 80, 7)", c: "rgb(250, 81, 2)" };
		scene.add(mathTex.create({ tex: "abc" }));
		scene.commit();
		await land("abc");
		expect(shapes().map((spec) => spec.style.fill)).toEqual([
			theme.palette.foreground,
			theme.palette.highlight,
			theme.palette.series[2],
		]);
		scene.setTheme({ mode: "light" });
		const light = resolveTheme({ mode: "light" });
		expect(shapes().map((spec) => spec.style.fill)).toEqual([
			light.palette.foreground,
			light.palette.highlight,
			light.palette.series[2],
		]);
	});

	it("partFill wins over a \\textcolor", async () => {
		glyphColors = { a: "rgb(255, 0, 0)" };
		scene.add(mathTex.create({ tex: "ab", partFill: { a: "lime" } }));
		scene.commit();
		await land("ab");
		expect(shapes()[0]?.style.fill).toBe("lime");
	});

	it("partFill as a function sees each part", async () => {
		scene.add(
			mathTex.create({
				tex: "ab",
				partFill: (_part, index) => (index === 1 ? "red" : undefined),
			}),
		);
		scene.commit();
		await land("ab");
		expect(shapes().map((spec) => spec.style.fill)).toEqual([
			theme.palette.foreground,
			"red",
		]);
	});

	it("per-part shapes pivot about the formula's centre, as the whole does", async () => {
		const whole = scene.add(mathTex.create({ tex: "ab", rotation: 0.5, x: 1 }));
		scene.commit();
		await land("ab");
		const parted = scene.add(
			mathTex.create({ tex: "ab", rotation: 0.5, x: 1, partFill: {} }),
		);
		scene.commit();
		await land("ab");
		expect(parted.pending()).toBe(false);
		const [wholeBox, partedBox] = [whole.bounds(), parted.bounds()];
		expect(partedBox?.minX).toBeCloseTo(wholeBox?.minX ?? Number.NaN);
		expect(partedBox?.maxY).toBeCloseTo(wholeBox?.maxY ?? Number.NaN);
	});

	it("parts() and partBounds() locate glyphs in scene units", async () => {
		const formula = scene.add(mathTex.create({ tex: "ab", x: 3 }));
		expect(formula.parts()).toEqual([]);
		expect(formula.partBounds(0)).toBeNull();
		scene.commit();
		await land("ab");
		expect(formula.parts().map((part) => part.char)).toEqual(["a", "b"]);
		expect(formula.partBounds(0)).toEqual({
			minX: 2,
			minY: -0.5,
			maxX: 3,
			maxY: 0.5,
		});
		expect(formula.partBounds(1)?.maxX).toBe(4);
		expect(formula.partBounds(2)).toBeNull();
		expect(formula.bounds()).toEqual({
			minX: 2,
			minY: -0.5,
			maxX: 4,
			maxY: 0.5,
		});
	});

	it("with onError, contains a failure and reports it", async () => {
		const onError = vi.fn();
		scene.add(circle.create({ radius: 1 }));
		const formula = scene.add(mathTex.create({ tex: "\\bad", onError }));
		scene.commit();
		await fail("\\bad");
		expect(onError).toHaveBeenCalledTimes(1);
		expect(onError.mock.calls[0]?.[1]).toBe("\\bad");
		expect(() => scene.commit()).not.toThrow();
		expect(shapes()).toHaveLength(1);
		expect(formula.status.peek()).toBe("failed");
	});

	it("without onError, rethrows the failure from the next commit, once", async () => {
		const formula = scene.add(mathTex.create({ tex: "\\bad" }));
		scene.commit();
		await fail("\\bad");
		expect(() => scene.commit()).toThrow("boom");
		expect(() => scene.commit()).not.toThrow();
		expect(String(formula.error())).toContain("boom");
	});

	it("drops a formula on failure and recovers when a valid tex follows", async () => {
		const onError = vi.fn();
		const tex = track("ok");
		const formula = scene.add(mathTex.create({ tex, onError }));
		scene.commit();
		await land("ok");
		expect(shapes()).toHaveLength(1);
		tex.set("\\bad");
		scene.commit();
		await fail("\\bad");
		expect(onError).toHaveBeenCalledTimes(1);
		expect(shapes()).toHaveLength(0);

		tex.set("fine");
		scene.commit();
		await land("fine");
		expect(formula.pending()).toBe(false);
		expect(formula.placed()?.width).toBe(4);
		expect(shapes()).toHaveLength(1);
		expect(onError).toHaveBeenCalledTimes(1);
	});

	it("ready() called right after tex changes waits for the new formula", async () => {
		const formula = scene.add(mathTex.create({ tex: "ab" }));
		scene.commit();
		await land("ab");
		await formula.ready();

		formula.set("tex", "abc");
		// No commit in between: the stale formula must not satisfy it.
		let settled = false;
		void formula.ready().then(() => {
			settled = true;
		});
		await tick();
		expect(settled).toBe(false);
		scene.commit();
		await land("abc");
		expect(settled).toBe(true);
	});

	it("pending() does not throw after a failure, and ready() rejects", async () => {
		const formula = scene.add(
			mathTex.create({ tex: "\\bad", onError: () => {} }),
		);
		const outcome = formula.ready().then(
			() => "ok",
			(error: unknown) => String(error),
		);
		scene.commit();
		await fail("\\bad");
		expect(() => formula.pending()).not.toThrow();
		expect(formula.pending()).toBe(false);
		expect(await outcome).toContain("boom");
	});

	it("ready() waiters reject with an AbortError when the node is disposed", async () => {
		const formula = scene.add(mathTex.create({ tex: "ab" }));
		scene.commit();
		const outcome = formula.ready().then(
			() => "resolved",
			(error: DOMException) => error.name,
		);
		formula.dispose();
		expect(await outcome).toBe("AbortError");
		// A late answer lands nowhere.
		await land("ab");
		expect(shapes()).toHaveLength(0);
	});

	it("forwards pointer handlers to its outline", async () => {
		const onTap = vi.fn();
		const formula = scene.add(mathTex.create({ tex: "a", onTap }));
		scene.commit();
		await land("a");
		scene.commit();
		const outline = formula.children[0];
		expect(outline?.get("onTap" as never)).toBe(onTap);
		const next = vi.fn();
		formula.set("onTap", next);
		scene.commit();
		expect(formula.children[0]?.get("onTap" as never)).toBe(next);
	});

	it("emits the spec a plain single shape would", async () => {
		scene.add(mathTex.create({ tex: "ab", progress: 0.3 }));
		scene.commit();
		await land("ab");
		const spec = plainShapeSpec(shapes()[0] as ShapeSpec);
		expect(spec.closed).toBe(true);
		expect(spec.polylines).toHaveLength(2);
		expect(spec.write?.pieces).toEqual([0, 1]);
	});
});

describe("mathTransform", () => {
	it("reports a failed formula to onError once", async () => {
		const onError = vi.fn();
		scene.add(mathTransform.create({ from: "ab", to: "\\bad", onError }));
		scene.commit();
		await fail("\\bad");
		expect(onError).toHaveBeenCalledTimes(1);
		expect(onError.mock.calls[0]?.[1]).toBe("\\bad");
		expect(() => scene.commit()).not.toThrow();
	});

	it("draws nothing until both formulas are typeset, and holds when one changes", async () => {
		const to = track("cd");
		const morph = scene.add(mathTransform.create({ from: "ab", to, blend: 1 }));
		scene.commit();
		expect(morph.pending()).toBe(true);
		await land("ab");
		expect(morph.pending()).toBe(true); // `to` still outstanding
		expect(shapes()).toHaveLength(0);
		await land("cd");
		expect(morph.pending()).toBe(false);
		const held = shapes();
		expect(held.length).toBeGreaterThan(0);

		to.set("efg");
		scene.commit();
		expect(morph.pending()).toBe(true);
		expect(shapes()).toEqual(held);
		await land("efg");
		expect(morph.pending()).toBe(false);
		expect(
			morph.morphedParts().filter((part) => part.opacity > 0),
		).toHaveLength(3);
	});

	it("blend samples the morph, keeping one path per part across the run", async () => {
		const blend = track(0);
		const morph = scene.add(
			mathTransform.create({ from: "ab", to: "ba", blend }),
		);
		scene.commit();
		await land("ab");
		await land("ba");
		await morph.ready();
		scene.commit();
		const wrapper = morph.children[0];
		const paths = [...(wrapper as ContainerNode).children];
		expect(paths).toHaveLength(2);
		const startBox = morph.bounds();
		blend.set(0.5);
		scene.commit();
		expect([...(wrapper as ContainerNode).children]).toEqual(paths);
		blend.set(1);
		scene.commit();
		// The two glyphs swapped places: the formula's box is the same.
		expect(morph.bounds()).toEqual(startBox);
		const parts = morph.morphedParts();
		expect(parts.every((part) => part.role === "moved")).toBe(true);
	});

	it("multiplies opacity into each part's fade and colours parts by role", async () => {
		const morph = scene.add(
			mathTransform.create({
				from: "a",
				to: "b",
				blend: 0,
				opacity: 0.5,
				partFill: (part) => (part.role === "in" ? "lime" : undefined),
			}),
		);
		scene.commit();
		await land("a");
		await land("b");
		scene.commit();
		const parts = morph.morphedParts();
		const specs = shapes();
		expect(specs.length).toBe(parts.length);
		expect(parts.map((part) => part.role).sort()).toEqual(["in", "out"]);
		const incoming = parts.findIndex((part) => part.role === "in");
		expect(specs[incoming]?.style.fill).toBe("lime");
		for (const spec of specs)
			expect(spec.style.opacity).toBeLessThanOrEqual(0.5);
	});
});

describe("mathTex placement", () => {
	// `fake` makes one unit-wide, unit-high glyph per character: "abcd" is a
	// 4 x 1 box centred on the origin.
	const anchors = [
		["center", 0.5, 0.5],
		["left", 0, 0.5],
		["right", 1, 0.5],
		["top", 0.5, 1],
		["bottom", 0.5, 0],
		["top-left", 0, 1],
		["top-right", 1, 1],
		["bottom-left", 0, 0],
		["bottom-right", 1, 0],
	] as const;

	it("puts the named point of the formula's box on `at`, for every anchor", async () => {
		for (const [anchor, fx, fy] of anchors) {
			scene.dispose();
			scene = createScene({
				headless: true,
				size: { width: 800, height: 450 },
				units: 10,
				theme,
			});
			scene.add(mathTex.create({ tex: "abcd", at: { x: 2, y: 1 }, anchor }));
			scene.commit();
			await land("abcd");
			const box = boxOf(shapes()[0] as ShapeSpec);
			expect(box.minX + (box.maxX - box.minX) * fx, anchor).toBeCloseTo(2, 9);
			expect(box.minY + (box.maxY - box.minY) * fy, anchor).toBeCloseTo(1, 9);
		}
	});

	it("takes x and y as the position when there is no `at`", async () => {
		scene.add(mathTex.create({ tex: "abcd", x: 1, y: 1, anchor: "left" }));
		scene.commit();
		await land("abcd");
		expect(boxOf(shapes()[0] as ShapeSpec).minX).toBeCloseTo(1, 9);
	});

	it("`at` alone puts the centre there, and x/y alone still move the centre", async () => {
		scene.add(mathTex.create({ tex: "abcd", at: { x: 3, y: 0 } }));
		scene.add(mathTex.create({ tex: "abcd", x: -3 }));
		scene.commit();
		await land("abcd");
		await land("abcd");
		const [first, second] = shapes();
		const a = boxOf(first as ShapeSpec);
		const b = boxOf(second as ShapeSpec);
		expect((a.minX + a.maxX) / 2).toBeCloseTo(3, 9);
		expect((b.minX + b.maxX) / 2).toBeCloseTo(-3, 9);
	});

	it("a number offset is a gap away from the position; a vector displaces", async () => {
		scene.add(mathTex.create({ tex: "abcd", anchor: "left", offset: 0.1 }));
		scene.add(mathTex.create({ tex: "abcd", anchor: "top", offset: 0.25 }));
		scene.add(
			mathTex.create({ tex: "abcd", anchor: "left", offset: { x: -1, y: 2 } }),
		);
		scene.commit();
		for (let i = 0; i < 3; i++) await land("abcd");
		const [right, below, moved] = shapes().map(boxOf);
		expect(right?.minX).toBeCloseTo(0.1, 9);
		expect(below?.maxY).toBeCloseTo(-0.25, 9);
		expect(moved?.minX).toBeCloseTo(-1, 9);
		expect(((moved?.minY ?? 0) + (moved?.maxY ?? 0)) / 2).toBeCloseTo(2, 9);
	});

	it("draws nothing until the formula lands, then lands already anchored", async () => {
		scene.add(
			mathTex.create({ tex: "abcd", at: { x: 2, y: 0 }, anchor: "left" }),
		);
		expect(shapes()).toHaveLength(0);
		await land("abcd");
		expect(shapes()).toHaveLength(1);
		expect(boxOf(shapes()[0] as ShapeSpec).minX).toBeCloseTo(2, 9);
	});

	it("re-anchors by the new box when the formula is typeset again, with the old one up until then", async () => {
		const formula = scene.add(
			mathTex.create({ tex: "ab", at: { x: 0, y: 0 }, anchor: "left" }),
		);
		scene.commit();
		await land("ab");
		expect(boxOf(shapes()[0] as ShapeSpec).minX).toBeCloseTo(0, 9);
		expect(boxOf(shapes()[0] as ShapeSpec).maxX).toBeCloseTo(2, 9);

		formula.set("tex", "abcdef");
		scene.commit();
		// Still the old formula, still anchored.
		expect(boxOf(shapes()[0] as ShapeSpec).maxX).toBeCloseTo(2, 9);
		await land("abcdef");
		const after = shapes().map(boxOf);
		expect(after).toHaveLength(1);
		expect(after[0]?.minX).toBeCloseTo(0, 9);
		expect(after[0]?.maxX).toBeCloseTo(6, 9);
	});

	it("re-anchors when fontSize changes the box", async () => {
		const formula = scene.add(
			mathTex.create({ tex: "abcd", anchor: "right", at: { x: 5, y: 0 } }),
		);
		scene.commit();
		await land("abcd");
		formula.set("fontSize", 2);
		scene.commit();
		const box = boxOf(shapes()[0] as ShapeSpec);
		expect(box.maxX).toBeCloseTo(5, 9);
		expect(box.maxX - box.minX).toBeCloseTo(8, 9);
	});

	it("follows a Readable `at`, and a change of anchor", async () => {
		const at = track({ x: 0, y: 0 });
		const formula = scene.add(
			mathTex.create({ tex: "abcd", at, anchor: "left" }),
		);
		scene.commit();
		await land("abcd");
		expect(boxOf(shapes()[0] as ShapeSpec).minX).toBeCloseTo(0, 9);
		at.set({ x: 3, y: 1 });
		expect(boxOf(shapes()[0] as ShapeSpec).minX).toBeCloseTo(3, 9);
		formula.set("anchor", "right");
		expect(boxOf(shapes()[0] as ShapeSpec).maxX).toBeCloseTo(3, 9);
		formula.set("anchor", undefined);
		formula.set("at", undefined);
		expect(boxOf(shapes()[0] as ShapeSpec).minX).toBeCloseTo(-2, 9);
	});

	it.each([
		["x", { x: 3 }, { x: 0, y: 1 }],
		["y", { y: 3 }, { x: 0, y: 1 }],
		["rotation", { rotation: Math.PI / 2 }, { x: 1, y: 1 }],
		["scale", { scale: 2 }, { x: 1, y: 1 }],
	] as const)(
		"an anchored formula follows a later %s",
		async (_name, change, start) => {
			const props = { tex: "abcd", anchor: "left", ...start } as const;
			const moved = scene.add(mathTex.create(props));
			scene.add(mathTex.create({ ...props, ...change }));
			scene.commit();
			await land("abcd");
			await land("abcd");
			scene.commit();
			moved.update(change);
			const [after, fresh] = shapes().map(boxOf);
			expect(after).toEqual(fresh);
		},
	);

	it("a tweened x moves an anchored formula every frame, typesetting it once", async () => {
		const clock = createClock({ reducedMotion: "no-preference" });
		scene.dispose();
		scene = createScene({ headless: true, theme, clock });
		const typeset = vi.fn();
		const x = track(0);
		scene.add(
			mathTex.create({ tex: "abcd", anchor: "left", x, onTypeset: typeset }),
		);
		scene.commit();
		await land("abcd");
		scene.commit();
		void play(valueTo(x, 4, { duration: 1, easing: "linear" }), { clock });
		for (const at of [1, 2, 3, 4]) {
			clock.advance(0.25);
			expect(boxOf(shapes()[0] as ShapeSpec).minX).toBeCloseTo(at, 9);
		}
		expect(typeset).toHaveBeenCalledTimes(1);
		expect(pendingRequests).toHaveLength(0);
	});

	it("partBounds follows the anchored position", async () => {
		const formula = scene.add(
			mathTex.create({ tex: "abcd", at: { x: 10, y: 0 }, anchor: "left" }),
		);
		scene.commit();
		await land("abcd");
		const first = formula.partBounds(0);
		expect(first?.minX).toBeCloseTo(10, 9);
	});

	it("keepInside shifts the formula back inside the stage", async () => {
		// units: 10 across a 16:9 stage: x spans -5..5.
		scene.add(
			mathTex.create({
				tex: "abcd",
				at: { x: 4.5, y: 0 },
				anchor: "left",
				keepInside: true,
			}),
		);
		scene.add(
			mathTex.create({
				tex: "abcd",
				at: { x: -9, y: 0 },
				keepInside: { padding: 0.5 },
			}),
		);
		scene.commit();
		await land("abcd");
		await land("abcd");
		const [right, left] = shapes().map(boxOf);
		expect(right?.maxX).toBeCloseTo(5, 6);
		expect(left?.minX).toBeCloseTo(-4.5, 6);
	});

	it("keepInside follows a later place", async () => {
		const formula = scene.add(
			mathTex.create({ tex: "abcd", at: { x: 0, y: 0 }, keepInside: true }),
		);
		scene.commit();
		await land("abcd");
		scene.commit();
		formula.set("place", shiftBy(NO_SHIFT, { x: 20, y: 0 }));
		expect(boxOf(shapes()[0] as ShapeSpec).maxX).toBeCloseTo(5, 6);
	});

	it("keepInside follows the frame when the view moves", async () => {
		scene.add(
			mathTex.create({ tex: "abcd", at: { x: 0, y: 0 }, keepInside: true }),
		);
		scene.commit();
		await land("abcd");
		expect(boxOf(shapes()[0] as ShapeSpec).minX).toBeCloseTo(-2, 6);
		scene.setView({ center: { x: 10, y: 0 } });
		scene.commit();
		expect(boxOf(shapes()[0] as ShapeSpec).minX).toBeCloseTo(5, 6);
	});
});

describe("mathTex halo", () => {
	it("draws a background-coloured outline shape under the formula", async () => {
		scene.add(mathTex.create({ tex: "ab", fontSize: 2, halo: true }));
		scene.commit();
		await land("ab");
		const specs = shapes();
		expect(specs).toHaveLength(2);
		const [halo, glyphs] = specs as [ShapeSpec, ShapeSpec];
		expect(halo.style.stroke).toBe(theme.palette.background);
		expect(halo.style.fill).toBe(theme.palette.background);
		expect(halo.style.strokeWidth).toBeCloseTo(0.5, 9);
		expect(halo.progress).toBe(1);
		expect(glyphs.style.fill).toBe(theme.palette.foreground);
		expect(glyphs.style.strokeWidth).toBe(0);
		expect(halo.polylines).toEqual(glyphs.polylines);
	});

	it("takes its own colour and width, and a role follows the theme", async () => {
		scene.add(
			mathTex.create({ tex: "ab", halo: { color: roles.surface, width: 0.1 } }),
		);
		scene.commit();
		await land("ab");
		let [halo] = shapes();
		expect(halo?.style.stroke).toBe(theme.palette.surface);
		expect(halo?.style.strokeWidth).toBeCloseTo(0.1, 9);
		scene.setTheme({ mode: "light" });
		[halo] = shapes();
		expect(halo?.style.stroke).toBe(
			resolveTheme({ mode: "light" }).palette.surface,
		);
	});

	it("has no halo by default, and comes and goes with the prop", async () => {
		const formula = scene.add(mathTex.create({ tex: "ab" }));
		scene.commit();
		await land("ab");
		expect(shapes()).toHaveLength(1);
		formula.set("halo", true);
		expect(shapes()).toHaveLength(2);
		formula.set("halo", false);
		expect(shapes()).toHaveLength(1);
	});

	it("sits under all the parts of a partFill formula as one shape", async () => {
		scene.add(
			mathTex.create({ tex: "xyz", halo: true, partFill: { x: "gold" } }),
		);
		scene.commit();
		await land("xyz");
		const specs = shapes();
		expect(specs).toHaveLength(4);
		expect(specs[0]?.style.stroke).toBe(theme.palette.background);
		expect(specs.slice(1).map((spec) => spec.style.strokeWidth)).toEqual([
			0, 0, 0,
		]);
	});

	it("moves with the formula and hides while nothing is written", async () => {
		const progress = track(0);
		scene.add(
			mathTex.create({
				tex: "ab",
				at: { x: 2, y: 0 },
				anchor: "left",
				halo: true,
				progress,
			}),
		);
		scene.commit();
		await land("ab");
		expect(shapes().filter((s) => s.style.strokeWidth > 0)).toHaveLength(0);
		progress.set(0.5);
		const [halo, glyphs] = shapes() as [ShapeSpec, ShapeSpec];
		expect(boxOf(halo)).toEqual(boxOf(glyphs));
		expect(boxOf(halo).minX).toBeCloseTo(2, 9);
	});
});

describe("mathTex in axes", () => {
	it("is anchored at the data point its x and y name", async () => {
		const formula = mathTex.create({ tex: "a", x: 10, y: 100 });
		scene.add(
			axes.create({
				xRange: [0, 10],
				yRange: [0, 100],
				width: 10,
				height: 5,
				axis: { numbers: false },
				children: [formula],
			}),
		);
		scene.commit();
		await land("a");
		scene.commit();
		const box = formula.bounds();
		expect((box?.minX ?? 0) + (box?.maxX ?? 0)).toBeCloseTo(10, 6);
		expect((box?.minY ?? 0) + (box?.maxY ?? 0)).toBeCloseTo(5, 6);
		expect(formula.partBounds(0)?.minX).toBeCloseTo(box?.minX ?? 0, 6);
	});

	function inAxes(
		options: { log?: boolean; clip?: boolean },
		formula: MathTexNode,
	) {
		scene.add(
			axes.create({
				xRange: options.log ? [1, 100] : [0, 10],
				yRange: [0, 100],
				xAxis: options.log ? { scale: "log" } : undefined,
				width: 10,
				height: 5,
				axis: { numbers: false },
				clip: options.clip,
				children: [formula],
			}),
		);
		scene.commit();
	}

	it("anchors and offsets from the mapped data point, once (linear)", async () => {
		const formula = mathTex.create({
			tex: "abcd",
			at: { x: 10, y: 100 },
			anchor: "right",
			offset: 0.2,
		});
		inAxes({}, formula);
		await land("abcd");
		scene.commit();
		const box = formula.bounds();
		expect(box?.maxX).toBeCloseTo(5 - 0.2, 6);
		expect(((box?.minY ?? 0) + (box?.maxY ?? 0)) / 2).toBeCloseTo(2.5, 6);
		expect(formula.partBounds(3)?.maxX).toBeCloseTo(5 - 0.2, 6);
		expect(boxOf(shapes().at(-1) as ShapeSpec).maxX).toBeCloseTo(5 - 0.2, 6);
	});

	it("maps through a log axis", async () => {
		const formula = mathTex.create({
			tex: "abcd",
			x: 10,
			y: 0,
			anchor: "bottom-left",
			offset: { x: 0.3, y: 0.1 },
		});
		inAxes({ log: true }, formula);
		await land("abcd");
		scene.commit();
		const box = boxOf(shapes().at(-1) as ShapeSpec);
		expect(box.minX).toBeCloseTo(0.3, 6);
		expect(box.minY).toBeCloseTo(-2.5 + 0.1, 6);
	});

	it("without an anchor, data x/y still move the centre", async () => {
		const formula = mathTex.create({ tex: "abcd", x: 10, y: 100 });
		inAxes({}, formula);
		await land("abcd");
		scene.commit();
		const box = boxOf(shapes().at(-1) as ShapeSpec);
		expect((box.minX + box.maxX) / 2).toBeCloseTo(5, 6);
	});

	it("follows a later x and y, with and without an anchor", async () => {
		for (const anchor of [undefined, "left"] as const) {
			const formula = mathTex.create({ tex: "abcd", x: 2, y: 50, anchor });
			inAxes({}, formula);
			await land("abcd");
			scene.commit();
			formula.update({ x: 6, y: 100 });
			const box = boxOf(shapes().at(-1) as ShapeSpec);
			const at = anchor ? box.minX : (box.minX + box.maxX) / 2;
			expect(at, anchor).toBeCloseTo(1, 6);
			expect((box.minY + box.maxY) / 2, anchor).toBeCloseTo(2.5, 6);
		}
	});

	it("keepInside keeps the formula inside the clipped plotting area", async () => {
		const formula = mathTex.create({
			tex: "abcd",
			at: { x: 10, y: 100 },
			keepInside: true,
		});
		inAxes({}, formula);
		await land("abcd");
		scene.commit();
		const box = boxOf(shapes().at(-1) as ShapeSpec);
		expect(box.maxX).toBeCloseTo(5, 6);
		expect(box.maxY).toBeCloseTo(2.5, 6);
	});
});

describe("drawIn", () => {
	function sceneWithClock() {
		const clock = createClock();
		scene.dispose();
		scene = createScene({
			headless: true,
			size: { width: 800, height: 450 },
			units: 10,
			theme,
			clock,
		});
		return clock;
	}

	it("starts when the formula lands, not when the node is added", async () => {
		const clock = sceneWithClock();
		scene.add(mathTex.create({ tex: "ab", drawIn: { duration: 2 } }));
		scene.commit();
		clock.advance(5);
		expect(shapes()).toHaveLength(0);
		await land("ab");
		expect(shapes()[0]?.progress).toBe(0);
		clock.advance(1);
		expect(shapes()[0]?.progress).toBeCloseTo(0.5);
		clock.advance(1);
		expect(shapes()[0]?.progress).toBe(1);
	});

	it("writes a formula coloured by part over one shared reveal", async () => {
		const clock = sceneWithClock();
		scene.add(
			mathTex.create({
				tex: "xyz",
				partFill: { x: "gold" },
				drawIn: { duration: 2 },
			}),
		);
		scene.commit();
		await land("xyz");
		expect(shapes().map((spec) => spec.progress)).toEqual([0, 0, 0]);
		clock.advance(1);
		const middle = shapes().map((spec) => spec.progress);
		expect(middle[0]).toBeGreaterThan(middle[2] as number);
		clock.advance(1);
		for (const spec of shapes()) expect(spec.progress).toBeCloseTo(1, 9);
	});
});

describe("on a y-down stage", () => {
	beforeEach(() => {
		scene.setView({ yUp: false });
	});
	const box = (index = 0) => boxOf(shapes()[index] as ShapeSpec);

	it("draws a formula upright", async () => {
		scene.add(mathTex.create({ tex: "'", y: 2 }));
		scene.commit();
		await land("'");
		// The prime is at the top of its line, which is the smaller y.
		expect(box()).toMatchObject({ minY: 1.5, maxY: 1.75 });
	});

	it("draws parts, their boxes and a halo upright", async () => {
		const formula = scene.add(
			mathTex.create({ tex: "a'", partFill: { a: "#f00" }, halo: true }),
		);
		scene.commit();
		await land("a'");
		const [halo, letter, prime] = shapes().map(boxOf);
		expect(halo).toMatchObject({ minY: -0.5, maxY: 0.5 });
		expect(letter).toMatchObject({ minY: -0.5, maxY: 0.5 });
		expect(prime).toMatchObject({ minY: -0.5, maxY: -0.25 });
		expect(formula.partBounds(1)).toMatchObject({ minY: -0.5, maxY: -0.25 });
	});

	it("turns a formula over when the stage's orientation changes", async () => {
		scene.add(mathTex.create({ tex: "'" }));
		scene.commit();
		await land("'");
		expect(box()).toMatchObject({ minY: -0.5, maxY: -0.25 });
		scene.setView({ yUp: true });
		expect(box()).toMatchObject({ minY: 0.25, maxY: 0.5 });
	});

	it("anchors by the side seen on screen, as text does", async () => {
		scene.add(mathTex.create({ tex: "a", anchor: "top", offset: 0.25 }));
		scene.add(mathTex.create({ tex: "a", anchor: "bottom", y: 3 }));
		scene.add(
			mathTex.create({ tex: "a", anchor: "center", offset: { x: 0, y: 1 } }),
		);
		scene.commit();
		for (let count = 0; count < 3; count++) await land("a");
		expect(box(0)).toMatchObject({ minY: 0.25, maxY: 1.25 });
		expect(box(1)).toMatchObject({ minY: 2, maxY: 3 });
		expect(box(2)).toMatchObject({ minY: -1.5, maxY: -0.5 });
	});

	it("sets a formula in a line of text on the text's baseline", async () => {
		const formula = mathTex.create({ tex: "a" });
		scene.add(
			text.create({ text: ["H", { inline: formula }], baseline: "alphabetic" }),
		);
		scene.commit();
		await land("a");
		// The baseline is 0.75 down the formula, and at y = 0.
		expect(box()).toMatchObject({ minY: -0.75, maxY: 0.25 });
	});

	it("draws a morph upright at both ends", async () => {
		const blend = track(0);
		scene.add(mathTransform.create({ from: "'", to: "b'", blend }));
		scene.commit();
		await land("'");
		await land("b'");
		const prime = () => box(0);
		expect(prime()).toMatchObject({ minY: -0.5, maxY: -0.25 });
		blend.set(1);
		expect(prime()).toMatchObject({ minY: -0.5, maxY: -0.25 });
	});
});
