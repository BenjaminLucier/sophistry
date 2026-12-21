/**
 * The line family. A bent `arrow` / `doubleArrow` aims their tip along the shaft's own analytic tangent
 * (`curveEndBearing`, built on `tangentAtT`) rather than the last span of a
 * flattened approximation of it, checked against the same primitives the
 * shapes use. Plus a spec test per definition: every line is built in
 * absolute coordinates, so the specs equal `bake()` of the same outline.
 */

import { describe, expect, it } from "vitest";
import type { CurvePath, Point } from "../geometry/index.js";
import {
	arcBetweenPointsCurvePath,
	curvePathToPolyline,
	measureCurve,
	polylineToCurvePath,
	tangentAtT,
} from "../geometry/index.js";
import { Invalidate } from "../scene/context.js";
import {
	arrow,
	arrowLoop,
	doubleArrow,
	tipGeometryAt,
	vector,
} from "./arrow.js";
import { dashedLine, dashedLinePattern, line } from "./line.js";
import {
	darkTheme,
	expectBaked,
	manualGraph,
	shapeSpec,
} from "./test-graph.js";

/** Bearing a `"vee"` tip's own three-point polyline was built along: the
 * inverse of `arrowHeadAt`: `tip` is the middle point, and the tip points
 * away from the midpoint of its two wings. */
function veeBearing(vee: Point[]): number {
	const [left, tip, right] = vee as [Point, Point, Point];
	const midX = (left.x + right.x) / 2;
	const midY = (left.y + right.y) / 2;
	return Math.atan2(tip.y - midY, tip.x - midX);
}

const from: Point = { x: -1, y: 0 };
const to: Point = { x: 1, y: 0.4 };
const angle = Math.PI / 2; // a tight quarter-turn: where a chord/finite-difference estimate diverges most from the true tangent

function expectedBearing(curve: CurvePath, atStart: boolean): number {
	const tangent = tangentAtT(measureCurve(curve), atStart ? 0 : 1);
	return atStart
		? Math.atan2(-tangent.y, -tangent.x)
		: Math.atan2(tangent.y, tangent.x);
}

/** The `k`th vee tip of an arrow's curve paths, as `[left, point, right]`: after the shaft, each
 * vee is two barbs that both start at the point. */
function veeOf(paths: readonly CurvePath[] | undefined, k = 0): Point[] {
	const left = paths?.[1 + 2 * k];
	const right = paths?.[2 + 2 * k];
	if (!left || !right) throw new Error("expected a vee tip's two barbs");
	const end = (barb: CurvePath) => (barb.segments[0] as { to: Point }).to;
	expect(left.start).toEqual(right.start);
	return [end(left), left.start, end(right)];
}

describe("bent arrow tip direction", () => {
	it("aims the end tip along the arc's analytic tangent, not its chord", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(arrow.create({ from, to, bend: -angle }));
		commit();
		const spec = shapeSpec(node);
		const curve = arcBetweenPointsCurvePath(from, to, angle);
		// curvePaths: [shaft, tip's two barbs] for a single-ended curved arrow.
		expect(spec.curvePaths).toHaveLength(3);
		// A chord-based estimate would be off by several degrees on a PI/2 turn;
		// the analytic tangent should match to floating-point precision.
		expect(veeBearing(veeOf(spec.curvePaths))).toBeCloseTo(
			expectedBearing(curve, false),
			6,
		);
	});

	it("aims the start tip backwards along the tangent when tipAt is start", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			arrow.create({ from, to, bend: -angle, tipAt: "start" }),
		);
		commit();
		const curve = arcBetweenPointsCurvePath(from, to, angle);
		expect(veeBearing(veeOf(shapeSpec(node).curvePaths))).toBeCloseTo(
			expectedBearing(curve, true),
			6,
		);
	});
});

