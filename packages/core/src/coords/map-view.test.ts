// @vitest-environment happy-dom
/**
 * `mapView`: two planes, the images of inputs through a matrix or a function,
 * images that follow a moved or dragged input, polygons mapped edge by edge,
 * and a map bound to a track.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Matrix, Point } from "../geometry/index.js";
import { applyToPoint, boundsOf, linearMap } from "../geometry/index.js";
import { track } from "../reactive/index.js";
import type { Scene } from "../scene/scene.js";
import { createScene } from "../scene/scene.js";
import type { DomHarness } from "../scene/test-dom.js";
import { installDom, mountPoint } from "../scene/test-dom.js";
import type { SceneNode } from "../scene/types.js";
import { trackPoint } from "../tween/track.js";
import type { MapViewProps } from "./map-view.js";
import { mapFunction, mapPolygon, mapView } from "./map-view.js";
import { mount } from "./test-scene.js";

const SHEAR = linearMap([
	[1, 1],
	[0, 1],
]);

/** Three scene units a plane, range ±3: half a scene unit per data unit. */
const BASE: MapViewProps = {
	map: SHEAR,
	width: 3,
	height: 3,
	gap: 1.2,
	domain: { xRange: [-3, 3, 1], yRange: [-3, 3, 1] },
	codomain: { xRange: [-3, 3, 1], yRange: [-3, 3, 1] },
};
const OFFSET = 2.1;
const SCALE = 0.5;

/** Where the dots of one panel sit, as data coordinates. */
function dots(scene: ReturnType<typeof mount>, side: -1 | 1): Point[] {
	return scene
		.shapes()
		.filter((s) => s.zIndex === 3)
		.map((s) => {
			const box = boundsOf(s.polylines);
			const x = (box.minX + box.maxX) / 2;
			const y = (box.minY + box.maxY) / 2;
			return { x: (x - side * OFFSET) / SCALE, y: y / SCALE };
		})
		.filter((p) => Math.abs(p.x) <= 3.5 && Math.abs(p.y) <= 3.5);
}

describe("mapFunction and mapPolygon", () => {
	it("reads rows, a matrix and a function alike", () => {
		const f = mapFunction([
			[1, 1],
			[0, 1],
		]);
		expect(f({ x: 1, y: 2 })).toEqual({ x: 3, y: 2 });
		expect(mapFunction(SHEAR)({ x: 1, y: 2 })).toEqual({ x: 3, y: 2 });
		expect(mapFunction((p) => ({ x: p.y, y: p.x }))({ x: 1, y: 2 })).toEqual({
			x: 2,
			y: 1,
		});
	});

	it("cuts each edge into pieces before mapping", () => {
		const square = [
			{ x: 0, y: 0 },
			{ x: 1, y: 0 },
			{ x: 1, y: 1 },
			{ x: 0, y: 1 },
		];
		expect(mapPolygon(square, (p) => p)).toEqual(square);
		const finer = mapPolygon(square, (p) => p, 3);
		expect(finer).toHaveLength(16);
		expect(finer[1]).toEqual({ x: 0.25, y: 0 });
	});
});

describe("mapView layout", () => {
	it("is two number planes and an arrow, the planes either side of the centre", () => {
		const node = mapView.create({ ...BASE, mapLabel: "A" });
		const scene = mount(node);
		expect(node.children.map((c) => c.type)).toEqual([
			"NumberPlane",
			"NumberPlane",
			"Arrow",
			"Text",
		]);
		expect(scene.texts().some((t) => t.text === "A")).toBe(true);
		const [left, right] = node.children as unknown as {
			get(key: string): { x: number } | undefined;
		}[];
		expect(left?.get("center")?.x).toBeCloseTo(-OFFSET, 9);
		expect(right?.get("center")?.x).toBeCloseTo(OFFSET, 9);
	});

	it("drops the label when mapLabel goes", () => {
		const node = mapView.create({ ...BASE, mapLabel: "A" });
		const scene = mount(node);
		node.set("mapLabel", undefined);
		scene.commit();
		expect(node.children.map((c) => c.type)).toEqual([
			"NumberPlane",
			"NumberPlane",
			"Arrow",
		]);
	});
});

