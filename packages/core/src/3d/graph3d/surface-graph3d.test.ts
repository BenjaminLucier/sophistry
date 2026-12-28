import { describe, expect, it } from "vitest";
import { createProjected, Projection } from "../../geometry3d/camera.js";
import type { Point3 } from "../../geometry3d/mat.js";
import { track } from "../../reactive/track.js";
import { themeContext } from "../../scene/context.js";
import type { SceneNode } from "../../scene/types.js";
import { resolveTheme } from "../../themes/theme.js";
import { camera3D } from "../camera3d.js";
import { dot3D } from "../primitives/sphere3d.js";
import { FRAME, mount, theme } from "../test/scene.js";
import type { PlanePoint } from "./function-graph3d.js";
import { unprojectOntoSurface } from "./surface-drag.js";
import { surfaceGraph3D } from "./surface-graph3d.js";
import { surfacePoint3D } from "./surface-point3d.js";
import { tangentPlane3D } from "./tangent-plane3d.js";

/** A node as the tests read it: its children and its props. */
interface Loose {
	type: string;
	// biome-ignore lint/suspicious/noExplicitAny: tests read props of every kind.
	props: Record<string, any>;
	children: Loose[];
}
const loose = (node: unknown) => node as Loose;
const kids = (node: unknown) => loose(node).children;

const saddle = (x: number, y: number) => x * x - y * y;
const FOV = (50 * Math.PI) / 180;

/** Where a world point lands on the stage for a camera of this view. */
function screenOf(
	view: {
		eye: { x: number; y: number; z: number };
		target: { x: number; y: number; z: number };
		stretch?: { x: number; y: number; z: number };
	},
	point: { x: number; y: number; z: number },
) {
	const projection = new Projection();
	projection.update(
		{ ...view, up: { x: 0, y: 0, z: 1 }, fovY: FOV },
		FRAME.maxY - FRAME.minY,
	);
	const out = projection.project(point, createProjected());
	if (!out) throw new Error("behind the eye");
	return { x: out.x, y: out.y };
}

/** A dot's centre on the stage: the middle of its disc. */
function centreOf(spec: { polylines: { x: number; y: number }[][] }) {
	const ring = spec.polylines[0];
	const x = ring.reduce((sum, p) => sum + p.x, 0) / ring.length;
	const y = ring.reduce((sum, p) => sum + p.y, 0) / ring.length;
	return { x, y };
}

const eye = { x: 6, y: -7, z: 5 };
const target = { x: 0, y: 0, z: 0 };

function graphWith(children: SceneNode[], extra: object = {}) {
	return surfaceGraph3D.create({
		function: saddle,
		xRange: [-2, 2],
		yRange: [-2, 2],
		zRange: [-4, 4],
		resolution: 8,
		eye,
		target,
		children,
		...extra,
	});
}

/** The `dot3D` shapes under a graph. */
function dotsOf(node: SceneNode) {
	return mount(node)
		.shapes()
		.filter((s) => s.polylines.length === 1 && s.polylines[0].length === 49);
}

