/**
 * `matrix`: entries formatted through `numberTex` (no `-0`, true minus signs,
 * fractions), laid out on a grid without typesetting, highlighted by entry,
 * row, column or predicate, and updated entry by entry. KaTeX cannot lay
 * anything out outside a browser, so `latexOutline` is a controllable fake
 * that records which formulas were requested.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { track } from "../reactive/track.js";
import type { Scene } from "../scene/scene.js";
import { createScene } from "../scene/scene.js";
import type { SceneNode } from "../scene/types.js";
import { resolveTheme } from "../themes/theme.js";

const requested: string[] = [];

vi.mock("./outline.js", () => ({
	latexOutline: vi.fn((tex: string) => {
		requested.push(tex);
		return Promise.resolve({
			parts: [
				{
					kind: "glyph" as const,
					box: { minX: 0, minY: 0, maxX: 1, maxY: 1 },
					char: tex,
					polylines: [
						[
							{ x: 0, y: 0 },
							{ x: 1, y: 0 },
							{ x: 1, y: 1 },
							{ x: 0, y: 1 },
						],
					],
				},
			],
			width: 1,
			height: 1,
		});
	}),
}));

import { isHighlighted, matrix, matrixLayout } from "./matrix.js";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const theme = resolveTheme({ mode: "dark" });
let scene: Scene;

beforeEach(() => {
	requested.length = 0;
	scene = createScene({
		headless: true,
		size: { width: 800, height: 450 },
		units: 10,
		theme,
	});
});
afterEach(() => {
	scene.dispose();
});

/** The entries' formulas, row by row, as the nodes carry them. */
function entries(node: SceneNode) {
	return (node as unknown as { children: SceneNode[] }).children.filter(
		(child) => child.type === "MathTex",
	) as unknown as { get(key: string): unknown }[];
}

const texOf = (node: SceneNode) => entries(node).map((e) => e.get("tex"));

describe("matrixLayout", () => {
	it("formats every entry with numberTex: no negative zero, true minus signs", () => {
		const { cells } = matrixLayout([
			[-0, 1.5],
			[-2, 0.0004],
		]);
		expect(cells.map((c) => c.tex)).toEqual(["0", "1.5", "-2", "0"]);
	});

	it("rounds to digits and prints fractions when asked", () => {
		const values = [[0.5, -0.75, 0.3333333333]];
		expect(matrixLayout(values, { digits: 2 }).cells.map((c) => c.tex)).toEqual(
			["0.5", "-0.75", "0.33"],
		);
		expect(
			matrixLayout(values, { fraction: true, maxDenominator: 10 }).cells.map(
				(c) => c.tex,
			),
		).toEqual(["\\frac{1}{2}", "-\\frac{3}{4}", "\\frac{1}{3}"]);
	});

	it("takes a format function for the TeX of an entry", () => {
		const { cells } = matrixLayout([[1, 2]], {
			format: (value, row, column) => `${value}_{${row}${column}}`,
		});
		expect(cells.map((c) => c.tex)).toEqual(["1_{00}", "2_{01}"]);
	});

	it("puts rows top to bottom and columns left to right about the centre", () => {
		const { cells } = matrixLayout(
			[
				[1, 2, 3],
				[4, 5, 6],
			],
			{ center: { x: 10, y: -5 } },
		);
		const at = (row: number, column: number) =>
			cells.find((c) => c.row === row && c.column === column)!;
		expect(at(0, 0).x).toBeLessThan(at(0, 1).x);
		expect(at(0, 1).x).toBeLessThan(at(0, 2).x);
		expect(at(0, 0).y).toBeGreaterThan(at(1, 0).y);
		expect(at(0, 1).x).toBeCloseTo(10, 9);
		expect((at(0, 0).y + at(1, 0).y) / 2).toBeCloseTo(-5, 9);
		expect(at(0, 0).x).toBeCloseTo(at(1, 0).x, 9);
	});

	it("widens a column for its widest entry and a row for fractions", () => {
		const narrow = matrixLayout([[1, 1]]);
		const wide = matrixLayout([[1, 1000]]);
		const gap = (l: ReturnType<typeof matrixLayout>) =>
			(l.cells[1]?.x ?? 0) - (l.cells[0]?.x ?? 0);
		expect(gap(wide)).toBeGreaterThan(gap(narrow));
		const tall = matrixLayout([[0.5], [1]], { fraction: true });
		const flat = matrixLayout([[1], [1]]);
		const pitch = (l: ReturnType<typeof matrixLayout>) =>
			(l.cells[0]?.y ?? 0) - (l.cells[1]?.y ?? 0);
		expect(pitch(tall)).toBeGreaterThan(pitch(flat));
	});

	it("draws brackets that enclose the entries, or none", () => {
		const layout = matrixLayout([
			[1, 2],
			[3, 4],
		]);
		const { left, right } = layout.brackets!;
		const xs = layout.cells.map((c) => c.x);
		expect(Math.max(...left.map((p) => p.x))).toBeLessThan(Math.min(...xs));
		expect(Math.min(...right.map((p) => p.x))).toBeGreaterThan(Math.max(...xs));
		const ys = layout.cells.map((c) => c.y);
		expect(Math.max(...left.map((p) => p.y))).toBeGreaterThan(Math.max(...ys));
		expect(Math.min(...left.map((p) => p.y))).toBeLessThan(Math.min(...ys));
		expect(matrixLayout([[1]], { brackets: "none" }).brackets).toBeNull();
		expect(
			matrixLayout([[1]], { brackets: "round" }).brackets?.left.length,
		).toBeGreaterThan(4);
	});
});