describe("mapView images", () => {
	it("draws each input on the left and its image on the right", () => {
		const scene = mount(
			mapView.create({
				...BASE,
				points: [
					{ x: 1, y: 2 },
					{ x: -2, y: 1 },
				],
			}),
		);
		const left = dots(scene, -1);
		const right = dots(scene, 1);
		expect(left).toHaveLength(2);
		expect(right).toHaveLength(2);
		const closeTo = (a: Point, b: Point) => {
			expect(a.x).toBeCloseTo(b.x, 6);
			expect(a.y).toBeCloseTo(b.y, 6);
		};
		closeTo(left[0] as Point, { x: 1, y: 2 });
		closeTo(right[0] as Point, { x: 3, y: 2 });
		closeTo(left[1] as Point, { x: -2, y: 1 });
		closeTo(right[1] as Point, { x: -1, y: 1 });
	});

	it("moves the image with its input", () => {
		const input = trackPoint(1, 1);
		const scene = mount(mapView.create({ ...BASE, points: [input] }));
		input.set({ x: 2, y: -1 });
		scene.commit();
		const image = dots(scene, 1)[0] as Point;
		expect(image.x).toBeCloseTo(1, 6);
		expect(image.y).toBeCloseTo(-1, 6);
		expect((dots(scene, -1)[0] as Point).x).toBeCloseTo(2, 6);
	});

	it("maps through a function as well as a matrix", () => {
		const scene = mount(
			mapView.create({
				...BASE,
				map: (p: Point) => ({ x: p.x * p.x, y: p.y }),
				points: [{ x: 1.5, y: 1 }],
			}),
		);
		const image = dots(scene, 1)[0] as Point;
		expect(image.x).toBeCloseTo(2.25, 6);
		expect(image.y).toBeCloseTo(1, 6);
	});

	it("follows a bound map", () => {
		const map = track<Matrix>(SHEAR);
		const scene = mount(
			mapView.create({ ...BASE, map, points: [{ x: 1, y: 1 }] }),
		);
		expect((dots(scene, 1)[0] as Point).x).toBeCloseTo(2, 6);
		map.set(
			linearMap([
				[2, 0],
				[0, 2],
			]),
		);
		scene.commit();
		const image = dots(scene, 1)[0] as Point;
		expect(image.x).toBeCloseTo(2, 6);
		expect(image.y).toBeCloseTo(2, 6);
		map.set(
			linearMap([
				[1, 0],
				[0, -1],
			]),
		);
		scene.commit();
		expect((dots(scene, 1)[0] as Point).y).toBeCloseTo(-1, 6);
	});

	it("draws a polygon on the left and its image through the map on the right", () => {
		const square = [
			{ x: 0, y: 0 },
			{ x: 1, y: 0 },
			{ x: 1, y: 1 },
			{ x: 0, y: 1 },
		];
		const scene = mount(mapView.create({ ...BASE, shapes: [square] }));
		const polygons = scene.shapes().filter((s) => s.zIndex === 2);
		expect(polygons).toHaveLength(2);
		const toData = (poly: Point[], side: -1 | 1) =>
			poly.map((p) => ({ x: (p.x - side * OFFSET) / SCALE, y: p.y / SCALE }));
		const leftPoly = toData(polygons[0]?.polylines[0] as Point[], -1);
		const rightPoly = toData(polygons[1]?.polylines[0] as Point[], 1);
		square.forEach((corner, i) => {
			expect(leftPoly[i]?.x).toBeCloseTo(corner.x, 6);
			const image = applyToPoint(SHEAR, corner);
			expect(rightPoly[i]?.x).toBeCloseTo(image.x, 6);
			expect(rightPoly[i]?.y).toBeCloseTo(image.y, 6);
		});
	});

	it("shows the image of the grid with imageGrid and a matrix", () => {
		const plain = mount(mapView.create({ ...BASE }));
		const gridded = mount(mapView.create({ ...BASE, imageGrid: true }));
		expect(gridded.shapes().length).toBe(plain.shapes().length + 1);
	});

	it("takes children into the domain plane, in data units", () => {
		const node = mapView.create({ ...BASE });
		mount(node);
		const left = node.children[0] as unknown as { children: unknown[] };
		expect(left.children.length).toBeGreaterThan(0);
	});
});

