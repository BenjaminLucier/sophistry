/**
 * Defaults that mean a role read it from the theme they are painted under:
 * the function graph's highlight, the areas and regions, the basis vectors.
 */

import { describe, expect, it } from "vitest";
import { themeContext } from "../scene/context.js";
import { SceneGraph } from "../scene/graph.js";
import type { SceneNode } from "../scene/types.js";
import type { ShapeSpec } from "../spec/types.js";
import { resolveTheme } from "../themes/index.js";
import { axes } from "./axes.js";
import { functionGraph } from "./function-graph.js";
import { areaUnderGraph } from "./graph-annotations.js";
import { basisVectors } from "./linear-transform.js";

const themes = [
	resolveTheme({ mode: "dark" }),
	resolveTheme({ mode: "light" }),
] as const;

function shapesIn(theme: (typeof themes)[number], child: SceneNode) {
	const graph = new SceneGraph({ schedule: () => {} });
	graph.root.provide(themeContext, theme);
	graph.root.add(
		axes.create({
			xRange: [-3, 3],
			yRange: [-3, 3],
			width: 6,
			height: 6,
			axis: { numbers: false },
			children: [child],
		}),
	);
	graph.commit();
	return graph.frame.filter((s): s is ShapeSpec => s.kind === "shape");
}

describe("role defaults", () => {
	it("two themes give two different highlights and series colours", () => {
		expect(themes[0].palette.highlight).not.toBe(themes[1].palette.highlight);
		expect(themes[0].palette.series[0]).not.toBe(themes[1].palette.series[0]);
	});

	it.each(themes)(
		"highlights a function graph stretch in the highlight role (%#)",
		(theme) => {
			const shapes = shapesIn(
				theme,
				functionGraph.create({
					function: (x) => x,
					highlight: { from: -1, to: 1 },
				}),
			);
			expect(shapes.map((s) => s.style.stroke)).toContain(
				theme.palette.highlight,
			);
		},
	);

	it.each(themes)("fills an area in the first series role (%#)", (theme) => {
		const shapes = shapesIn(
			theme,
			areaUnderGraph.create({ function: (x) => x, domain: [-1, 1] }),
		);
		expect(shapes.map((s) => s.style.fill)).toContain(theme.palette.series[0]);
	});

	it.each(themes)(
		"draws basis vectors in the first two series roles (%#)",
		(theme) => {
			const shapes = shapesIn(
				theme,
				basisVectors.create({
					matrix: [
						[1, 0],
						[0, 1],
					],
				} as never),
			);
			const strokes = shapes.map((s) => s.style.stroke);
			expect(strokes).toContain(theme.palette.series[0]);
			expect(strokes).toContain(theme.palette.series[1]);
		},
	);
});