describe("bent doubleArrow tip direction", () => {
	it("aims both tips along the arc's analytic tangent at each end", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(doubleArrow.create({ from, to, bend: -angle }));
		commit();
		const spec = shapeSpec(node);
		const curve = arcBetweenPointsCurvePath(from, to, angle);
		// curvePaths: [shaft, endTip's two barbs, startTip's two barbs].
		expect(spec.curvePaths).toHaveLength(5);
		expect(veeBearing(veeOf(spec.curvePaths))).toBeCloseTo(
			expectedBearing(curve, false),
			6,
		);
		expect(veeBearing(veeOf(spec.curvePaths, 1))).toBeCloseTo(
			expectedBearing(curve, true),
			6,
		);
	});
});

describe("line", () => {
	it("is described for bindings and instancing", () => {
		expect(line.name).toBe("Line");
		expect(line.descriptor.from.invalidates).toBe(Invalidate.GEOMETRY);
		expect(line.descriptor.to.instanceable).toBe(true);
	});

	it("matches bake() of the segment in absolute coordinates", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			line.create({ from: { x: 0, y: 0 }, to: { x: 2, y: 1 }, stroke: "#f00" }),
		);
		commit();
		expectBaked(
			node,
			{
				closed: false,
				curvePaths: [
					polylineToCurvePath(
						[
							{ x: 0, y: 0 },
							{ x: 2, y: 1 },
						],
						false,
					),
				],
			},
			{ stroke: "#f00" },
		);
	});

	it("draws nothing from a point to itself", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			line.create({ from: { x: 1, y: 1 }, to: { x: 1, y: 1 } }),
		);
		commit();
		expect(shapeSpec(node).polylines).toEqual([]);
	});

	it("keeps its outline for a translation and rebuilds it for an endpoint", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			line.create({ from: { x: 0, y: 0 }, to: { x: 1, y: 0 } }),
		);
		commit();
		const curves = shapeSpec(node).local?.curvePaths;
		node.set("x", 3);
		commit();
		expect(shapeSpec(node).local?.curvePaths).toBe(curves);
		node.set("to", { x: 2, y: 0 });
		commit();
		expect(shapeSpec(node).local?.curvePaths).not.toBe(curves);
	});
});

describe("arrow", () => {
	it("is the shaft then a vee tip, with fillFrom 1", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			arrow.create({ from: { x: 0, y: 0 }, to: { x: 2, y: 0 } }),
		);
		commit();
		const shaft = polylineToCurvePath(
			[
				{ x: 0, y: 0 },
				{ x: 2, y: 0 },
			],
			false,
		);
		const tip = tipGeometryAt("vee", { x: 2, y: 0 }, 0, 0.28);
		expectBaked(node, {
			closed: false,
			curvePaths: [shaft, ...tip.curvePaths],
			fillFrom: 1,
		});
	});

	it("fills a closed tip with the stroke, then the theme foreground", () => {
		const { graph, commit } = manualGraph();
		const stroked = graph.root.add(
			arrow.create({
				from: { x: 0, y: 0 },
				to: { x: 1, y: 0 },
				tipShape: "triangle",
				stroke: "#00ff00",
			}),
		);
		const bare = graph.root.add(
			arrow.create({
				from: { x: 0, y: 0 },
				to: { x: 1, y: 0 },
				tipShape: "triangle",
			}),
		);
		const tipped = graph.root.add(
			arrow.create({
				from: { x: 0, y: 0 },
				to: { x: 1, y: 0 },
				tipShape: "triangle",
				tipFill: "#123456",
			}),
		);
		commit();
		expect(shapeSpec(stroked).closed).toBe(true);
		expect(shapeSpec(stroked).style.fill).toBe("#00ff00");
		expect(shapeSpec(bare).style.fill).toBe(darkTheme.palette.foreground);
		expect(shapeSpec(tipped).style.fill).toBe("#123456");
		// A vee is open: no fill is made up.
		tipped.set("tipShape", "vee");
		commit();
		expect(shapeSpec(tipped).style.fill).toBeNull();
	});

	it("puts tips at both ends for tipAt both and doubleArrow", () => {
		const { graph, commit } = manualGraph();
		const both = graph.root.add(
			arrow.create({ from: { x: 0, y: 0 }, to: { x: 1, y: 0 }, tipAt: "both" }),
		);
		const double = graph.root.add(
			doubleArrow.create({ from: { x: 0, y: 0 }, to: { x: 1, y: 0 } }),
		);
		commit();
		expect(shapeSpec(both).curvePaths).toHaveLength(5);
		expect(resolvedCurves(double)).toEqual(resolvedCurves(both));
	});

	it("vector starts at the origin", () => {
		const { graph, commit } = manualGraph();
		const fromOrigin = graph.root.add(vector.create({ to: { x: 1, y: 2 } }));
		const explicit = graph.root.add(
			arrow.create({ from: { x: 0, y: 0 }, to: { x: 1, y: 2 } }),
		);
		commit();
		expect(resolvedCurves(fromOrigin)).toEqual(resolvedCurves(explicit));
	});
});

