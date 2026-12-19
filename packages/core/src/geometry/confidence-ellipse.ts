/**
 * Ellipses from second-order statistics: the contour of a bivariate normal
 * with a given covariance, and the level set of a quadratic form. Both are
 * found by the eigen-decomposition of a symmetric 2 × 2 matrix, so the axes
 * are the eigenvectors and the semi-axes follow from the eigenvalues.
 */

import type { Point } from "./path/types.js";

/** A symmetric 2 × 2 matrix as `[[a, b], [b, c]]`. */
export type Matrix2 = readonly [
	readonly [number, number],
	readonly [number, number],
];

/**
 * An ellipse in whatever units its inputs were in: semi-axes along the
 * (rotated) coordinate axes. `radiusX >= radiusY`, and `tilt` turns the major
 * axis counter-clockwise from +x, so it plugs straight into `<Ellipse>`.
 *
 * @category Geometry
 */
export interface EllipseGeometry {
	center: Point;
	/** Semi-major axis. */
	radiusX: number;
	/** Semi-minor axis. */
	radiusY: number;
	/** Rotation of the major axis from +x, in radians, in `(-π/2, π/2]`. */
	tilt: number;
}

/**
 * The eigen-decomposition of a symmetric 2 × 2 matrix: eigenvalues in
 * descending order, and the angle of the first eigenvector from +x (the second
 * is perpendicular).
 *
 * @category Geometry
 */
export interface Eigen2 {
	values: [number, number];
	/** Angle of the eigenvector of `values[0]`, radians in `(-π/2, π/2]`. */
	angle: number;
}

/**
 * Eigenvalues and principal direction of the symmetric matrix `[[a, b], [b, c]]`.
 * Only the upper triangle is read, so a slightly asymmetric input is treated as
 * its upper half.
 *
 * @category Geometry
 */
export function eigenSymmetric2(matrix: Matrix2): Eigen2 {
	const a = matrix[0][0];
	const b = matrix[0][1];
	const c = matrix[1][1];
	const mean = (a + c) / 2;
	const radius = Math.hypot((a - c) / 2, b);
	// A zero off-diagonal pins the axes to the coordinate axes, the larger entry first.
	const angle =
		b === 0 ? (a >= c ? 0 : Math.PI / 2) : Math.atan2(2 * b, a - c) / 2;
	return { values: [mean + radius, mean - radius], angle };
}

/**
 * The squared radius, in standard deviations, of the ellipse of a bivariate
 * normal that holds `probability` of its mass: `−2 ln(1 − p)`.
 *
 * @category Geometry
 */
function squaredRadiusFor(probability: number): number {
	return -2 * Math.log(1 - probability);
}

/**
 * Options for {@link ellipseFromCovariance}.
 *
 * @category Geometry
 */
export interface EllipseFromCovarianceOptions {
	/** The distribution's mean. Defaults to the origin. */
	mean?: Point;
	/** The covariance matrix `[[var x, cov], [cov, var y]]`, positive semi-definite. */
	covariance: Matrix2;
	/**
	 * Radius in standard deviations along each principal axis: 1 is the contour
	 * of one sigma, 2 of two.
	 * @default 1
	 */
	sigmas?: number;
	/**
	 * The share of the distribution's mass inside, 0 to 1 exclusive (a bivariate
	 * normal: 0.95 is about 2.45 sigmas). Overrides `sigmas`.
	 */
	probability?: number;
}

/**
 * The contour of a bivariate normal as an ellipse: centred on `mean`, with
 * axes along the covariance's eigenvectors and semi-axes `sigmas · √λ`. A
 * singular covariance gives a zero minor axis (a segment), a zero matrix a
 * point; an invalid one (non-finite entries, a negative eigenvalue beyond
 * rounding, a `probability` outside (0, 1)) gives `null`.
 *
 * @example
 * ```ts
 * import { ellipseFromCovariance } from "@sophistry/core/geometry";
 *
 * const ellipse = ellipseFromCovariance({
 * 	mean: { x: 1, y: 2 },
 * 	covariance: [[4, 0], [0, 1]],
 * 	probability: 0.95,
 * });
 * // radiusX ≈ 2 · 2.448, radiusY ≈ 2.448, tilt 0
 * ```
 *
 * @category Geometry
 */
