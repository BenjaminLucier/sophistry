/**
 * Placing text by an anchor: `anchor` puts one point of the box on `at`,
 * `offset` stands it off, `keepInside` pulls it back on stage, and text
 * placed wholly off stage warns in development. `halo` is the outline behind
 * the glyphs.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bounds } from "../geometry/index.js";
import { track } from "../reactive/index.js";
import {
	anchorAlignment,
	anchorFractions,
	anchorGap,
	anchorShift,
	isOutside,
	keepInsideRegion,
	keepInsideShift,
	TEXT_ANCHORS,
	type TextAnchor,
} from "../spec/anchor.js";
import type { TextSpec } from "../spec/types.js";
import { resolveTheme, roles } from "../themes/index.js";
import { frameContext, themeContext } from "./context.js";
import { SceneGraph } from "./graph.js";
import { group } from "./group.js";
import { text } from "./text.js";

const theme = resolveTheme({ mode: "dark" });
const FRAME: Bounds = { minX: -4, minY: -2, maxX: 4, maxY: 2 };

function manualGraph() {
	const graph = new SceneGraph({ schedule: () => {} });
	const frame = track<Bounds>(FRAME);
	graph.root.provide(themeContext, theme);
	graph.root.provide(frameContext, frame);
	return { graph, frame, commit: () => graph.commit() };
}

/** The box point an anchor names, read off a handle's bounds. */
function pointOf(box: Bounds, anchor: TextAnchor) {
	const { x, y } = anchorFractions(anchor);
	return {
		x: box.minX + (box.maxX - box.minX) * x,
		y: box.minY + (box.maxY - box.minY) * y,
	};
}