describe("surfaceGraph3D", () => {
	it("puts z up: a higher point lands higher on the screen", () => {
		const low = dot3D.create({ center: { x: 0, y: 0, z: 0 }, radius: 0.05 });
		const high = dot3D.create({ center: { x: 0, y: 0, z: 2 }, radius: 0.05 });
		const specs = dotsOf(graphWith([low, high]));
		expect(specs).toHaveLength(2);
		const [a, b] = specs.map(centreOf).sort((p, q) => q.y - p.y);
		expect(a.y).toBeGreaterThan(b.y);
		// The stage's y points up, so the screen position agrees with the maths.
		const expected = screenOf({ eye, target }, { x: 0, y: 0, z: 2 });
		expect(a.x).toBeCloseTo(expected.x, 2);
		expect(a.y).toBeCloseTo(expected.y, 2);
	});

	it("places children at their maths coordinates", () => {
		for (const point of [
			{ x: 1, y: 0, z: 0 },
			{ x: 0, y: 1, z: 0 },
			{ x: -1.5, y: 0.5, z: 3 },
		]) {
			const [spec] = dotsOf(
				graphWith([dot3D.create({ center: point, radius: 0.05 })]),
			);
			const expected = screenOf({ eye, target }, point);
			const got = centreOf(spec);
			expect(got.x).toBeCloseTo(expected.x, 2);
			expect(got.y).toBeCloseTo(expected.y, 2);
		}
	});

	it("is right handed: x to the right, y away", () => {
		const origin = screenOf(
			{ eye: { x: 0, y: -8, z: 0 }, target },
			{ x: 0, y: 0, z: 0 },
		);
		const east = screenOf(
			{ eye: { x: 0, y: -8, z: 0 }, target },
			{ x: 1, y: 0, z: 0 },
		);
		expect(east.x).toBeGreaterThan(origin.x);
		const projection = new Projection();
		projection.update(
			{
				eye: { x: 0, y: -8, z: 0 },
				target,
				up: { x: 0, y: 0, z: 1 },
				fovY: FOV,
			},
			9,
		);
		const near = projection.project({ x: 0, y: 0, z: 0 }, createProjected());
		const far = projection.project({ x: 0, y: 1, z: 0 }, createProjected());
		expect(far?.depth).toBeGreaterThan(near?.depth ?? 0);
	});

	it("zScale stretches heights on screen without moving coordinates", () => {
		const point = { x: 1, y: 1, z: 1 };
		const stretched = dotsOf(
			graphWith([dot3D.create({ center: point, radius: 0.05 })], {
				zScale: 2,
			}),
		)[0];
		const stretchedExpected = screenOf(
			{ eye, target, stretch: { x: 1, y: 1, z: 2 } },
			point,
		);
		expect(centreOf(stretched).x).toBeCloseTo(stretchedExpected.x, 2);
		expect(centreOf(stretched).y).toBeCloseTo(stretchedExpected.y, 2);

		// A point at z = 1 under zScale 2 is where z = 2 would be unstretched.
		const tall = screenOf({ eye, target }, { x: 1, y: 1, z: 2 });
		expect(centreOf(stretched).y).toBeCloseTo(tall.y, 2);
		expect(centreOf(stretched).x).toBeCloseTo(tall.x, 2);
	});

	it("keeps a surface point on the surface when stretched", () => {
		const [point] = dotsOf(
			graphWith([surfacePoint3D.create({ at: [1, 0.5] })], { zScale: 3 }),
		);
		const expected = screenOf(
			{ eye, target, stretch: { x: 1, y: 1, z: 3 } },
			{ x: 1, y: 0.5, z: saddle(1, 0.5) },
		);
		expect(centreOf(point).x).toBeCloseTo(expected.x, 2);
		expect(centreOf(point).y).toBeCloseTo(expected.y, 2);
	});

	it("frames the graph by default: every corner of its box is in view", () => {
		const graph = surfaceGraph3D.create({
			function: saddle,
			xRange: [-2, 2],
			yRange: [-2, 2],
			resolution: 6,
		});
		const scene = mount(graph);
		const camera = kids(graph)[0];
		const projection = (
			camera as unknown as { value: { ensure(): Projection } }
		).value.ensure();
		expect(scene.shapes().length).toBeGreaterThan(0);
		const bounds = { z: [-4, 4] as const };
		for (const x of [-2, 2])
			for (const y of [-2, 2])
				for (const z of bounds.z) {
					const p = projection.project({ x, y, z }, createProjected());
					expect(p).not.toBeNull();
					expect(p?.x).toBeGreaterThan(FRAME.minX);
					expect(p?.x).toBeLessThan(FRAME.maxX);
					expect(p?.y).toBeGreaterThan(FRAME.minY);
					expect(p?.y).toBeLessThan(FRAME.maxY);
				}
	});

	it("looks at the centre of the graph, with z up on screen", () => {
		const graph = surfaceGraph3D.create({
			function: saddle,
			xRange: [-2, 2],
			yRange: [-2, 2],
			zRange: [0, 4],
			resolution: 6,
		});
		mount(graph);
		const camera = kids(graph)[0];
		expect(loose(camera).props.up).toEqual({ x: 0, y: 0, z: 1 });
		expect(loose(camera).props.target).toEqual({ x: 0, y: 0, z: 2 });
	});

	it("takes the camera from eye and target when given", () => {
		const graph = graphWith([]);
		mount(graph);
		const camera = kids(graph)[0];
		expect(loose(camera).props.eye).toEqual(eye);
		expect(loose(camera).props.target).toEqual(target);
	});

	it("draws the surface, grid, axes and their labels", () => {
		const scene = mount(graphWith([]));
		const shapes = scene.shapes();
		// 64 quads, plus lines and text.
		expect(shapes.length).toBeGreaterThan(64);
	});

	it("keeps each axis name past its tick numbers", () => {
		const graph = graphWith([], { xRange: [-1.5, 1.5], yRange: [-1.5, 1.5] });
		mount(graph);
		const labels: Loose[] = [];
		const walk = (node: Loose) => {
			if (node.type === "Label3D") labels.push(node);
			for (const child of node.children ?? []) walk(child);
		};
		walk(loose(graph));
		const named = (text: string) => labels.filter((l) => l.props.text === text);
		const numbers = labels.filter((l) => /^-?[\d.]+$/.test(l.props.text));
		const farthest = (axis: "x" | "y" | "z") =>
			Math.max(...numbers.map((l) => l.props.at[axis]));
		const [xName] = named("x");
		const [yName] = named("y");
		const [zName] = named("z");
		expect(xName?.props.at.x).toBeGreaterThan(1.5);
		expect(yName?.props.at.y).toBeGreaterThan(1.5);
		expect(zName?.props.at.z).toBeGreaterThan(farthest("z"));
		// The y name is in the column of the y numbers and past their last.
		const yNumbers = numbers.filter((l) => l.props.at.x > 1.5);
		expect(yName?.props.at.x).toBeCloseTo(yNumbers[0]?.props.at.x, 9);
		expect(yName?.props.at.y).toBeGreaterThan(
			Math.max(...yNumbers.map((l) => l.props.at.y)) + 0.1,
		);
	});

	it("samples a disc when asked, with nothing outside it", () => {
		const graph = surfaceGraph3D.create({
			function: saddle,
			xRange: [-3, 3],
			yRange: [-2, 2],
			domain: { kind: "disc", center: [0.5, 0], radius: 1.5 },
			resolution: 12,
		});
		mount(graph);
		const camera = kids(graph)[0];
		const surface = kids(kids(camera)[0]).find((n) => n.type === "MeshFaces");
		const faces = surface?.props.faces as { points: Point3[] }[];
		expect(faces.length).toBeGreaterThan(0);
		for (const { points } of faces)
			for (const p of points)
				expect(Math.hypot(p.x - 0.5, p.y)).toBeLessThanOrEqual(1.5 + 1e-9);
	});
});

