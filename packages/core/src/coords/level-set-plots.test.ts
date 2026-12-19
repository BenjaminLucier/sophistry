/**
 * `contourPlot`, `region` and `implicitRegion`, and the two matrix ellipses,
 * inside real axes: contours sit at the right radii in data units, saddles
 * keep their crossing, labels lie on their curve, bands tile the plot, region
 * areas match the true areas (also on log axes), and a new function redraws.
 */

import { describe, expect, it } from "vitest";
import type { Point } from "../geometry/index.js";
import { signedArea } from "../geometry/index.js";
import type { ShapeSpec } from "../spec/types.js";
import type { AxesProps } from "./axes.js";
import { axes } from "./axes.js";
import { axesOf } from "./coords.js";
import { contourPlot, implicitRegion, region } from "./level-set-plots.js";
import { covarianceEllipse, quadraticEllipse } from "./statistical-ellipses.js";
import { mount } from "./test-scene.js";

const Z = 7;
const BARE: AxesProps["axis"] = { numbers: false };

/** Axes whose scene units are its data units (6 × 6 over [-3, 3]²). */
function unitPlot(
	children: AxesProps["children"],
	props: Partial<AxesProps> = {},
) {
	const node = axes.create({
		xRange: [-3, 3],
		yRange: [-3, 3],
		width: 6,
		height: 6,
		axis: BARE,
		children,
		...props,
	});
	const scene = mount(node);
	return { node, scene, system: axesOf(node) };
}

/** The shapes the plot under test drew, not the axes'. */
function drawn(scene: ReturnType<typeof mount>) {
	return scene.shapes().filter((s) => Math.abs(s.zIndex - Z) <= 0.5);
}

const radius = (p: Point) => Math.hypot(p.x, p.y);
const filled = (shapes: ShapeSpec[]) =>
	shapes.filter((s) => s.closed && s.style.fill);

