import { describe, expect, it } from "vitest";
import { functionGraph3D, surfaceGradient } from "./function-graph3d.js";
import { levelCurve } from "./level-curve.js";
import { tangentPlane } from "./tangent-plane3d.js";

const saddle = (x: number, y: number) => x * x - y * y;

describe("functionGraph3D over a rectangle", () => {
	const graph = functionGraph3D({
		function: saddle,
		xRange: [-2, 2],
		yRange: [-1, 1],
		resolution: 8,
	});

	it("is a grid of quads, one per cell", () => {
		expect(graph.faces).toHaveLength(64);
		expect(graph.samples).toHaveLength(81);
		for (const face of graph.faces) expect(face.points).toHaveLength(4);
	});

	it("samples z = f(x, y) in maths coordinates", () => {
		for (const { x, y, z } of graph.samples)
			expect(z).toBeCloseTo(saddle(x, y), 12);
		const xs = graph.samples.map((p) => p.x);
		const ys = graph.samples.map((p) => p.y);
		expect([Math.min(...xs), Math.max(...xs)]).toEqual([-2, 2]);
		expect([Math.min(...ys), Math.max(...ys)]).toEqual([-1, 1]);
	});

	it("winds every face so its normal points up", () => {
		for (const { points } of graph.faces) {
			const [a, b, c] = points;
			const normalZ = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
			expect(normalZ).toBeGreaterThan(0);
		}
	});

	it("defaults zRange to the sampled extremes", () => {
		expect(graph.zRange).toEqual([-1, 4]);
		expect(graph.bounds).toEqual({
			min: { x: -2, y: -1, z: -1 },
			max: { x: 2, y: 1, z: 4 },
		});
	});

	it("clamps heights to a given zRange", () => {
		const clipped = functionGraph3D({
			function: saddle,
			xRange: [-2, 2],
			yRange: [-1, 1],
			zRange: [0, 2],
		});
		expect(clipped.samples.every((p) => p.z >= 0 && p.z <= 2)).toBe(true);
		expect(clipped.height(2, 0)).toBe(2);
		expect(clipped.height(0, 1)).toBe(0);
	});

	it("scales the bounds' height by zScale and leaves coordinates alone", () => {
		const tall = functionGraph3D({
			function: saddle,
			xRange: [-2, 2],
			yRange: [-1, 1],
			resolution: 8,
			zScale: 3,
		});
		expect(tall.bounds.min.z).toBe(-3);
		expect(tall.bounds.max.z).toBe(12);
		expect(tall.zRange).toEqual([-1, 4]);
		expect(tall.samples).toEqual(graph.samples);
	});

	it("leaves holes where f is not finite", () => {
		const holed = functionGraph3D({
			function: (x, y) => (x > 0 && y > 0 ? Number.NaN : 1 + x),
			xRange: [-1, 1],
			yRange: [-1, 1],
			resolution: 4,
		});
		expect(holed.faces.length).toBeLessThan(16);
		expect(holed.faces.length).toBeGreaterThan(0);
		expect(holed.samples.every((p) => Number.isFinite(p.z))).toBe(true);
		expect(holed.height(0.5, 0.5)).toBeNaN();
	});

	it("is well defined for a constant function", () => {
		const flat = functionGraph3D({
			function: () => 2,
			xRange: [0, 1],
			yRange: [0, 1],
		});
		expect(flat.zRange[0]).toBeLessThan(flat.zRange[1]);
	});
});

describe("functionGraph3D over a disc", () => {
	const radius = 1.5;
	const center: [number, number] = [0.5, -0.25];
	const graph = functionGraph3D({
		function: saddle,
		xRange: [-3, 3],
		yRange: [-3, 3],
		domain: { kind: "disc", center, radius },
		resolution: 20,
	});

	it("takes no sample outside the disc", () => {
		for (const p of graph.samples) {
			expect(Math.hypot(p.x - center[0], p.y - center[1])).toBeLessThanOrEqual(
				radius * (1 + 1e-9),
			);
		}
		for (const { points } of graph.faces) {
			for (const p of points) {
				expect(
					Math.hypot(p.x - center[0], p.y - center[1]),
				).toBeLessThanOrEqual(radius * (1 + 1e-9));
			}
		}
	});

	it("reaches the centre, the edge, and every direction", () => {
		const distances = graph.samples.map((p) =>
			Math.hypot(p.x - center[0], p.y - center[1]),
		);
		expect(Math.min(...distances)).toBeCloseTo(0, 12);
		expect(Math.max(...distances)).toBeCloseTo(radius, 12);
		const quadrants = new Set(
			graph.samples
				.filter((p) => p.x !== center[0] || p.y !== center[1])
				.map(
					(p) => `${Math.sign(p.x - center[0])},${Math.sign(p.y - center[1])}`,
				),
		);
		for (const q of ["1,1", "-1,1", "-1,-1", "1,-1"])
			expect(quadrants).toContain(q);
	});

	it("covers the disc: the faces' footprint is its area", () => {
		let area = 0;
		for (const { points } of graph.faces) {
			for (let i = 0; i < points.length; i++) {
				const a = points[i];
				const b = points[(i + 1) % points.length];
				area += (a.x * b.y - b.x * a.y) / 2;
			}
		}
		const circle = Math.PI * radius * radius;
		// An inscribed polygon: slightly under the circle, never over.
		expect(area).toBeLessThanOrEqual(circle);
		expect(area).toBeGreaterThan(circle * 0.98);
	});

	it("winds every face so its normal points up", () => {
		for (const { points } of graph.faces) {
			const [a, b, c] = points;
			expect(
				(b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x),
			).toBeGreaterThan(0);
		}
	});

	it('"disc" centres on the ranges with the narrower half-side as radius', () => {
		const d = functionGraph3D({
			function: saddle,
			xRange: [0, 4],
			yRange: [-1, 1],
			domain: "disc",
		});
		expect(d.domain).toEqual({ kind: "disc", center: [2, 0], radius: 1 });
		expect(d.contains(2.9, 0)).toBe(true);
		expect(d.contains(3.1, 0)).toBe(false);
		expect(d.contains(0.1, 0)).toBe(false);
	});

	it("reports the ranges as the graph's floor", () => {
		expect(graph.xRange).toEqual([-3, 3]);
		expect(graph.contains(0.5, 1.2)).toBe(true);
		expect(graph.contains(2.5, 2.5)).toBe(false);
	});
});

