import { describe, expect, it } from "vitest";
import { random } from "../geometry/random.js";
import {
	createMat4,
	createScratch,
	createVec3,
	lookAt,
	type Mat4,
	setVec3,
	transformPoint,
	type Vec3,
} from "./mat.js";

describe("createVec3 / createMat4", () => {
	it("createVec3 defaults to the zero vector", () => {
		const v = createVec3();
		expect(Array.from(v)).toEqual([0, 0, 0]);
	});

	it("createVec3 accepts explicit components", () => {
		const v = createVec3(1, 2, 3);
		expect(Array.from(v)).toEqual([1, 2, 3]);
	});

	it("createMat4 is the identity matrix", () => {
		const m = createMat4();
		expect(m.length).toBe(16);
		const identityDiagonal = [m[0], m[5], m[10], m[15]];
		expect(identityDiagonal).toEqual([1, 1, 1, 1]);
		// off-diagonals are all zero
		const offDiagonalSum = Array.from(m).reduce((sum, v, i) => {
			const isDiagonal = i === 0 || i === 5 || i === 10 || i === 15;
			return isDiagonal ? sum : sum + Math.abs(v);
		}, 0);
		expect(offDiagonalSum).toBe(0);
	});
});

describe("createScratch", () => {
	it("provides independent buffers, not shared references", () => {
		const scratch = createScratch();
		expect(scratch.vecA).not.toBe(scratch.vecB);
		expect(scratch.vecA).not.toBe(scratch.vecC);
		expect(scratch.matA).not.toBe(scratch.matB);
	});

	it("scratch vectors start at zero, matrices start at identity", () => {
		const scratch = createScratch();
		expect(Array.from(scratch.vecA)).toEqual([0, 0, 0]);
		expect(scratch.matA[0]).toBe(1);
		expect(scratch.matA[5]).toBe(1);
	});
});

describe("transformPoint", () => {
	it("reads the matrix by columns, the translation last", () => {
		// x' = y + 10, y' = 2z + 20, z' = -x + 30
		const m = new Float32Array([
			0, 0, -1, 0, 1, 0, 0, 0, 0, 2, 0, 0, 10, 20, 30, 1,
		]);
		const out = createVec3();
		transformPoint(createVec3(1, 2, 3), m, out);
		expect(Array.from(out)).toEqual([12, 26, 29]);
	});

	it("can write over its input", () => {
		const m = new Float32Array([
			0, 0, -1, 0, 1, 0, 0, 0, 0, 2, 0, 0, 10, 20, 30, 1,
		]);
		const v = createVec3(1, 2, 3);
		transformPoint(v, m, v);
		expect(Array.from(v)).toEqual([12, 26, 29]);
	});
});

describe("lookAt", () => {
	const view = (eye: Vec3, target: Vec3, up: Vec3): Mat4 => {
		const m = createMat4();
		lookAt(eye, target, up, m);
		return m;
	};
	const seen = (m: Mat4, p: Vec3): number[] => {
		const out = createVec3();
		transformPoint(p, m, out);
		return Array.from(out);
	};
	const up = createVec3(0, 1, 0);

	it("only moves the world for a camera on +z", () => {
		const m = view(createVec3(0, 0, 5), createVec3(), up);
		// + 0 makes a negative zero a plain one.
		expect(Array.from(m, (v) => v + 0)).toEqual([
			1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -5, 1,
		]);
	});

	it("turns the world for a camera on +x: -z is right, y up, the origin ahead", () => {
		const m = view(createVec3(5, 0, 0), createVec3(), up);
		expect(seen(m, createVec3(0, 0, -1)).map((v) => v + 0)).toEqual([1, 0, -5]);
		expect(seen(m, createVec3(0, 1, 0)).map((v) => v + 0)).toEqual([0, 1, -5]);
		expect(seen(m, createVec3(1, 0, 0)).map((v) => v + 0)).toEqual([0, 0, -4]);
	});

	it("overwrites all of dst and leaves its arguments alone", () => {
		const eye = createVec3(1, 2, 3);
		const target = createVec3(4, 5, 7);
		const dirty = new Float32Array(16).fill(9);
		lookAt(eye, target, up, dirty);
		expect(dirty).toEqual(view(eye, target, up));
		expect([dirty[3], dirty[7], dirty[11], dirty[15]]).toEqual([0, 0, 0, 1]);
		expect(Array.from(eye)).toEqual([1, 2, 3]);
		expect(Array.from(target)).toEqual([4, 5, 7]);
		expect(Array.from(up)).toEqual([0, 1, 0]);
	});

	it("is a rigid, right-handed move with the target straight ahead", () => {
		const rng = random(3);
		const vec = () => {
			const v = createVec3();
			setVec3(v, rng.uniform(-4, 4), rng.uniform(-4, 4), rng.uniform(-4, 4));
			return v;
		};
		for (let i = 0; i < 500; i++) {
			const [eye, target, tilt] = [vec(), vec(), vec()];
			const gaze = target.map((v, k) => v - eye[k]);
			const cosine =
				gaze.reduce((sum, v, k) => sum + v * tilt[k], 0) /
				(Math.hypot(...gaze) * Math.hypot(...tilt));
			// A view along `up` has no upright direction.
			if (Math.hypot(...gaze) < 0.5 || Math.abs(cosine) > 0.95) continue;
			const m = view(eye, target, tilt);

			for (const v of seen(m, eye)) expect(v).toBeCloseTo(0, 4);
			const [x, y, z] = seen(m, target);
			expect(x).toBeCloseTo(0, 4);
			expect(y).toBeCloseTo(0, 4);
			expect(z).toBeCloseTo(-Math.hypot(...gaze), 4);

			const [a, b, c] = [0, 1, 2].map((r) => [m[r], m[r + 4], m[r + 8]]);
			const dot = (p: number[], q: number[]) =>
				p.reduce((sum, v, k) => sum + v * q[k], 0);
			for (const axis of [a, b, c]) expect(dot(axis, axis)).toBeCloseTo(1, 5);
			expect(dot(a, b)).toBeCloseTo(0, 5);
			expect(dot(b, c)).toBeCloseTo(0, 5);
			expect(dot(c, a)).toBeCloseTo(0, 5);
			expect(a[1] * b[2] - a[2] * b[1]).toBeCloseTo(c[0], 5);
			// `up` has no part to the side, and points up.
			expect(dot(a, Array.from(tilt))).toBeCloseTo(0, 4);
			expect(dot(b, Array.from(tilt))).toBeGreaterThan(0);
		}
	});
});
