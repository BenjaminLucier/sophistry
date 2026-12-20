import { describe, expect, it } from "vitest";
import {
	eigenSymmetric2,
	polarDecompose,
	singularValueDecomposition,
} from "./matrix2.js";
import type { Matrix } from "./transform.js";
import { largestStretch } from "./transform.js";

const matrix = (a: number, b: number, c: number, d: number): Matrix => ({
	a,
	b,
	c,
	d,
	e: 0,
	f: 0,
});

describe("2×2 decomposition consistency", () => {
	it("agrees between symmetric eigen-decomposition and the SVD's singular values", () => {
		for (const [a, b, c] of [
			[4, 1, 1],
			[2, 3, -1],
			[1, 0, 1],
			[5, 0, -2],
		] as const) {
			const eigen = eigenSymmetric2([
				[a, b],
				[b, c],
			]);
			const singular = singularValueDecomposition(matrix(a, b, b, c));
			expect(Math.abs(eigen.values[0])).toBeCloseTo(singular.values[0], 9);
			expect(Math.abs(eigen.values[1])).toBeCloseTo(singular.values[1], 9);
		}
	});

	it("computes the largest stretch from the SVD's larger singular value", () => {
		for (const m of [
			matrix(2, 1, -1, 3),
			matrix(1, 0, 0, -1),
			matrix(3, 4, 0, 0),
			matrix(0, 0, 0, 0),
			{ ...matrix(1.5, 2, -0.5, 4), e: 10, f: -7 },
		]) {
			expect(largestStretch(m)).toBeCloseTo(
				singularValueDecomposition(m).values[0],
				9,
			);
		}
	});

	it("reconstructs the map from the polar rotation and stretch", () => {
		const mul = (p: Matrix, q: Matrix): Matrix => ({
			a: p.a * q.a + p.c * q.b,
			b: p.b * q.a + p.d * q.b,
			c: p.a * q.c + p.c * q.d,
			d: p.b * q.c + p.d * q.d,
			e: 0,
			f: 0,
		});
		for (const m of [
			matrix(2, 1, -1, 3),
			matrix(1, 2, 1, -1),
			matrix(0, 1, -1, 0),
		]) {
			const { rotation, stretch } = polarDecompose(m);
			const back = mul(rotation, stretch);
			for (const key of ["a", "b", "c", "d"] as const) {
				expect(back[key]).toBeCloseTo(m[key], 9);
			}
		}
	});
});
