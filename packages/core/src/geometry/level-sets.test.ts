import { describe, expect, it } from "vitest";
import {
	gridExtent,
	levelLines,
	levelRegions,
	levelValues,
	sampleScalarGrid,
	signedArea,
} from "./level-sets.js";

const disc = (x: number, y: number) => x * x + y * y;

describe("levelLines", () => {
	it("traces x² + y² = r² at the right radius, as one closed loop", () => {
		const grid = sampleScalarGrid(disc, [-3, 3], [-3, 3], 60, 60);
		for (const radius of [0.5, 1, 2]) {
			const lines = levelLines(grid, radius * radius);
			expect(lines).toHaveLength(1);
			expect(lines[0]?.closed).toBe(true);
			for (const p of lines[0]?.points ?? []) {
				expect(Math.hypot(p.x, p.y)).toBeCloseTo(radius, 1);
			}
		}
	});

	it("is exact to the grid's interpolation error for a straight level", () => {
		const grid = sampleScalarGrid((x, y) => x + 2 * y, [-3, 3], [-3, 3], 7, 9);
		const [line] = levelLines(grid, 1);
		expect(line?.closed).toBe(false);
		for (const p of line?.points ?? [])
			expect(p.x + 2 * p.y).toBeCloseTo(1, 12);
	});

	it("finds nothing when the level is not crossed", () => {
		const grid = sampleScalarGrid(disc, [-1, 1], [-1, 1], 10, 10);
		expect(levelLines(grid, 50)).toEqual([]);
		expect(levelLines(grid, -1)).toEqual([]);
	});

	it("keeps the two branches of x² − y² = 1 apart", () => {
		const grid = sampleScalarGrid(
			(x, y) => x * x - y * y,
			[-3, 3],
			[-3, 3],
			61,
			61,
		);
		const lines = levelLines(grid, 1);
		expect(lines).toHaveLength(2);
		const sides = lines.map((l) => Math.sign(l.points[0]?.x ?? 0)).sort();
		expect(sides).toEqual([-1, 1]);
	});

	it("resolves the saddle at level 0 into lines through the origin", () => {
		// Samples at the grid's corners are exactly on the crossing diagonals.
		const grid = sampleScalarGrid(
			(x, y) => x * x - y * y,
			[-1.05, 1.05],
			[-1.05, 0.95],
			20,
			20,
		);
		const lines = levelLines(grid, 0);
		for (const line of lines) {
			for (const p of line.points) {
				expect(Math.abs(Math.abs(p.x) - Math.abs(p.y))).toBeLessThan(0.06);
			}
		}
	});

	it("joins the diagonal pair the centre says at a four-crossing cell", () => {
		// One cell, corners +1 at the lower left and upper right, -1 at the others.
		const grid = { xs: [0, 1], ys: [0, 1], values: [1, -1, -1, 1] } as const;
		// Mean 0 is at the level: the high corners join through the centre.
		const joined = levelLines(grid, 0);
		expect(joined).toHaveLength(2);
		// A level above the mean puts the centre below it: the high corners are separate.
		const high = { xs: [0, 1], ys: [0, 1], values: [3, -1, -1, 3] } as const;
		const lowCentre = levelLines(high, 2.5);
		expect(lowCentre).toHaveLength(2);
		const cuts = lowCentre.map((l) =>
			l.points.map((p) => Math.hypot(p.x, p.y)),
		);
		// Each piece hugs one high corner (the lower-left or the upper-right).
		expect(cuts.some((c) => c.every((r) => r < 0.5))).toBe(true);
		expect(cuts.some((c) => c.every((r) => Math.hypot(1, 1) - r < 0.5))).toBe(
			true,
		);
	});

	it("breaks at non-finite samples instead of guessing across them", () => {
		const grid = sampleScalarGrid(
			(x, y) => (x > -0.1 && x < 0.1 && y > 0 ? Number.NaN : disc(x, y)),
			[-2, 2],
			[-2, 2],
			40,
			40,
		);
		const lines = levelLines(grid, 1);
		expect(lines.some((l) => !l.closed)).toBe(true);
	});
});

