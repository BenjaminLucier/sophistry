import { describe, expect, it } from "vitest";
import { delaunayTriangleIndices } from "./delaunay.js";
import { random } from "./random.js";

/** Shoelace area of a convex hull given as ordered vertices. */
function polygonArea(points: { x: number; y: number }[]): number {
	let sum = 0;
	for (let i = 0; i < points.length; i++) {
		const a = points[i];
		const b = points[i + 1] ?? points[0];
		sum += a.x * b.y - b.x * a.y;
	}
	return Math.abs(sum) / 2;
}

function triangleArea(
	a: { x: number; y: number },
	b: { x: number; y: number },
	c: { x: number; y: number },
): number {
	return Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2;
}

describe("delaunayTriangleIndices", () => {
	it("returns [] for fewer than 3 points", () => {
		expect(delaunayTriangleIndices([0, 1], [0, 1])).toEqual([]);
		expect(delaunayTriangleIndices([], [])).toEqual([]);
	});

	it("returns [] for collinear points", () => {
		expect(delaunayTriangleIndices([0, 1, 2, 3], [0, 1, 2, 3])).toEqual([]);
	});

	it("every triangle has 3 distinct, in-range indices", () => {
		const xs = [0, 1, 0, 1, 0.5];
		const ys = [0, 0, 1, 1, 0.5];
		const triangles = delaunayTriangleIndices(xs, ys);
		expect(triangles.length).toBeGreaterThan(0);
		for (const [a, b, c] of triangles) {
			expect(new Set([a, b, c]).size).toBe(3);
			for (const i of [a, b, c]) {
				expect(i).toBeGreaterThanOrEqual(0);
				expect(i).toBeLessThan(xs.length);
			}
		}
	});

	it("triangulates a square plus centre point (5 points) into 4 triangles covering the square's area", () => {
		const xs = [0, 1, 0, 1, 0.5];
		const ys = [0, 0, 1, 1, 0.5];
		const triangles = delaunayTriangleIndices(xs, ys);
		expect(triangles).toHaveLength(4);

		const totalArea = triangles.reduce(
			(sum, [a, b, c]) =>
				sum +
				triangleArea(
					{ x: xs[a], y: ys[a] },
					{ x: xs[b], y: ys[b] },
					{ x: xs[c], y: ys[c] },
				),
			0,
		);
		expect(totalArea).toBeCloseTo(1); // the unit square's area
	});

	it("triangulates a 3x3 grid into triangles whose total area equals the hull's area", () => {
		const xs: number[] = [];
		const ys: number[] = [];
		for (let r = 0; r < 3; r++) {
			for (let c = 0; c < 3; c++) {
				xs.push(c);
				ys.push(r);
			}
		}
		const triangles = delaunayTriangleIndices(xs, ys);
		expect(triangles.length).toBeGreaterThan(0);

		const totalArea = triangles.reduce(
			(sum, [a, b, c]) =>
				sum +
				triangleArea(
					{ x: xs[a], y: ys[a] },
					{ x: xs[b], y: ys[b] },
					{ x: xs[c], y: ys[c] },
				),
			0,
		);
		const hullArea = polygonArea([
			{ x: 0, y: 0 },
			{ x: 2, y: 0 },
			{ x: 2, y: 2 },
			{ x: 0, y: 2 },
		]);
		expect(totalArea).toBeCloseTo(hullArea);
	});

	it("does not crash on duplicate/near-duplicate points", () => {
		const xs = [0, 1, 0, 1, 0.5, 0.5 + 1e-12];
		const ys = [0, 0, 1, 1, 0.5, 0.5 + 1e-12];
		expect(() => delaunayTriangleIndices(xs, ys)).not.toThrow();
	});
});

describe("delaunayTriangleIndices on scattered points", () => {
	const rng = random(3);
	const scatter = (count: number, point: () => [number, number]) =>
		Array.from({ length: count }, point);
	const corners: [number, number][] = [
		[0, 0],
		[1, 0],
		[1, 1],
		[0, 1],
	];
	const cases: Record<string, [number, number][]> = {
		"a dense uniform box": [
			...corners,
			...scatter(300, () => [rng.uniform(0, 1), rng.uniform(0, 1)]),
		],
		"a tight cluster": [
			...corners,
			...scatter(60, () => [
				0.5 + 1e-4 * rng.normal(),
				0.5 + 1e-4 * rng.normal(),
			]),
		],
		"points spread over four decades": [
			...corners,
			...scatter(80, () => [
				10 ** rng.uniform(-4, 0),
				10 ** rng.uniform(-4, 0),
			]),
		],
		"rows of collinear points": Array.from({ length: 63 }, (_, i) => [
			(i % 7) / 6,
			Math.floor(i / 7) / 8,
		]),
	};

	it.each(Object.keys(cases))(
		"tiles the hull once with every point of %s",
		(name) => {
			const points = cases[name];
			const triangles = delaunayTriangleIndices(
				points.map((p) => p[0]),
				points.map((p) => p[1]),
			);
			let total = 0;
			for (const [a, b, c] of triangles) {
				const [ax, ay] = points[a];
				const [bx, by] = points[b];
				const [cx, cy] = points[c];
				const area = ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2;
				expect(area).toBeGreaterThan(0);
				total += area;
			}
			expect(total).toBeCloseTo(1, 9);
			expect(new Set(triangles.flat()).size).toBe(points.length);
		},
	);
});

describe("delaunayTriangleIndices scale invariance", () => {
	const areaOf = (
		xs: readonly number[],
		ys: readonly number[],
		triangles: readonly [number, number, number][],
	) =>
		triangles.reduce(
			(sum, [a, b, c]) =>
				sum +
				triangleArea(
					{ x: xs[a], y: ys[a] },
					{ x: xs[b], y: ys[b] },
					{ x: xs[c], y: ys[c] },
				),
			0,
		);

	for (const scale of [1e-3, 1e-2, 1, 1e3]) {
		it(`triangulates a square plus centre point at scale ${scale}`, () => {
			const xs = [0, 1, 0, 1, 0.5].map((x) => x * scale + 1e6);
			const ys = [0, 0, 1, 1, 0.5].map((y) => y * scale - 1e6);
			const triangles = delaunayTriangleIndices(xs, ys);
			expect(triangles).toHaveLength(4);
			expect(areaOf(xs, ys, triangles)).toBeCloseTo(scale * scale, 12);
		});
	}
});