describe("levelCurve", () => {
	it("traces a circle as one closed loop on the level", () => {
		const paths = levelCurve({
			function: (x, y) => x * x + y * y,
			level: 1,
			xRange: [-2, 2],
			yRange: [-2, 2],
		});
		expect(paths).toHaveLength(1);
		const [loop] = paths;
		expect(loop[0]).toEqual(loop[loop.length - 1]);
		for (const [x, y] of loop) expect(Math.hypot(x, y)).toBeCloseTo(1, 2);
	});

	it("traces a hyperbola as two open branches", () => {
		const paths = levelCurve({
			function: saddle,
			level: 1,
			xRange: [-3, 3],
			yRange: [-3, 3],
		});
		expect(paths).toHaveLength(2);
		for (const path of paths) {
			expect(path[0]).not.toEqual(path[path.length - 1]);
			for (const [x, y] of path) expect(saddle(x, y)).toBeCloseTo(1, 1);
		}
	});

	it("separates the diagonals of a saddle level", () => {
		const paths = levelCurve({
			function: saddle,
			level: 0,
			xRange: [-1, 1],
			yRange: [-1, 1],
		});
		for (const path of paths) {
			for (const [x, y] of path)
				expect(Math.abs(x) - Math.abs(y)).toBeCloseTo(0, 1);
		}
	});

	it("is empty when the level is not reached, and stays in a disc domain", () => {
		expect(
			levelCurve({
				function: saddle,
				level: 100,
				xRange: [-2, 2],
				yRange: [-2, 2],
			}),
		).toEqual([]);
		const inDisc = levelCurve({
			function: (x) => x,
			level: 0.5,
			xRange: [-2, 2],
			yRange: [-2, 2],
			domain: { kind: "disc", center: [0, 0], radius: 1 },
		});
		expect(inDisc.length).toBeGreaterThan(0);
		for (const path of inDisc)
			for (const [x, y] of path)
				expect(Math.hypot(x, y)).toBeLessThanOrEqual(1);
	});
});

describe("tangentPlane", () => {
	const f = (x: number, y: number) => x * x * y + Math.sin(y);
	const at: [number, number] = [1.2, -0.7];
	const plane = tangentPlane(f, at, 0.4);

	it("contains the point of contact", () => {
		expect(plane.point).toEqual({ x: 1.2, y: -0.7, z: f(1.2, -0.7) });
		expect(plane.heightAt(1.2, -0.7)).toBeCloseTo(f(1.2, -0.7), 12);
	});

	it("has the gradient as its slope", () => {
		expect(plane.gradient[0]).toBeCloseTo(2 * 1.2 * -0.7, 6);
		expect(plane.gradient[1]).toBeCloseTo(1.2 * 1.2 + Math.cos(-0.7), 6);
		const [a, b] = plane.corners;
		// Along x, the rise over the run is df/dx.
		const east = plane.heightAt(2, -0.7) - plane.heightAt(1, -0.7);
		expect(east).toBeCloseTo(plane.gradient[0], 9);
		expect(b.x - a.x).toBeCloseTo(0.8, 12);
	});

	it("puts every corner on the plane, with an upward unit normal", () => {
		for (const c of plane.corners) {
			expect(c.z).toBeCloseTo(plane.heightAt(c.x, c.y), 12);
			const along =
				(c.x - plane.point.x) * plane.normal.x +
				(c.y - plane.point.y) * plane.normal.y +
				(c.z - plane.point.z) * plane.normal.z;
			expect(along).toBeCloseTo(0, 12);
		}
		expect(plane.normal.z).toBeGreaterThan(0);
		const n = plane.normal;
		expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 12);
	});

	it("touches the surface to first order", () => {
		const h = 1e-3;
		const gap = Math.abs(f(1.2 + h, -0.7) - plane.heightAt(1.2 + h, -0.7));
		expect(gap).toBeLessThan(h * h * 10);
	});
});

describe("surfaceGradient", () => {
	it("matches the analytic gradient", () => {
		const [fx, fy] = surfaceGradient(saddle, 1.5, -0.5);
		expect(fx).toBeCloseTo(3, 6);
		expect(fy).toBeCloseTo(1, 6);
	});
});
