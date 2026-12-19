import { describe, expect, it } from "vitest";
import { type Bounds3, fitCamera } from "./camera-fit.js";
import { camera3D } from "./camera3d.js";
import { projectPoint } from "./project.js";
import { FRAME, mount } from "./test/scene.js";

const box: Bounds3 = {
	min: { x: -2, y: 0, z: -1 },
	max: { x: 4, y: 3, z: 5 },
};

function corners(b: Bounds3) {
	const out = [];
	for (const x of [b.min.x, b.max.x])
		for (const y of [b.min.y, b.max.y])
			for (const z of [b.min.z, b.max.z]) out.push({ x, y, z });
	return out;
}

describe("fitCamera", () => {
	it("targets the centre and looks along the given direction", () => {
		const { eye, target } = fitCamera(box, { direction: { x: 0, y: 0, z: 2 } });
		expect(target).toEqual({ x: 1, y: 1.5, z: 2 });
		expect(eye.x).toBeCloseTo(1, 9);
		expect(eye.y).toBeCloseTo(1.5, 9);
		expect(eye.z).toBeGreaterThan(2);
	});

	it("moves farther for a higher zoom and for more padding", () => {
		const dist = (o: object) => {
			const f = fitCamera(box, o);
			return Math.hypot(
				f.eye.x - f.target.x,
				f.eye.y - f.target.y,
				f.eye.z - f.target.z,
			);
		};
		expect(dist({ zoom: 2 })).toBeGreaterThan(dist({}));
		expect(dist({ padding: 0.5 })).toBeGreaterThan(dist({}));
	});
});

describe("camera3D fitTo", () => {
	it("brings every corner of the box inside the frame, keeping the viewing direction", () => {
		const camera = camera3D.create({
			eye: { x: 3, y: 2, z: 1 },
			target: { x: 0, y: 0, z: 0 },
			children: [],
		});
		mount(camera);
		const { eye, target } = camera.fitTo(box);
		expect({ ...camera.value.ensure().eye }).toEqual(eye);
		const offset = {
			x: eye.x - target.x,
			y: eye.y - target.y,
			z: eye.z - target.z,
		};
		expect(offset.y / offset.x).toBeCloseTo(2 / 3, 9);
		expect(offset.z / offset.x).toBeCloseTo(1 / 3, 9);
		for (const c of corners(box)) {
			const p = projectPoint(camera.value, c);
			expect(p).not.toBeNull();
			expect(Math.abs(p?.x ?? 0)).toBeLessThan(FRAME.maxX);
			expect(Math.abs(p?.y ?? 0)).toBeLessThan(FRAME.maxY);
		}
	});

	it("uses a direction given in the options", () => {
		const camera = camera3D.create({ children: [] });
		mount(camera);
		const { eye, target } = camera.fitTo(box, {
			direction: { x: 0, y: 1, z: 0 },
		});
		expect(eye.x).toBeCloseTo(target.x, 9);
		expect(eye.z).toBeCloseTo(target.z, 9);
		expect(eye.y).toBeGreaterThan(target.y);
	});
});
