/**
 * `functionGraph`'s discontinuity marks, staircase mode, reactive domain and
 * highlight: exact breaks, dot positions in data units on linear and log axes,
 * exact step corners.
 */

import { describe, expect, it } from "vitest";
import type { Point, Range } from "../geometry/index.js";
import { track } from "../reactive/index.js";
import { themeContext } from "../scene/context.js";
import { SceneGraph } from "../scene/graph.js";
import type { ShapeSpec } from "../spec/types.js";
import { resolveTheme } from "../themes/index.js";
import type { CoordinateSystem } from "./coords.js";
import { coordsContext, createCartesianCoords } from "./coords.js";
import type { FunctionGraphProps } from "./function-graph.js";
import { functionGraph, graphHandle } from "./function-graph.js";

const theme = resolveTheme({ mode: "dark" });

/** x in [-4, 4] over 8 units, y in [-2, 2] over 4: one data unit, one scene unit. */
function unitCoords(): CoordinateSystem {
	return createCartesianCoords({
		xRange: [-4, 4],
		yRange: [-2, 2],
		width: 8,
		height: 4,
		center: { x: 0, y: 0 },
	});
}

function drawn(
	props: Parameters<typeof functionGraph.create>[0],
	coords: CoordinateSystem = unitCoords(),
) {
	const graph = new SceneGraph({ schedule: () => {} });
	graph.root.provide(themeContext, theme);
	graph.root.provide(coordsContext, coords);
	const node = graph.root.add(functionGraph.create(props));
	graph.commit();
	const shapes = () =>
		graph.frame.filter((spec) => spec.kind === "shape") as ShapeSpec[];
	return {
		graph,
		node,
		coords,
		commit: () => graph.commit(),
		shapes,
		curve: () => shapes()[0] as ShapeSpec,
		/** The dots (closed shapes), their centres in scene units. */
		dots: () =>
			shapes()
				.filter((spec) => spec.closed)
				.map((spec) => {
					const points = spec.polylines.flat();
					const xs = points.map((p) => p.x);
					const ys = points.map((p) => p.y);
					return {
						x: (Math.min(...xs) + Math.max(...xs)) / 2,
						y: (Math.min(...ys) + Math.max(...ys)) / 2,
						radius: (Math.max(...xs) - Math.min(...xs)) / 2,
						open: spec.style.fill === theme.palette.background,
						spec,
					};
				}),
	};
}

const floor = Math.floor;
const hyperbolaWithHole = (x: number) => (x * x - 1) / (x - 1);

