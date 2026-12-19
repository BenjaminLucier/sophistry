/**
 * `surfaceGraph3D`: a whole graph of `z = f(x, y)` in one component: the
 * surface, labelled axes, a floor grid and a camera that frames it, with
 * marks placed inside it in the graph's own `(x, y, z)` units.
 *
 * The scene is z-up: the graph owns a `camera3D` whose `up` is `+z`, so a
 * child at `{ x, y, z }` lands at exactly that point. `zScale` is the
 * camera's `stretch`, so heights are stretched on screen while every
 * coordinate stays in data units.
 */

import type { ColorInput } from "../../color/types.js";
import type { Point } from "../../geometry/path/types.js";
import { formatTick } from "../../geometry/scale/tick-format.js";
import { tickValues } from "../../geometry/scale/ticks.js";
import type { Point3 } from "../../geometry3d/mat.js";
import {
	type CompositeContext,
	defineComposite,
} from "../../scene/composite.js";
import { frameContext, Invalidate } from "../../scene/context.js";
import type { SceneNode } from "../../scene/types.js";
import { fitCamera } from "../camera-fit.js";
import { type Camera3DProps, camera3D } from "../camera3d.js";
import { meshFaces } from "../mesh.js";
import type { MeshLight } from "../mesh-math.js";
import { label3D } from "../primitives/label3d.js";
import { line3D } from "../primitives/line3d.js";
import { polyline3D } from "../primitives/polyline3d.js";
import { type SurfaceGraph3DScope, surfaceGraph3DContext } from "./context.js";
import {
	type FunctionGraph3D,
	functionGraph3D,
	type GraphDomain,
	type GraphRange,
} from "./function-graph3d.js";

/**
 * Axis names for {@link SurfaceGraph3DProps.labels}.
 *
 * @category Plots
 */
export interface GraphAxisLabels {
	/** @default "x" */
	x?: string;
	/** @default "y" */
	y?: string;
	/** @default "z" */
	z?: string;
}

/** @category Plots */
export interface SurfaceGraph3DProps {
	/** The height of the surface at `(x, y)`. */
	f: (x: number, y: number) => number;
	/** The `x` interval, `[min, max]`. */
	xRange: GraphRange;
	/** The `y` interval, `[min, max]`. */
	yRange: GraphRange;
	/**
	 * The `z` interval shown; heights outside it are clamped to it. Defaults
	 * to the sampled minimum and maximum.
	 */
	zRange?: GraphRange;
	/**
	 * How much taller `z` is drawn than `x` and `y`: for shallow functions.
	 * Positions stay in data units, so a child at `z = f(x, y)` still sits on
	 * the surface.
	 * @default 1
	 */
	zScale?: number;
	/**
	 * Where to sample: the rectangle `xRange x yRange` (`"rect"`), or a disc
	 * (`"disc"`, or `{ kind: "disc", center, radius }`), sampled in polar
	 * coordinates.
	 * @default "rect"
	 */
	domain?: GraphDomain;
	/**
	 * Quads across the rectangle on each axis, or across a disc's diameter.
	 * @default 40
	 */
	resolution?: number;
	/** Surface colour. Defaults to the theme accent. */
	fill?: ColorInput;
	/** Surface opacity, 0..1. */
	fillOpacity?: number;
	/** Colour of the quads' edges; none by default. */
	stroke?: ColorInput;
	/**
	 * Lighting of the surface. The default light is above and in front, for
	 * `z` up.
	 */
	light?: MeshLight;
	/**
	 * The three axes along the floor's near edges (`x` along the front, `y` along the right, `z` up the front-left corner), with their names.
	 * @default true
	 */
	axes?: boolean;
	/**
	 * Tick marks and numbers on the axes: `true` picks a step per axis, or
	 * give one `step` for all three.
	 * @default true
	 */
	ticks?: boolean | { step?: number };
	/**
	 * The axis names, as text (`false` for none).
	 * @default `{ x: "x", y: "y", z: "z" }`
	 */
	labels?: GraphAxisLabels | false;
	/**
	 * Grid lines on the floor, at the ticks.
	 * @default true
	 */
	grid?: boolean;
	/**
	 * Camera position, in the stretched space (`z` times `zScale`). Defaults
	 * to the view that frames the graph (see `direction`).
	 */
	eye?: Point3;
	/** What the camera looks at, in the stretched space. Defaults to the graph's centre. */
	target?: Point3;
	/**
	 * The direction, from the graph's centre toward the camera, the default
	 * `eye` sits in. Must not be zero.
	 * @default `{ x: 1, y: -1.4, z: 1 }`
	 */
	direction?: Point3;
	/**
	 * Vertical field of view, in degrees.
	 * @default 50
	 */
	fov?: number;
	/**
	 * The camera's zoom: magnifies the framed view.
	 * @default 1
	 */
	zoom?: number;
	/** Where the camera's target lands on the stage. */
	origin?: Point;
	/**
	 * Free space around the framed graph, as a fraction of its bounding
	 * sphere's radius.
	 * @default 0.1
	 */
	padding?: number;
	/**
	 * Marks to draw in the graph, placed in `(x, y, z)` data units:
	 * `surfacePoint3D`, `tangentPlane3D`, `dot3D`, `curve3D`, `polyline3D`...
	 */
	children?: readonly SceneNode[];
}

