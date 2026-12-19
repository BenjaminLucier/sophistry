/**
 * `surfacePoint3D`: a point riding a graph `z = f(x, y)`, with the vertical
 * stem down to the floor, its shadow there and, optionally, the level curve
 * through it, all following one `at`.
 */

import type { ColorInput } from "../../color/types.js";
import type { Point3 } from "../../geometry3d/mat.js";
import { draggable } from "../../interact/drag.js";
import { track } from "../../reactive/track.js";
import {
	type CompositeContext,
	defineComposite,
} from "../../scene/composite.js";
import { Invalidate } from "../../scene/context.js";
import type { SceneNode } from "../../scene/types.js";
import { camera3DContext } from "../context.js";
import { line3D } from "../primitives/line3d.js";
import { polygon3D } from "../primitives/polygon3d.js";
import { polyline3D } from "../primitives/polyline3d.js";
import { dot3D } from "../primitives/sphere3d.js";
import { type SurfaceGraph3DScope, surfaceGraph3DContext } from "./context.js";
import type { GraphPoint } from "./function-graph3d.js";
import { levelCurve } from "./level-curve.js";
import { surfaceDragParam } from "./surface-drag.js";

/** @category Plots */
export interface SurfacePoint3DProps {
	/** Where the point is, as `[x, y]`; its height is the surface's there. Bindable: give it a track. */
	at: GraphPoint;
	/**
	 * The function; defaults to the enclosing graph's.
	 */
	f?: (x: number, y: number) => number;
	/** Colour of the point, stem, shadow and level curve. Defaults to the theme's warning colour. */
	color?: ColorInput;
	/**
	 * Radius of the point, in world units. Defaults to 2% of the enclosing
	 * graph's longest side, else 0.08.
	 */
	radius?: number;
	/**
	 * The vertical line from the point down to the floor.
	 * @default true
	 */
	stem?: boolean;
	/**
	 * The point's shadow on the floor, directly below it.
	 * @default true
	 */
	shadow?: boolean;
	/**
	 * The level curve of the function through the point, drawn on the floor.
	 * @default false
	 */
	levelCurve?: boolean;
	/**
	 * Lets the pointer drag the point along the surface, reporting each new
	 * position to `onMove`. The point keeps following `at`: write the new
	 * position back to it.
	 * @default false
	 */
	draggable?: boolean;
	/** Called with the new `[x, y]` as the point is dragged or nudged by the arrow keys. */
	onMove?: (at: GraphPoint) => void;
	/** Accessible name of the point; also makes it focusable for arrow-key nudging while `draggable`. */
	label?: string;
}

const DEFAULT_RADIUS = 0.08;
const SHADOW_SEGMENTS = 28;

interface PointState {
	cell: ReturnType<typeof track<GraphPoint>>;
	dot: ReturnType<typeof dot3D.create>;
	scope: () => SurfaceGraph3DScope | undefined;
}

const states = new WeakMap<object, PointState>();

function circleOnFloor(
	x: number,
	y: number,
	z: number,
	radius: number,
): Point3[] {
	const points: Point3[] = [];
	for (let i = 0; i < SHADOW_SEGMENTS; i++) {
		const angle = (2 * Math.PI * i) / SHADOW_SEGMENTS;
		points.push({
			x: x + radius * Math.cos(angle),
			y: y + radius * Math.sin(angle),
			z,
		});
	}
	return points;
}

function sameAt(a: GraphPoint, b: GraphPoint): boolean {
	return a[0] === b[0] && a[1] === b[1];
}

/** The nodes for the current `at`, reusing the ones from before. */
function build(
	ctx: CompositeContext<SurfacePoint3DProps>,
	state: PointState,
): SceneNode[] {
	const props = ctx.props;
	const scope = ctx.context(surfaceGraph3DContext);
	const f = props.f ?? scope?.f;
	const at = props.at;
	if (at && !sameAt(state.cell.peek(), at)) state.cell.set(at);

	const span = scope?.span;
	const radius = props.radius ?? (span ? span * 0.02 : DEFAULT_RADIUS);
	const color = props.color ?? ctx.theme.palette.warning;
	const floor = scope?.graph.zRange[0] ?? 0;
	const [x, y] = at ?? [0, 0];
	const z = scope ? scope.graph.height(x, y) : (f?.(x, y) ?? Number.NaN);
	const here = Number.isFinite(z);
	const bias = span ? span / 100 : 0.01;
	const width = span ? span * 0.006 : 0.03;

	state.dot.update({
		center: { x, y, z: here ? z : floor },
		radius,
		color,
		visible: here,
		label: props.label,
		depthBias: span ? span * 0.04 : 0.08,
	});

	const stem = ctx.list("stem", here && props.stem !== false ? [0] : [], {
		create: () =>
			line3D.create({
				from: { x, y, z: floor },
				to: { x, y, z },
				stroke: color,
				worldWidth: width,
				opacity: 0.7,
			}),
		update: (node) =>
			node.update({ from: { x, y, z: floor }, to: { x, y, z } }),
	});
	const shadow = ctx.list("shadow", here && props.shadow !== false ? [0] : [], {
		create: () =>
			polygon3D.create({
				points: circleOnFloor(x, y, floor, radius * 1.2),
				fill: color,
				fillOpacity: 0.4,
				depthBias: bias,
			}),
		update: (node) =>
			node.update({ points: circleOnFloor(x, y, floor, radius * 1.2) }),
	});

	const curves =
		here && props.levelCurve && scope && f
			? levelCurve({
					f,
					level: z,
					xRange: scope.graph.xRange,
					yRange: scope.graph.yRange,
					domain: scope.graph.domain,
				})
			: [];
	const level = ctx.list("level", curves, {
		key: (_curve, index) => index,
		create: (curve) =>
			polyline3D.create({
				points: curve.map(([px, py]) => ({ x: px, y: py, z: floor })),
				stroke: color,
				worldWidth: width,
				depthBias: bias,
			}),
		update: (node, curve) =>
			node.update({
				points: curve.map(([px, py]) => ({ x: px, y: py, z: floor })),
			}),
	});
	return [...shadow, ...level, ...stem, state.dot];
}