describe("contourPlot", () => {
	it("is described for bindings", () => {
		expect(contourPlot.name).toBe("ContourPlot");
		expect(contourPlot.kind).toBe("composite");
	});

	it("draws x² + y² at the radii of its levels", () => {
		const { scene } = unitPlot([
			contourPlot.create({
				zIndex: Z,
				function: (x, y) => x * x + y * y,
				levels: [1, 4],
			}),
		]);
		const rings = drawn(scene).filter((s) => s.polylines.length === 1);
		const radii = rings
			.map((s) => s.polylines[0]!.map(radius))
			.map((r) => r.reduce((a, b) => a + b, 0) / r.length)
			.sort((a, b) => a - b);
		expect(radii).toHaveLength(2);
		expect(radii[0]).toBeCloseTo(1, 1);
		expect(radii[1]).toBeCloseTo(2, 1);
		for (const ring of rings) {
			const r = ring.polylines[0]!.map(radius);
			expect(Math.max(...r) - Math.min(...r)).toBeLessThan(0.02);
		}
	});

	it("takes a count as evenly spaced levels strictly inside the field's range", () => {
		const { scene } = unitPlot([
			// 0 ≤ f ≤ 18 on the plot: levels 4.5, 9, 13.5, i.e. radii √4.5, 3 and √13.5.
			contourPlot.create({
				zIndex: Z,
				function: (x, y) => x * x + y * y,
				levels: 3,
			}),
		]);
		const lines = drawn(scene);
		const r = lines.map((s) => radius(s.polylines[0]![0]!));
		expect(r.length).toBeGreaterThanOrEqual(2);
		expect(r.some((v) => Math.abs(v - Math.sqrt(4.5)) < 0.05)).toBe(true);
	});

	it("keeps both crossing lines of the saddle x² − y² = 0", () => {
		const { scene } = unitPlot([
			contourPlot.create({
				zIndex: Z,
				function: (x, y) => x * x - y * y,
				levels: [0],
				resolution: 101,
			}),
		]);
		const points = drawn(scene).flatMap((s) => s.polylines.flat());
		expect(points.length).toBeGreaterThan(20);
		for (const p of points)
			expect(Math.abs(Math.abs(p.x) - Math.abs(p.y))).toBeLessThan(0.07);
		// Points on both diagonals, in every quadrant direction.
		expect(points.some((p) => p.x > 1 && p.y > 1)).toBe(true);
		expect(points.some((p) => p.x > 1 && p.y < -1)).toBe(true);
	});

	it("splits the saddle's level sets into one piece per hyperbola branch", () => {
		const { scene } = unitPlot([
			contourPlot.create({
				zIndex: Z,
				function: (x, y) => x * x - y * y,
				levels: [1],
			}),
		]);
		const pieces = drawn(scene);
		expect(pieces).toHaveLength(2);
		const sides = pieces.map((s) => Math.sign(s.polylines[0]![0]!.x)).sort();
		expect(sides).toEqual([-1, 1]);
	});

	it("colours levels along the ramp, or all one colour with stroke", () => {
		const f = (x: number, y: number) => x * x + y * y;
		const ramped = unitPlot([
			contourPlot.create({
				zIndex: Z,
				function: f,
				levels: [1, 4],
				ramp: ["#000000", "#ffffff"],
			}),
		]);
		const colours = new Set(drawn(ramped.scene).map((s) => s.style.stroke));
		expect(colours.size).toBe(2);
		const single = unitPlot([
			contourPlot.create({
				zIndex: Z,
				function: f,
				levels: [1, 4],
				stroke: "#ff0000",
			}),
		]);
		expect(new Set(drawn(single.scene).map((s) => s.style.stroke))).toEqual(
			new Set(["#ff0000"]),
		);
		const custom = unitPlot([
			contourPlot.create({
				zIndex: Z,
				function: f,
				levels: [1, 4],
				colorBy: (level) => (level > 2 ? "#00ff00" : "#0000ff"),
			}),
		]);
		expect(new Set(drawn(custom.scene).map((s) => s.style.stroke))).toEqual(
			new Set(["#00ff00", "#0000ff"]),
		);
	});

	it("writes a label per level on its curve, reading left to right", () => {
		const f = (x: number, y: number) => x * x + y * y;
		const { scene } = unitPlot([
			contourPlot.create({
				zIndex: Z,
				function: f,
				levels: [1, 2.25, 4],
				labels: true,
			}),
		]);
		const texts = scene.texts();
		expect(texts.map((t) => t.text).sort()).toEqual(["1", "2.25", "4"]);
		const byText = new Map(texts.map((t) => [t.text, t]));
		for (const [label, level] of [
			["1", 1],
			["2.25", 2.25],
			["4", 4],
		] as const) {
			const spec = byText.get(label)!;
			expect(f(spec.at.x, spec.at.y)).toBeCloseTo(level, 1);
			expect(Math.abs(spec.rotation)).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
			// The baseline follows the curve: perpendicular to the radius, up to the flip.
			const tangent = Math.atan2(spec.at.y, spec.at.x) + Math.PI / 2;
			const diff = Math.abs(Math.sin(spec.rotation - tangent));
			expect(diff).toBeLessThan(0.1);
		}
	});

	it("formats labels with labelFormat and leaves out a level with no room", () => {
		const f = (x: number, y: number) => x * x + y * y;
		const { scene } = unitPlot([
			contourPlot.create({
				zIndex: Z,
				function: f,
				levels: [1, 400],
				labels: true,
				labelFormat: (level) => `r = ${Math.sqrt(level)}`,
			}),
		]);
		// Level 400 is outside the plot: it has no line and so no label.
		expect(scene.texts().map((t) => t.text)).toEqual(["r = 1"]);
	});

	it("draws no labels unless asked", () => {
		const { scene } = unitPlot([
			contourPlot.create({
				zIndex: Z,
				function: (x, y) => x * x + y * y,
				levels: [1],
			}),
		]);
		expect(scene.texts()).toHaveLength(0);
	});

	it("fills the bands between levels and nothing past them", () => {
		const { scene } = unitPlot([
			contourPlot.create({
				zIndex: Z,
				function: (x, y) => x * x + y * y,
				levels: [1, 4, 9, 16],
				filled: true,
				resolution: 150,
			}),
		]);
		const bands = filled(drawn(scene));
		expect(bands).toHaveLength(3);
		const areas = bands
			.map((s) =>
				Math.abs(s.polylines.reduce((sum, loop) => sum + signedArea(loop), 0)),
			)
			.sort((a, b) => a - b);
		// The rings of radius 1..2 and 2..3, and 3..4 cut off by the plot's edge.
		expect(areas[0]).toBeCloseTo(36 - 9 * Math.PI, 0);
		expect(areas[1]).toBeCloseTo(3 * Math.PI, 1);
		expect(areas[2]).toBeCloseTo(5 * Math.PI, 1);
		// Nothing is drawn inside the innermost level.
		for (const band of bands) {
			const inner = Math.min(...band.polylines.flat().map(radius));
			expect(inner).toBeGreaterThan(0.95);
		}
	});

	it("contours again for a new function and for new levels", () => {
		const { node, scene } = unitPlot([]);
		const plot = contourPlot.create({
			zIndex: Z,
			function: (x, y) => x * x + y * y,
			levels: [1],
		});
		node.add(plot);
		scene.commit();
		const first = drawn(scene)[0]!.polylines[0]!;
		expect(first.every((p) => Math.abs(radius(p) - 1) < 0.03)).toBe(true);
		plot.set("function", (x, y) => 4 * (x * x + y * y));
		scene.commit();
		const second = drawn(scene)[0]!.polylines[0]!;
		expect(second.every((p) => Math.abs(radius(p) - 0.5) < 0.03)).toBe(true);
		plot.set("levels", [4]);
		scene.commit();
		expect(
			drawn(scene)[0]!.polylines[0]!.every(
				(p) => Math.abs(radius(p) - 1) < 0.03,
			),
		).toBe(true);
	});

	it("contours in data units on a log axis", () => {
		const { scene, system } = unitPlot(
			[
				contourPlot.create({
					zIndex: Z,
					function: (x, y) => x * y,
					levels: [10],
					resolution: 200,
				}),
			],
			{
				xRange: [1, 100],
				yRange: [1, 100],
				xAxis: { scale: "log", numbers: false },
				yAxis: { scale: "log", numbers: false },
			},
		);
		const [line] = drawn(scene);
		for (const p of line!.polylines[0]!) {
			const at = system!.pointToCoords(p);
			expect(at.x * at.y).toBeGreaterThan(9.7);
			expect(at.x * at.y).toBeLessThan(10.3);
		}
	});
});