describe("holes", () => {
	it("breaks the curve at the hole and puts an open dot at the limit", () => {
		const { curve, dots } = drawn({ function: hyperbolaWithHole, holes: [1] });
		const runs = curve().polylines;
		expect(runs).toHaveLength(2);
		expect(Math.max(...runs[0].map((p) => p.x))).toBeLessThan(1);
		expect(Math.min(...runs[1].map((p) => p.x))).toBeGreaterThan(1);
		// Nothing bridges the hole: no run has a point on each side of it.
		for (const run of runs) {
			expect(run.some((p) => p.x < 1) && run.some((p) => p.x > 1)).toBe(false);
		}
		const [hole] = dots();
		expect(dots()).toHaveLength(1);
		expect(hole.open).toBe(true);
		expect(hole.x).toBeCloseTo(1, 9);
		expect(hole.y).toBeCloseTo(2, 9);
	});

	it("never evaluates the function at the hole", () => {
		const seen: number[] = [];
		drawn({
			function: (x) => {
				seen.push(x);
				return hyperbolaWithHole(x);
			},
			holes: [1],
		});
		expect(seen).not.toContain(1);
	});

	it("reads a hole at an end of the domain from inside the domain", () => {
		const f = (x: number) => (x < -1 || x > 1 ? 2 : x === 1 ? -2 : x / 2);
		const { curve, dots } = drawn({
			function: f,
			domain: [-1, 1],
			holes: [-1, 1],
			jumpThreshold: 100,
		});
		expect(dots().map((dot) => [dot.x, dot.y])).toEqual([
			[expect.closeTo(-1, 6), expect.closeTo(-0.5, 6)],
			[expect.closeTo(1, 6), expect.closeTo(0.5, 6)],
		]);
		// The value at the hole itself is not part of the curve.
		for (const p of curve().polylines.flat()) {
			expect(p.y).toBeCloseTo(p.x / 2, 6);
		}
	});

	it("breaks exactly where the inputs are far larger than the domain", () => {
		const at = 1_700_000_000_000;
		const seen: number[] = [];
		const coords = createCartesianCoords({
			xRange: [at - 10, at + 10],
			yRange: [-2, 2],
			width: 8,
			height: 4,
			center: { x: 0, y: 0 },
		});
		drawn(
			{
				function: (x) => {
					seen.push(x);
					return x < at ? -1 : 1;
				},
				discontinuities: [at],
			},
			coords,
		);
		expect(seen).not.toContain(at);
	});

	it("keeps the break when the jump heuristic is switched far off", () => {
		const { curve } = drawn({
			function: (x) => (x < 0 ? -1 : 1),
			holes: [0],
			jumpThreshold: 100,
			samples: 20,
		});
		expect(curve().polylines).toHaveLength(2);
	});

	it("draws no dot for a hole outside the domain or the plotting area", () => {
		expect(
			drawn({
				function: hyperbolaWithHole,
				holes: [1],
				domain: [-3, 0],
			}).dots(),
		).toHaveLength(0);
		// The limit 2 is above a y range of [-2, 1].
		const coords = createCartesianCoords({
			xRange: [-4, 4],
			yRange: [-2, 1],
			width: 8,
			height: 3,
			center: { x: 0, y: 0 },
		});
		expect(
			drawn({ function: hyperbolaWithHole, holes: [1] }, coords).dots(),
		).toHaveLength(0);
	});

	it("sizes dots in scene units and places them in data units", () => {
		const { dots } = drawn({
			function: hyperbolaWithHole,
			holes: [1],
			markerRadius: 0.2,
		});
		expect(dots()[0].radius).toBeCloseTo(0.2, 6);
	});

	it("places the dot through log axes", () => {
		const coords = createCartesianCoords({
			xRange: [1, 1000],
			yRange: [1, 100],
			xScale: "log",
			yScale: "log",
			width: 8,
			height: 4,
			center: { x: 0, y: 0 },
		});
		const f = (x: number) => (x === 10 ? Number.NaN : 5);
		const { dots } = drawn({ function: f, holes: [10], samples: 40 }, coords);
		const at = coords.coordsToPoint(10, 5);
		expect(dots()).toHaveLength(1);
		expect(dots()[0].x).toBeCloseTo(at.x, 6);
		expect(dots()[0].y).toBeCloseTo(at.y, 6);
	});
});

describe("points, filled dots and ends", () => {
	it("draws filled dots by default and open ones on request", () => {
		const { dots } = drawn({
			function: (x) => x,
			points: [
				{ x: 1, y: 1 },
				{ x: -1, y: 0.5, open: true },
			],
		});
		const [filled, open] = dots();
		expect(filled.open).toBe(false);
		expect(filled).toMatchObject({
			x: expect.closeTo(1, 6),
			y: expect.closeTo(1, 6),
		});
		expect(open.open).toBe(true);
		expect(open.x).toBeCloseTo(-1, 6);
		expect(open.y).toBeCloseTo(0.5, 6);
	});

	it("puts a filled dot on the curve at each filled input", () => {
		const { dots } = drawn({ function: (x) => x * x, filled: [1, -1] });
		expect(dots().map((d) => [d.x, d.y, d.open])).toEqual([
			[expect.closeTo(1, 6), expect.closeTo(1, 6), false],
			[expect.closeTo(-1, 6), expect.closeTo(1, 6), false],
		]);
	});

	it("marks the domain ends open, closed or not at all", () => {
		const { dots } = drawn({
			function: (x) => x / 2,
			domain: [-2, 2],
			ends: { start: "open", end: "closed" },
		});
		expect(dots()).toHaveLength(2);
		expect(dots()[0]).toMatchObject({ open: true });
		expect(dots()[0].x).toBeCloseTo(-2, 6);
		expect(dots()[0].y).toBeCloseTo(-1, 6);
		expect(dots()[1]).toMatchObject({ open: false });
		expect(dots()[1].x).toBeCloseTo(2, 6);
		expect(
			drawn({ function: (x) => x, ends: { start: "none" } }).dots(),
		).toHaveLength(0);
	});

	it("takes the limit for an end where the function is undefined", () => {
		const { dots } = drawn({
			function: (x) => (x === 0 ? Number.NaN : x + 1),
			domain: [0, 2],
			ends: { start: "open" },
		});
		expect(dots()[0].x).toBeCloseTo(0, 6);
		expect(dots()[0].y).toBeCloseTo(1, 5);
	});

	it("draws dots only inside the domain", () => {
		const { dots } = drawn({
			function: (x) => x,
			domain: [0, 2],
			points: [{ x: -1, y: -1 }],
		});
		expect(dots()).toHaveLength(0);
	});
});