describe("short and zero-length arrows", () => {
	const at = { x: 1, y: 1 };

	it("draws nothing for a zero-length vector, arrow or bent arrow", () => {
		const { graph, commit } = manualGraph();
		const nodes = [
			graph.root.add(vector.create({ to: { x: 0, y: 0 } })),
			graph.root.add(arrow.create({ from: at, to: at })),
			graph.root.add(doubleArrow.create({ from: at, to: at })),
			graph.root.add(arrow.create({ from: at, to: at, bend: 0.5 })),
		];
		commit();
		for (const node of nodes) {
			expect(shapeSpec(node).curvePaths).toEqual([]);
			expect(shapeSpec(node).polylines).toEqual([]);
		}
	});

	it("shrinks the tip of an arrow shorter than a few tip lengths", () => {
		const { graph, commit } = manualGraph();
		const short = graph.root.add(
			arrow.create({ from: { x: 0, y: 0 }, to: { x: 0.14, y: 0 } }),
		);
		const long = graph.root.add(
			arrow.create({ from: { x: 0, y: 0 }, to: { x: 2, y: 0 } }),
		);
		commit();
		const extent = (node: typeof short) => {
			const [, ...tip] = shapeSpec(node).curvePaths ?? [];
			const xs = tip.flatMap((path) => [
				path.start.x,
				...path.segments.map((segment) => segment.to.x),
			]);
			return Math.max(...xs) - Math.min(...xs);
		};
		// 0.14 / 3 is the largest tip the shaft carries.
		expect(extent(short)).toBeLessThan(0.14 / 3 + 1e-9);
		expect(extent(long)).toBeGreaterThan(0.1);
		const tip = tipGeometryAt("vee", { x: 2, y: 0 }, 0, 0.28);
		expect(shapeSpec(long).curvePaths?.slice(1)).toEqual(tip.curvePaths);
	});
});

function resolvedCurves(node: Parameters<typeof shapeSpec>[0]) {
	return shapeSpec(node).curvePaths;
}

describe("dashedLine", () => {
	it("fits a whole number of dashes and defaults to butt caps", () => {
		const { graph, commit } = manualGraph();
		const props = { from: { x: 0, y: 0 }, to: { x: 4, y: 0 }, dashCount: 4 };
		const node = graph.root.add(dashedLine.create(props));
		commit();
		const style = shapeSpec(node).style;
		expect(style.lineCap).toBe("butt");
		// 4 dashes of ink 0.5 each, 3 gaps sharing the other 2 units.
		expect(dashedLinePattern(props)).toEqual([0.5, 2 / 3]);
		expect(style.dash).toEqual([0.5, 2 / 3]);
	});

	it("refits the pattern when an endpoint moves", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			dashedLine.create({
				from: { x: 0, y: 0 },
				to: { x: 4, y: 0 },
				dashCount: 2,
			}),
		);
		commit();
		node.set("to", { x: 8, y: 0 });
		commit();
		expect(shapeSpec(node).style.dash).toEqual([2, 4]);
	});
});

/** The shaft of a tipped shape, flattened to points. */
function shaftPoints(node: Parameters<typeof shapeSpec>[0]): Point[] {
	return curvePathToPolyline(shapeSpec(node).curvePaths?.[0] as CurvePath);
}

