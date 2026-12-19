import { describe, expect, it } from "vitest";
import { circleIntersection, lensArea, lensDistance } from "./circle.js";
import { integrate } from "./integrate.js";

/** The lens as a numeric integral of the shorter chord half-height across the shared x range. */
function lensByIntegration(r1: number, r2: number, d: number): number {
	const low = Math.max(-r1, d - r2);
	const high = Math.min(r1, d + r2);
	if (high <= low) return 0;
	const height = (x: number) =>
		Math.min(
			Math.sqrt(Math.max(0, r1 * r1 - x * x)),
			Math.sqrt(Math.max(0, r2 * r2 - (x - d) ** 2)),
		);
	return 2 * integrate(height, low, high, { tolerance: 1e-10 });
}

describe("lensArea", () => {
	it("is zero when apart, a full disc when nested", () => {
		expect(lensArea(1, 1, 2)).toBe(0);
		expect(lensArea(1, 1, 5)).toBe(0);
		expect(lensArea(2, 1, 1)).toBeCloseTo(Math.PI, 12);
		expect(lensArea(1, 1, 0)).toBeCloseTo(Math.PI, 12);
	});

	it("is symmetric in the radii", () => {
		expect(lensArea(1.3, 0.7, 1.1)).toBeCloseTo(lensArea(0.7, 1.3, 1.1), 12);
	});

	it("matches numeric integration across radii and distances", () => {
		for (const [r1, r2] of [
			[1, 1],
			[2, 1],
			[0.5, 3],
			[1.7, 1.2],
		] as const) {
			for (let k = 1; k < 20; k++) {
				const d = Math.abs(r1 - r2) + ((r1 + r2 - Math.abs(r1 - r2)) * k) / 20;
				expect(lensArea(r1, r2, d)).toBeCloseTo(
					lensByIntegration(r1, r2, d),
					6,
				);
			}
		}
	});

	it("ignores a non-positive radius", () => {
		expect(lensArea(0, 1, 0.5)).toBe(0);
		expect(lensArea(-1, 1, 0.5)).toBe(0);
	});
});

describe("lensDistance", () => {
	it("solves the distance for a target overlap", () => {
		for (const [r1, r2] of [
			[1, 1],
			[2, 0.8],
			[0.3, 1.4],
		] as const) {
			const cap = Math.PI * Math.min(r1, r2) ** 2;
			for (const share of [0.01, 0.2, 0.5, 0.9, 0.999]) {
				const distance = lensDistance(r1, r2, cap * share);
				expect(lensArea(r1, r2, distance)).toBeCloseTo(cap * share, 9);
			}
		}
	});

	it("touches for no overlap and nests for a full one", () => {
		expect(lensDistance(1, 2, 0)).toBe(3);
		expect(lensDistance(1, 2, Math.PI)).toBe(1);
		expect(lensDistance(1, 2, 100)).toBe(1);
	});
});

describe("circleIntersection", () => {
	const unit = { center: { x: 0, y: 0 }, radius: 1 };

	it("finds two points on both outlines", () => {
		const b = { center: { x: 1, y: 0 }, radius: 1 };
		const points = circleIntersection(unit, b);
		expect(points).toHaveLength(2);
		for (const p of points) {
			expect(Math.hypot(p.x, p.y)).toBeCloseTo(1, 12);
			expect(Math.hypot(p.x - 1, p.y)).toBeCloseTo(1, 12);
		}
		expect(points[0]?.y).toBeGreaterThan(0);
		expect(points[1]?.y).toBeLessThan(0);
	});

	it("finds one point when they touch, none when apart, nested or concentric", () => {
		expect(
			circleIntersection(unit, { center: { x: 2, y: 0 }, radius: 1 }),
		).toHaveLength(1);
		expect(
			circleIntersection(unit, { center: { x: 3, y: 0 }, radius: 1 }),
		).toEqual([]);
		expect(
			circleIntersection(unit, { center: { x: 0.1, y: 0 }, radius: 0.5 }),
		).toEqual([]);
		expect(
			circleIntersection(unit, { center: { x: 0, y: 0 }, radius: 1 }),
		).toEqual([]);
	});
});