describe("jumps", () => {
	it("draws no dot on the side of a domain end that has no curve", () => {
		const { dots } = drawn({
			function: (x) => (x < -1 ? -1.5 : x < 1 ? 0 : 1.5),
			domain: [-1, 1],
			jumps: [-1, 1],
			jumpThreshold: 100,
		});
		expect(dots().map((dot) => [dot.x, dot.y, dot.open])).toEqual([
			[expect.closeTo(-1, 6), expect.closeTo(0, 6), false],
			[expect.closeTo(1, 6), expect.closeTo(0, 6), true],
		]);
	});

	const sign = (x: number) => (x < 0 ? -1 : 1);

	it("breaks exactly and marks both limits, left open and right closed by default", () => {
		const { curve, dots } = drawn({
			function: sign,
			jumps: [0],
			jumpThreshold: 100,
			samples: 30,
		});
		const runs = curve().polylines;
		expect(runs).toHaveLength(2);
		for (const run of runs) {
			expect(run.some((p) => p.x < 0) && run.some((p) => p.x > 0)).toBe(false);
		}
		const [left, right] = dots();
		expect([left.x, left.y, left.open]).toEqual([
			expect.closeTo(0, 6),
			expect.closeTo(-1, 6),
			true,
		]);
		expect([right.x, right.y, right.open]).toEqual([
			expect.closeTo(0, 6),
			expect.closeTo(1, 6),
			false,
		]);
	});

	it("takes each side's marker from the entry", () => {
		const { dots } = drawn({
			function: sign,
			jumps: [{ x: 0, left: "closed", right: "none" }],
		});
		expect(dots()).toHaveLength(1);
		expect(dots()[0].open).toBe(false);
		expect(dots()[0].y).toBeCloseTo(-1, 6);
	});

	it("breaks and marks a jump on a log axis at the mapped positions", () => {
		const coords = createCartesianCoords({
			xRange: [1, 1000],
			yRange: [1, 100],
			xScale: "log",
			yScale: "log",
			width: 8,
			height: 4,
			center: { x: 0, y: 0 },
		});
		const { dots, curve } = drawn(
			{ function: (x) => (x < 100 ? 2 : 50), jumps: [100], samples: 60 },
			coords,
		);
		expect(curve().polylines).toHaveLength(2);
		const [left, right] = dots();
		const leftAt = coords.coordsToPoint(100, 2);
		const rightAt = coords.coordsToPoint(100, 50);
		expect([left.x, left.y]).toEqual([
			expect.closeTo(leftAt.x, 4),
			expect.closeTo(leftAt.y, 6),
		]);
		expect([right.x, right.y]).toEqual([
			expect.closeTo(rightAt.x, 4),
			expect.closeTo(rightAt.y, 6),
		]);
	});
});