describe("arrow bend", () => {
	const left: Point = { x: -1, y: 0 };
	const right: Point = { x: 1, y: 0 };

	it("is straight by default and for a bend of 0", () => {
		const { graph, commit } = manualGraph();
		const plain = graph.root.add(arrow.create({ from: left, to: right }));
		const flat = graph.root.add(
			arrow.create({ from: left, to: right, bend: 0 }),
		);
		commit();
		expect(shapeSpec(flat).curvePaths).toEqual(shapeSpec(plain).curvePaths);
		for (const point of shaftPoints(plain)) expect(point.y).toBeCloseTo(0);
	});

	it("bows left of the direction of travel for a positive bend", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			arrow.create({ from: left, to: right, bend: 0.8 }),
		);
		commit();
		const ys = shaftPoints(node).map((point) => point.y);
		// Travelling along +x, left is +y.
		expect(Math.max(...ys)).toBeGreaterThan(0.1);
		expect(Math.min(...ys)).toBeGreaterThanOrEqual(-1e-9);
	});

	it("bows right for a negative bend", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			arrow.create({ from: left, to: right, bend: -0.8 }),
		);
		commit();
		const ys = shaftPoints(node).map((point) => point.y);
		expect(Math.min(...ys)).toBeLessThan(-0.1);
		expect(Math.max(...ys)).toBeLessThanOrEqual(1e-9);
	});

	it("keeps the two arrows of a two-way edge on opposite sides", () => {
		const { graph, commit } = manualGraph();
		const there = graph.root.add(
			arrow.create({ from: left, to: right, bend: 0.5 }),
		);
		const back = graph.root.add(
			arrow.create({ from: right, to: left, bend: 0.5 }),
		);
		commit();
		const upper = shaftPoints(there).map((point) => point.y);
		const lower = shaftPoints(back).map((point) => point.y);
		expect(Math.max(...upper)).toBeGreaterThan(0.05);
		expect(Math.min(...lower)).toBeLessThan(-0.05);
		// Apart everywhere except at the shared ends.
		const sample = (points: Point[]) => points.slice(1, -1);
		for (const a of sample(shaftPoints(there))) {
			for (const b of sample(shaftPoints(back))) {
				expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.01);
			}
		}
	});

	it("bows further the larger the bend", () => {
		const { graph, commit } = manualGraph();
		const mild = graph.root.add(
			arrow.create({ from: left, to: right, bend: 0.3 }),
		);
		const sharp = graph.root.add(
			arrow.create({ from: left, to: right, bend: 1.2 }),
		);
		commit();
		const height = (node: typeof mild) =>
			Math.max(...shaftPoints(node).map((point) => point.y));
		expect(height(sharp)).toBeGreaterThan(height(mild));
	});

	it("keeps the tip at `to`, aimed along the shaft's tangent", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			arrow.create({ from: left, to: right, bend: 1, tipShape: "triangle" }),
		);
		commit();
		const spec = shapeSpec(node);
		const shaft = spec.curvePaths?.[0] as CurvePath;
		const end = shaft.segments[shaft.segments.length - 1] as { to: Point };
		expect(end.to.x).toBeCloseTo(1);
		expect(end.to.y).toBeCloseTo(0);
		// A leftward bow arrives heading down-right: the tip's point is `to`.
		const tip = spec.curvePaths?.[1] as CurvePath;
		const points = [tip.start, ...tip.segments.map((segment) => segment.to)];
		expect(
			points.some((point) => Math.hypot(point.x - 1, point.y) < 1e-6),
		).toBe(true);
	});

	it("bends a double arrow at both tips", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			doubleArrow.create({ from: left, to: right, bend: 0.6 }),
		);
		commit();
		expect(shapeSpec(node).curvePaths).toHaveLength(5);
		expect(
			Math.max(...shaftPoints(node).map((point) => point.y)),
		).toBeGreaterThan(0.05);
	});

	it("is described as an instanceable geometry prop", () => {
		expect(arrow.descriptor.bend.invalidates).toBe(Invalidate.GEOMETRY);
		expect(arrow.descriptor.bend.instanceable).toBe(true);
	});
});

