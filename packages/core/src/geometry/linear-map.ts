/**
 * 2×2 matrices as maths writes them: rows of numbers in and out of the
 * canvas-order `Matrix`, and the singular value decomposition that says what a
 * map does to the unit circle.
 */

import type { Matrix } from "./transform.js";

export type { SingularValueDecomposition } from "./matrix2.js";
export { singularValueDecomposition } from "./matrix2.js";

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
 * A linear map written as a blackboard writes it: `[[a, b], [c, d]]` is
 * `(x, y) ↦ (ax + by, cx + dy)`. Unlike a chain of translation, rotation and
 * scale it can express a shear.
 *
 * @param rows - Two rows of two numbers.
 * @returns The map as a {@link Matrix}, with no translation.
 * @throws If `rows` is not 2×2.
 *
 * @example
 * ```ts
 * import { linearMap } from "@sophistry/core/geometry";
 *
 * const shear = linearMap([
 * 	[1, 1],
 * 	[0, 1],
 * ]);
 * ```
 *
 * @category Transforms
 */
export function linearMap(rows: MatrixRows): Matrix {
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
 * {@link linearMap}. What a matrix readout shows for a map.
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
 * through {@link linearMap}.
 *
 * @param input - A matrix or 2×2 rows.
 *
 * @category Transforms
 */
export function asMatrix(input: MatrixInput): Matrix {
	return Array.isArray(input) ? linearMap(input) : (input as Matrix);
}
