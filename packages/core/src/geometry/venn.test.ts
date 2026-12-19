import { describe, expect, it } from "vitest";
import { type Circle, lensArea } from "./circle.js";
import { curvePathToPolyline } from "./path/svg-path.js";
import { type VennRegionOp, vennLayout, vennRegion } from "./venn.js";

const distance = (a: Circle, b: Circle) =>
	Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y);

function pairArea(circles: readonly Circle[], i: number, j: number) {
	const a = circles[i] as Circle;
	const b = circles[j] as Circle;
	return lensArea(a.radius, b.radius, distance(a, b));
}

describe("vennLayout", () => {
	it("gives each circle the area of its set", () => {
		const { circles } = vennLayout([4, 2.5, 1]);
		expect(circles.map((c) => Math.PI * c.radius ** 2)).toEqual([
			expect.closeTo(4, 12),
			expect.closeTo(2.5, 12),
			expect.closeTo(1, 12),
		]);
	});

	it("hits a pairwise overlap exactly for two sets", () => {
		for (const area of [0, 0.3, 1, 2.9, 3]) {
			const { circles, exact } = vennLayout([4, 3], [{ a: 0, b: 1, area }]);
			expect(pairArea(circles, 0, 1)).toBeCloseTo(area, 9);
			expect(exact).toBe(true);
		}
	});

	it("clamps an overlap beyond the smaller set", () => {
		const { circles } = vennLayout([4, 3], [{ a: 0, b: 1, area: 10 }]);
		expect(pairArea(circles, 0, 1)).toBeCloseTo(3, 9);
	});

	it("hits all three pairwise overlaps when the distances close into a triangle", () => {
		const overlaps = [
			{ a: 0, b: 1, area: 1.2 },
			{ a: 0, b: 2, area: 0.8 },
			{ a: 1, b: 2, area: 0.5 },
		];
		const { circles, exact } = vennLayout([5, 4, 3], overlaps);
		expect(exact).toBe(true);
		for (const { a, b, area } of overlaps) {
			expect(pairArea(circles, a, b)).toBeCloseTo(area, 8);
		}
	});

	it("is centred on the origin", () => {
		const { circles } = vennLayout([4, 3], [{ a: 0, b: 1, area: 1 }]);
		const left = Math.min(...circles.map((c) => c.center.x - c.radius));
		const right = Math.max(...circles.map((c) => c.center.x + c.radius));
		expect(left + right).toBeCloseTo(0, 12);
	});

	it("falls back to a best fit, flagged inexact, when the distances cannot close", () => {
		// A and B nearly coincide, yet C overlaps A a lot and B not at all.
		const overlaps = [
			{ a: 0, b: 1, area: 3.9 },
			{ a: 0, b: 2, area: 1.9 },
			{ a: 1, b: 2, area: 0 },
		];
		const sizes = [4, 4, 2];
		const { circles, exact } = vennLayout(sizes, overlaps);
		expect(exact).toBe(false);
		const radii = sizes.map((s) => Math.sqrt(s / Math.PI));
		const error = (bx: number, cx: number, cy: number) => {
			const d = [Math.abs(bx), Math.hypot(cx, cy), Math.hypot(cx - bx, cy)];
			return overlaps.reduce(
				(sum, o, k) =>
					sum +
					(lensArea(
						radii[o.a] as number,
						radii[o.b] as number,
						d[k] as number,
					) -
						o.area) **
						2,
				0,
			);
		};
		let best = Number.POSITIVE_INFINITY;
		for (let bx = 0; bx <= 2; bx += 0.05)
			for (let cx = -2; cx <= 3; cx += 0.05)
				for (let cy = 0; cy <= 3; cy += 0.05)
					best = Math.min(best, error(bx, cx, cy));
		let got = 0;
		for (const { a, b, area } of overlaps)
			got += (pairArea(circles, a, b) - area) ** 2;
		expect(got).toBeLessThanOrEqual(best * 1.05 + 1e-9);
	});

	it("handles one set and none, and rejects four", () => {
		expect(vennLayout([]).circles).toEqual([]);
		expect(vennLayout([3]).circles[0]?.center).toEqual({ x: 0, y: 0 });
		expect(() => vennLayout([1, 1, 1, 1])).toThrow(RangeError);
	});
});

/** The area of the part of the plane where `inside` holds, by a fine midpoint grid. */
function gridArea(
	circles: readonly Circle[],
	inside: (mask: number) => boolean,
): number {
	let minX = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const c of circles) {
		minX = Math.min(minX, c.center.x - c.radius);
		maxX = Math.max(maxX, c.center.x + c.radius);
		minY = Math.min(minY, c.center.y - c.radius);
		maxY = Math.max(maxY, c.center.y + c.radius);
	}
	const n = 700;
	const dx = (maxX - minX) / n;
	const dy = (maxY - minY) / n;
	let count = 0;
	for (let i = 0; i < n; i++) {
		for (let j = 0; j < n; j++) {
			const x = minX + (i + 0.5) * dx;
			const y = minY + (j + 0.5) * dy;
			let mask = 0;
			circles.forEach((c, k) => {
				if (Math.hypot(x - c.center.x, y - c.center.y) < c.radius)
					mask |= 1 << k;
			});
			if (inside(mask)) count++;
		}
	}
	return count * dx * dy;
}

