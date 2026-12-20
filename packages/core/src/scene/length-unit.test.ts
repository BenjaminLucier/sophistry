/**
 * `lengthUnit`: a group or text whose sizes are design pixels. The scene
 * fixes design pixels per unit when it is made; a px group scales its
 * children by it while its own position stays in its parent's units, and
 * theme defaults keep their scene size inside it.
 */

import { describe, expect, it } from "vitest";
import { circle } from "../shapes/index.js";
import type { MarksSpec, ShapeSpec, TextSpec } from "../spec/types.js";
import { resolveTheme } from "../themes/index.js";
import { Invalidate, pixelsPerUnitContext, themeContext } from "./context.js";
import { SceneGraph } from "./graph.js";
import { group } from "./group.js";
import { instances } from "./instances.js";
import { defineMarks, type MarksProps, marksProps } from "./marks.js";
import { pathBatch } from "./path-batch.js";
import { createScene } from "./scene.js";
import { text } from "./text.js";

const theme = resolveTheme({ mode: "dark" });

function manualGraph() {
	const graph = new SceneGraph({ schedule: () => {} });
	graph.root.provide(themeContext, theme);
	graph.root.provide(pixelsPerUnitContext, 100);
	return { graph, commit: () => graph.commit() };
}

describe("lengthUnit", () => {
	it("is 1920 design pixels across a scene, fixed when it is made", () => {
		const scene = createScene({ headless: true, units: 8 });
		const node = scene.root.add(group.create({}));
		expect(node.context(pixelsPerUnitContext)).toBe(240);
		scene.dispose();
	});

	it("scales a px group's children but not its own position", () => {
		const { graph, commit } = manualGraph();
		const dot = circle.create({ radius: 50, center: { x: 100, y: 0 } });
		graph.root.add(group.create({ x: 2, lengthUnit: "px", children: [dot] }));
		commit();
		const spec = dot.spec as ShapeSpec;
		const box = dot.bounds();
		expect(box?.minX).toBeCloseTo(2.5);
		expect(box?.maxX).toBeCloseTo(3.5);
		expect(spec).not.toBeNull();
	});

	it("keeps theme defaults at their scene size, and scales authored widths", () => {
		const { graph, commit } = manualGraph();
		const plain = circle.create({ radius: 50 });
		const authored = circle.create({ radius: 50, strokeWidth: 4 });
		graph.root.add(
			group.create({ lengthUnit: "px", children: [plain, authored] }),
		);
		commit();
		// Specs carry stroke widths in scene units.
		const width = (node: typeof plain) =>
			(node.spec as ShapeSpec).style.strokeWidth;
		expect(width(plain)).toBeCloseTo(theme.defaults.strokeWidth);
		expect(width(authored)).toBeCloseTo(0.04);
	});

	it("nests: a scene group inside a px group is back in scene units", () => {
		const { graph, commit } = manualGraph();
		const dot = circle.create({ radius: 1 });
		graph.root.add(
			group.create({
				lengthUnit: "px",
				children: [
					group.create({ x: 100, lengthUnit: "scene", children: [dot] }),
				],
			}),
		);
		commit();
		const box = dot.bounds();
		expect(box?.minX).toBeCloseTo(0);
		expect(box?.maxX).toBeCloseTo(2);
	});

	it("sizes text in pixels, and its default font in scene units", () => {
		const { graph, commit } = manualGraph();
		const sized = text.create({ text: "a", fontSize: 48, lengthUnit: "px" });
		const plain = text.create({ text: "a", lengthUnit: "px" });
		const inside = text.create({ text: "a", fontSize: 48 });
		graph.root.add(sized);
		graph.root.add(plain);
		graph.root.add(group.create({ lengthUnit: "px", children: [inside] }));
		commit();
		expect((sized.spec as TextSpec).style.fontSize).toBeCloseTo(0.48);
		expect((plain.spec as TextSpec).style.fontSize).toBeCloseTo(
			theme.defaults.fontSize,
		);
		expect((inside.spec as TextSpec).style.fontSize).toBeCloseTo(0.48);
	});

	it("keeps theme default widths in scene units for marks, instances and path batches", () => {
		const { graph, commit } = manualGraph();
		type DotsProps = MarksProps & { points?: { x: number; y: number }[] };
		const dots = defineMarks<DotsProps>({
			name: "Dots",
			props: {
				...marksProps,
				points: { default: [], invalidates: Invalidate.GEOMETRY },
			},
			marks: (props) => ({
				shape: { kind: "circle" },
				count: props.points?.length ?? 0,
				centers: Float64Array.from(
					(props.points ?? []).flatMap((p) => [p.x, p.y]),
				),
				extents: new Float64Array(props.points?.length ?? 0).fill(0.5),
				fills: "red",
			}),
		});
		const points = [{ x: 0, y: 0 }];
		const make = (authored: boolean) => ({
			marks: dots.create({ points, ...(authored ? { strokeWidth: 4 } : {}) }),
			instances: instances(circle, {
				data: [1],
				shared: {
					radius: 50,
					center: { x: 0, y: 0 },
					...(authored ? { strokeWidth: 4 } : {}),
				},
			}),
			batch: pathBatch.create({
				...helpers(authored),
				items: [
					{
						closed: false,
						polylines: [
							[
								{ x: 0, y: 0 },
								{ x: 10, y: 0 },
							],
						],
					},
				],
			}),
		});
		const helpers = (authored: boolean) => (authored ? { strokeWidth: 4 } : {});
		const plain = make(false);
		const authored = make(true);
		const plainSheet = group.create({
			lengthUnit: "px",
			children: [plain.marks, plain.instances, plain.batch],
		});
		const authoredSheet = group.create({
			lengthUnit: "px",
			children: [authored.marks, authored.instances, authored.batch],
		});
		graph.root.add(plainSheet);
		graph.root.add(authoredSheet);
		commit();
		const width = (node: unknown) =>
			((node as { spec: unknown }).spec as MarksSpec).style.strokeWidth;
		for (const node of [plain.marks, plain.instances, plain.batch]) {
			expect(width(node)).toBeCloseTo(theme.defaults.strokeWidth, 9);
		}
		for (const node of [authored.marks, authored.instances, authored.batch]) {
			expect(width(node)).toBeCloseTo(0.04, 9);
		}
		// Switching the unit restyles all three, not just the shapes.
		authoredSheet.set("lengthUnit", "scene");
		commit();
		for (const node of [authored.marks, authored.instances, authored.batch]) {
			expect(width(node)).toBeCloseTo(4, 9);
		}
		for (const node of [plain.marks, plain.instances, plain.batch]) {
			expect(width(node)).toBeCloseTo(theme.defaults.strokeWidth, 9);
		}
	});

	it("wraps px text at a px width", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			text.create({
				text: "one two three",
				width: 120,
				lengthUnit: "px",
				fontSize: 30,
			}),
		);
		commit();
		expect((node.spec as TextSpec).box?.maxX).toBeCloseTo(0.6);
	});
});