/** Area in data units of the loops of a drawn region, through the axes' inverse mapping. */
function dataArea(
	loops: readonly (readonly Point[])[],
	system: NonNullable<ReturnType<typeof axesOf>>,
) {
	return Math.abs(
		loops.reduce(
			(sum, loop) => sum + signedArea(loop.map((p) => system.pointToCoords(p))),
			0,
		),
	);
}

describe("region", () => {
	it("fills the unit disc with an area close to π", () => {
		const { scene, system } = unitPlot([
			region.create({ zIndex: Z, where: (x, y) => x * x + y * y <= 1 }),
		]);
		const [shape] = drawn(scene);
		expect(dataArea(shape!.polylines, system!)).toBeCloseTo(Math.PI, 1);
		for (const p of shape!.polylines[0]!) expect(radius(p)).toBeCloseTo(1, 4);
	});

	it("fills an intersection of conditions", () => {
		const { scene, system } = unitPlot([
			region.create({
				zIndex: Z,
				where: (x, y) => x * x + y * y <= 1 && y >= 0,
			}),
		]);
		expect(dataArea(drawn(scene)[0]!.polylines, system!)).toBeCloseTo(
			Math.PI / 2,
			1,
		);
	});

	it("leaves holes empty", () => {
		const { scene, system } = unitPlot([
			region.create({
				zIndex: Z,
				where: (x, y) => x * x + y * y >= 1 && x * x + y * y <= 4,
			}),
		]);
		const [shape] = drawn(scene);
		expect(shape!.polylines).toHaveLength(2);
		expect(dataArea(shape!.polylines, system!)).toBeCloseTo(3 * Math.PI, 1);
	});

	it("fills nothing where nothing holds", () => {
		const { scene } = unitPlot([
			region.create({ zIndex: Z, where: () => false }),
		]);
		expect(drawn(scene).filter((s) => s.polylines.length > 0)).toHaveLength(0);
	});

	it("measures in data units on log axes", () => {
		const { scene, system } = unitPlot(
			[
				region.create({
					zIndex: Z,
					where: (x, y) => x * y <= 10,
					resolution: 200,
				}),
			],
			{
				xRange: [1, 100],
				yRange: [1, 100],
				xAxis: { scale: "log", numbers: false },
				yAxis: { scale: "log", numbers: false },
			},
		);
		// ∫₁¹⁰ (10/x − 1) dx = 10 ln 10 − 9
		const expected = 10 * Math.log(10) - 9;
		expect(dataArea(drawn(scene)[0]!.polylines, system!)).toBeCloseTo(
			expected,
			0,
		);
	});

	it("is under the axes and translucent by default", () => {
		const { scene } = unitPlot([
			region.create({ zIndex: Z, where: (x, y) => x * x + y * y <= 1 }),
		]);
		const [shape] = drawn(scene);
		expect(shape!.zIndex).toBeLessThan(Z);
		expect(shape!.style.fillOpacity).toBeCloseTo(0.3, 9);
	});
});