const DEFAULT_DIRECTION: Point3 = Object.freeze({ x: 1, y: -1.4, z: 1 });
const UP: Point3 = Object.freeze({ x: 0, y: 0, z: 1 });
const DEFAULT_LIGHT: MeshLight = Object.freeze({
	direction: { x: -0.4, y: -0.5, z: 0.8 },
});
const TICK_FONT_SIZE = 0.2;

/** What the graph's own parts (everything but the marks) are drawn from. */
interface FrameProps {
	graph: FunctionGraph3D;
	span: number;
	fill: ColorInput | undefined;
	fillOpacity: number | undefined;
	stroke: ColorInput | undefined;
	light: MeshLight;
	axes: boolean;
	ticks: boolean | { step?: number };
	labels: GraphAxisLabels | false;
	grid: boolean;
}

type Axis = "x" | "y" | "z";
const AXES: readonly Axis[] = ["x", "y", "z"];

function axisTicks(
	graph: FunctionGraph3D,
	axis: Axis,
	ticks: boolean | { step?: number },
): number[] {
	if (!ticks) return [];
	const range =
		axis === "x" ? graph.xRange : axis === "y" ? graph.yRange : graph.zRange;
	const step = typeof ticks === "object" ? ticks.step : undefined;
	return tickValues(range, step === undefined ? {} : { step });
}

/** The floor's lines: one per `x` tick along `y`, one per `y` tick along `x`. */
function gridSegments(
	graph: FunctionGraph3D,
	ticks: boolean | { step?: number },
): [Point3, Point3][] {
	const floor = graph.zRange[0];
	const [x0, x1] = graph.xRange;
	const [y0, y1] = graph.yRange;
	const out: [Point3, Point3][] = [];
	for (const x of axisTicks(graph, "x", ticks || true)) {
		out.push([
			{ x, y: y0, z: floor },
			{ x, y: y1, z: floor },
		]);
	}
	for (const y of axisTicks(graph, "y", ticks || true)) {
		out.push([
			{ x: x0, y, z: floor },
			{ x: x1, y, z: floor },
		]);
	}
	return out;
}

/** The floor's outline: the rectangle, and the disc's edge. */
function floorOutlines(graph: FunctionGraph3D): Point3[][] {
	const floor = graph.zRange[0];
	const [x0, x1] = graph.xRange;
	const [y0, y1] = graph.yRange;
	const outlines: Point3[][] = [
		[
			{ x: x0, y: y0, z: floor },
			{ x: x1, y: y0, z: floor },
			{ x: x1, y: y1, z: floor },
			{ x: x0, y: y1, z: floor },
			{ x: x0, y: y0, z: floor },
		],
	];
	if (graph.domain.kind === "disc") {
		const { center, radius } = graph.domain;
		const ring: Point3[] = [];
		for (let i = 0; i <= 96; i++) {
			const angle = (2 * Math.PI * i) / 96;
			ring.push({
				x: center[0] + radius * Math.cos(angle),
				y: center[1] + radius * Math.sin(angle),
				z: floor,
			});
		}
		outlines.push(ring);
	}
	return outlines;
}