/**
 * A point on a graph `z = f(x, y)`: a dot at `(x, y, f(x, y))`, with the
 * vertical stem down to the floor, its shadow on the floor and, with
 * `levelCurve`, the level curve of `f` through it on the floor. Inside a
 * `surfaceGraph3D` it reads the function from there. `at` may follow a track,
 * and with `draggable` the pointer moves the point along the surface (the
 * point under the pointer, whatever the view), reporting each position to
 * `onMove`.
 *
 * @example
 * ```ts
 * import { surfaceGraph3D, surfacePoint3D } from "@sophistry/core/3d";
 *
 * const graph = surfaceGraph3D.create({
 * 	f: (x, y) => x * x - y * y,
 * 	xRange: [-2, 2],
 * 	yRange: [-2, 2],
 * 	children: [surfacePoint3D.create({ at: [1, 0.5], levelCurve: true })],
 * });
 * ```
 *
 * @see {@link surfaceGraph3D}
 * @category Plots
 */
export const surfacePoint3D = defineComposite<SurfacePoint3DProps>({
	name: "SurfacePoint3D",
	props: {
		at: { invalidates: Invalidate.UPDATE },
		f: { invalidates: Invalidate.UPDATE },
		color: { invalidates: Invalidate.UPDATE },
		radius: { invalidates: Invalidate.UPDATE },
		stem: { default: true, invalidates: Invalidate.UPDATE },
		shadow: { default: true, invalidates: Invalidate.UPDATE },
		levelCurve: { default: false, invalidates: Invalidate.UPDATE },
		draggable: { default: false, invalidates: Invalidate.UPDATE },
		onMove: { kind: "event", invalidates: Invalidate.NONE },
		label: { invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => {
		const camera = ctx.context(camera3DContext);
		if (!camera) throw new Error("SurfacePoint3D must be inside a camera3D.");
		const cell = track<GraphPoint>(ctx.props.at ?? [0, 0]);
		const dot = dot3D.create({});
		const state: PointState = {
			cell,
			dot,
			scope: () => ctx.context(surfaceGraph3DContext),
		};
		states.set(ctx, state);

		const drag = draggable(cell, {
			param: surfaceDragParam(camera, () => {
				const scope = state.scope();
				const f = ctx.props.f ?? scope?.f;
				return {
					height: (x, y) =>
						scope ? scope.graph.height(x, y) : (f?.(x, y) ?? Number.NaN),
					contains: (x, y) => scope?.graph.contains(x, y) ?? true,
					clamp: (x, y) => clampToGraph(scope, x, y),
				};
			}),
			disabled: () => !ctx.props.draggable,
			onDrag: (value) => ctx.props.onMove?.(value),
			step: 0.1,
		});
		dot.update({ ...drag });
		return build(ctx, state);
	},
	update: (_changed, ctx) => {
		const state = states.get(ctx);
		return state ? build(ctx, state) : undefined;
	},
});

/** The nearest point of the graph's domain to `(x, y)`. */
function clampToGraph(
	scope: SurfaceGraph3DScope | undefined,
	x: number,
	y: number,
): GraphPoint {
	if (!scope) return [x, y];
	const { domain, xRange, yRange } = scope.graph;
	if (domain.kind === "disc") {
		const dx = x - domain.center[0];
		const dy = y - domain.center[1];
		const distance = Math.hypot(dx, dy);
		if (distance <= domain.radius) return [x, y];
		const k = domain.radius / distance;
		return [domain.center[0] + dx * k, domain.center[1] + dy * k];
	}
	return [
		Math.min(xRange[1], Math.max(xRange[0], x)),
		Math.min(yRange[1], Math.max(yRange[0], y)),
	];
}
