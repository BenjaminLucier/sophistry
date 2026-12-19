/**
 * `lattice` and `latticeLines`: the image of the integer grid under a map
 * passes through every mapped integer point, runs the whole way across the
 * frame (the frame is pulled back through the inverse), survives maps that
 * collapse the plane, follows a bound matrix, and is the grid of a
 * `numberPlane` with a `basis`.
 */

import { describe, expect, it } from "vitest";
import type { Matrix, MatrixInput, Point } from "../geometry/index.js";
import {
	applyToPoint,
	fromColumns,
	invert,
	linearMap,
	rotate,
} from "../geometry/index.js";
import { track } from "../reactive/index.js";
import { lattice, latticeLines } from "./lattice.js";
import { numberPlane } from "./number-plane.js";
import { mount, theme } from "./test-scene.js";

const FRAME = { minX: -4, maxX: 4, minY: -3, maxY: 3 };

const SHEAR = linearMap([
	[1, 1],
	[0, 1],
]);
const STRETCH_TURN = linearMap([
	[2, -1],
	[1, 1.5],
]);

/** Distance from `p` to the infinite line through the segment. */
function distanceToLine(p: Point, segment: Point[]): number {
	const [a, b] = segment as [Point, Point];
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	return Math.abs(dx * (p.y - a.y) - dy * (p.x - a.x)) / Math.hypot(dx, dy);
}

/**
 * Whether the line `u = k` draws something in a frame whose corners have the
 * given `u`: it crosses the frame, or runs along an edge; touching one corner
 * draws nothing.
 */
function reachesFrame(cornerU: number[], k: number): boolean {
	const crosses =
		cornerU.some((u) => u < k - 1e-9) && cornerU.some((u) => u > k + 1e-9);
	const alongEdge = cornerU.filter((u) => Math.abs(u - k) < 1e-9).length >= 2;
	return crosses || alongEdge;
}

const inside = (p: Point, tolerance = 1e-9) =>
	p.x >= FRAME.minX - tolerance &&
	p.x <= FRAME.maxX + tolerance &&
	p.y >= FRAME.minY - tolerance &&
	p.y <= FRAME.maxY + tolerance;

