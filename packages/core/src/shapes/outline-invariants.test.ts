/**
 * Two rules every shape keeps: its bounds enclose what it draws under any
 * placement, tight at the extrema of its curves, and its outline arrays stay
 * the same objects while the inputs they are made from are unchanged.
 */

import { describe, expect, it } from "vitest";
import { linearTransform } from "../coords/linear-transform.js";
import type { Bounds, Matrix, Point } from "../geometry/index.js";
import { cubicBezierComponentAt } from "../geometry/path/cubic.js";
import { random } from "../geometry/random.js";
import { group } from "../scene/group.js";
import type { SceneNode } from "../scene/types.js";
import type { ShapeSpec } from "../spec/types.js";
import { angle, elbow, rightAngle } from "./angle.js";
import {
	annularSector,
	annulus,
	arc,
	arcBetweenPoints,
	sector,
} from "./arc.js";
import { arrow, arrowLoop, doubleArrow, vector } from "./arrow.js";
import { cubicBezier, quadraticBezier } from "./bezier.js";
import { circle, ellipse } from "./circle.js";
import { annotationDot, dot } from "./dot.js";
import { dashedLine, line } from "./line.js";
import { path, plot } from "./path.js";
import { polygon } from "./polygon.js";
import { polygram, regularPolygram, star } from "./polygram.js";
import { rect, square } from "./rect.js";
import { manualGraph, shapeSpec } from "./test-graph.js";

const from = { x: -1.5, y: 0.25 };
const to = { x: 2, y: 1 };
const center = { x: 0.75, y: -0.5 };
const vertex = { x: 0, y: -1 };
const corners = [from, to, vertex];

/** One of each shape, off centre so that a wrong pivot shows. */
const SHAPES: Record<string, () => SceneNode> = {
	angle: () => angle.create({ vertex, from, to, radius: 0.8 }),
	rightAngle: () => rightAngle.create({ vertex, from, to, size: 0.4 }),
	elbow: () => elbow.create({ vertex, width: 0.7, angle: 0.4 }),
	arc: () => arc.create({ center, radius: 1.3, startAngle: 0.3, angle: 4 }),
	arcBetweenPoints: () => arcBetweenPoints.create({ from, to, angle: 2 }),
	sector: () =>
		sector.create({ center, radius: 1.3, startAngle: 1, angle: 2.5 }),
	annulus: () => annulus.create({ center, innerRadius: 0.6, outerRadius: 1.4 }),
	annularSector: () =>
		annularSector.create({
			center,
			innerRadius: 0.6,
			outerRadius: 1.4,
			startAngle: 2,
			angle: 2,
		}),
	arrow: () => arrow.create({ from, to, bend: 0.5 }),
	doubleArrow: () => doubleArrow.create({ from, to }),
	vector: () => vector.create({ to }),
	arrowLoop: () => arrowLoop.create({ center, radius: 0.5 }),
	cubicBezier: () =>
		cubicBezier.create({
			from,
			control1: { x: 4, y: 4 },
			control2: { x: -4, y: 3 },
			to,
		}),
	quadraticBezier: () =>
		quadraticBezier.create({ from, control: { x: 1, y: 5 }, to }),
	circle: () => circle.create({ center, radius: 1.2 }),
	ellipse: () =>
		ellipse.create({ center, radiusX: 1.8, radiusY: 0.5, tilt: 0.7 }),
	dot: () => dot.create({ center }),
	annotationDot: () => annotationDot.create({ center }),
	line: () => line.create({ from, to }),
	dashedLine: () => dashedLine.create({ from, to }),
	pathData: () => path.create({ pathData: "M0 0C1 3 3 -2 2 1A1 2 0 1 0 0 0Z" }),
	pathPoints: () => path.create({ points: corners, closed: true }),
	plot: () =>
		plot.create({
			function: (x) => ({ x, y: Math.sin(x) }),
			domain: [-2, 2],
		}),
	polygonPoints: () => polygon.create({ points: corners }),
	regularPolygon: () => polygon.create({ center, sides: 7, radius: 1.1 }),
	polygram: () => polygram.create({ vertexGroups: [corners] }),
	regularPolygram: () =>
		regularPolygram.create({ center, radius: 1, sides: 6 }),
	star: () => star.create({ center, outerRadius: 1.2, points: 5 }),
	rect: () => rect.create({ center, width: 2, height: 1.2, cornerRadius: 0.4 }),
	square: () => square.create({ center, size: 1.5 }),
};
const NAMES = Object.keys(SHAPES);