describe("surfacePoint3D", () => {
	const at: PlanePoint = [1, 0.5];
	const z = saddle(1, 0.5);

	function build(extra: object = {}) {
		const point = surfacePoint3D.create({ at, ...extra });
		const graph = graphWith([point]);
		mount(graph);
		return point;
	}

	it("sits on the surface at (x, y, f(x, y))", () => {
		const point = build();
		const dot = kids(point).find((n) => n.type === "Dot3D");
		expect(dot?.props).toMatchObject({ center: { x: 1, y: 0.5, z } });
	});

	it("drops a vertical stem to the floor", () => {
		const point = build();
		const stem = kids(point).find((n) => n.type === "Line3D");
		expect(stem?.props).toMatchObject({
			from: { x: 1, y: 0.5, z: -4 },
			to: { x: 1, y: 0.5, z },
		});
	});

	it("casts a shadow on the floor under the point", () => {
		const point = build();
		const shadow = kids(point).find((n) => n.type === "Polygon3D");
		const corners = shadow?.props.points as {
			x: number;
			y: number;
			z: number;
		}[];
		expect(corners.length).toBeGreaterThan(8);
		for (const c of corners) expect(c.z).toBe(-4);
		const cx = corners.reduce((s, c) => s + c.x, 0) / corners.length;
		const cy = corners.reduce((s, c) => s + c.y, 0) / corners.length;
		expect(cx).toBeCloseTo(1, 9);
		expect(cy).toBeCloseTo(0.5, 9);
		expect(shadow?.props.depthBias).toBeGreaterThan(0);
	});

	it("can leave out the stem and the shadow", () => {
		const point = build({ stem: false, shadow: false });
		expect(kids(point).map((n) => n.type)).toEqual(["Dot3D"]);
	});

	it("draws the level curve on the floor, through the point's level", () => {
		const point = build({ levelCurve: true });
		const curves = kids(point).filter((n) => n.type === "Polyline3D");
		expect(curves.length).toBeGreaterThan(0);
		for (const curve of curves) {
			for (const p of (
				curve.props as { points: { x: number; y: number; z: number }[] }
			).points) {
				expect(p.z).toBe(-4);
				expect(saddle(p.x, p.y)).toBeCloseTo(z, 0);
			}
		}
	});

	it("follows a track", () => {
		const where = track<PlanePoint>([1, 0.5]);
		const point = surfacePoint3D.create({ at: where });
		const scene = mount(graphWith([point]));
		where.set([-1, 1.5]);
		scene.commit();
		const dot = kids(point).find((n) => n.type === "Dot3D");
		expect(dot?.props).toMatchObject({
			center: { x: -1, y: 1.5, z: saddle(-1, 1.5) },
		});
		const stem = kids(point).find((n) => n.type === "Line3D");
		expect(stem?.props).toMatchObject({
			from: { x: -1, y: 1.5, z: -4 },
			to: { x: -1, y: 1.5, z: saddle(-1, 1.5) },
		});
	});

	it("hides where the function is not defined", () => {
		const point = surfacePoint3D.create({
			at: [0, 0],
			function: () => Number.NaN,
		});
		mount(point.type ? camera3D.create({ children: [point] }) : point);
		expect(kids(point).find((n) => n.type === "Dot3D")?.props).toMatchObject({
			visible: false,
		});
	});
});