export function ellipseFromCovariance(
	options: EllipseFromCovarianceOptions,
): EllipseGeometry | null {
	const { covariance } = options;
	const mean = options.mean ?? { x: 0, y: 0 };
	const entries = [covariance[0][0], covariance[0][1], covariance[1][1]];
	if (![...entries, mean.x, mean.y].every(Number.isFinite)) return null;
	let k: number;
	if (options.probability !== undefined) {
		const p = options.probability;
		if (!(p > 0 && p < 1)) return null;
		k = Math.sqrt(squaredRadiusFor(p));
	} else {
		k = options.sigmas ?? 1;
		if (!Number.isFinite(k) || k < 0) return null;
	}
	const { values, angle } = eigenSymmetric2(covariance);
	const scale = Math.max(Math.abs(values[0]), Math.abs(values[1]), 1e-300);
	// Rounding can leave a singular matrix's zero eigenvalue a hair negative.
	if (values[1] < -1e-9 * scale) return null;
	return {
		center: mean,
		radiusX: k * Math.sqrt(Math.max(0, values[0])),
		radiusY: k * Math.sqrt(Math.max(0, values[1])),
		tilt: angle,
	};
}

/**
 * Options for {@link ellipseFromQuadraticForm}.
 *
 * @category Geometry
 */
export interface EllipseFromQuadraticFormOptions {
	/** The centre `c`. Defaults to the origin. */
	center?: Point;
	/** The symmetric matrix `A`, positive definite for the level set to be an ellipse. */
	matrix: Matrix2;
	/**
	 * The level `k` in `(x − c)ᵀ A (x − c) = k`.
	 * @default 1
	 */
	level?: number;
}

/**
 * The level set `{ x : (x − c)ᵀ A (x − c) = k }` as an ellipse: axes along the
 * eigenvectors of `A`, semi-axes `√(k / λ)`, so the larger eigenvalue gives the
 * shorter axis. `null` when the set is not an ellipse: `A` not positive
 * definite (a hyperbola, a pair of lines, an unbounded strip), or a negative
 * level. A level of zero is the single point `c`.
 *
 * @example
 * ```ts
 * import { ellipseFromQuadraticForm } from "@sophistry/core/geometry";
 *
 * // 2x² + y² = 4: semi-axes √2 and 2, the long one along y.
 * const ellipse = ellipseFromQuadraticForm({ matrix: [[2, 0], [0, 1]], level: 4 });
 * ```
 *
 * @category Geometry
 */
export function ellipseFromQuadraticForm(
	options: EllipseFromQuadraticFormOptions,
): EllipseGeometry | null {
	const { matrix } = options;
	const center = options.center ?? { x: 0, y: 0 };
	const level = options.level ?? 1;
	const entries = [matrix[0][0], matrix[0][1], matrix[1][1], level];
	if (![...entries, center.x, center.y].every(Number.isFinite)) return null;
	if (level < 0) return null;
	const { values, angle } = eigenSymmetric2(matrix);
	const [large, small] = values;
	if (!(small > 1e-12 * Math.max(Math.abs(large), 1e-300))) return null;
	// The larger eigenvalue gives the shorter axis, so the long axis is the second eigenvector.
	const major = Math.sqrt(level / small);
	const minor = Math.sqrt(level / large);
	let tilt = angle + Math.PI / 2;
	if (tilt > Math.PI / 2) tilt -= Math.PI;
	return { center, radiusX: major, radiusY: minor, tilt };
}

/**
 * The ellipse's outline: `count` points round it, starting on the major axis,
 * counter-clockwise.
 *
 * @category Geometry
 */
export function ellipsePoints(ellipse: EllipseGeometry, count = 96): Point[] {
	const cos = Math.cos(ellipse.tilt);
	const sin = Math.sin(ellipse.tilt);
	return Array.from({ length: Math.max(3, Math.floor(count)) }, (_, k) => {
		const t = (2 * Math.PI * k) / Math.max(3, Math.floor(count));
		const u = ellipse.radiusX * Math.cos(t);
		const v = ellipse.radiusY * Math.sin(t);
		return {
			x: ellipse.center.x + u * cos - v * sin,
			y: ellipse.center.y + u * sin + v * cos,
		};
	});
}