function predicate(
	of: readonly number[],
	op: VennRegionOp,
): (mask: number) => boolean {
	const ofMask = of.reduce((m, i) => m | (1 << i), 0);
	const first = 1 << (of[0] as number);
	return (mask) => {
		if (op === "intersection") return (mask & ofMask) === ofMask;
		if (op === "union") return (mask & ofMask) !== 0;
		if (op === "difference")
			return (mask & first) !== 0 && (mask & ofMask & ~first) === 0;
		return mask === ofMask;
	};
}

describe("vennRegion", () => {
	const two = vennLayout([4, 3], [{ a: 0, b: 1, area: 1 }]).circles;
	const three = vennLayout(
		[5, 4, 3],
		[
			{ a: 0, b: 1, area: 1.5 },
			{ a: 0, b: 2, area: 1 },
			{ a: 1, b: 2, area: 0.8 },
		],
	).circles;

	it("has the exact areas of two circles", () => {
		expect(vennRegion(two, [0, 1], "intersection").area).toBeCloseTo(1, 9);
		expect(vennRegion(two, [0, 1], "union").area).toBeCloseTo(6, 9);
		expect(vennRegion(two, [0, 1], "difference").area).toBeCloseTo(3, 9);
		expect(vennRegion(two, [1, 0], "difference").area).toBeCloseTo(2, 9);
		expect(vennRegion(two, [0], "only").area).toBeCloseTo(3, 9);
		expect(vennRegion(two, [0, 1], "only").area).toBeCloseTo(1, 9);
		expect(vennRegion(two, [0], "intersection").area).toBeCloseTo(4, 9);
	});

	const cases: [number[], VennRegionOp][] = [
		[[0, 1], "intersection"],
		[[0, 1, 2], "intersection"],
		[[0, 1], "union"],
		[[0, 1, 2], "union"],
		[[0, 1], "difference"],
		[[0, 1, 2], "difference"],
		[[2, 0], "difference"],
		[[0], "only"],
		[[0, 1], "only"],
		[[1, 2], "only"],
	];
	it.each(cases)(
		"matches a grid integration of %j %s on three circles",
		(of, op) => {
			const shape = vennRegion(three, of, op);
			const expected = gridArea(three, predicate(of, op));
			expect(shape.area).toBeGreaterThan(0);
			expect(Math.abs(shape.area - expected)).toBeLessThan(
				0.01 * Math.max(expected, 0.5),
			);
		},
	);

	it("covers the inclusion-exclusion identity for three sets", () => {
		const sizes = three.map((c) => Math.PI * c.radius ** 2);
		const union = vennRegion(three, [0, 1, 2], "union").area;
		const triple = vennRegion(three, [0, 1, 2], "intersection").area;
		const pairs =
			pairArea(three, 0, 1) + pairArea(three, 0, 2) + pairArea(three, 1, 2);
		expect(union).toBeCloseTo(
			sizes[0] + sizes[1] + sizes[2] - pairs + triple,
			8,
		);
	});

	it("builds closed curve paths whose flattened shoelace area matches", () => {
		const shape = vennRegion(three, [0, 1], "intersection");
		expect(shape.paths).toHaveLength(shape.loops.length);
		let area = 0;
		for (const path of shape.paths) {
			expect(path.closed).toBe(true);
			const ring = curvePathToPolyline(path);
			for (let i = 0; i < ring.length; i++) {
				const p = ring[i] as { x: number; y: number };
				const q = ring[(i + 1) % ring.length] as { x: number; y: number };
				area += (p.x * q.y - q.x * p.y) / 2;
			}
		}
		expect(Math.abs(area - shape.area)).toBeLessThan(0.02 * shape.area);
	});

	it("keeps a hole as a loop running the other way", () => {
		// B sits inside A: A only is a ring.
		const nested = vennLayout([9, 1], [{ a: 0, b: 1, area: 1 }]).circles;
		const ring = vennRegion(nested, [0], "only");
		expect(ring.loops).toHaveLength(2);
		expect(ring.area).toBeCloseTo(8, 9);
	});

	it("has no area for disjoint intersection, and repeats of a circle count once", () => {
		const apart = vennLayout([2, 2]).circles;
		expect(vennRegion(apart, [0, 1], "intersection").loops).toEqual([]);
		const same: Circle[] = [
			{ center: { x: 0, y: 0 }, radius: 1 },
			{ center: { x: 0, y: 0 }, radius: 1 },
		];
		expect(vennRegion(same, [0, 1], "intersection").area).toBeCloseTo(
			Math.PI,
			9,
		);
	});
});
