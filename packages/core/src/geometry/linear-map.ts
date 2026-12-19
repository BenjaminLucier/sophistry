/**
 * 2×2 matrices as maths writes them: rows of numbers in and out of the
 * canvas-order `Matrix`, and the singular value decomposition that says what a
 * map does to the unit circle.
 */

import type { Matrix } from "./transform.js";

/**
 * A 2×2 matrix as rows, the way a blackboard writes it: `[[a, b], [c, d]]` is
 * the map `(x, y) ↦ (ax + by, cx + dy)`.
 *
 * @category Transforms
 */
export type MatrixRows = readonly (readonly number[])[];

/**
 * A 2×2 map given as a {@link Matrix} or as {@link MatrixRows}.
 *
 * @category Transforms
 */
export type MatrixInput = Matrix | MatrixRows;

/**
 * A 2×2 matrix given as rows, as a {@link Matrix} (no translation).
 *
 * @param rows - Two rows of two numbers.
 * @returns The map `(x, y) ↦ (r00·x + r01·y, r10·x + r11·y)`.
 * @throws If `rows` is not 2×2.
 *
 * @example
 * ```ts
 * import { matrixFromRows } from "@sophistry/core/geometry";
 *
 * const shear = matrixFromRows([
 * 	[1, 1],
 * 	[0, 1],
 * ]);
 * ```
 *
 * @category Transforms
 */
export function matrixFromRows(rows: MatrixRows): Matrix {
	const first = rows[0];
	const second = rows[1];
	if (
		rows.length !== 2 ||
		first === undefined ||
		second === undefined ||
		first.length !== 2 ||
		second.length !== 2
	) {
		throw new Error(
			"A linear map needs a 2×2 matrix: two rows of two numbers.",
		);
	}
	return {
		a: first[0] as number,
		b: second[0] as number,
		c: first[1] as number,
		d: second[1] as number,
		e: 0,
		f: 0,
	};
}

/**
 * The linear part of a {@link Matrix} as rows: the inverse of
 * {@link matrixFromRows}. What a matrix readout shows for a map.
 *
 * @param m - The map; its translation is ignored.
 * @returns `[[a, c], [b, d]]` in canvas order, that is, maths rows.
 *
 * @category Transforms
 */
export function matrixRows(m: Matrix): [[number, number], [number, number]] {
	return [
		[m.a, m.c],
		[m.b, m.d],
	];
}

/**
 * A {@link Matrix} from either form: a `Matrix` is returned as it is, rows
 * through {@link matrixFromRows}.
 *
 * @param input - A matrix or 2×2 rows.
 *
 * @category Transforms
 */
export function asMatrix(input: MatrixInput): Matrix {
	return Array.isArray(input) ? matrixFromRows(input) : (input as Matrix);
}

/**
 * The singular value decomposition of a 2×2 map: what it does to the unit
 * circle. The image of the circle is an ellipse whose semi-axes have the
 * lengths `values`, the longer one pointing along `angleOut`; the input
 * direction that lands on it is `angleIn`.
 *
 * @category Transforms
 */
export interface SingularValueDecomposition {
	/** The singular values, largest first; the ellipse's semi-axis lengths. */
	values: [number, number];
	/** Direction (radians) of the input that the map stretches most. */
	angleIn: number;
	/** Direction (radians) of the longer ellipse axis in the image. */
	angleOut: number;
	/** The map flips orientation (negative determinant). */
	reflected: boolean;
}

/**
 * The singular value decomposition of the linear part of `m`, in closed form
 * (`A = R(angleOut) · diag(σ₁, ±σ₂) · R(−angleIn)`).
 *
 * @param m - The map; its translation is ignored.
 * @returns The singular values and the two principal directions.
 *
 * @example
 * ```ts
 * import { linearMap, singularValueDecomposition } from "@sophistry/core/geometry";
 *
 * const { values } = singularValueDecomposition(linearMap([[3, 0], [0, 1]]));
 * // values is [3, 1]
 * ```
 *
 * @category Transforms
 */
export function singularValueDecomposition(
	m: Matrix,
): SingularValueDecomposition {
	// Rows of the matrix: [[a, c], [b, d]].
	const e = (m.a + m.d) / 2;
	const f = (m.a - m.d) / 2;
	const g = (m.b + m.c) / 2;
	const h = (m.b - m.c) / 2;
	const q = Math.hypot(e, h);
	const r = Math.hypot(f, g);
	const alpha = Math.atan2(g, f);
	const beta = Math.atan2(h, e);
	return {
		values: [q + r, Math.abs(q - r)],
		angleIn: (alpha - beta) / 2,
		angleOut: (beta + alpha) / 2,
		reflected: q - r < 0,
	};
}