describe("anchor maths", () => {
	it("names the box point of every anchor", () => {
		const points: Record<TextAnchor, [number, number]> = {
			center: [0.5, 0.5],
			left: [0, 0.5],
			right: [1, 0.5],
			top: [0.5, 1],
			bottom: [0.5, 0],
			"top-left": [0, 1],
			"top-right": [1, 1],
			"bottom-left": [0, 0],
			"bottom-right": [1, 0],
		};
		expect(Object.keys(points).sort()).toEqual([...TEXT_ANCHORS].sort());
		for (const anchor of TEXT_ANCHORS) {
			const [x, y] = points[anchor];
			expect(anchorFractions(anchor), anchor).toEqual({ x, y });
		}
	});

	it("maps every anchor to a canvas alignment", () => {
		const expected: Record<TextAnchor, [string, string]> = {
			center: ["center", "middle"],
			left: ["left", "middle"],
			right: ["right", "middle"],
			top: ["center", "top"],
			bottom: ["center", "bottom"],
			"top-left": ["left", "top"],
			"top-right": ["right", "top"],
			"bottom-left": ["left", "bottom"],
			"bottom-right": ["right", "bottom"],
		};
		for (const anchor of TEXT_ANCHORS) {
			const { align, baseline } = anchorAlignment(anchor);
			expect([align, baseline], anchor).toEqual(expected[anchor]);
		}
	});

	it("a number offset pushes away from the position along the anchor's side", () => {
		expect(anchorGap("left", 2)).toEqual({ x: 2, y: 0 });
		expect(anchorGap("right", 2)).toEqual({ x: -2, y: 0 });
		expect(anchorGap("top", 2)).toEqual({ x: 0, y: -2 });
		expect(anchorGap("bottom", 2)).toEqual({ x: 0, y: 2 });
		const corner = anchorGap("top-left", 2);
		expect(corner.x).toBeCloseTo(Math.SQRT2, 9);
		expect(corner.y).toBeCloseTo(-Math.SQRT2, 9);
		expect(Math.hypot(corner.x, corner.y)).toBeCloseTo(2, 9);
		const far = anchorGap("bottom-right", 2);
		expect(far.x).toBeCloseTo(-Math.SQRT2, 9);
		expect(far.y).toBeCloseTo(Math.SQRT2, 9);
		expect(anchorGap("center", 2)).toEqual({ x: 0, y: 0 });
	});

	it("a vector offset is a displacement whatever the anchor", () => {
		for (const anchor of TEXT_ANCHORS) {
			expect(anchorGap(anchor, { x: 0.3, y: -0.2 }), anchor).toEqual({
				x: 0.3,
				y: -0.2,
			});
		}
		expect(anchorGap("left", undefined)).toEqual({ x: 0, y: 0 });
	});

	it("shifts a box so its anchor point lands on the position", () => {
		const box = { minX: 1, minY: 2, maxX: 5, maxY: 4 };
		for (const anchor of TEXT_ANCHORS) {
			const shift = anchorShift(box, anchor, { x: 10, y: 20 });
			const moved = {
				minX: box.minX + shift.x,
				maxX: box.maxX + shift.x,
				minY: box.minY + shift.y,
				maxY: box.maxY + shift.y,
			};
			const point = pointOf(moved, anchor);
			expect(point.x, anchor).toBeCloseTo(10, 9);
			expect(point.y, anchor).toBeCloseTo(20, 9);
		}
		// The gap stands the box off the position.
		const left = anchorShift(box, "left", { x: 0, y: 0 }, 0.5);
		expect(box.minX + left.x).toBeCloseTo(0.5, 9);
	});

	it("keeps a box inside a region, centring one that does not fit", () => {
		const region = { minX: 0, minY: 0, maxX: 10, maxY: 10 };
		expect(
			keepInsideShift({ minX: 2, minY: 2, maxX: 4, maxY: 4 }, region),
		).toEqual({ x: 0, y: 0 });
		expect(
			keepInsideShift({ minX: 9, minY: 2, maxX: 12, maxY: 4 }, region),
		).toEqual({ x: -2, y: 0 });
		expect(
			keepInsideShift({ minX: -3, minY: -1, maxX: 1, maxY: 1 }, region),
		).toEqual({ x: 3, y: 1 });
		expect(
			keepInsideShift({ minX: 8, minY: 8, maxX: 12, maxY: 12 }, region, 1),
		).toEqual({ x: -3, y: -3 });
		// Wider than the region: centred.
		expect(
			keepInsideShift({ minX: -5, minY: 2, maxX: 20, maxY: 4 }, region),
		).toEqual({
			x: -2.5,
			y: 0,
		});
	});

	it("uses the nearest clip as the region, else the frame", () => {
		const frame = { minX: -8, minY: -4, maxX: 8, maxY: 4 };
		expect(keepInsideRegion(frame, undefined)).toBe(frame);
		expect(keepInsideRegion(frame, [])).toBe(frame);
		const ring = (minX: number, minY: number, maxX: number, maxY: number) => ({
			rings: [
				[
					{ x: minX, y: minY },
					{ x: maxX, y: minY },
					{ x: maxX, y: maxY },
					{ x: minX, y: maxY },
				],
			],
		});
		expect(
			keepInsideRegion(frame, [ring(-6, -3, 6, 3), ring(0, 0, 2, 1)]),
		).toEqual({ minX: 0, minY: 0, maxX: 2, maxY: 1 });
	});

	it("tells a box wholly outside a region", () => {
		const region = { minX: 0, minY: 0, maxX: 10, maxY: 10 };
		expect(isOutside({ minX: 11, minY: 1, maxX: 12, maxY: 2 }, region)).toBe(
			true,
		);
		expect(isOutside({ minX: 9, minY: 1, maxX: 12, maxY: 2 }, region)).toBe(
			false,
		);
		expect(isOutside({ minX: -3, minY: 11, maxX: -1, maxY: 12 }, region)).toBe(
			true,
		);
	});
});

