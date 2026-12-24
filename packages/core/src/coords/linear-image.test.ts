/**
 * `linearImage`: the unit circle's image is the ellipse whose semi-axes are
 * the matrix's singular values, the unit square's a parallelogram on the
 * images of the basis vectors, points move with the map, and a bound matrix
 * animates it.
 */

import { describe, expect, it } from "vitest";
import type { Matrix, Point } from "../geometry/index.js";
import {
	applyToPoint,
	linearMap,
	matrixFromRows,
	singularValueDecomposition,
} from "../geometry/index.js";
import { track } from "../reactive/index.js";
import { linearImage, linearImagePoints } from "./linear-image.js";
import { numberPlane } from "./number-plane.js";
import { mount, theme } from "./test-scene.js";

const MAPS: Matrix[] = [
	linearMap([
		[3, 0],
		[0, 1],
	]),
	linearMap([
		[1, 1],
		[0, 1],
	]),
	linearMap([
		[2, -1],
		[1, 1.5],
	]),
	linearMap([
		[0, 1],
		[1, 0],
	]),
];

describe("linearImagePoints of the unit circle", () => {
	it("is an ellipse with the singular values as semi-axes", () => {
		for (const matrix of MAPS) {
			const { values } = singularValueDecomposition(matrix);
			const ring = linearImagePoints(matrix, "unitCircle", 360);
			const radii = ring.map((p) => Math.hypot(p.x, p.y));
			expect(Math.max(...radii)).toBeCloseTo(values[0], 9);
			expect(Math.min(...radii)).toBeCloseTo(values[1], 9);
		}
	});

	it("points its long axis along the left singular vector", () => {
		for (const matrix of MAPS) {
			const { values, angleOut } = singularValueDecomposition(matrix);
			if (Math.abs(values[0] - values[1]) < 1e-9) continue;
			const ring = linearImagePoints(matrix, "unitCircle", 360);
			const far = ring.reduce((best, p) =>
				Math.hypot(p.x, p.y) > Math.hypot(best.x, best.y) ? p : best,
			);
			const cross = far.x * Math.sin(angleOut) - far.y * Math.cos(angleOut);
			expect(Math.abs(cross)).toBeLessThan(1e-9);
		}
	});

	it("satisfies the ellipse equation of the map's inverse", () => {
		const matrix = MAPS[2] as Matrix;
		const det = matrix.a * matrix.d - matrix.b * matrix.c;
		for (const p of linearImagePoints(matrix, "unitCircle", 64)) {
			// (x, y) = M(u, v) with u² + v² = 1.
			const u = (matrix.d * p.x - matrix.c * p.y) / det;
			const v = (-matrix.b * p.x + matrix.a * p.y) / det;
			expect(u * u + v * v).toBeCloseTo(1, 9);
		}
	});

	it("collapses to a segment for a rank-one map and has a zero short axis", () => {
		const flat = matrixFromRows([
			[1, 2],
			[2, 4],
		]);
		const ring = linearImagePoints(flat, "unitCircle", 64);
		for (const p of ring) expect(p.y).toBeCloseTo(2 * p.x, 9);
		const { values } = singularValueDecomposition(flat);
		expect(values[1]).toBeCloseTo(0, 9);
		expect(values[0]).toBeCloseTo(5, 9);
	});

	it("samples the number of points asked for", () => {
		expect(linearImagePoints(MAPS[0] as Matrix, "unitCircle", 40)).toHaveLength(
			40,
		);
	});
});

describe("linearImagePoints of the square and of points", () => {
	it("is the parallelogram on the images of the basis vectors", () => {
		const shear = MAPS[1] as Matrix;
		expect(linearImagePoints(shear, "unitSquare")).toEqual([
			{ x: 0, y: 0 },
			{ x: 1, y: 0 },
			{ x: 2, y: 1 },
			{ x: 1, y: 1 },
		]);
	});

	it("maps given points one for one", () => {
		const points = [
			{ x: 1, y: 2 },
			{ x: -1, y: 0.5 },
		];
		const matrix = MAPS[2] as Matrix;
		expect(linearImagePoints(matrix, points)).toEqual(
			points.map((p) => applyToPoint(matrix, p)),
		);
	});
});