describe("implicitRegion", () => {
	const disc = (x: number, y: number) => x * x + y * y;

	it("fills f ≤ below with area close to π for the unit disc", () => {
		const { scene, system } = unitPlot([
			implicitRegion.create({ zIndex: Z, function: disc, below: 1 }),
		]);
		expect(dataArea(drawn(scene)[0]!.polylines, system!)).toBeCloseTo(
			Math.PI,
			2,
		);
	});

	it("fills f ≥ above as the plot minus the disc", () => {
		const { scene, system } = unitPlot([
			implicitRegion.create({ zIndex: Z, function: disc, above: 1 }),
		]);
		expect(dataArea(drawn(scene)[0]!.polylines, system!)).toBeCloseTo(
			36 - Math.PI,
			1,
		);
	});

	it("follows a change of level and of function", () => {
		const { node, scene, system } = unitPlot([]);
		const fill = implicitRegion.create({ zIndex: Z, function: disc, below: 1 });
		node.add(fill);
		scene.commit();
		fill.set("below", 4);
		scene.commit();
		expect(dataArea(drawn(scene)[0]!.polylines, system!)).toBeCloseTo(
			4 * Math.PI,
			1,
		);
		fill.set("function", (x, y) => 4 * disc(x, y));
		scene.commit();
		expect(dataArea(drawn(scene)[0]!.polylines, system!)).toBeCloseTo(
			Math.PI,
			1,
		);
	});

	it("fills nothing without a level", () => {
		const { scene } = unitPlot([
			implicitRegion.create({ zIndex: Z, function: disc }),
		]);
		expect(drawn(scene).filter((s) => s.polylines.length > 0)).toHaveLength(0);
	});

	it("takes the plotting range from xRange and yRange", () => {
		const { scene, system } = unitPlot([
			implicitRegion.create({
				zIndex: Z,
				function: () => 0,
				below: 1,
				xRange: [0, 1],
				yRange: [0, 2],
			}),
		]);
		expect(dataArea(drawn(scene)[0]!.polylines, system!)).toBeCloseTo(2, 6);
	});
});

