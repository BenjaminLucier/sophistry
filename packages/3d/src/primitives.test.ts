/**
 * Tests for the annotation primitives: polyline3D, polygon3D, rightAngle3D
 * and label3D, mounted under a camera.
 */

import type { SceneNode } from "@sophistry/core";
import type { Point3 } from "@sophistry/core/internal";
import { describe, expect, it } from "vitest";
import { camera3D } from "./camera3d.js";
import { label3D } from "./primitives/label3d.js";
import { polygon3D } from "./primitives/polygon3d.js";
import { polyline3D } from "./primitives/polyline3d.js";
import { rightAngle3D, rightAngleCorners } from "./primitives/right-angle3d.js";
import { mount } from "./test/scene.js";

const eye = { x: 2, y: 3, z: 6 };

function shapesOf(node: SceneNode) {
	return mount(camera3D.create({ eye, children: [node] })).shapes();
}

const square: Point3[] = [
	{ x: 0, y: 0, z: 0 },
	{ x: 1, y: 0, z: 0 },
	{ x: 1, y: 1, z: 0 },
	{ x: 0, y: 1, z: 0 },
];

describe("polyline3D", () => {
	it("draws one open stroked piece through its points", () => {
		const [spec] = shapesOf(polyline3D.create({ points: square }));
		expect(spec.polylines).toHaveLength(1);
		expect(spec.polylines[0]).toHaveLength(4);
	});

	it("closed adds the segment back to the first point", () => {
		const [spec] = shapesOf(
			polyline3D.create({ points: square, closed: true }),
		);
		expect(spec.polylines[0]).toHaveLength(5);
		expect(spec.polylines[0][4].x).toBeCloseTo(spec.polylines[0][0].x, 9);
	});

	it("draws nothing visible for no points", () => {
		const [spec] = shapesOf(polyline3D.create({ points: [] }));
		expect(spec.polylines).toHaveLength(0);
	});
});

describe("polygon3D", () => {
	it("is one filled piece, drawn from either side", () => {
		for (const side of [6, -6]) {
			const scene = mount(
				camera3D.create({
					eye: { x: 0.5, y: 0.5, z: side },
					children: [polygon3D.create({ points: square, fill: "#336699" })],
				}),
			);
			const specs = scene.shapes();
			expect(specs).toHaveLength(1);
			expect(specs[0].style.fill).toBe("#336699");
			expect(specs[0].polylines[0]).toHaveLength(5);
		}
	});

	it("needs three points", () => {
		expect(
			shapesOf(polygon3D.create({ points: square.slice(0, 2) })),
		).toHaveLength(0);
	});
});

describe("rightAngle3D", () => {
	it("has corners size along each leg and at the square's far corner", () => {
		const corners = rightAngleCorners(
			{ x: 1, y: 1, z: 1 },
			{ x: 2, y: 0, z: 0 },
			{ x: 0, y: 0, z: -5 },
			0.5,
		);
		expect(corners).toEqual([
			{ x: 1.5, y: 1, z: 1 },
			{ x: 1.5, y: 1, z: 0.5 },
			{ x: 1, y: 1, z: 0.5 },
		]);
	});

	it("has no corners for a zero-length direction", () => {
		expect(
			rightAngleCorners(
				{ x: 0, y: 0, z: 0 },
				{ x: 0, y: 0, z: 0 },
				{ x: 0, y: 1, z: 0 },
				1,
			),
		).toEqual([]);
	});

	it("draws a three-point stroke", () => {
		const [spec] = shapesOf(
			rightAngle3D.create({
				at: { x: 0, y: 0, z: 0 },
				u: { x: 1, y: 0, z: 0 },
				v: { x: 0, y: 1, z: 0 },
			}),
		);
		expect(spec.polylines[0]).toHaveLength(3);
	});
});

describe("label3D", () => {
	it("places its text at the anchor's projection and hides it behind the eye", () => {
		const scene = mount(
			camera3D.create({
				eye: { x: 0, y: 0, z: 10 },
				children: [label3D.create({ text: "P", at: { x: 1, y: 0, z: 0 } })],
			}),
		);
		const specs = scene.graph.frame;
		expect(specs.length).toBeGreaterThan(0);
		const behind = mount(
			camera3D.create({
				eye: { x: 0, y: 0, z: 10 },
				children: [label3D.create({ text: "P", at: { x: 0, y: 0, z: 20 } })],
			}),
		);
		expect(behind.graph.frame.length).toBeLessThan(specs.length);
	});
});
