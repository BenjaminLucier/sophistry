/**
 * Zero-allocation 3D math primitives.
 *
 * This module owns no state and knows nothing about scenes or any UI framework — it is
 * the `geometry/` layer's 3D counterpart, and follows the same rule: pure
 * functions over plain typed arrays, nothing else in the framework required.
 * Callers own their buffers; every function here writes into a caller-supplied
 * `dst` rather than allocating, so a render loop that reuses its scratch state
 * across frames never allocates either.
 */

/**
 * A 3-component vector: a `Float32Array` of `x`, `y`, `z`.
 *
 * @category Math & helpers
 */
export type Vec3 = Float32Array;
/**
 * A column-major 4x4 matrix: a `Float32Array` of 16, the translation in 12 to 14.
 *
 * @category Math & helpers
 */
export type Mat4 = Float32Array;

/**
 * A plain `{x,y,z}` — the 3D counterpart of `geometry/path/types.ts`'s `Point`.
 *
 * @category Math & helpers
 */
export interface Point3 {
	/** World-space x (right). */
	x: number;
	/** World-space y (up). */
	y: number;
	/** World-space z (toward the viewer for the default camera). */
	z: number;
}

/**
 * Allocates a {@link Vec3} initialised to `(x, y, z)`; defaults to the zero vector.
 *
 * @category Math & helpers
 */
export function createVec3(x = 0, y = 0, z = 0): Vec3 {
	return new Float32Array([x, y, z]);
}

/**
 * Allocates a {@link Mat4} initialised to the identity matrix.
 *
 * @category Math & helpers
 */
export function createMat4(): Mat4 {
	return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

/**
 * A reusable block of scratch vectors/matrices for one call site's inner loop.
 *
 * The functions of this module write into a `dst` and never allocate, so the
 * only allocations left in a 3D projection loop are the ones a call site
 * introduces itself by not reusing a buffer. One `Scratch` per component
 * instance (not per frame, not per point) is the intended lifetime.
 *
 * @category Math & helpers
 */
export interface Scratch {
	vecA: Vec3;
	vecB: Vec3;
	vecC: Vec3;
	matA: Mat4;
	matB: Mat4;
}

/**
 * Allocates a fresh {@link Scratch} block (zero vectors, identity matrices).
 *
 * @category Math & helpers
 */
export function createScratch(): Scratch {
	return {
		vecA: createVec3(),
		vecB: createVec3(),
		vecC: createVec3(),
		matA: createMat4(),
		matB: createMat4(),
	};
}

/** Overwrites the components of `dst`. */
export function setVec3(dst: Vec3, x: number, y: number, z: number): void {
	dst[0] = x;
	dst[1] = y;
	dst[2] = z;
}

/** Scales `v` to length 1; a zero vector stays zero. */
function normalize(v: Vec3): void {
	const squared = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
	const scale = squared > 0 ? 1 / Math.sqrt(squared) : 1;
	setVec3(v, v[0] * scale, v[1] * scale, v[2] * scale);
}

/** Writes `a x b` into `dst`, which must be neither of them. */
function cross(a: Vec3, b: Vec3, dst: Vec3): void {
	dst[0] = a[1] * b[2] - a[2] * b[1];
	dst[1] = a[2] * b[0] - a[0] * b[2];
	dst[2] = a[0] * b[1] - a[1] * b[0];
}

const right = createVec3();
const above = createVec3();
const back = createVec3();

/**
 * Writes the right-handed view matrix of a camera at `eye` into `dst`: world to
 * camera space, where the camera looks down -z and `up` points along +y.
 * `eye - target` and `up` must not be zero or parallel.
 */
export function lookAt(eye: Vec3, target: Vec3, up: Vec3, dst: Mat4): void {
	setVec3(back, eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]);
	normalize(back);
	cross(up, back, right);
	normalize(right);
	cross(back, right, above);
	normalize(above);
	writeRow(dst, 0, right, eye);
	writeRow(dst, 1, above, eye);
	writeRow(dst, 2, back, eye);
	dst[3] = 0;
	dst[7] = 0;
	dst[11] = 0;
	dst[15] = 1;
}

/** One row of a view matrix: the camera's `axis`, and `eye` measured along it. */
function writeRow(dst: Mat4, row: number, axis: Vec3, eye: Vec3): void {
	dst[row] = axis[0];
	dst[row + 4] = axis[1];
	dst[row + 8] = axis[2];
	dst[row + 12] = -(axis[0] * eye[0] + axis[1] * eye[1] + axis[2] * eye[2]);
}

/**
 * Writes the point `v` moved by `m` into `dst`, which may be `v`. The bottom row
 * of `m` must be `0 0 0 1`, as in a view matrix: there is no perspective divide.
 */
export function transformPoint(v: Vec3, m: Mat4, dst: Vec3): void {
	const x = v[0];
	const y = v[1];
	const z = v[2];
	dst[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
	dst[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
	dst[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
}
