/**
 * `brace` labels: text, or a scene node placed beside the tip.
 */

import { describe, expect, it } from "vitest";
import { themeContext } from "../scene/context.js";
import { SceneGraph } from "../scene/graph.js";
import type { ContainerNode, SceneNode } from "../scene/types.js";
import { resolveTheme } from "../themes/index.js";
import { brace } from "./brace.js";
import { rect } from "./rect.js";

function manualGraph() {
	const graph = new SceneGraph({ schedule: () => {} });
	graph.root.provide(themeContext, resolveTheme({ mode: "dark" }));
	return { graph, commit: () => graph.commit() };
}

const span = { from: { x: 0, y: 0 }, to: { x: 2, y: 0 } };

/** The brace's children after its outline: the label's node. */
const labelOf = (node: SceneNode) =>
	(node as ContainerNode).children[1] as SceneNode;

describe("brace label", () => {
	it("writes a string as text beside the tip", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(brace.create({ ...span, label: "2" }));
		commit();
		const label = labelOf(node);
		expect(label.type).toBe("Text");
		expect((label as SceneNode<{ text: string }>).get("text")).toBe("2");
	});

	it("places a node label beside the tip, away from the span", () => {
		const { graph, commit } = manualGraph();
		const formula = rect.create({ width: 1, height: 0.5 });
		const node = graph.root.add(
			brace.create({ ...span, depth: 0.25, labelGap: 0.1, label: formula }),
		);
		commit();
		const box = formula.bounds();
		// The span runs left to right, so the tip points down: the label hangs below it.
		expect(box?.maxY).toBeCloseTo(-0.25 - 0.1, 6);
		expect(((box?.minX ?? 0) + (box?.maxX ?? 0)) / 2).toBeCloseTo(1, 6);
		expect(labelOf(node).type).toBe("Group");
	});

	it("places the label again when the span moves, and when the label changes kind", () => {
		const { graph, commit } = manualGraph();
		const formula = rect.create({ width: 1, height: 0.5 });
		const node = graph.root.add(brace.create({ ...span, label: formula }));
		commit();
		node.update({ to: { x: 4, y: 0 } });
		commit();
		const box = formula.bounds();
		expect(((box?.minX ?? 0) + (box?.maxX ?? 0)) / 2).toBeCloseTo(2, 6);
		node.update({ label: "text" });
		commit();
		expect(labelOf(node).type).toBe("Text");
		node.update({ label: undefined });
		commit();
		expect((node as ContainerNode).children).toHaveLength(1);
	});

	it("draws no label without a span", () => {
		const { graph, commit } = manualGraph();
		const formula = rect.create({ width: 1, height: 1 });
		const node = graph.root.add(brace.create({ label: formula }));
		commit();
		expect((node as ContainerNode).children).toHaveLength(1);
	});
});