interface FrameState {
	surface: ReturnType<typeof meshFaces.create>;
}

const frames = new WeakMap<object, FrameState>();

/**
 * How far past the end of an axis its name sits, in units of the offset the
 * tick numbers keep from the axis: the name stands in the column of the
 * numbers and past the last one.
 */
const NAME_REACH = 3;

/** The graph's own parts: surface, floor, axes. */
function frameChildren(
	ctx: CompositeContext<FrameProps>,
	state: FrameState,
): SceneNode[] {
	const { graph, span, axes, ticks, labels, grid } = ctx.props;
	const palette = ctx.theme.palette;
	const floor = graph.zRange[0];
	const [x0, x1] = graph.xRange;
	const [y0, y1] = graph.yRange;
	const [, z1] = graph.zRange;
	const width = span * 0.004;
	const out: SceneNode[] = [];

	state.surface.update({
		faces: graph.faces,
		fill: ctx.props.fill,
		fillOpacity: ctx.props.fillOpacity,
		stroke: ctx.props.stroke,
		light: ctx.props.light,
	});
	out.push(state.surface);

	const lines = ctx.list("grid", grid ? gridSegments(graph, ticks) : [], {
		key: (_segment, index) => index,
		create: ([from, to]) =>
			line3D.create({
				from,
				to,
				stroke: palette.muted,
				opacity: 0.35,
				worldWidth: width * 0.5,
			}),
		update: (node, [from, to]) => node.update({ from, to }),
	});
	const outlines = ctx.list("outline", grid ? floorOutlines(graph) : [], {
		key: (_outline, index) => index,
		create: (points) =>
			polyline3D.create({
				points,
				stroke: palette.muted,
				opacity: 0.6,
				worldWidth: width,
			}),
		update: (node, points) => node.update({ points }),
	});
	out.push(...lines, ...outlines);

	if (!axes) return out;
	const ends: Record<Axis, [Point3, Point3]> = {
		x: [
			{ x: x0, y: y0, z: floor },
			{ x: x1, y: y0, z: floor },
		],
		y: [
			{ x: x1, y: y0, z: floor },
			{ x: x1, y: y1, z: floor },
		],
		z: [
			{ x: x0, y: y0, z: floor },
			{ x: x0, y: y0, z: z1 },
		],
	};
	const off = span * 0.05;
	for (const axis of AXES) {
		const color = palette.axes[axis];
		const [from, to] = ends[axis];
		out.push(
			...ctx.list(`axis-${axis}`, [axis], {
				create: () =>
					line3D.create({ from, to, stroke: color, worldWidth: width * 1.5 }),
				update: (node) => node.update({ from, to, stroke: color }),
			}),
		);

		const values = axisTicks(graph, axis, ticks);
		const at = (value: number): Point3 =>
			axis === "x"
				? { x: value, y: y0 - off, z: floor }
				: axis === "y"
					? { x: x1 + off, y: value, z: floor }
					: { x: x0 - off, y: y0 - off, z: value };
		out.push(
			...ctx.list(`numbers-${axis}`, values, {
				key: (_value, index) => index,
				create: (value) =>
					label3D.create({
						text: formatTick(value),
						at: at(value),
						color,
						fontSize: TICK_FONT_SIZE,
					}),
				update: (node, value) =>
					node.update({ text: formatTick(value), at: at(value), color }),
			}),
		);

		const name = labels === false ? undefined : (labels[axis] ?? axis);
		const tip: Point3 =
			axis === "x"
				? { x: x1 + off * NAME_REACH, y: y0 - off, z: floor }
				: axis === "y"
					? { x: x1 + off, y: y1 + off * NAME_REACH, z: floor }
					: { x: x0 - off, y: y0 - off, z: z1 + off * NAME_REACH };
		out.push(
			...ctx.list(`name-${axis}`, name === undefined ? [] : [name], {
				create: (text) => label3D.create({ text, at: tip, color }),
				update: (node, text) => node.update({ text, at: tip, color }),
			}),
		);
	}
	return out;
}