describe("arrow via", () => {
	it("passes through each waypoint", () => {
		const { graph, commit } = manualGraph();
		const via = [
			{ x: 0, y: 1 },
			{ x: 1, y: -1 },
		];
		const node = graph.root.add(
			arrow.create({ from: { x: -2, y: 0 }, to: { x: 2, y: 0 }, via }),
		);
		commit();
		const shaft = shapeSpec(node).curvePaths?.[0] as CurvePath;
		const joins = shaft.segments.map((segment) => segment.to);
		for (const point of via) {
			expect(
				joins.some(
					(join) => Math.hypot(join.x - point.x, join.y - point.y) < 1e-9,
				),
			).toBe(true);
		}
		expect(shaft.start).toEqual({ x: -2, y: 0 });
		expect(joins[joins.length - 1]).toEqual({ x: 2, y: 0 });
	});

	it("takes over from bend", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			arrow.create({
				from: { x: -1, y: 0 },
				to: { x: 1, y: 0 },
				via: [{ x: 0, y: 0 }],
				bend: 2,
			}),
		);
		commit();
		for (const point of shaftPoints(node)) expect(point.y).toBeCloseTo(0);
	});
});

describe("arrowLoop", () => {
	const center: Point = { x: 1, y: 2 };

	it("leaves and returns to a round node's outline, bulging away from it", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			arrowLoop.create({ center, radius: 0.3, loopRadius: 0.35 }),
		);
		commit();
		const points = shaftPoints(node);
		const first = points[0] as Point;
		const last = points[points.length - 1] as Point;
		for (const end of [first, last]) {
			expect(Math.hypot(end.x - center.x, end.y - center.y)).toBeCloseTo(0.3);
		}
		// Above the node by default, and clear of it all along the way.
		expect(Math.max(...points.map((point) => point.y))).toBeGreaterThan(
			center.y + 0.3 + 0.2,
		);
		for (const point of points.slice(1, -1)) {
			expect(
				Math.hypot(point.x - center.x, point.y - center.y),
			).toBeGreaterThanOrEqual(0.3 - 1e-6);
		}
		// It really goes around: wider than the gap between its ends.
		const xs = points.map((point) => point.x);
		expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(
			Math.abs(first.x - last.x),
		);
	});

	it("sits in the direction asked for", () => {
		const { graph, commit } = manualGraph();
		const below = graph.root.add(
			arrowLoop.create({ center, radius: 0.3, direction: -Math.PI / 2 }),
		);
		const rightOf = graph.root.add(
			arrowLoop.create({ center, radius: 0.3, direction: 0 }),
		);
		commit();
		expect(
			Math.min(...shaftPoints(below).map((point) => point.y)),
		).toBeLessThan(center.y - 0.5);
		expect(
			Math.max(...shaftPoints(rightOf).map((point) => point.x)),
		).toBeGreaterThan(center.x + 0.5);
	});

	it("attaches to a box's edge", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			arrowLoop.create({ center, width: 1.2, height: 0.5 }),
		);
		commit();
		const points = shaftPoints(node);
		// Starts and ends on the top edge.
		expect((points[0] as Point).y).toBeCloseTo(center.y + 0.25);
		expect((points[points.length - 1] as Point).y).toBeCloseTo(center.y + 0.25);
		expect(Math.max(...points.map((point) => point.y))).toBeGreaterThan(
			center.y + 0.25 + 0.2,
		);
	});

	it("ends in a tip on the node's outline", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			arrowLoop.create({ center, radius: 0.3, tipShape: "triangle" }),
		);
		commit();
		const spec = shapeSpec(node);
		expect(spec.curvePaths).toHaveLength(2);
		const tip = spec.curvePaths?.[1] as CurvePath;
		const points = [tip.start, ...tip.segments.map((segment) => segment.to)];
		expect(
			points.some(
				(point) =>
					Math.abs(Math.hypot(point.x - center.x, point.y - center.y) - 0.3) <
					1e-6,
			),
		).toBe(true);
	});

	it("is a larger loop for a larger loopRadius", () => {
		const { graph, commit } = manualGraph();
		const small = graph.root.add(arrowLoop.create({ center, loopRadius: 0.2 }));
		const big = graph.root.add(arrowLoop.create({ center, loopRadius: 0.6 }));
		commit();
		const top = (node: typeof small) =>
			Math.max(...shaftPoints(node).map((point) => point.y));
		expect(top(big)).toBeGreaterThan(top(small));
	});
});