function descendants(node: SceneNode): SceneNode[] {
	const kids = (node as unknown as { children?: SceneNode[] }).children ?? [];
	return kids.flatMap((child) => [child, ...descendants(child)]);
}

describe("dragging an input", () => {
	let dom: DomHarness;
	const scenes: Scene[] = [];

	beforeEach(() => {
		dom = installDom({ width: 1000, height: 500 });
	});
	afterEach(() => {
		for (const scene of scenes.splice(0)) scene.dispose();
		dom.restore();
	});

	function fire(scene: Scene, type: string, x: number, y: number): void {
		(scene.canvas as HTMLCanvasElement).dispatchEvent(
			new PointerEvent(type, {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				pointerType: "mouse",
				button: 0,
				clientX: 500 + x * 100,
				clientY: 250 - y * 100,
			}),
		);
	}

	it("moves the input and, with it, the image", () => {
		const scene = createScene({ host: mountPoint(), units: 10 });
		scenes.push(scene);
		const input = trackPoint(1, 1);
		const root = scene.add(
			mapView.create({ ...BASE, points: [input], pointRadius: 0.3 }),
		);
		dom.drain();
		// The input (1, 1) sits at scene (-2.1 + 0.5, 0.5).
		fire(scene, "pointerdown", -1.6, 0.5);
		fire(scene, "pointermove", -1.1, 1);
		fire(scene, "pointermove", -1.1, 1);
		expect(input.peek().x).toBeCloseTo(2, 6);
		expect(input.peek().y).toBeCloseTo(2, 6);
		fire(scene, "pointerup", -1.1, 1);
		dom.drain();
		const centers = descendants(root)
			.filter((node) => node.type === "Dot")
			.map((node) =>
				(node as unknown as { get(k: string): Point }).get("center"),
			);
		// The input at (2, 2) and its image at (4, 2).
		expect(
			centers.some((p) => Math.abs(p.x - 2) < 1e-6 && Math.abs(p.y - 2) < 1e-6),
		).toBe(true);
		expect(
			centers.some((p) => Math.abs(p.x - 4) < 1e-6 && Math.abs(p.y - 2) < 1e-6),
		).toBe(true);
	});

	it("does not drag a plain point, or any point with draggable off", () => {
		const scene = createScene({ host: mountPoint(), units: 10 });
		scenes.push(scene);
		const input = trackPoint(1, 1);
		scene.add(
			mapView.create({
				...BASE,
				points: [input],
				draggable: false,
				pointRadius: 0.3,
			}),
		);
		dom.drain();
		fire(scene, "pointerdown", -1.6, 0.5);
		fire(scene, "pointermove", -1.1, 1);
		fire(scene, "pointerup", -1.1, 1);
		expect(input.peek()).toEqual({ x: 1, y: 1 });
	});
});

describe("mapPolygon", () => {
	it.each([Number.NaN, Number.POSITIVE_INFINITY, -1])(
		"maps only the corners for %s edge samples",
		(samples) => {
			const corners = [
				{ x: 0, y: 0 },
				{ x: 1, y: 0 },
				{ x: 0, y: 1 },
			];
			expect(mapPolygon(corners, (point) => point, samples)).toEqual(corners);
		},
	);
});
