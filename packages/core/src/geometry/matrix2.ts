/**
 * 2×2 linear-algebra helpers shared by transforms, linear-map readouts and
 * confidence ellipses: determinant, symmetric eigen-decomposition, singular
 * value decomposition, polar decomposition and the rotation-preserving blend
 * from the identity.
 */

import type { Matrix } from "./transform.js";

/** A symmetric 2 × 2 matrix as `[[a, b], [b, c]]`. */
export type Matrix2 = readonly [
	readonly [number, number],
	readonly [number, number],
];

/** Eigenvalues and principal direction of a symmetric 2 × 2 matrix. */
export interface Eigen2 {
	values: [number, number];
	/** Angle of the eigenvector of `values[0]`, radians in `(-π/2, π/2]`. */
	angle: number;
}

/** The singular value decomposition of a 2×2 map. */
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

function det2(a: number, b: number, c: number, d: number): number {
	return a * d - b * c;
}

/**
 * The exponent `e`, always even, for which `2 ** -e` brings the largest
 * magnitude in `values` close to 1: scaled by it, their sums and quotients
 * neither overflow nor vanish. A power of two moves only a number's exponent,
 * so it changes no rounding, and the root of an even one is exact.
 *
 * @internal
 */
export function evenExponent(...values: number[]): number {
	const largest = Math.max(...values.map(Math.abs));
	if (!(largest > 0) || largest === Number.POSITIVE_INFINITY) return 0;
	return Math.max(-1022, Math.min(1022, 2 * Math.ceil(Math.log2(largest) / 2)));
}

/**
 * Eigenvalues and principal direction of the symmetric matrix `[[a, b], [b, c]]`.
 * Only the upper triangle is read, so a slightly asymmetric input is treated as
 * its upper half.
 *
 * @category Geometry
 */
export function eigenSymmetric2(matrix: Matrix2): Eigen2 {
	const unit = 2 ** -evenExponent(matrix[0][0], matrix[0][1], matrix[1][1]);
	const a = matrix[0][0] * unit;
	const b = matrix[0][1] * unit;
	const c = matrix[1][1] * unit;
	const mean = (a + c) / 2;
	const radius = Math.hypot((a - c) / 2, b);
	// A zero off-diagonal pins the axes to the coordinate axes, the larger entry first.
	const angle =
		b === 0 ? (a >= c ? 0 : Math.PI / 2) : Math.atan2(2 * b, a - c) / 2;
	return { values: [(mean + radius) / unit, (mean - radius) / unit], angle };
}

/**
 * The singular value decomposition of the linear part of `m`, in closed form
 * (`A = R(angleOut) · diag(σ₁, ±σ₂) · R(−angleIn)`).
 *
 * @param m - The map; its translation is ignored.
 * @returns The singular values and the two principal directions.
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

/**
 * The polar decomposition of a transform's linear part, `M = rotation * stretch`:
 * an orthogonal factor followed by a symmetric positive semi-definite stretch
 * along perpendicular axes. A reflection has `rotation` with determinant -1
 * and `reflected: true`. Translation is ignored.
 *
 * @param m - The transform.
 * @returns The orthogonal factor, symmetric stretch, rotation angle and reflection flag.
 *
 * @category Transforms
 */
export function polarDecompose(m: Matrix): {
	rotation: Matrix;
	stretch: Matrix;
	angle: number;
	reflected: boolean;
} {
	const reflected = det2(m.a, m.b, m.c, m.d) < 0;
	// Flipping the second column turns a reflecting map into a proper one.
	const sign = reflected ? -1 : 1;
	const angle = Math.atan2(m.b - sign * m.c, m.a + sign * m.d);
	const cos = Math.cos(angle);
	const sin = Math.sin(angle);
	// Orthogonal factor Q = R(angle) * diag(1, sign); stretch = Q^T * M.
	const rotation: Matrix = {
		a: cos,
		b: sin,
		c: -sign * sin,
		d: sign * cos,
		e: 0,
		f: 0,
	};
	const sa = rotation.a * m.a + rotation.b * m.b;
	const sb = rotation.c * m.a + rotation.d * m.b;
	const sc = rotation.a * m.c + rotation.b * m.d;
	const sd = rotation.c * m.c + rotation.d * m.d;
	const off = (sb + sc) / 2;
	const stretch: Matrix = { a: sa, b: off, c: off, d: sd, e: 0, f: 0 };
	return { rotation, stretch, angle, reflected };
}

/**
 * Blends the identity into a matrix along a path of rotations and stretches,
 * using the matrix's polar decomposition so a pure rotation keeps its size the
 * whole way; reflections blend linearly through a flat plane.
 *
 * @param matrix - The matrix reached at `t = 1`.
 * @param t - Blend factor, usually 0..1 (not clamped).
 * @returns The matrix at `t`; the identity at `t = 0`.
 *
 * @category Transforms
 */
export function lerpFromIdentity(matrix: Matrix, t: number): Matrix {
	const reflected = det2(matrix.a, matrix.b, matrix.c, matrix.d) < 0;
	// Reflecting y turns a negative determinant into a positive one: M = M' * F.
	const m = reflected ? { ...matrix, c: -matrix.c, d: -matrix.d } : matrix;
	const { angle, stretch: p } = polarDecompose(m);
	const sa = 1 + (p.a - 1) * t;
	const sb = p.b * t;
	const sc = p.c * t;
	const sd = 1 + (p.d - 1) * t;
	const tc = Math.cos(angle * t);
	const ts = Math.sin(angle * t);
	// R(angle * t) * S
	const ra = tc * sa - ts * sb;
	const rb = ts * sa + tc * sb;
	const rc = tc * sc - ts * sd;
	const rd = ts * sc + tc * sd;
	// Then F blended from the identity: diag(1, 1 - 2t) when reflected.
	const flip = reflected ? 1 - 2 * t : 1;
	return {
		a: ra,
		b: rb,
		c: rc * flip,
		d: rd * flip,
		e: matrix.e * t,
		f: matrix.f * t,
	};
}
