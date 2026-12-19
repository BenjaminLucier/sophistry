/**
 * `visible` and `opacity` on shapes and text: a `Readable` visible follows
 * its source, and it combines with opacity (own and enclosing groups') and
 * with `progress`.
 */

import { describe, expect, it } from "vitest";
import { track } from "../reactive/index.js";
import { circle, rect } from "../shapes/index.js";
import type { ShapeSpec } from "../spec/types.js";
import { resolveTheme } from "../themes/index.js";
import { themeContext } from "./context.js";
import { SceneGraph } from "./graph.js";
import { group } from "./group.js";
import { text } from "./text.js";

function manualGraph() {
	const graph = new SceneGraph({ schedule: () => {} });
	graph.root.provide(themeContext, resolveTheme({ mode: "dark" }));
	return { graph, commit: () => graph.commit() };
}

describe("visible as a Readable", () => {
	it("follows the track, with no write to the node", () => {
		const { graph, commit } = manualGraph();
		const shown = track(false);
		const node = graph.root.add(circle.create({ radius: 1, visible: shown }));
		commit();
		expect(node.spec).toBeNull();
		shown.set(true);
		commit();
		expect(node.spec).not.toBeNull();
		shown.set(false);
		commit();
		expect(node.spec).toBeNull();
	});

	it("works on text and on every shape kind", () => {
		const { graph, commit } = manualGraph();
		const shown = track(false);
		const nodes = [
			graph.root.add(rect.create({ width: 1, height: 1, visible: shown })),
			graph.root.add(text.create({ text: "hi", visible: shown })),
		];
		commit();
		expect(nodes.map((node) => node.spec)).toEqual([null, null]);
		shown.set(true);
		commit();
		expect(nodes.every((node) => node.spec !== null)).toBe(true);
	});

	it("keeps opacity and progress while hidden and restores them on show", () => {
		const { graph, commit } = manualGraph();
		const shown = track(true);
		const node = graph.root.add(
			circle.create({ radius: 1, visible: shown, opacity: 0.4, progress: 0.5 }),
		);
		commit();
		shown.set(false);
		commit();
		expect(node.spec).toBeNull();
		shown.set(true);
		commit();
		const spec = node.spec as ShapeSpec;
		expect(spec.style.opacity).toBeCloseTo(0.4);
		expect(spec.progress).toBe(0.5);
	});

	it("is hidden whatever the opacity, and an unrevealed stroke with no fill stays hidden when shown", () => {
		const { graph, commit } = manualGraph();
		const shown = track(true);
		const node = graph.root.add(
			circle.create({ radius: 1, visible: shown, opacity: 1, progress: 0 }),
		);
		commit();
		expect(node.spec).toBeNull();
		const filled = graph.root.add(
			circle.create({ radius: 1, visible: shown, progress: 0, fill: "#fff" }),
		);
		commit();
		expect(filled.spec).not.toBeNull();
		shown.set(false);
		commit();
		expect(filled.spec).toBeNull();
	});
});

describe("opacity through groups", () => {
	it("multiplies nested groups and the shape's own opacity", () => {
		const { graph, commit } = manualGraph();
		const child = circle.create({ radius: 1, opacity: 0.5 });
		graph.root.add(
			group.create({
				opacity: 0.5,
				children: [group.create({ opacity: 0.4, children: [child] })],
			}),
		);
		commit();
		expect((child.spec as ShapeSpec).style.opacity).toBeCloseTo(0.1);
	});

	it("follows a Readable group opacity, and a Readable shape opacity inside it", () => {
		const { graph, commit } = manualGraph();
		const fade = track(1);
		const own = track(1);
		const child = circle.create({ radius: 1, opacity: own });
		graph.root.add(group.create({ opacity: fade, children: [child] }));
		commit();
		expect((child.spec as ShapeSpec).style.opacity).toBe(1);
		fade.set(0.5);
		own.set(0.5);
		commit();
		expect((child.spec as ShapeSpec).style.opacity).toBeCloseTo(0.25);
	});

	it("reaches text inside a group", () => {
		const { graph, commit } = manualGraph();
		const label = text.create({ text: "hi" });
		graph.root.add(group.create({ opacity: 0.5, children: [label] }));
		commit();
		const spec = label.spec as {
			style?: { opacity?: number };
			opacity?: number;
		};
		expect(spec.style?.opacity ?? spec.opacity).toBeCloseTo(0.5);
	});
});