describe("step mode", () => {
	/** Corner points of the staircase, in data (= scene) units. */
	const corners = (runs: Point[][]) =>
		runs.map((run) => run.map((p) => [p.x, p.y]));

	it("holds f(edge) after each integer edge, with exact corners", () => {
		const { curve } = drawn({ function: floor, domain: [0, 3], step: "after" });
		expect(corners(curve().polylines)).toEqual([
			[
				[0, 0],
				[1, 0],
				[1, 1],
				[2, 1],
				[2, 2],
				[3, 2],
			],
		]);
	});

	it("holds f(next edge) before it", () => {
		const { curve } = drawn({
			function: Math.ceil,
			domain: [0, 2],
			step: "before",
		});
		expect(corners(curve().polylines)).toEqual([
			[
				[0, 1],
				[1, 1],
				[1, 2],
				[2, 2],
			],
		]);
	});

	it("centres each level on its breakpoint", () => {
		const { curve } = drawn({
			function: Math.round,
			domain: [0, 2],
			step: "center",
		});
		// Breakpoints 0, 1, 2; edges at the domain ends and the midpoints 0.5, 1.5.
		expect(corners(curve().polylines)).toEqual([
			[
				[0, 0],
				[0.5, 0],
				[0.5, 1],
				[1.5, 1],
				[1.5, 2],
				[2, 2],
			],
		]);
	});

	it("honours explicit breaks and a step width", () => {
		const cdf = (x: number) => (x < 1 ? 0 : x < 2.5 ? 0.25 : 1);
		const explicit = drawn({
			function: cdf,
			domain: [0, 4],
			step: "after",
			breaks: [1, 2.5],
		});
		expect(corners(explicit.curve().polylines)).toEqual([
			[
				[0, 0],
				[1, 0],
				[1, 0.25],
				[2.5, 0.25],
				[2.5, 1],
				[4, 1],
			],
		]);
		const wide = drawn({
			function: (x) => floor(x / 2) * 2,
			domain: [0, 4],
			step: "after",
			stepWidth: 2,
		});
		expect(corners(wide.curve().polylines)).toEqual([
			[
				[0, 0],
				[2, 0],
				[2, 2],
				[4, 2],
			],
		]);
	});

	it("leaves the plateaus apart without risers", () => {
		const { curve } = drawn({
			function: floor,
			domain: [0, 3],
			step: "after",
			risers: false,
		});
		expect(corners(curve().polylines)).toEqual([
			[
				[0, 0],
				[1, 0],
			],
			[
				[1, 1],
				[2, 1],
			],
			[
				[2, 2],
				[3, 2],
			],
		]);
	});

	it("marks the joins of a CDF-like staircase: left open, right closed", () => {
		const { dots } = drawn({
			function: floor,
			domain: [0, 3],
			step: "after",
			risers: false,
			jumps: true,
		});
		expect(dots().map((d) => [d.x, d.y, d.open])).toEqual([
			[expect.closeTo(1, 6), expect.closeTo(0, 6), true],
			[expect.closeTo(1, 6), expect.closeTo(1, 6), false],
			[expect.closeTo(2, 6), expect.closeTo(1, 6), true],
			[expect.closeTo(2, 6), expect.closeTo(2, 6), false],
		]);
	});

	it("flips the default markers for before and honours listed jumps", () => {
		const before = drawn({
			function: Math.ceil,
			domain: [0, 2],
			step: "before",
			jumps: true,
		});
		expect(before.dots().map((d) => d.open)).toEqual([false, true]);
		const listed = drawn({
			function: floor,
			domain: [0, 3],
			step: "after",
			jumps: [{ x: 2, left: "none", right: "open" }],
		});
		expect(listed.dots().map((d) => [d.x, d.y, d.open])).toEqual([
			[expect.closeTo(2, 6), expect.closeTo(2, 6), true],
		]);
	});

	it("puts the end dots on the plateau ends", () => {
		const { dots } = drawn({
			function: floor,
			domain: [0, 2.5],
			step: "after",
			ends: { start: "closed", end: "open" },
		});
		expect(dots().map((d) => [d.x, d.y, d.open])).toEqual([
			[expect.closeTo(0, 6), expect.closeTo(0, 6), false],
			[expect.closeTo(2.5, 6), expect.closeTo(2, 6), true],
		]);
	});

	it("evaluates only at the edges", () => {
		const seen = new Set<number>();
		drawn({
			function: (x) => {
				seen.add(x);
				return floor(x);
			},
			domain: [0, 3],
			step: "after",
		});
		expect([...seen].sort()).toEqual([0, 1, 2]);
	});

	it("clips plateaus outside the plotting area exactly at its edge", () => {
		const { curve } = drawn({
			function: (x) => 3 * floor(x),
			domain: [0, 2],
			step: "after",
			clipPadding: 0,
		});
		// 0, then 3 (above y = 2): the riser is cut at y = 2 and the plateau at 3 is gone.
		expect(corners(curve().polylines)).toEqual([
			[
				[0, 0],
				[1, 0],
				[1, 2],
			],
		]);
	});

	it("reads the step level back through the graph handle", () => {
		const { node } = drawn({ function: floor, domain: [0, 3], step: "after" });
		expect(graphHandle(node).pointAt(1.5)).toEqual({ x: 1.5, y: 1 });
	});
});