/** Points along every curve the shape draws, in scene units. */
function drawnPoints(spec: ShapeSpec): Point[] {
	if (!spec.curvePaths) return spec.polylines.flat();
	return spec.curvePaths.flatMap((curve) => {
		const points = [curve.start];
		let at = curve.start;
		for (const { c1, c2, to } of curve.segments) {
			for (let i = 1; i <= 64; i++) {
				points.push({
					x: cubicBezierComponentAt(at.x, c1.x, c2.x, to.x, i / 64),
					y: cubicBezierComponentAt(at.y, c1.y, c2.y, to.y, i / 64),
				});
			}
			at = to;
		}
		return points;
	});
}

function boxOf(points: readonly Point[]): Bounds {
	return {
		minX: Math.min(...points.map((p) => p.x)),
		minY: Math.min(...points.map((p) => p.y)),
		maxX: Math.max(...points.map((p) => p.x)),
		maxY: Math.max(...points.map((p) => p.y)),
	};
}

/** The most one side of `a` lies outside `b`. */
function overhang(a: Bounds, b: Bounds): number {
	return Math.max(
		b.minX - a.minX,
		b.minY - a.minY,
		a.maxX - b.maxX,
		a.maxY - b.maxY,
	);
}

/**
 * How far a curve can bulge past its flattened outline, in the shape's own
 * units: the flattener allows sqrt(0.0005) of control deviation, and a cubic
 * reaches at most three quarters of the way to its controls.
 */
const FLATNESS = 0.75 * Math.sqrt(0.0005);

describe("bounds under any placement", () => {
	it.each(NAMES)("%s: encloses its outline, tight on its curves", (name) => {
		const rng = random(NAMES.indexOf(name) + 1);
		for (let run = 0; run < 25; run++) {
			const { graph, commit } = manualGraph();
			const node = (SHAPES[name] as () => SceneNode)() as SceneNode<{
				rotation?: number;
				scale?: number;
				x?: number;
			}>;
			const own = rng.uniform(0.3, 2);
			node.update({
				rotation: rng.uniform(-4, 4),
				scale: own,
				x: rng.uniform(-3, 3),
			});
			const [sx, sy, skew] = [
				rng.uniform(0.2, 3) * (rng.chance(0.3) ? -1 : 1),
				rng.uniform(0.2, 3),
				rng.uniform(-1, 1),
			];
			graph.root.add(
				linearTransform.create({
					matrix: { a: sx, b: 0, c: skew, d: sy, e: 1, f: -2 },
					children: [
						group.create({ rotation: rng.uniform(-4, 4), children: [node] }),
					],
				}),
			);
			commit();

			const spec = shapeSpec(node);
			const box = node.bounds() as Bounds;
			const curves = boxOf(drawnPoints(spec));
			const stretch = own * Math.hypot(sx, sy, skew);
			expect(overhang(boxOf(spec.polylines.flat()), box)).toBeLessThan(1e-9);
			expect(overhang(curves, box)).toBeLessThan(FLATNESS * stretch);
			// The sampled curve can fall short of its own extremum by a hair.
			expect(overhang(box, curves)).toBeLessThan(2e-3 * stretch);
		}
	});
});

describe("outline arrays while inputs are unchanged", () => {
	/** The arrays the renderer draws from: the shape's own, or the scene-unit ones under a skew. */
	const outline = (node: SceneNode) => {
		const spec = shapeSpec(node);
		return spec.local ?? spec;
	};
	const placed = (name: string, matrix?: Matrix) => {
		const { graph, commit } = manualGraph();
		const node = (SHAPES[name] as () => SceneNode)() as SceneNode<
			Record<string, unknown>
		>;
		graph.root.add(
			matrix ? linearTransform.create({ matrix, children: [node] }) : node,
		);
		commit();
		return { node, commit };
	};
	const expectKept = (
		{ node, commit }: ReturnType<typeof placed>,
		changes: readonly Record<string, unknown>[],
	) => {
		const { polylines, curvePaths } = outline(node);
		for (const change of changes) {
			node.update(change);
			commit();
			expect(outline(node).polylines).toBe(polylines);
			expect(outline(node).curvePaths).toBe(curvePaths);
		}
	};
	const restyles = [
		{ stroke: "tomato" },
		{ strokeWidth: 0.2 },
		{ opacity: 0.5 },
		{ progress: 0.4 },
		{ zIndex: 3 },
	];

	it.each(NAMES)("%s: a restyle keeps the arrays", (name) => {
		expectKept(placed(name), restyles);
	});

	it.each(NAMES)("%s: a restyle keeps the arrays under a skew", (name) => {
		const skew = { a: 2, b: 0, c: 0.5, d: 1, e: 0, f: 0 };
		const shape = placed(name, skew);
		expect(shapeSpec(shape.node).local).toBeUndefined();
		expectKept(shape, restyles);
	});

	it.each(NAMES)("%s: a move, turn or scale keeps the arrays", (name) => {
		expectKept(placed(name), [
			{ x: 2, y: -1 },
			{ rotation: 0.6 },
			{ scale: 1.5 },
		]);
	});
});
