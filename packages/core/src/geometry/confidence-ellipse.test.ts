import { describe, expect, it } from "vitest";
import {
	eigenSymmetric2,
	ellipseFromCovariance,
	ellipseFromQuadraticForm,
	ellipsePoints,
} from "./confidence-ellipse.js";

describe("eigenSymmetric2", () => {
	it("orders the eigenvalues and points at the larger one's eigenvector", () => {
		const { values, angle } = eigenSymmetric2([
			[2, 1],
			[1, 2],
		]);
		expect(values[0]).toBeCloseTo(3, 12);
		expect(values[1]).toBeCloseTo(1, 12);
		expect(angle).toBeCloseTo(Math.PI / 4, 12);
	});

	it("keeps a diagonal matrix on the coordinate axes", () => {
		expect(
			eigenSymmetric2([
				[1, 0],
				[0, 4],
			]).angle,
		).toBeCloseTo(Math.PI / 2, 12);
		expect(
			eigenSymmetric2([
				[4, 0],
				[0, 1],
			]).angle,
		).toBe(0);
	});
});

describe("ellipseFromCovariance", () => {
	it("has semi-axes sigma times the standard deviations for a diagonal covariance", () => {
		const e = ellipseFromCovariance({
			mean: { x: 1, y: -2 },
			covariance: [
				[4, 0],
				[0, 1],
			],
			sigmas: 2,
		});
		expect(e).toMatchObject({
			center: { x: 1, y: -2 },
			radiusX: 4,
			radiusY: 2,
			tilt: 0,
		});
	});

	it("aligns the axes with the eigenvectors of a correlated covariance", () => {
		const covariance = [
			[2, 1.5],
			[1.5, 2],
		] as const;
		const e = ellipseFromCovariance({ covariance });
		expect(e?.tilt).toBeCloseTo(Math.PI / 4, 12);
		expect(e?.radiusX).toBeCloseTo(Math.sqrt(3.5), 12);
		expect(e?.radiusY).toBeCloseTo(Math.sqrt(0.5), 12);
		// Every outline point has Mahalanobis distance 1.
		const [[a, b], [, c]] = covariance;
		const det = a * c - b * b;
		for (const p of ellipsePoints(e!, 32)) {
			const d2 = (c * p.x * p.x - 2 * b * p.x * p.y + a * p.y * p.y) / det;
			expect(d2).toBeCloseTo(1, 10);
		}
	});

	it("turns a probability into the chi-square radius: 95% is 2.4477 sigmas", () => {
		const e = ellipseFromCovariance({
			covariance: [
				[1, 0],
				[0, 1],
			],
			probability: 0.95,
		});
		expect(e?.radiusX).toBeCloseTo(2.4477, 3);
		expect(e?.radiusY).toBeCloseTo(2.4477, 3);
	});

	it("holds the stated mass of a sample", () => {
		// Mahalanobis radius² of a bivariate normal is exponential with mean 2.
		const e = ellipseFromCovariance({
			covariance: [
				[1, 0],
				[0, 1],
			],
			probability: 0.5,
		});
		expect(1 - Math.exp(-(e!.radiusX ** 2) / 2)).toBeCloseTo(0.5, 12);
	});

	it("collapses a singular covariance to a segment and a zero one to a point", () => {
		const segment = ellipseFromCovariance({
			covariance: [
				[1, 1],
				[1, 1],
			],
		});
		expect(segment?.radiusX).toBeCloseTo(Math.SQRT2, 12);
		expect(segment?.radiusY).toBeCloseTo(0, 6);
		const point = ellipseFromCovariance({
			covariance: [
				[0, 0],
				[0, 0],
			],
		});
		expect(point).toMatchObject({ radiusX: 0, radiusY: 0 });
	});

	it("rejects what is not a covariance", () => {
		expect(
			ellipseFromCovariance({
				covariance: [
					[1, 2],
					[2, 1],
				],
			}),
		).toBeNull();
		expect(
			ellipseFromCovariance({
				covariance: [
					[Number.NaN, 0],
					[0, 1],
				],
			}),
		).toBeNull();
		expect(
			ellipseFromCovariance({
				covariance: [
					[1, 0],
					[0, 1],
				],
				probability: 1,
			}),
		).toBeNull();
		expect(
			ellipseFromCovariance({
				covariance: [
					[1, 0],
					[0, 1],
				],
				sigmas: -1,
			}),
		).toBeNull();
	});
});

describe("ellipseFromQuadraticForm", () => {
	it("gives the long axis along the small eigenvalue", () => {
		const e = ellipseFromQuadraticForm({
			matrix: [
				[2, 0],
				[0, 1],
			],
			level: 4,
		});
		expect(e?.radiusX).toBeCloseTo(2, 12);
		expect(e?.radiusY).toBeCloseTo(Math.SQRT2, 12);
		// The long semi-axis (2) lies along y.
		expect(Math.abs(e?.tilt ?? 0)).toBeCloseTo(Math.PI / 2, 12);
	});

	it("puts every outline point on the level set", () => {
		const matrix = [
			[3, 1],
			[1, 2],
		] as const;
		const center = { x: 0.5, y: -1 };
		const e = ellipseFromQuadraticForm({ center, matrix, level: 2.5 });
		for (const p of ellipsePoints(e!, 40)) {
			const dx = p.x - center.x;
			const dy = p.y - center.y;
			expect(3 * dx * dx + 2 * dx * dy + 2 * dy * dy).toBeCloseTo(2.5, 10);
		}
	});

	it("is not an ellipse for an indefinite, singular or negative-level form", () => {
		expect(
			ellipseFromQuadraticForm({
				matrix: [
					[1, 0],
					[0, -1],
				],
			}),
		).toBeNull();
		expect(
			ellipseFromQuadraticForm({
				matrix: [
					[1, 1],
					[1, 1],
				],
			}),
		).toBeNull();
		expect(
			ellipseFromQuadraticForm({
				matrix: [
					[1, 0],
					[0, 1],
				],
				level: -1,
			}),
		).toBeNull();
	});

	it("takes level zero as the point at the centre", () => {
		expect(
			ellipseFromQuadraticForm({
				matrix: [
					[1, 0],
					[0, 1],
				],
				level: 0,
			}),
		).toMatchObject({
			radiusX: 0,
			radiusY: 0,
		});
	});
});