describe("text anchor", () => {
	it("puts the named point of the box on `at`, for every anchor", () => {
		for (const anchor of TEXT_ANCHORS) {
			const { graph, commit } = manualGraph();
			const node = graph.root.add(
				text.create({ text: "abc", at: { x: 1, y: -1 }, anchor, fontSize: 1 }),
			);
			commit();
			const box = node.bounds() as Bounds;
			const point = pointOf(box, anchor);
			expect(point.x, anchor).toBeCloseTo(1, 6);
			expect(point.y, anchor).toBeCloseTo(-1, 6);
			const spec = node.spec as TextSpec;
			expect(spec.at, anchor).toEqual({ x: 1, y: -1 });
			const { align, baseline } = anchorAlignment(anchor);
			expect(spec.style.align).toBe(align);
			expect(spec.style.baseline).toBe(baseline);
		}
	});

	it("`at` wins over x and y; without an anchor the text keeps align and baseline", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			text.create({ text: "a", x: 5, y: 5, at: { x: 1, y: 2 }, align: "left" }),
		);
		commit();
		const spec = node.spec as TextSpec;
		expect(spec.at).toEqual({ x: 1, y: 2 });
		expect(spec.style.align).toBe("left");
	});

	it("an anchor replaces align and baseline", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			text.create({
				text: "a",
				anchor: "bottom-right",
				align: "left",
				baseline: "top",
			}),
		);
		commit();
		const style = (node.spec as TextSpec).style;
		expect([style.align, style.baseline]).toEqual(["right", "bottom"]);
	});

	it("a number offset leaves a gap from the position, a vector displaces", () => {
		const { graph, commit } = manualGraph();
		const right = graph.root.add(
			text.create({ text: "abc", anchor: "left", offset: 0.1 }),
		);
		const below = graph.root.add(
			text.create({ text: "abc", anchor: "top", offset: 0.25 }),
		);
		const moved = graph.root.add(
			text.create({ text: "abc", anchor: "left", offset: { x: -1, y: 0.5 } }),
		);
		commit();
		expect((right.bounds() as Bounds).minX).toBeCloseTo(0.1, 6);
		expect((below.bounds() as Bounds).maxY).toBeCloseTo(-0.25, 6);
		expect((moved.bounds() as Bounds).minX).toBeCloseTo(-1, 6);
		expect(pointOf(moved.bounds() as Bounds, "left").y).toBeCloseTo(0.5, 6);
	});

	it("an offset without an anchor is a vector displacement", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			text.create({
				text: "a",
				at: { x: 1, y: 1 },
				offset: { x: 0.5, y: 0.5 },
			}),
		);
		commit();
		expect((node.spec as TextSpec).at).toEqual({ x: 1.5, y: 1.5 });
	});

	it("follows a Readable `at`", () => {
		const { graph, commit } = manualGraph();
		const at = track({ x: 0, y: 0 });
		const node = graph.root.add(
			text.create({ text: "a", at, anchor: "left", offset: 0.2 }),
		);
		commit();
		expect((node.spec as TextSpec).at).toEqual({ x: 0.2, y: 0 });
		at.set({ x: 3, y: 1 });
		commit();
		expect((node.spec as TextSpec).at).toEqual({ x: 3.2, y: 1 });
	});

	it("the gap runs along visual directions on a y-down stage", () => {
		const { graph, commit } = manualGraph();
		graph.setYUp(false);
		const node = graph.root.add(
			text.create({ text: "a", anchor: "top", offset: 1 }),
		);
		commit();
		// Anchored at its top, the text hangs below the point: down is +y here.
		expect((node.spec as TextSpec).at).toEqual({ x: 0, y: 1 });
	});

	it("is placed inside a group like any text", () => {
		const { graph, commit } = manualGraph();
		const node = text.create({
			text: "a",
			at: { x: 1, y: 0 },
			anchor: "left",
			offset: 0.5,
		});
		graph.root.add(group.create({ scale: 2, children: [node] }));
		commit();
		expect((node.spec as TextSpec).at).toEqual({ x: 3, y: 0 });
	});
});