describe("covarianceEllipse and quadraticEllipse", () => {
	const covariance = [
		[2, 1.2],
		[1.2, 1],
	] as const;
	/** The Mahalanobis distance² of a data point. */
	const mahalanobis = (p: Point, mean: Point) => {
		const [[a, b], [, c]] = covariance;
		const det = a * c - b * b;
		const dx = p.x - mean.x;
		const dy = p.y - mean.y;
		return (c * dx * dx - 2 * b * dx * dy + a * dy * dy) / det;
	};

	it("draws the sigma contour in data units on axes whose units differ", () => {
		const mean = { x: 4, y: 40 };
		const wide = [
			[1, 5],
			[5, 100],
		] as const;
		const { scene, system } = unitPlot(
			[
				covarianceEllipse.create({
					zIndex: Z,
					mean,
					covariance: wide,
					sigmas: 2,
				}),
			],
			{ xRange: [0, 10], yRange: [0, 100] },
		);
		const [shape] = drawn(scene);
		expect(shape!.closed).toBe(true);
		const data = shape!.polylines[0]!.map((p) => system!.pointToCoords(p));
		// The extent along each axis is sigma times that variable's standard deviation.
		expect(Math.max(...data.map((p) => p.x)) - mean.x).toBeCloseTo(2 * 1, 1);
		expect(Math.max(...data.map((p) => p.y)) - mean.y).toBeCloseTo(2 * 10, 0);
	});

	it("passes through the mean's sigma points, with Mahalanobis distance exactly sigma", () => {
		const mean = { x: 1, y: -1 };
		const { scene, system } = unitPlot([
			covarianceEllipse.create({ zIndex: Z, mean, covariance, sigmas: 2 }),
		]);
		const [shape] = drawn(scene);
		for (const p of shape!.polylines[0]!) {
			const at = system!.pointToCoords(p);
			expect(Math.sqrt(mahalanobis(at, mean))).toBeCloseTo(2, 8);
		}
	});

	it("takes a probability as the mass inside", () => {
		const { scene, system } = unitPlot([
			covarianceEllipse.create({ zIndex: Z, covariance, probability: 0.95 }),
		]);
		const [shape] = drawn(scene);
		const d2 = system!.pointToCoords(shape!.polylines[0]![0]!);
		expect(mahalanobis(d2, { x: 0, y: 0 })).toBeCloseTo(-2 * Math.log(0.05), 8);
	});

	it("has its major axis along the eigenvector of the larger eigenvalue", () => {
		const { scene, system } = unitPlot([
			covarianceEllipse.create({ zIndex: Z, covariance }),
		]);
		const [shape] = drawn(scene);
		const data = shape!.polylines[0]!.map((p) => system!.pointToCoords(p));
		const farthest = data.reduce((best, p) =>
			radius(p) > radius(best) ? p : best,
		);
		const expectedAngle = Math.atan2(2 * 1.2, 2 - 1) / 2;
		expect(
			Math.abs(Math.sin(Math.atan2(farthest.y, farthest.x) - expectedAngle)),
		).toBeLessThan(0.02);
	});

	it("draws a singular covariance as a segment and an invalid one as nothing", () => {
		const { scene, system } = unitPlot([
			covarianceEllipse.create({
				zIndex: Z,
				covariance: [
					[1, 1],
					[1, 1],
				],
			}),
		]);
		const data = drawn(scene)[0]!.polylines[0]!.map((p) =>
			system!.pointToCoords(p),
		);
		for (const p of data) expect(Math.abs(p.x - p.y)).toBeLessThan(1e-6);
		const none = unitPlot([
			covarianceEllipse.create({
				zIndex: Z,
				covariance: [
					[1, 2],
					[2, 1],
				],
			}),
		]);
		expect(
			drawn(none.scene).filter((s) => s.polylines.length > 0),
		).toHaveLength(0);
	});

	it("follows a new covariance", () => {
		const { node, scene, system } = unitPlot([]);
		const ellipse = covarianceEllipse.create({
			zIndex: Z,
			covariance: [
				[1, 0],
				[0, 1],
			],
		});
		node.add(ellipse);
		scene.commit();
		ellipse.set("covariance", [
			[4, 0],
			[0, 1],
		]);
		scene.commit();
		const data = drawn(scene)[0]!.polylines[0]!.map((p) =>
			system!.pointToCoords(p),
		);
		expect(Math.max(...data.map((p) => p.x))).toBeCloseTo(2, 6);
	});

	it("draws the quadratic form's level set", () => {
		const matrix = [
			[3, 1],
			[1, 2],
		] as const;
		const center = { x: 0.5, y: -1 };
		const { scene, system } = unitPlot([
			quadraticEllipse.create({ zIndex: Z, center, matrix, level: 2.5 }),
		]);
		for (const p of drawn(scene)[0]!.polylines[0]!) {
			const at = system!.pointToCoords(p);
			const dx = at.x - center.x;
			const dy = at.y - center.y;
			expect(3 * dx * dx + 2 * dx * dy + 2 * dy * dy).toBeCloseTo(2.5, 8);
		}
	});

	it("bends the ellipse on a log axis, still on the level set in data units", () => {
		const matrix = [
			[1, 0],
			[0, 1],
		] as const;
		const { scene, system } = unitPlot(
			[
				quadraticEllipse.create({
					zIndex: Z,
					center: { x: 10, y: 10 },
					matrix,
					level: 16,
				}),
			],
			{
				xRange: [1, 100],
				yRange: [1, 100],
				xAxis: { scale: "log", numbers: false },
				yAxis: { scale: "log", numbers: false },
			},
		);
		for (const p of drawn(scene)[0]!.polylines[0]!) {
			const at = system!.pointToCoords(p);
			expect(Math.hypot(at.x - 10, at.y - 10)).toBeCloseTo(4, 6);
		}
	});
});