describe("restyling a mounted graph", () => {
	const light = resolveTheme({ mode: "light" });

	function build(extra: object = {}) {
		const point = surfacePoint3D.create({ at: [1, 0.5], levelCurve: true });
		const plane = tangentPlane3D.create({ at: [1, 0.5] });
		const graph = graphWith([point, plane], extra);
		return { point, graph, scene: mount(graph) };
	}
	type Mounted = ReturnType<typeof mount>;
	const paint = (scene: Mounted) =>
		scene.shapes().map(({ polylines, style }) => ({ polylines, style }));
	const toLight = (scene: Mounted) => {
		scene.graph.root.provide(themeContext, light);
		scene.commit();
	};

	it("repaints every part on a theme switch", () => {
		const { scene } = build();
		toLight(scene);
		const lit = scene.shapes().map((s) => s.style.stroke);
		expect(lit).toContain(light.palette.muted);
		expect(lit).toContain(light.palette.warning);
		expect(lit).not.toContain(theme.palette.muted);
		expect(lit).not.toContain(theme.palette.warning);
	});

	it("recolours the stem, shadow and level curve with the point", () => {
		const { scene, point } = build();
		point.set("color", "#00ff00");
		scene.commit();
		const paints = kids(point).map(
			(n) => n.props.color ?? n.props.stroke ?? n.props.fill,
		);
		expect(paints.length).toBeGreaterThan(3);
		expect(new Set(paints)).toEqual(new Set(["#00ff00"]));
	});

	it("resizes line widths and biases with the range", () => {
		const wide = { xRange: [-8, 8], yRange: [-8, 8] } as const;
		const { scene, graph } = build();
		graph.update({ xRange: [-8, 8], yRange: [-8, 8] });
		scene.commit();
		expect(paint(scene)).toEqual(paint(build(wide).scene));
	});
});

