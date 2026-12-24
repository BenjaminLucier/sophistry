/**
 * Tests for the scene side of the 3D primitives: their structural claims,
 * including shared registration with 2D shapes, interaction records on pieces,
 * and centering of bounding solids for cones and cylinders.
 */

import { describe, expect, it } from "vitest";
import { createInteractionRegistry } from "../scene/interaction.js";
import type { SceneNode } from "../scene/types.js";
import { camera3D } from "./camera3d.js";
import { meshFaces } from "./mesh.js";
import { cone3D } from "./primitives/cone3d.js";
import { cylinder3D } from "./primitives/cylinder3d.js";
import { cube3D } from "./primitives/prism3d.js";
import { sphere3D } from "./primitives/sphere3d.js";
import { surfacePlot3D } from "./primitives/surface-plot3d.js";
import { mount } from "./test/scene.js";

/** Mounts `solid` under a camera at a default eye. */
function mountSolid(solid: SceneNode) {
	return mount(
		camera3D.create({ eye: { x: 4, y: 3, z: 5 }, children: [solid] }),
	);
}

describe("3D primitive centres are the middle of the bounding solid", () => {
	function verticalExtent(solid: SceneNode): [number, number] {
		const scene = mount(
			camera3D.create({ eye: { x: 50, y: 0, z: 0 }, children: [solid] }),
		);
		let low = Number.POSITIVE_INFINITY;
		let high = Number.NEGATIVE_INFINITY;
		for (const spec of scene.shapes()) {
			for (const line of spec.polylines) {
				for (const p of line) {
					low = Math.min(low, p.y);
					high = Math.max(high, p.y);
				}
			}
		}
		return [low, high];
	}

	it("cone3D spans center +- height / 2 along its axis, like cylinder3D", () => {
		const cone = verticalExtent(cone3D.create({ height: 2, radius: 0.5 }));
		const cylinder = verticalExtent(
			cylinder3D.create({ height: 2, radius: 0.5 }),
		);
		expect(cone[0] + cone[1]).toBeCloseTo(0, 1);
		expect(cone[1] - cone[0]).toBeCloseTo(cylinder[1] - cylinder[0], 1);
	});

	it.each(["x", "y", "z"] as const)(
		"cone3D and cylinder3D along %s keep their world extent centred on center",
		(axis) => {
			const center = { x: 1, y: -2, z: 0.5 };
			for (const solid of [
				cone3D.create({ center, axis, height: 2 }),
				cylinder3D.create({ center, axis, height: 2 }),
			]) {
				mountSolid(solid);
				const points = solid.world.flatMap((face) => face.points);
				const along = points.map((p) => p[axis] - center[axis]);
				expect(Math.min(...along)).toBeCloseTo(-1, 12);
				expect(Math.max(...along)).toBeCloseTo(1, 12);
			}
		},
	);
});

describe("3D primitives share the 2D registration path", () => {
	it("a mesh solid (cube3D) becomes visible shape specs", () => {
		const scene = mountSolid(
			cube3D.create({ center: { x: 0, y: 0, z: 0 }, size: 1 }),
		);
		// A cube facing a default eye shows some subset of its 6 faces (the far
		// 3 are backface-culled): at least one visible face, each a real shape
		// spec with drawable polylines, is the claim.
		const specs = scene.shapes();
		expect(specs.length).toBeGreaterThan(0);
		expect(specs.length).toBeLessThan(6);
		for (const spec of specs) {
			expect(spec.kind).toBe("shape");
			expect(spec.polylines.length).toBeGreaterThan(0);
		}
	});

	it("a sphere3D becomes one shape spec", () => {
		const scene = mountSolid(
			sphere3D.create({ center: { x: 0, y: 0, z: 0 }, radius: 1 }),
		);
		const specs = scene.shapes();
		expect(specs).toHaveLength(1);
		expect(specs[0].kind).toBe("shape");
	});
});