describe("latticeLines", () => {
	it("passes lines through the image of every integer point in the frame", () => {
		for (const matrix of [SHEAR, STRETCH_TURN, rotate(0.6)]) {
			const { columns, rows } = latticeLines(FRAME, matrix);
			let checked = 0;
			for (let i = -12; i <= 12; i++) {
				for (let j = -12; j <= 12; j++) {
					const image = applyToPoint(matrix, { x: i, y: j });
					if (!inside(image, -1e-6)) continue;
					checked++;
					expect(
						Math.min(...columns.map((line) => distanceToLine(image, line))),
					).toBeLessThan(1e-9);
					expect(
						Math.min(...rows.map((line) => distanceToLine(image, line))),
					).toBeLessThan(1e-9);
				}
			}
			expect(checked).toBeGreaterThan(5);
		}
	});

	it("runs each line along the image of the other basis vector", () => {
		const { columns, rows } = latticeLines(FRAME, SHEAR);
		for (const [a, b] of columns as [Point, Point][]) {
			// x = k maps to the direction of the second column, (1, 1).
			expect(Math.abs((b.x - a.x) * 1 - (b.y - a.y) * 1)).toBeLessThan(1e-9);
		}
		for (const [a, b] of rows as [Point, Point][]) {
			expect(b.y - a.y).toBeCloseTo(0, 9);
		}
	});

	it("covers the whole frame, not just the image of the original square", () => {
		for (const matrix of [SHEAR, STRETCH_TURN, rotate(Math.PI / 5)]) {
			const back = invert(matrix);
			const { columns, rows } = latticeLines(FRAME, matrix);
			const corners = [
				{ x: FRAME.minX, y: FRAME.minY },
				{ x: FRAME.maxX, y: FRAME.minY },
				{ x: FRAME.maxX, y: FRAME.maxY },
				{ x: FRAME.minX, y: FRAME.maxY },
			].map((corner) => applyToPoint(back, corner));
			/** The integers k whose line `axis = k` crosses the frame (a mere touch of a corner draws nothing). */
			const reaching = (axis: "x" | "y") => {
				const ks: number[] = [];
				for (let k = -60; k <= 60; k++) {
					if (
						reachesFrame(
							corners.map((c) => c[axis]),
							k,
						)
					)
						ks.push(k);
				}
				return ks;
			};
			expect(columns).toHaveLength(reaching("x").length);
			expect(rows).toHaveLength(reaching("y").length);
			// A clipped line spans the frame: both ends are on its boundary.
			for (const line of [...columns, ...rows]) {
				for (const end of line) {
					const onEdge =
						Math.abs(Math.abs(end.x) - 4) < 1e-9 ||
						Math.abs(Math.abs(end.y) - 3) < 1e-9;
					expect(onEdge).toBe(true);
					expect(inside(end)).toBe(true);
				}
			}
		}
	});

	it("keeps both neighbouring lines of every point of the frame", () => {
		const back = invert(SHEAR);
		const { columns } = latticeLines(FRAME, SHEAR);
		const cornerU = [
			{ x: -4, y: -3 },
			{ x: 4, y: -3 },
			{ x: 4, y: 3 },
			{ x: -4, y: 3 },
		].map((corner) => applyToPoint(back, corner).x);
		for (let x = -3.95; x < 4; x += 0.7) {
			for (let y = -2.95; y < 3; y += 0.7) {
				const u = applyToPoint(back, { x, y }).x;
				for (const k of [Math.floor(u), Math.ceil(u)]) {
					if (!reachesFrame(cornerU, k)) continue;
					const image = applyToPoint(SHEAR, { x: k, y: 0 });
					expect(
						Math.min(...columns.map((line) => distanceToLine(image, line))),
					).toBeLessThan(1e-9);
				}
			}
		}
	});

	it("honours step, spacing the lines by it", () => {
		const half = latticeLines(FRAME, rotate(0), { step: 0.5 });
		const whole = latticeLines(FRAME, rotate(0));
		expect(half.columns.length).toBe(2 * whole.columns.length - 1);
	});

	it("thins to maxLines and keeps the line through the origin", () => {
		const { columns } = latticeLines(
			{ minX: -100, maxX: 100, minY: -1, maxY: 1 },
			rotate(0),
			{ maxLines: 20 },
		);
		expect(columns.length).toBeLessThanOrEqual(21);
		expect(columns.some((line) => Math.abs(line[0]?.x ?? 1) < 1e-9)).toBe(true);
	});

	it("without clip, runs past the frame", () => {
		const { columns } = latticeLines(FRAME, SHEAR, { clip: false });
		expect(columns.some((line) => line.some((p) => !inside(p, 1e-6)))).toBe(
			true,
		);
	});

	it("includes the translation of an affine map", () => {
		const moved: Matrix = { ...rotate(0), e: 0.5, f: 0 };
		const { columns } = latticeLines(FRAME, moved);
		const xs = columns
			.map((line) => line[0]?.x as number)
			.sort((a, b) => a - b);
		expect(xs[0]).toBeCloseTo(-3.5, 9);
		expect(xs.at(-1)).toBeCloseTo(3.5, 9);
	});

	it("puts the lines of a collapsing map on the line it collapses to", () => {
		const flat = linearMap([
			[1, 2],
			[2, 4],
		]);
		const { columns, rows } = latticeLines(FRAME, flat);
		expect(columns.length + rows.length).toBeGreaterThan(0);
		for (const line of [...columns, ...rows]) {
			for (const p of line) expect(p.y).toBeCloseTo(2 * p.x, 9);
		}
	});

	it("draws nothing for the zero map", () => {
		const zero = linearMap([
			[0, 0],
			[0, 0],
		]);
		expect(latticeLines(FRAME, zero)).toEqual({ columns: [], rows: [] });
	});
});

/** The plane around a lattice: one scene unit per data unit. */
function plane(children: Parameters<typeof numberPlane.create>[0]["children"]) {
	return numberPlane.create({
		xRange: [-4, 4, 1],
		yRange: [-3, 3, 1],
		width: 8,
		height: 6,
		children,
	});
}

