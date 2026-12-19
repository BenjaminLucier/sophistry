/**
 * `tangentPlane3D`: the plane touching a graph at a point, as a patch drawn
 * a hair in front of the surface so the two do not flicker.
 */

import type { ColorInput } from "../../color/types.js";
import type { Point3 } from "../../geometry3d/mat.js";
import {
	type CompositeContext,
	defineComposite,
} from "../../scene/composite.js";
import { Invalidate } from "../../scene/context.js";
import { polygon3D } from "../primitives/polygon3d.js";
import { surfaceGraph3DContext } from "./context.js";
import { type GraphPoint, surfaceGradient } from "./function-graph3d.js";

/**
 * The plane tangent to `z = f(x, y)` at one point.
 *
 * @category Plots
 */
export interface TangentPlane {
	/** The point of contact, `(x, y, f(x, y))`. */
	point: Point3;
	/** `[df/dx, df/dy]` there. */
	gradient: [number, number];
	/** The four corners of the square patch of half-side `size`, in order around it. */
	corners: [Point3, Point3, Point3, Point3];
	/** The unit normal, pointing up. */
	normal: Point3;
	/** The plane's height at `(x, y)`. */
	heightAt(x: number, y: number): number;
}

/**
 * The tangent plane of `f` at `at`: through `(x, y, f(x, y))` with the
 * numeric gradient as its slope, as a square patch around the point.
 *
 * @example
 * ```ts
 * import { tangentPlane } from "@sophistry/core/3d";
 *
 * const plane = tangentPlane((x, y) => x * y, [1, 2], 0.5);
 * plane.gradient; // [2, 1]
 * ```
 *
 * @param f - The function.
 * @param at - The point of contact, `[x, y]`.
 * @param size - Half the patch's side, in `x`/`y` units.
 * @returns The plane.
 * @category Plots
 */
export function tangentPlane(
	f: (x: number, y: number) => number,
	at: GraphPoint,
	size: number,
): TangentPlane {
	const [x, y] = at;
	const z = f(x, y);
	const gradient = surfaceGradient(f, x, y);
	const heightAt = (px: number, py: number) =>
		z + gradient[0] * (px - x) + gradient[1] * (py - y);
	const corner = (dx: number, dy: number): Point3 => ({
		x: x + dx,
		y: y + dy,
		z: heightAt(x + dx, y + dy),
	});
	const length = Math.hypot(gradient[0], gradient[1], 1);
	return {
		point: { x, y, z },
		gradient,
		corners: [
			corner(-size, -size),
			corner(size, -size),
			corner(size, size),
			corner(-size, size),
		],
		normal: {
			x: -gradient[0] / length,
			y: -gradient[1] / length,
			z: 1 / length,
		},
		heightAt,
	};
}

/** @category Plots */
export interface TangentPlane3DProps {
	/** Where the plane touches the graph, `[x, y]`. */
	at: GraphPoint;
	/**
	 * The function; defaults to the enclosing graph's.
	 */
	f?: (x: number, y: number) => number;
	/**
	 * Half the patch's side, in `x`/`y` units. Defaults to a tenth of the
	 * enclosing graph's longest side, else 0.5.
	 */
	size?: number;
	/** Patch colour. Defaults to the theme's second series colour. */
	fill?: ColorInput;
	/**
	 * Patch opacity, 0..1.
	 * @default 0.55
	 */
	fillOpacity?: number;
	/** Outline colour of the patch; none by default. */
	stroke?: ColorInput;
	/**
	 * World units toward the camera that the patch is drawn ahead of the
	 * surface. Defaults to a fiftieth of the enclosing graph's longest side.
	 */
	depthBias?: number;
}

const DEFAULT_SIZE = 0.5;
const DEFAULT_OPACITY = 0.55;

/**
 * The plane tangent to the enclosing `surfaceGraph3D` (or to `f`) at `at`:
 * a translucent square through `(x, y, f(x, y))` whose slope is the
 * function's numeric gradient there. Drawn with a `depthBias` so it does not
 * flicker against the surface it touches. `at` may follow a track. Must be
 * inside a `camera3D`.
 *
 * @example
 * ```ts
 * import { camera3D, tangentPlane3D } from "@sophistry/core/3d";
 *
 * const plane = tangentPlane3D.create({
 * 	f: (x, y) => x * x - y * y,
 * 	at: [1, 0.5],
 * 	size: 0.6,
 * 	depthBias: 0.05,
 * });
 * const view = camera3D.create({ up: { x: 0, y: 0, z: 1 }, children: [plane] });
 * ```
 *
 * @see {@link surfaceGraph3D}
 * @category Plots
 */
export const tangentPlane3D = defineComposite<TangentPlane3DProps>({
	name: "TangentPlane3D",
	props: {
		at: { invalidates: Invalidate.UPDATE },
		f: { invalidates: Invalidate.UPDATE },
		size: { invalidates: Invalidate.UPDATE },
		fill: { invalidates: Invalidate.UPDATE },
		fillOpacity: { default: DEFAULT_OPACITY, invalidates: Invalidate.UPDATE },
		stroke: { invalidates: Invalidate.UPDATE },
		depthBias: { invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => {
		const patch = polygon3D.create({ points: [] });
		patches.set(ctx, patch);
		place(ctx, patch);
		return [patch];
	},
	update: (_changed, ctx) => {
		const patch = patches.get(ctx);
		if (patch) place(ctx, patch);
		return undefined;
	},
});

const patches = new WeakMap<object, ReturnType<typeof polygon3D.create>>();

/** Writes the patch's corners and paint from the props and the enclosing graph. */
function place(
	ctx: CompositeContext<TangentPlane3DProps>,
	patch: ReturnType<typeof polygon3D.create>,
): void {
	const props = ctx.props;
	const scope = ctx.context(surfaceGraph3DContext);
	const f = props.f ?? scope?.f;
	const span = scope?.span;
	const size = props.size ?? (span ? span / 10 : DEFAULT_SIZE);
	patch.update({
		points: f && props.at ? tangentPlane(f, props.at, size).corners : [],
		fill: props.fill ?? ctx.theme.palette.series[1],
		fillOpacity: props.fillOpacity ?? DEFAULT_OPACITY,
		stroke: props.stroke,
		depthBias: props.depthBias ?? (span ? span / 50 : 0.02),
	});
}