function plane(child: ReturnType<typeof linearImage.create>) {
	return numberPlane.create({
		xRange: [-4, 4, 1],
		yRange: [-3, 3, 1],
		width: 8,
		height: 6,
		children: [child],
	});
}

describe("linearImage", () => {
	it("draws a closed ellipse outline in the second series colour", () => {
		const scene = mount(
			plane(linearImage.create({ matrix: MAPS[0], zIndex: 5 })),
		);
		const shape = scene.shapes().find((s) => s.zIndex === 5)!;
		expect(shape.closed).toBe(true);
		expect(shape.style.stroke).toBe(theme.palette.series[1]);
		const radii = (shape.polylines[0] as Point[]).map((p) =>
			Math.hypot(p.x, p.y),
		);
		expect(Math.max(...radii)).toBeCloseTo(3, 6);
		expect(Math.min(...radii)).toBeCloseTo(1, 6);
	});

	it("maps through the plane's data units", () => {
		// Data x runs -4..4 over 4 scene units: the image is half as wide.
		const scene = mount(
			numberPlane.create({
				xRange: [-4, 4, 1],
				yRange: [-3, 3, 1],
				width: 4,
				height: 6,
				children: [
					linearImage.create({ matrix: MAPS[0], of: "unitSquare", zIndex: 5 }),
				],
			}),
		);
		const ring = scene.shapes().find((s) => s.zIndex === 5)!
			.polylines[0] as Point[];
		[0, 1.5, 1.5, 0].forEach((x, i) => {
			expect(ring[i]?.x).toBeCloseTo(x, 9);
		});
		[0, 0, 1, 1].forEach((y, i) => {
			expect(ring[i]?.y).toBeCloseTo(y, 9);
		});
	});

	it("leaves points open unless closed is given", () => {
		const draw = (closed?: boolean) =>
			mount(
				plane(
					linearImage.create({
						matrix: MAPS[1],
						of: [
							{ x: 0, y: 0 },
							{ x: 1, y: 1 },
							{ x: 2, y: 0 },
						],
						closed,
						zIndex: 5,
					}),
				),
			)
				.shapes()
				.find((s) => s.zIndex === 5)!;
		expect(draw().closed).toBe(false);
		expect(draw(true).closed).toBe(true);
	});

	it("follows a bound matrix", () => {
		const matrix = track<Matrix>(MAPS[0] as Matrix);
		const scene = mount(plane(linearImage.create({ matrix, zIndex: 5 })));
		const longest = () =>
			Math.max(
				...(
					scene.shapes().find((s) => s.zIndex === 5)!.polylines[0] as Point[]
				).map((p) => Math.hypot(p.x, p.y)),
			);
		expect(longest()).toBeCloseTo(3, 6);
		matrix.set(
			linearMap([
				[5, 0],
				[0, 1],
			]),
		);
		scene.commit();
		expect(longest()).toBeCloseTo(5, 6);
	});

	it("takes rows", () => {
		const scene = mount(
			plane(
				linearImage.create({
					matrix: [
						[2, 0],
						[0, 2],
					],
					of: "unitSquare",
					zIndex: 5,
				}),
			),
		);
		const ring = scene.shapes().find((s) => s.zIndex === 5)!
			.polylines[0] as Point[];
		expect(ring[2]).toEqual({ x: 2, y: 2 });
	});
});

describe("linearImagePoints", () => {
	it.each([Number.NaN, Number.POSITIVE_INFINITY])(
		"draws the coarsest ring for %s samples",
		(samples) => {
			expect(
				linearImagePoints(MAPS[0] as Matrix, "unitCircle", samples),
			).toHaveLength(3);
		},
	);
});
