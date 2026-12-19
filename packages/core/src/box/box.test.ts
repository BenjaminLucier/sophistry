/**
 * `box`: the outermost box centred on its anchor, nested boxes laid out by
 * the outermost one, text wrapping inside and inheriting the box's text
 * style, scene nodes scaled into their cells, paint, and relayout when a
 * nested style or a text's content changes.
 */

import { describe, expect, it } from "vitest";
import { pixelsPerUnitContext, themeContext } from "../scene/context.js";
import { SceneGraph } from "../scene/graph.js";
import { group } from "../scene/group.js";
import { text } from "../scene/text.js";
import { circle } from "../shapes/circle.js";
import { rect } from "../shapes/rect.js";
import type { ShapeSpec, TextSpec } from "../spec/types.js";
import { resolveTheme } from "../themes/theme.js";
import { box } from "./box.js";

/** 100 design pixels per scene unit, and a 16 × 9 frame: 1600 × 900 px. */
function manualGraph() {
	const graph = new SceneGraph({ schedule: () => {} });
	graph.root.provide(themeContext, resolveTheme({ mode: "dark" }));
	graph.root.provide(pixelsPerUnitContext, 100);
	return { graph, commit: () => graph.commit() };
}

describe("box", () => {
	it("centres the outermost box on its anchor, sized in design pixels", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			box.create({ x: 1, y: 2, style: { width: 200, height: 100 } }),
		);
		commit();
		const bounds = node.bounds();
		expect(bounds?.minX).toBeCloseTo(0);
		expect(bounds?.maxX).toBeCloseTo(2);
		expect(bounds?.minY).toBeCloseTo(1.5);
		expect(bounds?.maxY).toBeCloseTo(2.5);
	});

	it("lays nested boxes out top to bottom, left to right", () => {
		const { graph, commit } = manualGraph();
		const first = box.create({ style: { width: 100, height: 50 } });
		const second = box.create({ style: { width: 100, height: 80 } });
		const root = graph.root.add(
			box.create({
				style: { padding: 10, gap: 20, alignItems: "flex-start" },
				children: [first, second],
			}),
		);
		commit();
		const outer = root.bounds();
		// 10 + 100 + 20 + 100 + 10 wide, 10 + 80 + 10 tall.
		expect((outer?.maxX ?? 0) - (outer?.minX ?? 0)).toBeCloseTo(2.4);
		expect((outer?.maxY ?? 0) - (outer?.minY ?? 0)).toBeCloseTo(1);
		const a = first.bounds();
		const b = second.bounds();
		expect(a?.minX).toBeCloseTo((outer?.minX ?? 0) + 0.1);
		expect(b?.minX).toBeCloseTo((outer?.minX ?? 0) + 1.3);
		// The top is the top: y runs down inside a box.
		expect(a?.maxY).toBeCloseTo((outer?.maxY ?? 0) - 0.1);
		expect(a?.minY).toBeCloseTo((outer?.maxY ?? 0) - 0.6);
	});

	it("lays children out on a grid, with tracks in design pixels", () => {
		const { graph, commit } = manualGraph();
		const cells = Array.from({ length: 4 }, () =>
			box.create({ style: { height: 50 } }),
		);
		const wide = box.create({ style: { height: 50, gridColumn: { span: 2 } } });
		const root = graph.root.add(
			box.create({
				style: {
					display: "grid",
					width: 400,
					gridTemplateColumns: [100, { fr: 1 }, "1u"],
					gap: 10,
				},
				children: [...cells, wide],
			}),
		);
		commit();
		const outer = root.bounds();
		const left = (node: (typeof cells)[number]) =>
			(node.bounds()?.minX ?? 0) - (outer?.minX ?? 0);
		const width = (node: (typeof cells)[number]) =>
			(node.bounds()?.maxX ?? 0) - (node.bounds()?.minX ?? 0);
		// 100, then 400 - 100 - 100 - 20 = 180, then 1u = 100 px.
		expect(left(cells[1] as (typeof cells)[number])).toBeCloseTo(1.1);
		expect(width(cells[1] as (typeof cells)[number])).toBeCloseTo(1.8);
		expect(left(cells[2] as (typeof cells)[number])).toBeCloseTo(3);
		// The fourth wraps to the second row; the wide one spans two columns.
		expect(left(cells[3] as (typeof cells)[number])).toBeCloseTo(0);
		expect(left(wide)).toBeCloseTo(1.1);
		expect(width(wide)).toBeCloseTo(2.9);
		expect((outer?.maxY ?? 0) - (outer?.minY ?? 0)).toBeCloseTo(1.1);
	});

	it("wraps text at the box's width and grows to fit it", () => {
		const { graph, commit } = manualGraph();
		const words = text.create({
			text: "one two three four five six seven eight",
			fontSize: 20,
		});
		const root = graph.root.add(
			box.create({ style: { width: 200, padding: 10 }, children: [words] }),
		);
		commit();
		const spec = words.spec as TextSpec;
		const lines = new Set(spec.fragments?.map((f) => f.offset.y.toFixed(6)));
		expect(lines.size).toBeGreaterThan(1);
		// The text is in pixels: 20 px is 0.2 scene units.
		expect(spec.style.fontSize).toBeCloseTo(0.2);
		const outer = root.bounds();
		const height = (outer?.maxY ?? 0) - (outer?.minY ?? 0);
		expect(height).toBeCloseTo(0.2 + lines.size * 0.2 * 1.3, 5);
		// Its block hangs from the content box's top left corner.
		expect(spec.at.x).toBeCloseTo((outer?.minX ?? 0) + 0.1);
		expect(spec.at.y).toBeCloseTo((outer?.maxY ?? 0) - 0.1);
	});

	it("hands its text style down to the text inside", () => {
		const { graph, commit } = manualGraph();
		const words = text.create({ text: "hi" });
		graph.root.add(
			box.create({
				style: { color: "#ff0000", fontSize: 30, fontWeight: 700 },
				children: [box.create({ children: [words] })],
			}),
		);
		commit();
		const style = (words.spec as TextSpec).style;
		expect(style.fill).toBe("#ff0000");
		expect(style.fontSize).toBeCloseTo(0.3);
		expect(style.fontWeight).toBe(700);
	});

	it("places a scene node in its cell beside other items", () => {
		const { graph, commit } = manualGraph();
		const dot = circle.create({ radius: 0.5, center: { x: 3, y: -2 } });
		const root = graph.root.add(
			box.create({
				style: { flexDirection: "row", gap: 50, padding: 10 },
				children: [box.create({ style: { width: 200, height: 100 } }), dot],
			}),
		);
		commit();
		const outer = root.bounds();
		const inner = dot.bounds();
		// 10 + 200 + 50 in from the left, 10 down from the top.
		expect(inner?.minX).toBeCloseTo((outer?.minX ?? 0) + 2.6, 2);
		expect(inner?.maxY).toBeCloseTo((outer?.maxY ?? 0) - 0.1, 2);
		// Laying out again leaves it where it is.
		root.set("style", { flexDirection: "row", gap: 50, padding: 10 });
		commit();
		expect(dot.bounds()?.minX).toBeCloseTo(inner?.minX ?? 0, 6);
	});

	it("lays out again when a scene node inside changes size", () => {
		const { graph, commit } = manualGraph();
		const dot = circle.create({ radius: 0.5 });
		const root = graph.root.add(
			box.create({ style: { padding: 20 }, children: [dot] }),
		);
		commit();
		dot.set("radius", 1);
		commit();
		const outer = root.bounds();
		// 20 + 200 + 20 px.
		expect((outer?.maxX ?? 0) - (outer?.minX ?? 0)).toBeCloseTo(2.4);
		const inner = dot.bounds();
		expect(inner?.minX).toBeCloseTo((outer?.minX ?? 0) + 0.2, 2);
		// Moving it keeps it in its cell.
		dot.set("center", { x: 5, y: 5 });
		commit();
		expect(dot.bounds()?.minX).toBeCloseTo(inner?.minX ?? 0, 6);
	});

	it("hears a scene node inside a group change size", () => {
		const { graph, commit } = manualGraph();
		const dot = circle.create({ radius: 0.5 });
		const root = graph.root.add(
			box.create({ children: [group.create({ children: [dot] })] }),
		);
		commit();
		dot.set("radius", 1);
		commit();
		const outer = root.bounds();
		expect((outer?.maxX ?? 0) - (outer?.minX ?? 0)).toBeCloseTo(2);
	});

	it("scales a scene node into its cell, keeping scene units", () => {
		const { graph, commit } = manualGraph();
		const dot = circle.create({ radius: 0.5 });
		const root = graph.root.add(
			box.create({ style: { padding: 20 }, children: [dot] }),
		);
		commit();
		const outer = root.bounds();
		// A unit-wide circle is 100 px wide in its cell.
		expect((outer?.maxX ?? 0) - (outer?.minX ?? 0)).toBeCloseTo(1.4);
		const inner = dot.bounds();
		expect(inner?.minX).toBeCloseTo((outer?.minX ?? 0) + 0.2, 2);
		expect(inner?.maxY).toBeCloseTo((outer?.maxY ?? 0) - 0.2, 2);
		expect((inner?.maxX ?? 0) - (inner?.minX ?? 0)).toBeCloseTo(1, 2);
	});

	it("paints a background and a border ring", () => {
		const { graph, commit } = manualGraph();
		graph.root.add(
			box.create({
				style: {
					width: 200,
					height: 100,
					background: "#123456",
					borderWidth: 4,
					borderColor: "#ffffff",
					borderRadius: 16,
				},
			}),
		);
		commit();
		const shapes = graph.frame.filter(
			(spec): spec is ShapeSpec => spec.kind === "shape",
		);
		expect(shapes).toHaveLength(2);
		const [background, border] = shapes;
		expect(background?.style.fill).toBe("#123456");
		expect(border?.style.fill).toBe("#ffffff");
		// The ring: the outer outline and the inner one, wound the other way.
		expect(border?.local?.curvePaths?.length ?? border?.polylines.length).toBe(
			2,
		);
	});

	it("lays out again when a nested box's style changes", () => {
		const { graph, commit } = manualGraph();
		const inner = box.create({ style: { width: 100, height: 100 } });
		const root = graph.root.add(box.create({ children: [inner] }));
		commit();
		inner.set("style", { width: 300, height: 100 });
		commit();
		const outer = root.bounds();
		expect((outer?.maxX ?? 0) - (outer?.minX ?? 0)).toBeCloseTo(3);
	});

	it("lays out again when its text changes", () => {
		const { graph, commit } = manualGraph();
		const words = text.create({ text: "short", fontSize: 20 });
		const root = graph.root.add(
			box.create({ style: { width: 200 }, children: [words] }),
		);
		commit();
		const before = root.bounds();
		words.set(
			"text",
			"a much longer line of text that has to wrap onto more lines",
		);
		commit();
		const after = root.bounds();
		expect((after?.maxY ?? 0) - (after?.minY ?? 0)).toBeGreaterThan(
			(before?.maxY ?? 0) - (before?.minY ?? 0) + 0.2,
		);
	});

	it("keeps its own children list, without its paint", () => {
		const { graph, commit } = manualGraph();
		const words = text.create({ text: "a" });
		const root = graph.root.add(
			box.create({ style: { background: "#000000" }, children: [words] }),
		);
		commit();
		expect(root.children).toEqual([words]);
	});
});