describe("tangentPlane3D", () => {
	it("is a patch through the point with the gradient's slope, drawn ahead of the surface", () => {
		const plane = tangentPlane3D.create({ at: [1, 0.5], size: 0.5 });
		mount(graphWith([plane]));
		const patch = kids(plane)[0];
		const { points, depthBias } = patch.props as {
			points: { x: number; y: number; z: number }[];
			depthBias: number;
		};
		expect(depthBias).toBeGreaterThan(0);
		expect(points).toHaveLength(4);
		// f_x = 2x = 2, f_y = -2y = -1.
		for (const p of points) {
			expect(p.z).toBeCloseTo(
				saddle(1, 0.5) + 2 * (p.x - 1) - 1 * (p.y - 0.5),
				5,
			);
		}
		const mid = {
			x: points.reduce((s, p) => s + p.x, 0) / 4,
			y: points.reduce((s, p) => s + p.y, 0) / 4,
			z: points.reduce((s, p) => s + p.z, 0) / 4,
		};
		expect(mid.x).toBeCloseTo(1, 9);
		expect(mid.y).toBeCloseTo(0.5, 9);
		expect(mid.z).toBeCloseTo(saddle(1, 0.5), 5);
	});

	it("moves with a track", () => {
		const where = track<PlanePoint>([1, 0.5]);
		const plane = tangentPlane3D.create({ at: where, size: 0.25 });
		const scene = mount(graphWith([plane]));
		where.set([0, 0]);
		scene.commit();
		const { points } = kids(plane)[0].props as {
			points: { x: number; y: number; z: number }[];
		};
		// The tangent plane of a saddle at its centre is flat.
		for (const p of points) expect(p.z).toBeCloseTo(0, 5);
	});
});

describe("dragging along the surface", () => {
	function cameraOf() {
		const graph = graphWith([]);
		mount(graph);
		const node = kids(graph)[0] as unknown as {
			value: Parameters<typeof unprojectOntoSurface>[0];
		};
		return node.value;
	}

	const surface = {
		height: saddle,
		contains: (x: number, y: number) => Math.abs(x) <= 2 && Math.abs(y) <= 2,
		clamp: (x: number, y: number): PlanePoint => [
			Math.min(2, Math.max(-2, x)),
			Math.min(2, Math.max(-2, y)),
		],
	};

	it("finds the surface point under the pointer", () => {
		const camera = cameraOf();
		const projection = camera.ensure();
		for (const [x, y] of [
			[1, 0.5],
			[-1.2, 1.7],
			[0.3, -1.9],
		] as const) {
			const p = projection.project(
				{ x, y, z: saddle(x, y) },
				createProjected(),
			);
			if (!p) throw new Error("behind the eye");
			const origin = camera.origin();
			const found = unprojectOntoSurface(
				camera,
				surface,
				{ x: origin.x + p.x, y: origin.y + p.y },
				// A drag starts near where it is going: the surface can fold over
				// itself on screen, and the nearest answer is the one wanted.
				[x + 0.3, y - 0.2],
			);
			expect(found[0]).toBeCloseTo(x, 4);
			expect(found[1]).toBeCloseTo(y, 4);
		}
	});

	it("stays on the graph when the pointer is off it", () => {
		const camera = cameraOf();
		const found = unprojectOntoSurface(
			camera,
			surface,
			{ x: 40, y: 0 },
			[0, 0],
		);
		expect(surface.contains(found[0], found[1])).toBe(true);
	});
});