describe("lattice", () => {
	it("draws the lattice as one shape in the theme's first series colour", () => {
		const scene = mount(plane([lattice.create({ matrix: SHEAR, zIndex: 7 })]));
		const shapes = scene.shapes().filter((s) => s.zIndex === 7);
		expect(shapes).toHaveLength(1);
		const shape = shapes[0]!;
		expect(shape.style.stroke).toBe(theme.palette.series[0]);
		const expected = latticeLines(
			{ minX: -4, maxX: 4, minY: -3, maxY: 3 },
			SHEAR,
		);
		expect(shape.polylines).toHaveLength(
			expected.columns.length + expected.rows.length,
		);
	});

	it("takes rows as well as a matrix, and defaults to the identity", () => {
		const draw = (matrix?: MatrixInput) =>
			mount(plane([lattice.create({ matrix, zIndex: 7 })]))
				.shapes()
				.find((s) => s.zIndex === 7)!.polylines;
		expect(
			draw([
				[1, 1],
				[0, 1],
			]),
		).toEqual(draw(SHEAR));
		expect(draw(undefined)).toEqual(
			draw(fromColumns({ x: 1, y: 0 }, { x: 0, y: 1 })),
		);
	});

	it("follows a bound matrix", () => {
		const matrix = track<Matrix>(rotate(0));
		const scene = mount(plane([lattice.create({ matrix, zIndex: 7 })]));
		const lines = () => scene.shapes().find((s) => s.zIndex === 7)!.polylines;
		const before = lines();
		matrix.set(SHEAR);
		scene.commit();
		const after = lines();
		expect(after).not.toEqual(before);
		const vertical = before.find((l) => l[0]?.x === l[1]?.x);
		expect(vertical).toBeDefined();
		// After the shear no column is vertical any more.
		expect(
			after.filter((l) => Math.abs((l[0]?.x ?? 0) - (l[1]?.x ?? 0)) < 1e-9),
		).toHaveLength(0);
	});

	it("is clipped by the plane, in data units, and errors outside one", () => {
		expect(() => mount(lattice.create({ matrix: SHEAR }))).toThrow(/Lattice/);
	});
});

describe("numberPlane basis", () => {
	it("draws the grid along the basis vectors instead of the axes", () => {
		const b1 = { x: 1, y: 0.5 };
		const b2 = { x: -0.5, y: 1 };
		const node = numberPlane.create({
			xRange: [-4, 4, 1],
			yRange: [-3, 3, 1],
			width: 8,
			height: 6,
			basis: [b1, b2],
		});
		const scene = mount(node);
		const grid = scene.shapes().filter((s) => s.zIndex === -1);
		expect(grid).toHaveLength(1);
		const lines = grid[0]!.polylines;
		const along = (d: Point) =>
			lines.filter((l) => {
				const [a, b] = l as [Point, Point];
				return (
					Math.abs((b.x - a.x) * d.y - (b.y - a.y) * d.x) <
					1e-9 * Math.hypot(b.x - a.x, b.y - a.y)
				);
			});
		expect(along(b1).length).toBeGreaterThan(3);
		expect(along(b2).length).toBeGreaterThan(3);
		expect(along(b1).length + along(b2).length).toBe(lines.length);
		// Every integer combination of the basis lies on a line of each family.
		for (const [i, j] of [
			[0, 0],
			[1, 2],
			[-2, 1],
			[2, -1],
		] as const) {
			const p = { x: i * b1.x + j * b2.x, y: i * b1.y + j * b2.y };
			expect(
				Math.min(...along(b1).map((l) => distanceToLine(p, l))),
			).toBeLessThan(1e-9);
			expect(
				Math.min(...along(b2).map((l) => distanceToLine(p, l))),
			).toBeLessThan(1e-9);
		}
	});

	it("leaves the axes where they are and keeps the plain grid without a basis", () => {
		const base = {
			xRange: [-2, 2, 1] as [number, number, number],
			yRange: [-2, 2, 1] as [number, number, number],
			width: 4,
			height: 4,
		};
		const plain = mount(numberPlane.create(base));
		const slanted = mount(
			numberPlane.create({
				...base,
				basis: [
					{ x: 1, y: 1 },
					{ x: -1, y: 1 },
				],
			}),
		);
		const axisTypes = (s: ReturnType<typeof mount>) =>
			s.shapes().filter((shape) => shape.zIndex !== -1).length;
		expect(axisTypes(slanted)).toBe(axisTypes(plain));
		expect(plain.shapes().filter((s) => s.zIndex === -1)).toHaveLength(10);
	});

	it("follows a bound basis", () => {
		const basis = track<readonly [Point, Point]>([
			{ x: 1, y: 0 },
			{ x: 0, y: 1 },
		]);
		const scene = mount(
			numberPlane.create({
				xRange: [-2, 2, 1],
				yRange: [-2, 2, 1],
				width: 4,
				height: 4,
				basis,
			}),
		);
		const first = scene.shapes().find((s) => s.zIndex === -1)!.polylines;
		basis.set([
			{ x: 1, y: 0 },
			{ x: 1, y: 1 },
		]);
		scene.commit();
		const second = scene.shapes().find((s) => s.zIndex === -1)!.polylines;
		expect(second).not.toEqual(first);
	});
});
