/**
 * Components that plot in data coordinates fail the same way outside a
 * coordinate system: one error naming the component and the parents it needs,
 * thrown on the first commit rather than drawing a scene without it.
 */

import { describe, expect, it } from "vitest";
import type { SceneNode } from "../scene/types.js";
import { axes } from "./axes.js";
import {
	functionGraph,
	parametricGraph,
	polarGraph,
} from "./function-graph.js";
import {
	areaUnderGraph,
	riemannRectangles,
	verticalLineToGraph,
} from "./graph-annotations.js";
import { tangent } from "./graph-tangent.js";
import { implicitFunction } from "./implicit-function.js";
import { mount } from "./test-scene.js";

const cases: [string, () => SceneNode][] = [
	["FunctionGraph", () => functionGraph.create({ function: (x) => x })],
	[
		"ParametricGraph",
		() =>
			parametricGraph.create({
				function: (t) => ({ x: t, y: t }),
				from: 0,
				to: 1,
			}),
	],
	["PolarGraph", () => polarGraph.create({ function: () => 1 })],
	[
		"ImplicitFunction",
		() => implicitFunction.create({ function: (x, y) => x + y }),
	],
	["Tangent", () => tangent.create({ of: (x) => x, at: 1 })],
	["AreaUnderGraph", () => areaUnderGraph.create({ function: (x) => x })],
	["RiemannRectangles", () => riemannRectangles.create({ function: (x) => x })],
	[
		"VerticalLineToGraph",
		() => verticalLineToGraph.create({ function: (x) => x, x: 1 }),
	],
];

describe("data-space components outside a coordinate system", () => {
	for (const [name, create] of cases) {
		it(`${name} throws one error naming itself and the parent it needs`, () => {
			expect(() => mount(create())).toThrow(
				`<${name}> must be rendered inside an <Axes>, <NumberPlane>, or <NumberLine>.`,
			);
		});

		it(`${name} draws inside an axes`, () => {
			const host = axes.create({
				xRange: [-2, 2, 1],
				yRange: [-2, 2, 1],
				width: 4,
				height: 4,
				children: [create()],
			});
			expect(() => mount(host)).not.toThrow();
		});
	}
});