describe("levelRegions", () => {
	const area = (loops: ReturnType<typeof levelRegions>) =>
		Math.abs(loops.reduce((sum, loop) => sum + signedArea(loop), 0));

	it("has the area of the unit disc, close to π", () => {
		const grid = sampleScalarGrid(disc, [-2, 2], [-2, 2], 160, 160);
		const loops = levelRegions(grid, 1, "below");
		expect(loops).toHaveLength(1);
		expect(area(loops)).toBeCloseTo(Math.PI, 2);
	});

	it("fills the complement of the disc with a hole (loops of opposite sense)", () => {
		const grid = sampleScalarGrid(disc, [-2, 2], [-2, 2], 160, 160);
		const loops = levelRegions(grid, 1, "above");
		expect(loops).toHaveLength(2);
		const signs = loops.map((l) => Math.sign(signedArea(l))).sort();
		expect(signs).toEqual([-1, 1]);
		expect(area(loops)).toBeCloseTo(16 - Math.PI, 2);
	});

	it("follows the grid's edge where the region reaches it", () => {
		const grid = sampleScalarGrid(disc, [-1, 1], [-1, 1], 100, 100);
		expect(area(levelRegions(grid, 1, "below"))).toBeCloseTo(
			// The disc clipped to the square it is inscribed in is the disc itself.
			Math.PI,
			2,
		);
		const half = sampleScalarGrid((x) => x, [-1, 1], [-1, 1], 8, 8);
		expect(area(levelRegions(half, 0.5, "below"))).toBeCloseTo(3, 12);
	});

	it("takes an annulus as an outer loop and a hole", () => {
		const grid = sampleScalarGrid(
			(x, y) => Math.abs(Math.hypot(x, y) - 1.5),
			[-2, 2],
			[-2, 2],
			200,
			200,
		);
		const loops = levelRegions(grid, 0.5, "below");
		expect(loops).toHaveLength(2);
		expect(area(loops)).toBeCloseTo(Math.PI * (2 ** 2 - 1), 1);
	});

	it("gives an empty region as no loops", () => {
		const grid = sampleScalarGrid(disc, [-1, 1], [-1, 1], 10, 10);
		expect(levelRegions(grid, -1, "below")).toEqual([]);
	});

	it("takes a yes/no field through the refine hook to a boundary that does not wander", () => {
		const inside = (x: number, y: number) => x * x + y * y <= 1;
		const coarse = sampleScalarGrid(
			(x, y) => (inside(x, y) ? -1 : 1),
			[-2, 2],
			[-2, 2],
			40,
			40,
		);
		const bisect = (
			a: { x: number; y: number },
			b: { x: number; y: number },
		) => {
			let lo = a;
			let hi = b;
			for (let k = 0; k < 40; k++) {
				const mid = { x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2 };
				if (inside(mid.x, mid.y)) lo = mid;
				else hi = mid;
			}
			return lo;
		};
		const [loop] = levelRegions(coarse, 0, "below", { refine: bisect });
		for (const p of loop ?? []) expect(Math.hypot(p.x, p.y)).toBeCloseTo(1, 6);
	});

	it("includes the saddle's connection when the centre is inside", () => {
		const grid = { xs: [0, 1], ys: [0, 1], values: [1, 0, 0, 1] } as const;
		// Level 0.4, above: the centre (0.5) is above, so the corners join: one hexagon.
		expect(levelRegions(grid, 0.4, "above")).toHaveLength(1);
		// Level 0.6: the centre is below, so two separate corner triangles.
		expect(levelRegions(grid, 0.6, "above")).toHaveLength(2);
	});
});

describe("levelValues and gridExtent", () => {
	it("spaces a count strictly inside the extent", () => {
		expect(levelValues(3, [0, 4])).toEqual([1, 2, 3]);
		expect(levelValues(0, [0, 4])).toEqual([]);
		expect(levelValues(3, null)).toEqual([]);
	});

	it("sorts explicit levels and drops non-finite ones", () => {
		expect(levelValues([3, Number.NaN, 1], [0, 1])).toEqual([1, 3]);
	});

	it("reads the extent of the finite samples", () => {
		expect(
			gridExtent({ xs: [0, 1], ys: [0, 1], values: [2, Number.NaN, -1, 5] }),
		).toEqual([-1, 5]);
		expect(
			gridExtent({
				xs: [0, 1],
				ys: [0, 1],
				values: [Number.NaN, 1 / 0, 1 / 0, Number.NaN],
			}),
		).toBeNull();
	});
});
