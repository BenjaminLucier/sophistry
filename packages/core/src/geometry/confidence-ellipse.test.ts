import { describe, expect, it } from "vitest";
import type { Matrix2 } from "./confidence-ellipse.js";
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

describe("ellipses of any magnitude", () => {
	// Powers of four: they scale a matrix, and by their root its ellipse, exactly.
	const powers = [2, 200, 1000, 1022, -200, -1000, -1022];
	const shape = [
		[0.75, 0.25],
		[0.25, 0.5],
	] as const;
	const times = (m: readonly (readonly number[])[], k: number) =>
		m.map((line) => line.map((v) => v * k)) as unknown as Matrix2;

	it.each(powers)("eigenvalues scale with the matrix, by 2 ** %d", (power) => {
		const unit = eigenSymmetric2(shape);
		const { values, angle } = eigenSymmetric2(times(shape, 2 ** power));
		expect(values).toEqual(unit.values.map((v) => v * 2 ** power));
		expect(angle).toBe(unit.angle);
	});

	it("eigenvalues and angle hold where a sum of two entries overflows", () => {
		const { values, angle } = eigenSymmetric2([
			[1.5e308, 0.2e308],
			[0.2e308, 1.5e308],
		]);
		expect(values[0] / 1.7e308).toBeCloseTo(1, 12);
		expect(values[1] / 1.3e308).toBeCloseTo(1, 12);
		expect(angle).toBeCloseTo(Math.PI / 4, 12);
	});

	it.each(powers)(
		"a covariance's semi-axes scale by its root, by 2 ** %d",
		(power) => {
			const unit = ellipseFromCovariance({ covariance: shape });
			const root = 2 ** (power / 2);
			expect(
				ellipseFromCovariance({ covariance: times(shape, 2 ** power) }),
			).toEqual({
				...unit,
				radiusX: (unit?.radiusX ?? 0) * root,
				radiusY: (unit?.radiusY ?? 0) * root,
			});
		},
	);

	it("a covariance whose largest eigenvalue overflows has finite semi-axes", () => {
		const e = ellipseFromCovariance({
			covariance: [
				[1.5e308, 1.5e308],
				[1.5e308, 1.5e308],
			],
		});
		expect((e?.radiusX ?? 0) / (Math.sqrt(3) * 1e154)).toBeCloseTo(1, 12);
		expect(e?.radiusY).toBe(0);
	});

	it("an invalid covariance is null at every magnitude", () => {
		for (const power of powers)
			expect(
				ellipseFromCovariance({
					covariance: times(
						[
							[0.5, 0.75],
							[0.75, 0.5],
						],
						2 ** power,
					),
				}),
			).toBeNull();
	});

	it.each([
		[1000, -1000],
		[-1000, 1000],
		[1022, 1022],
		[-1022, -1022],
		[0, -1030],
	])(
		"a level set holds for a level by 2 ** %d and a matrix by 2 ** %d",
		(level, power) => {
			const unit = ellipseFromQuadraticForm({ matrix: shape });
			const root = 2 ** ((level - power) / 2);
			const e = ellipseFromQuadraticForm({
				matrix: times(shape, 2 ** power),
				level: 2 ** level,
			});
			expect((e?.radiusX ?? 0) / root).toBeCloseTo(unit?.radiusX ?? 0, 9);
			expect((e?.radiusY ?? 0) / root).toBeCloseTo(unit?.radiusY ?? 0, 9);
		},
	);
});