describe("3D primitives become hit-testable and focusable through Shape3DProps", () => {
	it("a sphere3D with onTap gives its disc a focusable interaction record", () => {
		const sphere = sphere3D.create({
			center: { x: 0, y: 0, z: 0 },
			radius: 1,
			onTap: () => {},
		});
		const scene = mountSolid(sphere);
		expect(scene.graph.interactive.size).toBe(1);
		expect(scene.graph.interactive.has(sphere)).toBe(false);
		const registry = createInteractionRegistry(scene.graph);
		expect(registry.records()).toHaveLength(1);
		expect(registry.focusable()).toHaveLength(1);
		registry.dispose();
	});

	it("a plain sphere3D with no interaction props has no record", () => {
		const scene = mountSolid(
			sphere3D.create({ center: { x: 0, y: 0, z: 0 }, radius: 1 }),
		);
		expect(scene.graph.interactive.size).toBe(0);
	});

	it("a cube3D with onTap gives a focusable record to every visible face", () => {
		const cube = cube3D.create({
			center: { x: 0, y: 0, z: 0 },
			size: 1,
			onTap: () => {},
		});
		const scene = mountSolid(cube);
		const faces = scene.shapes().length;
		expect(faces).toBeGreaterThan(0);
		expect(scene.graph.interactive.size).toBe(faces);
		expect(scene.graph.interactive.has(cube)).toBe(false);
		const registry = createInteractionRegistry(scene.graph);
		expect(registry.records()).toHaveLength(faces);
		expect(registry.focusable()).toHaveLength(faces);
		registry.dispose();
	});

	it("forwards every interaction prop to the pieces, including hitPadding and disabled", () => {
		const sphere = sphere3D.create({
			center: { x: 0, y: 0, z: 0 },
			radius: 1,
			onTap: () => {},
			hitPadding: 0.3,
			disabled: true,
		});
		const scene = mountSolid(sphere);
		const registry = createInteractionRegistry(scene.graph);
		const [record] = registry.records();
		expect(record.hitPadding?.()).toBe(0.3);
		expect(record.disabled?.()).toBe(true);

		sphere.set("hitPadding", 0.5);
		sphere.set("disabled", false);
		scene.commit();
		const [updated] = registry.records();
		expect(updated.hitPadding?.()).toBe(0.5);
		expect(updated.disabled?.()).toBe(false);
		registry.dispose();
	});
});

describe("open meshes are double-sided by default", () => {
	const triangle = [
		{ x: 0, y: 0, z: 0 },
		{ x: 1, y: 0, z: 0 },
		{ x: 0, y: 0, z: -1 },
	];
	const fillOf = (eye: { x: number; y: number; z: number }, props: object) => {
		const scene = mount(
			camera3D.create({
				eye,
				children: [
					meshFaces.create({ faces: [{ points: triangle }], ...props }),
				],
			}),
		);
		return scene.shapes().map((spec) => spec.style.fill);
	};
	const above = { x: 0.3, y: 5, z: -0.3 };
	const below = { x: 0.3, y: -5, z: -0.3 };

	it("draws a face from behind and shades it as its flipped side", () => {
		const front = fillOf(above, { fill: "#808080" });
		const back = fillOf(below, { fill: "#808080" });
		expect(front).toHaveLength(1);
		expect(back).toHaveLength(1);
		// The light comes from above, so the flipped (downward) side is darker.
		expect(back[0]).not.toBe(front[0]);
	});

	it("draws nothing from behind with doubleSided false", () => {
		expect(fillOf(below, { doubleSided: false })).toHaveLength(0);
		expect(fillOf(above, { doubleSided: false })).toHaveLength(1);
	});

	it("never draws an edge-on face", () => {
		expect(fillOf({ x: 5, y: 0, z: -0.3 }, {})).toHaveLength(0);
	});

	it.each([[[0, 0, 1, 2]], [[0, 1, 1, 2]], [[0, 1, 2, 2]], [[0, 1, 2, 0]]])(
		"draws a quad whose corners %j share a point",
		(corners) => {
			const points = corners.map((i) => triangle[i] as (typeof triangle)[0]);
			const props = { faces: [{ points }], doubleSided: false };
			expect(fillOf(above, props)).toEqual(
				fillOf(above, { doubleSided: false }),
			);
			expect(fillOf(below, props)).toEqual([]);
		},
	);

	it("surfacePlot3D shows its quads from both sides, closed solids only their front", () => {
		const plot = (eye: { x: number; y: number; z: number }) =>
			mount(
				camera3D.create({
					eye,
					children: [
						surfacePlot3D.create({
							function: (u, v) => ({ x: u, y: 0, z: v }),
							resolution: 2,
						}),
					],
				}),
			).shapes().length;
		expect(plot(above)).toBe(4);
		expect(plot(below)).toBe(4);
	});
});