describe("keepInside", () => {
	it("leaves text that is inside where it is", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			text.create({ text: "abc", x: 1, keepInside: true }),
		);
		commit();
		expect((node.spec as TextSpec).at).toEqual({ x: 1, y: 0 });
	});

	it("shifts text running off an edge back inside", () => {
		const { graph, commit } = manualGraph();
		const right = graph.root.add(
			text.create({ text: "abcdef", x: 3.9, keepInside: true }),
		);
		const left = graph.root.add(
			text.create({ text: "abcdef", x: -3.9, keepInside: true }),
		);
		const top = graph.root.add(
			text.create({ text: "abc", y: 2, keepInside: true }),
		);
		const bottom = graph.root.add(
			text.create({ text: "abc", y: -2.1, keepInside: true }),
		);
		commit();
		const inside = (node: typeof right) => {
			const box = node.bounds() as Bounds;
			expect(box.minX).toBeGreaterThanOrEqual(FRAME.minX - 1e-9);
			expect(box.maxX).toBeLessThanOrEqual(FRAME.maxX + 1e-9);
			expect(box.minY).toBeGreaterThanOrEqual(FRAME.minY - 1e-9);
			expect(box.maxY).toBeLessThanOrEqual(FRAME.maxY + 1e-9);
			return box;
		};
		expect(inside(right).maxX).toBeCloseTo(4, 6);
		expect(inside(left).minX).toBeCloseTo(-4, 6);
		expect(inside(top).maxY).toBeCloseTo(2, 6);
		expect(inside(bottom).minY).toBeCloseTo(-2, 6);
	});

	it("keeps an anchored, offset label inside too", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			text.create({
				text: "label",
				at: { x: 3.8, y: 0 },
				anchor: "left",
				offset: 0.3,
				keepInside: true,
			}),
		);
		commit();
		expect((node.bounds() as Bounds).maxX).toBeCloseTo(4, 6);
	});

	it("leaves room for padding", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			text.create({ text: "abc", x: 10, keepInside: { padding: 0.5 } }),
		);
		commit();
		expect((node.bounds() as Bounds).maxX).toBeCloseTo(3.5, 6);
	});

	it("follows the frame when it moves", () => {
		const { graph, frame, commit } = manualGraph();
		const node = graph.root.add(
			text.create({ text: "abc", x: 6, keepInside: true }),
		);
		commit();
		expect((node.bounds() as Bounds).maxX).toBeCloseTo(4, 6);
		frame.set({ minX: 0, minY: -2, maxX: 8, maxY: 2 });
		commit();
		const box = node.bounds() as Bounds;
		expect(box.minX).toBeCloseTo(6 - (box.maxX - box.minX) / 2, 6);
		expect(box.maxX).toBeLessThanOrEqual(8);
	});

	it("keeps text inside its nearest clip area", () => {
		const { graph, commit } = manualGraph();
		const node = text.create({ text: "abc", x: 3, keepInside: true });
		graph.root.add(
			group.create({
				clip: { minX: -1, minY: -1, maxX: 1, maxY: 1 },
				children: [node],
			}),
		);
		commit();
		expect((node.bounds() as Bounds).maxX).toBeCloseTo(1, 6);
	});

	it("does nothing when it is off", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			text.create({ text: "abc", x: 10, keepInside: false }),
		);
		commit();
		expect((node.spec as TextSpec).at).toEqual({ x: 10, y: 0 });
	});

	it("shifts by the group's scale in local units", () => {
		const { graph, commit } = manualGraph();
		const node = text.create({ text: "abc", x: 5, keepInside: true });
		graph.root.add(group.create({ scale: 2, children: [node] }));
		commit();
		expect((node.bounds() as Bounds).maxX).toBeCloseTo(4, 6);
	});
});

describe("off-stage warning", () => {
	let warn: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		warn = vi.spyOn(console, "warn").mockImplementation(() => {});
	});
	afterEach(() => {
		warn.mockRestore();
	});

	it("warns once about text placed wholly off stage", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(text.create({ text: "far away", x: 100 }));
		commit();
		node.set("x", 101);
		commit();
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]?.[0])).toContain("far away");
		expect(String(warn.mock.calls[0]?.[0])).toContain("outside the stage");
	});

	it("is quiet for text on stage, partly on stage, empty or pulled in", () => {
		const { graph, commit } = manualGraph();
		graph.root.add(text.create({ text: "on stage" }));
		graph.root.add(text.create({ text: "partly there", x: 4 }));
		graph.root.add(text.create({ text: "", x: 100 }));
		graph.root.add(text.create({ text: "kept in", x: 100, keepInside: true }));
		commit();
		expect(warn).not.toHaveBeenCalled();
	});
});

describe("halo", () => {
	it("draws in the theme background, a quarter of the font size wide", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			text.create({ text: "a", fontSize: 0.8, halo: true }),
		);
		commit();
		const style = (node.spec as TextSpec).style;
		expect(style.halo).toEqual({ color: theme.palette.background, width: 0.2 });
	});

	it("takes its own colour (a role too) and width", () => {
		const { graph, commit } = manualGraph();
		const plain = graph.root.add(
			text.create({ text: "a", halo: { color: "#123456", width: 0.1 } }),
		);
		const role = graph.root.add(
			text.create({ text: "a", halo: { color: roles.surface } }),
		);
		const none = graph.root.add(text.create({ text: "a" }));
		commit();
		expect((plain.spec as TextSpec).style.halo).toEqual({
			color: "#123456",
			width: 0.1,
		});
		expect((role.spec as TextSpec).style.halo?.color).toBe(
			theme.palette.surface,
		);
		expect((none.spec as TextSpec).style.halo).toBeUndefined();
	});
});