describe("isHighlighted", () => {
	it("covers rows, columns, entries and predicates", () => {
		expect(isHighlighted(undefined, 0, 0)).toBe(false);
		expect(isHighlighted({ rows: [1] }, 1, 0)).toBe(true);
		expect(isHighlighted({ rows: [1] }, 0, 0)).toBe(false);
		expect(isHighlighted({ columns: [2] }, 0, 2)).toBe(true);
		expect(isHighlighted({ entries: [[1, 1]] }, 1, 1)).toBe(true);
		expect(isHighlighted({ entries: [[1, 1]] }, 1, 0)).toBe(false);
		expect(isHighlighted((r, c) => r === c, 2, 2)).toBe(true);
	});
});

describe("matrix", () => {
	it("is brackets then one formula per entry", () => {
		const node = matrix.create({
			values: [
				[1, 2],
				[3, 4],
			],
		});
		scene.add(node);
		scene.commit();
		const types = (node as unknown as { children: SceneNode[] }).children.map(
			(c) => c.type,
		);
		expect(types).toEqual([
			"Path",
			"Path",
			"MathTex",
			"MathTex",
			"MathTex",
			"MathTex",
		]);
		expect(texOf(node)).toEqual(["1", "2", "3", "4"]);
	});

	it("highlights with the theme highlight, by row, column and entry", () => {
		const node = matrix.create({
			values: [
				[1, 2],
				[3, 4],
			],
			highlight: { rows: [0], entries: [[1, 1]] },
		});
		scene.add(node);
		scene.commit();
		const fills = entries(node).map((e) => e.get("fill"));
		expect(fills[0]).toBe(theme.palette.highlight);
		expect(fills[1]).toBe(theme.palette.highlight);
		expect(fills[2]).toBe(theme.palette.foreground);
		expect(fills[3]).toBe(theme.palette.highlight);
	});

	it("takes its own highlight colour and entry colour", () => {
		const node = matrix.create({
			values: [[1, 2]],
			highlight: { columns: [1] },
			highlightColor: "#ff0000",
			color: "#00ff00",
		});
		scene.add(node);
		scene.commit();
		expect(entries(node).map((e) => e.get("fill"))).toEqual([
			"#00ff00",
			"#ff0000",
		]);
	});

	it("retypesets only the entries that changed", async () => {
		const values = track([
			[1, 2],
			[3, 4],
		]);
		const node = matrix.create({ values });
		scene.add(node);
		scene.commit();
		await tick();
		expect([...requested].sort()).toEqual(["1", "2", "3", "4"]);
		requested.length = 0;
		values.set([
			[1, 2],
			[3, 9],
		]);
		scene.commit();
		await tick();
		expect(requested).toEqual(["9"]);
		expect(texOf(node)).toEqual(["1", "2", "3", "9"]);
	});

	it("keeps the entry nodes when only a highlight moves", async () => {
		const highlight = track<{ rows: number[] }>({ rows: [0] });
		const node = matrix.create({
			values: [
				[1, 2],
				[3, 4],
			],
			highlight,
		});
		scene.add(node);
		scene.commit();
		await tick();
		requested.length = 0;
		const before = entries(node);
		highlight.set({ rows: [1] });
		scene.commit();
		await tick();
		expect(entries(node)).toEqual(before);
		expect(requested).toEqual([]);
		expect(entries(node).map((e) => e.get("fill"))).toEqual([
			theme.palette.foreground,
			theme.palette.foreground,
			theme.palette.highlight,
			theme.palette.highlight,
		]);
	});

	it("adds and removes entries when the matrix changes size", () => {
		const values = track([[1, 2]]);
		const node = matrix.create({ values });
		scene.add(node);
		scene.commit();
		expect(entries(node)).toHaveLength(2);
		values.set([
			[1, 2, 3],
			[4, 5, 6],
		]);
		scene.commit();
		expect(entries(node)).toHaveLength(6);
		values.set([[7]]);
		scene.commit();
		expect(texOf(node)).toEqual(["7"]);
	});

	it("draws the brackets in the entry colour unless told otherwise", () => {
		const node = matrix.create({ values: [[1]], color: "#abcdef" });
		scene.add(node);
		scene.commit();
		const brackets = (
			node as unknown as { children: SceneNode[] }
		).children.filter((c) => c.type === "Path") as unknown as {
			get(key: string): unknown;
		}[];
		expect(brackets.map((b) => b.get("stroke"))).toEqual([
			"#abcdef",
			"#abcdef",
		]);
	});
});

describe("matrix on a y-down stage", () => {
	it("keeps the first row on top", async () => {
		scene.setView({ yUp: false });
		const node = matrix.create({
			values: [[1], [2]],
			center: { x: 0, y: 1 },
		});
		scene.add(node);
		scene.commit();
		await tick();
		const rows = entries(node).map((entry) => entry.get("y") as number);
		expect(rows[0]).toBeLessThan(rows[1] as number);
		expect(((rows[0] as number) + (rows[1] as number)) / 2).toBeCloseTo(1, 9);
	});
});