/** The graph's parts, in the camera: an internal composite, not a public primitive. */
const surfaceGraphFrame3D = defineComposite<FrameProps>({
	name: "SurfaceGraphFrame3D",
	props: {
		graph: { invalidates: Invalidate.UPDATE },
		span: { default: 1, invalidates: Invalidate.UPDATE },
		fill: { invalidates: Invalidate.UPDATE },
		fillOpacity: { invalidates: Invalidate.UPDATE },
		stroke: { invalidates: Invalidate.UPDATE },
		light: { invalidates: Invalidate.UPDATE },
		axes: { default: true, invalidates: Invalidate.UPDATE },
		ticks: { default: true, invalidates: Invalidate.UPDATE },
		labels: { invalidates: Invalidate.UPDATE },
		grid: { default: true, invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => {
		const state: FrameState = { surface: meshFaces.create({ faces: [] }) };
		frames.set(ctx, state);
		return frameChildren(ctx, state);
	},
	update: (_changed, ctx) => {
		const state = frames.get(ctx);
		return state ? frameChildren(ctx, state) : undefined;
	},
});

interface GraphState {
	camera: ReturnType<typeof camera3D.create>;
	frame: ReturnType<typeof surfaceGraphFrame3D.create>;
	/** The inputs `graph` was sampled from, to resample only when they change. */
	key: string;
	f: SurfaceGraph3DProps["f"] | null;
	graph: FunctionGraph3D | null;
}

const graphs = new WeakMap<object, GraphState>();

/** Resamples when an input changed, provides the scope, and points the camera. */
function sync(
	ctx: CompositeContext<SurfaceGraph3DProps>,
	state: GraphState,
): void {
	const props = ctx.props;
	const key = JSON.stringify([
		props.xRange,
		props.yRange,
		props.zRange,
		props.zScale,
		props.domain,
		props.resolution,
	]);
	if (!state.graph || state.key !== key || state.f !== props.f) {
		state.key = key;
		state.f = props.f;
		state.graph = functionGraph3D({
			f: props.f,
			xRange: props.xRange,
			yRange: props.yRange,
			zRange: props.zRange,
			zScale: props.zScale,
			domain: props.domain,
			resolution: props.resolution,
		});
		const scope: SurfaceGraph3DScope = {
			f: props.f,
			graph: state.graph,
			span: Math.max(
				state.graph.xRange[1] - state.graph.xRange[0],
				state.graph.yRange[1] - state.graph.yRange[0],
			),
		};
		ctx.provide(surfaceGraph3DContext, scope);
	}
	const graph = state.graph;
	const span = Math.max(
		graph.xRange[1] - graph.xRange[0],
		graph.yRange[1] - graph.yRange[0],
	);

	const frame = ctx.context(frameContext).peek();
	const fit = fitCamera(graph.bounds, {
		direction: props.direction ?? DEFAULT_DIRECTION,
		fov: props.fov ?? 50,
		zoom: props.zoom ?? 1,
		aspect: (frame.maxX - frame.minX) / (frame.maxY - frame.minY),
		padding: props.padding,
	});
	const view: Camera3DProps = {
		eye: props.eye ?? fit.eye,
		target: props.target ?? fit.target,
		up: UP,
		stretch: { x: 1, y: 1, z: graph.zScale },
		fov: props.fov,
		zoom: props.zoom,
		origin: props.origin,
	};
	state.camera.update(view);

	state.frame.update({
		graph,
		span,
		fill: props.fill,
		fillOpacity: props.fillOpacity,
		stroke: props.stroke,
		light: props.light ?? DEFAULT_LIGHT,
		axes: props.axes ?? true,
		ticks: props.ticks ?? true,
		labels: props.labels ?? {},
		grid: props.grid ?? true,
	});
	state.camera.update({ children: [state.frame, ...ctx.children] });
}

/**
 * A graph of `z = f(x, y)` with everything a figure needs: the surface (two
 * sided), labelled axes with ticks along the floor's near edges, a floor
 * grid, and a camera that frames it. The world is maths coordinates, `z`
 * up: marks inside it (`surfacePoint3D`, `tangentPlane3D`, `dot3D`,
 * `curve3D`, `polyline3D`...) are placed at `{ x, y, z }` in the graph's own
 * units, and `zScale` stretches heights on screen without moving them.
 *
 * It owns its `camera3D`: `eye`, `target`, `fov`, `zoom` and `origin`
 * override the default framing (`fitCamera` over the graph's bounds). For
 * drag-to-orbit pass `up: "z"` to `orbitControls3D` and bind `eye` to the
 * same track. Axis names are plain text. A `domain` of `"disc"` samples a
 * disc in polar coordinates instead of the rectangle.
 *
 * @example
 * ```ts
 * import { createScene } from "@sophistry/core";
 * import { dot3D, surfaceGraph3D } from "@sophistry/core/3d";
 *
 * const scene = createScene({ host: document.querySelector("#figure")!, units: 10 });
 * scene.add(
 * 	surfaceGraph3D.create({
 * 		f: (x, y) => x * x - y * y,
 * 		xRange: [-2, 2],
 * 		yRange: [-2, 2],
 * 		children: [dot3D.create({ center: { x: 1, y: 1, z: 0 } })],
 * 	}),
 * );
 * ```
 *
 * @see {@link functionGraph3D} for the data alone.
 * @category Plots
 */
export const surfaceGraph3D = defineComposite<SurfaceGraph3DProps>({
	name: "SurfaceGraph3D",
	props: {
		f: { invalidates: Invalidate.UPDATE },
		xRange: { invalidates: Invalidate.UPDATE },
		yRange: { invalidates: Invalidate.UPDATE },
		zRange: { invalidates: Invalidate.UPDATE },
		zScale: { default: 1, invalidates: Invalidate.UPDATE },
		domain: { default: "rect", invalidates: Invalidate.UPDATE },
		resolution: { default: 40, invalidates: Invalidate.UPDATE },
		fill: { invalidates: Invalidate.UPDATE },
		fillOpacity: { invalidates: Invalidate.UPDATE },
		stroke: { invalidates: Invalidate.UPDATE },
		light: { invalidates: Invalidate.UPDATE },
		axes: { default: true, invalidates: Invalidate.UPDATE },
		ticks: { default: true, invalidates: Invalidate.UPDATE },
		labels: { invalidates: Invalidate.UPDATE },
		grid: { default: true, invalidates: Invalidate.UPDATE },
		eye: { invalidates: Invalidate.UPDATE },
		target: { invalidates: Invalidate.UPDATE },
		direction: { invalidates: Invalidate.UPDATE },
		fov: { default: 50, invalidates: Invalidate.UPDATE },
		zoom: { default: 1, invalidates: Invalidate.UPDATE },
		origin: { invalidates: Invalidate.UPDATE },
		padding: { invalidates: Invalidate.UPDATE },
		children: { kind: "children", invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => {
		const state: GraphState = {
			camera: camera3D.create({ up: UP }),
			// Filled in by `sync` before anything draws.
			frame: surfaceGraphFrame3D.create({
				graph: functionGraph3D({ f: () => 0, xRange: [0, 1], yRange: [0, 1] }),
				span: 1,
				fill: undefined,
				fillOpacity: undefined,
				stroke: undefined,
				light: DEFAULT_LIGHT,
				axes: true,
				ticks: true,
				labels: {},
				grid: true,
			}),
			key: "",
			f: null,
			graph: null,
		};
		graphs.set(ctx, state);
		sync(ctx, state);
		return [state.camera];
	},
	update: (_changed, ctx) => {
		const state = graphs.get(ctx);
		if (state) sync(ctx, state);
		return undefined;
	},
});