describe("domain", () => {
	it.each(["after", "before", "center"] as const)(
		"draws no staircase over an infinite domain (step %s)",
		(step) => {
			const { shapes } = drawn({
				function: floor,
				domain: [0, Number.POSITIVE_INFINITY],
				step,
			});
			expect(shapes().flatMap((spec) => spec.polylines)).toEqual([]);
		},
	);

	it("follows a bound domain as it grows", () => {
		const domain = track<Range>([-2, -1]);
		const { curve, commit } = drawn({
			function: (x) => x / 4,
			domain,
		});
		const maxX = () =>
			Math.max(
				...curve()
					.polylines.flat()
					.map((p) => p.x),
			);
		expect(maxX()).toBeCloseTo(-1, 9);
		domain.set([-2, 1.5]);
		commit();
		expect(maxX()).toBeCloseTo(1.5, 9);
		expect(
			Math.min(
				...curve()
					.polylines.flat()
					.map((p) => p.x),
			),
		).toBeCloseTo(-2, 9);
	});

	it("keeps a dot back until the domain reaches it", () => {
		const domain = track<Range>([-2, 0]);
		const { dots, commit } = drawn({
			function: hyperbolaWithHole,
			holes: [1],
			domain,
		});
		expect(dots()).toHaveLength(0);
		domain.set([-2, 3]);
		commit();
		expect(dots()).toHaveLength(1);
		expect(dots()[0].y).toBeCloseTo(2, 9);
	});

	it("plots right to left when from is above to", () => {
		const { curve } = drawn({ function: (x) => x / 4, domain: [2, -2] });
		const points = curve().polylines[0];
		expect(points[0].x).toBeCloseTo(2, 9);
		expect(points.at(-1)?.x).toBeCloseTo(-2, 9);
	});
});

describe("highlight", () => {
	it("draws the stretch thicker and in the theme highlight colour", () => {
		const { shapes } = drawn({
			function: (x) => x / 4,
			highlight: { from: -1, to: 1 },
		});
		expect(shapes()).toHaveLength(2);
		const [curve, over] = shapes();
		expect(over.style.stroke).toBe(theme.palette.highlight);
		expect(over.style.strokeWidth).toBeGreaterThan(curve.style.strokeWidth);
		const xs = over.polylines.flat().map((p) => p.x);
		expect(Math.min(...xs)).toBeCloseTo(-1, 9);
		expect(Math.max(...xs)).toBeCloseTo(1, 9);
	});

	it("takes its own stroke and width", () => {
		const { shapes } = drawn({
			function: (x) => x / 4,
			highlight: { from: -1, to: 1, stroke: "tomato", strokeWidth: 0.2 },
		});
		expect(shapes()[1].style.strokeWidth).toBe(0.2);
		expect(shapes()[1].style.stroke).not.toBe(theme.palette.highlight);
	});

	it("is clamped to the domain", () => {
		const { shapes } = drawn({
			function: (x) => x / 4,
			domain: [0, 2],
			highlight: { from: -3, to: 1 },
		});
		const xs = shapes()[1]
			.polylines.flat()
			.map((p) => p.x);
		expect(Math.min(...xs)).toBeCloseTo(0, 9);
		expect(Math.max(...xs)).toBeCloseTo(1, 9);
	});

	it("moves with a bound highlight and goes away when unset", () => {
		const highlight = track<FunctionGraphProps["highlight"]>({
			from: -1,
			to: 0,
		});
		const { shapes, commit } = drawn({ function: (x) => x / 4, highlight });
		const maxX = () =>
			Math.max(
				...shapes()[1]
					.polylines.flat()
					.map((p) => p.x),
			);
		expect(maxX()).toBeCloseTo(0, 9);
		highlight.set({ from: -1, to: 2 });
		commit();
		expect(maxX()).toBeCloseTo(2, 9);
		highlight.set(undefined);
		commit();
		expect(shapes()).toHaveLength(1);
	});

	it("does not break at a hole inside the stretch", () => {
		const { shapes } = drawn({
			function: hyperbolaWithHole,
			holes: [1],
			highlight: { from: 0, to: 2 },
		});
		const over = shapes().find((spec) => !spec.closed && spec !== shapes()[0]);
		expect(over?.polylines).toHaveLength(2);
	});

	it("is not resampled when only the stroke changes", () => {
		let calls = 0;
		const stroke = track("tomato");
		const { commit, curve } = drawn({
			function: (x) => {
				calls++;
				return x / 4;
			},
			stroke,
			highlight: { from: -1, to: 1 },
		});
		const before = calls;
		stroke.set("gold");
		commit();
		expect(calls).toBe(before);
		expect(curve().style.stroke).toBe("gold");
	});

	it("recolours the marks and the highlight width with the curve", () => {
		const stroke = track("tomato");
		const strokeWidth = track(0.1);
		const { commit, dots, shapes } = drawn({
			function: hyperbolaWithHole,
			holes: [1],
			stroke,
			strokeWidth,
			highlight: { from: -1, to: 0 },
		});
		stroke.set("gold");
		strokeWidth.set(0.2);
		commit();
		expect(dots()[0].spec.style.stroke).toBe("gold");
		expect(shapes()[1].style.strokeWidth).toBeCloseTo(0.2 * 1.8, 9);
	});
});
