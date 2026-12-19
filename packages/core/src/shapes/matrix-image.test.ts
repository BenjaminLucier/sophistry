/**
 * `matrixImage` and `formatEntry`: cells coloured by value through a ramp
 * between the smallest and largest entry (or `clamp`), labels that read
 * well on every cell, and a matrix that changes recolours in place.
 */

import { describe, expect, it } from "vitest";
import { track } from "../reactive/index.js";
import { clockContext, themeContext } from "../scene/context.js";
import { SceneGraph } from "../scene/graph.js";
import type { SceneNode } from "../scene/types.js";
import type { MarksSpec } from "../spec/types.js";
import { resolveTheme } from "../themes/index.js";
import { createClock } from "../tween/clock.js";
import { formatEntry, matrixImage, matrixImageDomain } from "./matrix-image.js";

const theme = resolveTheme({ mode: "light" });

function mount(node: SceneNode) {
	const graph = new SceneGraph({ schedule: () => {} });
	graph.root.provide(themeContext, theme);
	graph.root.provide(clockContext, createClock({ reducedMotion: "reduce" }));
	graph.root.add(node);
	graph.commit();
	const batch = () => {
		const grid = (node as unknown as { children: SceneNode[] }).children[0];
		const marks = (grid as unknown as { children: SceneNode[] }).children[0];
		return (marks as unknown as { spec: MarksSpec }).spec;
	};
	return {
		graph,
		commit: () => graph.commit(),
		fills: () => batch().fills as readonly string[],
		count: () => batch().count,
		texts: () =>
			graph.frame.flatMap((spec) =>
				spec.kind === "text" ? [spec.text as string] : [],
			),
	};
}

const IDENTITY_3 = [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1],
];

describe("formatEntry", () => {
	it("never prints negative zero or a trailing zero", () => {
		expect(formatEntry(-0)).toBe("0");
		expect(formatEntry(-0.001, 2)).toBe("0");
		expect(formatEntry(1.5, 2)).toBe("1.5");
		expect(formatEntry(2, 2)).toBe("2");
		expect(formatEntry(0.1 + 0.2, 3)).toBe("0.3");
	});

	it("uses a true minus sign", () => {
		expect(formatEntry(-2.25)).toBe("−2.25");
		expect(formatEntry(-3, 0)).toBe("−3");
	});

	it("rounds to the digits asked for", () => {
		expect(formatEntry(Math.PI, 4)).toBe("3.1416");
		expect(formatEntry(1234.5678, 0)).toBe("1235");
	});

	it("names non-finite values", () => {
		expect(formatEntry(Number.NaN)).toBe("NaN");
		expect(formatEntry(Number.NEGATIVE_INFINITY)).toBe("−∞");
	});
});

describe("matrixImageDomain", () => {
	it("is the range of the entries unless clamped", () => {
		expect(
			matrixImageDomain([
				[1, 5],
				[-2, 3],
			]),
		).toEqual([-2, 5]);
		expect(matrixImageDomain([[1, 5]], [0, 2])).toEqual([0, 2]);
		expect(matrixImageDomain([[1, 5]], [2, 0])).toEqual([0, 2]);
		expect(matrixImageDomain([])).toEqual([0, 1]);
	});
});

describe("matrixImage", () => {
	it("draws one cell per entry", () => {
		const view = mount(matrixImage.create({ values: IDENTITY_3 }));
		expect(view.count()).toBe(9);
	});

	it("colours equal values alike, the extremes at the ends of the ramp", () => {
		const view = mount(
			matrixImage.create({
				values: IDENTITY_3,
				colorMap: ["#000000", "#ffffff"],
			}),
		);
		const fills = view.fills();
		expect(fills[0]).toBe(fills[4]);
		expect(fills[0]).toBe(fills[8]);
		expect(fills[1]).toBe(fills[2]);
		expect(fills[1]).not.toBe(fills[0]);
		expect(fills[0]?.toLowerCase()).toContain("255");
		expect(fills[1]?.toLowerCase()).toContain("0, 0, 0");
	});

	it("saturates entries beyond clamp", () => {
		const view = mount(
			matrixImage.create({
				values: [[-5, 0, 5, 10]],
				clamp: [0, 5],
				colorMap: ["#000000", "#ffffff"],
			}),
		);
		const [low, mid, high, beyond] = view.fills();
		expect(low).toBe(mid);
		expect(high).toBe(beyond);
		expect(low).not.toBe(high);
	});

	it("writes labels only when asked, with the digits asked for", () => {
		const values = [
			[1.234, -0.001],
			[0, -2],
		];
		expect(mount(matrixImage.create({ values })).texts()).toEqual([]);
		const labelled = mount(
			matrixImage.create({ values, labels: true, digits: 1 }),
		).texts();
		expect(labelled.sort()).toEqual(["0", "0", "1.2", "−2"].sort());
	});

	it("takes a format function", () => {
		const view = mount(
			matrixImage.create({
				values: [[1, 2]],
				labels: true,
				format: (value, row, column) => `${row}${column}:${value}`,
			}),
		);
		expect(view.texts().sort()).toEqual(["00:1", "01:2"]);
	});

	it("picks the label colour that contrasts with the cell", () => {
		const view = mount(
			matrixImage.create({
				values: [[0, 1]],
				colorMap: ["#000000", "#ffffff"],
				labels: true,
			}),
		);
		const colors = view.graph.frame.flatMap((spec) =>
			spec.kind === "text" ? [spec] : [],
		);
		expect(colors).toHaveLength(2);
		const byText = new Map(colors.map((c) => [c.text, c.style.fill]));
		expect(byText.get("0")).not.toBe(byText.get("1"));
	});

	it("recolours and rewrites in place when the values change", () => {
		const values = track([
			[0, 1],
			[2, 3],
		]);
		const view = mount(
			matrixImage.create({
				values,
				labels: true,
				colorMap: ["#000000", "#ffffff"],
			}),
		);
		const before = view.fills().slice();
		expect(view.texts().sort()).toEqual(["0", "1", "2", "3"]);
		values.set([
			[3, 2],
			[1, 0],
		]);
		view.commit();
		expect(view.fills()).not.toEqual(before);
		expect(view.texts().sort()).toEqual(["0", "1", "2", "3"]);
		expect(view.fills()[0]).toBe(before[3]);
	});

	it("resizes with the matrix", () => {
		const values = track([[1, 2]]);
		const view = mount(matrixImage.create({ values }));
		expect(view.count()).toBe(2);
		values.set([
			[1, 2, 3],
			[4, 5, 6],
		]);
		view.commit();
		expect(view.count()).toBe(6);
	});
});