describe("box vertical alignment and late-sized children", () => {
	/** Three fixed-size boxes in a 300 × 100 row, aligned by `alignItems`. */
	function rowTops(
		alignItems: "flex-start" | "center" | "flex-end" | "stretch",
	) {
		const { graph, commit } = manualGraph();
		const short = box.create({ style: { width: 50, height: 20 } });
		const tall = box.create({ style: { width: 50, height: 100 } });
		const root = graph.root.add(
			box.create({
				style: { alignItems, width: 300 },
				children: [tall, short],
			}),
		);
		commit();
		const outer = root.bounds();
		const inner = short.bounds();
		return {
			// Scene y is up: distance from the outer top, in design pixels.
			top: ((outer?.maxY ?? 0) - (inner?.maxY ?? 0)) * 100,
			height: ((inner?.maxY ?? 0) - (inner?.minY ?? 0)) * 100,
		};
	}

	it("aligns a row's children to the top, middle or bottom with alignItems", () => {
		expect(rowTops("flex-start").top).toBeCloseTo(0);
		expect(rowTops("center").top).toBeCloseTo(40);
		expect(rowTops("flex-end").top).toBeCloseTo(80);
		const stretched = rowTops("stretch");
		expect(stretched.top).toBeCloseTo(0);
	});

	it("aligns a column's children vertically with justifyContent", () => {
		const place = (justifyContent: "flex-start" | "center" | "flex-end") => {
			const { graph, commit } = manualGraph();
			const child = box.create({ style: { width: 50, height: 20 } });
			const root = graph.root.add(
				box.create({
					style: { height: 100, flexDirection: "column", justifyContent },
					children: [child],
				}),
			);
			commit();
			const outer = root.bounds();
			return ((outer?.maxY ?? 0) - (child.bounds()?.maxY ?? 0)) * 100;
		};
		expect(place("flex-start")).toBeCloseTo(0);
		expect(place("center")).toBeCloseTo(40);
		expect(place("flex-end")).toBeCloseTo(80);
	});

	it("aligns a scene node in a row like any other child", () => {
		const { graph, commit } = manualGraph();
		const dot = circle.create({ radius: 0.1 });
		const root = graph.root.add(
			box.create({
				style: { height: 100, alignItems: "flex-end" },
				children: [dot],
			}),
		);
		commit();
		expect(root.bounds()?.minY).toBeCloseTo(dot.bounds()?.minY ?? 99);
	});

	it("lays out again when a scene node inside is resized after creation", () => {
		const { graph, commit } = manualGraph();
		// A rect standing in for a formula that finishes typesetting later.
		const formula = rect.create({
			center: { x: 0, y: 0 },
			width: 0.2,
			height: 0.2,
		});
		const sibling = box.create({ style: { width: 100, height: 100 } });
		const root = graph.root.add(
			box.create({
				style: { alignItems: "center", gap: 0 },
				children: [formula, sibling],
			}),
		);
		commit();
		const before = root.bounds();
		const siblingBefore = sibling.bounds();
		expect((before?.maxX ?? 0) - (before?.minX ?? 0)).toBeCloseTo(1.2);

		formula.update({ width: 1, height: 0.5 });
		commit();
		const after = root.bounds();
		expect((after?.maxX ?? 0) - (after?.minX ?? 0)).toBeCloseTo(2);
		expect((after?.maxY ?? 0) - (after?.minY ?? 0)).toBeCloseTo(1);
		// The sibling moved right by the formula's growth, and stays centred on the row.
		expect(
			(sibling.bounds()?.minX ?? 0) - (siblingBefore?.minX ?? 0),
		).toBeCloseTo(0.4, 1);
		const middle = ((after?.maxY ?? 0) + (after?.minY ?? 0)) / 2;
		const formulaBounds = formula.bounds();
		expect(
			((formulaBounds?.maxY ?? 0) + (formulaBounds?.minY ?? 0)) / 2,
		).toBeCloseTo(middle, 3);
	});

	it("lays out again when the resized node is nested two boxes deep", () => {
		const { graph, commit } = manualGraph();
		const formula = rect.create({
			center: { x: 0, y: 0 },
			width: 0.2,
			height: 0.2,
		});
		const inner = box.create({ children: [formula] });
		const root = graph.root.add(box.create({ children: [inner] }));
		commit();
		formula.update({ width: 0.8, height: 0.2 });
		commit();
		const outer = root.bounds();
		expect((outer?.maxX ?? 0) - (outer?.minX ?? 0)).toBeCloseTo(0.8);
	});
});
