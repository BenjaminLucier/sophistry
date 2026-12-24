/**
 * `MarkOutline.fillFrom`: the subpaths before it are stroked and never filled,
 * so an item of `instances(arrow, ...)` paints and picks as an `arrow` node
 * does. Contexts are recorders, as in `canvas-renderer.test.ts`.
 */

import { describe, expect, it } from "vitest";
import { polylineToCurvePath } from "../geometry/index.js";
import { hitSpec } from "../interact/hit.js";
import { pickMark } from "../interact/pick-items.js";
import { themeContext } from "../scene/context.js";
import { SceneGraph } from "../scene/graph.js";
import { instances } from "../scene/instances.js";
import { arrow, arrowLoop, doubleArrow, vector } from "../shapes/arrow.js";
import type {
	DrawSpec,
	MarkOutline,
	MarksSpec,
	ShapeSpec,
	StrokeStyle,
} from "../spec/types.js";
import { resolveTheme } from "../themes/index.js";
import { paintSpecs } from "./canvas-renderer.js";
import { createPaintCache } from "./paint.js";

type Call = [string, ...unknown[]];

const PATH_OPS = ["moveTo", "lineTo", "bezierCurveTo", "closePath"];

/** The path each `fill()` and `stroke()` painted, in order. */
function painted(spec: DrawSpec): { op: string; path: Call[] }[] {
	const out: { op: string; path: Call[] }[] = [];
	let path: Call[] = [];
	const ctx = new Proxy({} as Record<string, unknown>, {
		get:
			(_, key) =>
			(...args: unknown[]) => {
				const name = String(key);
				if (name === "beginPath") path = [];
				else if (PATH_OPS.includes(name)) path.push([name, ...args]);
				else if (name === "fill" || name === "stroke")
					out.push({ op: name, path: [...path] });
			},
		set: () => true,
	});
	paintSpecs(
		ctx as unknown as CanvasRenderingContext2D,
		[spec],
		new Map(),
		createPaintCache(),
	);
	return out;
}

const style: StrokeStyle = {
	stroke: "#000",
	strokeWidth: 0.1,
	fill: null,
	along: null,
	opacity: 1,
	fillOpacity: 1,
	lineCap: "round",
	lineJoin: "round",
	dash: null,
	dashOffset: 0,
};

/** One item at the origin, filled and stroked. */
function item(outline: MarkOutline): MarksSpec {
	return {
		kind: "marks",
		id: 1,
		zIndex: 0,
		shape: { kind: "outline", ...outline },
		count: 1,
		centers: new Float64Array([0, 0]),
		extents: new Float64Array([10]),
		fills: "#f00",
		alphas: null,
		style,
		progress: 1,
		bounds: null,
	};
}

const bentShaft = [
	{ x: 0, y: 0 },
	{ x: 2, y: 2 },
	{ x: 4, y: 0 },
];
const head = [
	{ x: 4, y: 0 },
	{ x: 5, y: 1 },
	{ x: 5, y: -1 },
];

const shaftOps: Call[] = [
	["moveTo", 0, 0],
	["lineTo", 2, 2],
	["lineTo", 4, 0],
];
const headOps: Call[] = [
	["moveTo", 4, 0],
	["lineTo", 5, 1],
	["lineTo", 5, -1],
	["closePath"],
];

describe("an outline with fillFrom", () => {
	it("fills the subpaths from that index and strokes them all, the earlier ones open", () => {
		const outline = { polylines: [bentShaft, head], closed: true };
		expect(painted(item({ ...outline, fillFrom: 1 }))).toEqual([
			{ op: "fill", path: headOps },
			{ op: "stroke", path: [...shaftOps, ...headOps] },
		]);
	});

	it("does the same for curves", () => {
		const outline = {
			polylines: [bentShaft, head],
			curvePaths: [
				polylineToCurvePath(bentShaft, false),
				polylineToCurvePath(head, true),
			],
			closed: true,
			fillFrom: 1,
		};
		const [fill, stroke] = painted(item(outline));
		expect(fill?.path.filter(([op]) => op === "moveTo")).toEqual([
			["moveTo", 4, 0],
		]);
		expect(stroke?.path.filter(([op]) => op === "moveTo")).toEqual([
			["moveTo", 0, 0],
			["moveTo", 4, 0],
		]);
	});

	it("fills every subpath without it, on one path", () => {
		const all = [...shaftOps, ["closePath"], ...headOps];
		expect(
			painted(item({ polylines: [bentShaft, head], closed: true })),
		).toEqual([
			{ op: "fill", path: all },
			{ op: "stroke", path: all },
		]);
	});

	it("is not picked inside a bent shaft, nor on the chord between its ends", () => {
		const outline = { polylines: [bentShaft, head], closed: true };
		const layer = item({ ...outline, fillFrom: 1 });
		expect(pickMark(layer, { x: 2, y: 1 })).toBeNull();
		expect(pickMark(layer, { x: 2, y: 0 })).toBeNull();
		expect(pickMark(layer, { x: 1, y: 1 })).toBe(0);
		expect(pickMark(layer, { x: 4.8, y: 0 })).toBe(0);
		expect(pickMark(item(outline), { x: 2, y: 1 })).toBe(0);
	});
});

describe("instances of the arrow shapes", () => {
	const from = { x: 0, y: 0 };
	const to = { x: 3, y: 1 };
	const look = {
		tipShape: "triangle",
		tipLength: 0.6,
		stroke: "#fff",
		strokeWidth: 0.05,
	} as const;
	const route = { ...look, from, to, bend: 1.6 };
	const loop = { ...look, center: from, radius: 0.5, loopRadius: 1 };
	const one = { data: [0] };
	const cases = {
		arrow: [arrow.create(route), instances(arrow, { ...one, shared: route })],
		doubleArrow: [
			doubleArrow.create(route),
			instances(doubleArrow, { ...one, shared: route }),
		],
		vector: [
			vector.create({ ...look, to }),
			instances(vector, { ...one, shared: { ...look, to } }),
		],
		arrowLoop: [
			arrowLoop.create(loop),
			instances(arrowLoop, { ...one, shared: loop }),
		],
	} as const;

	for (const [name, nodes] of Object.entries(cases)) {
		it(`paints and picks ${name} as a single node`, () => {
			const graph = new SceneGraph({ schedule: () => {} });
			graph.root.provide(themeContext, resolveTheme({ mode: "dark" }));
			for (const node of nodes) graph.root.add(node);
			graph.commit();
			const [single, layer] = nodes.map(
				(node) => (node as unknown as { spec: DrawSpec }).spec,
			) as [ShapeSpec, MarksSpec];

			const count = (spec: DrawSpec) =>
				painted(spec).map(({ op, path }) => [
					op,
					path.filter(([name]) => name === "bezierCurveTo").length,
				]);
			expect(count(layer)).toEqual(count(single));

			const candidate = { id: 1, pointerEvents: "painted", hitArea: null };
			let hits = 0;
			for (let x = -2.5; x <= 3.5; x += 0.13) {
				for (let y = -2.5; y <= 3.5; y += 0.13) {
					const hit = hitSpec(single, candidate as never, { x, y });
					expect(pickMark(layer, { x, y }) === 0, `${x}, ${y}`).toBe(hit);
					if (hit) hits++;
				}
			}
			expect(hits).toBeGreaterThan(5);
		});
	}
});
