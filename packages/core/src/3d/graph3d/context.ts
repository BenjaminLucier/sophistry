/**
 * What a `surfaceGraph3D` tells the marks inside it: the function they sit
 * on and the graph's extent. `surfacePoint3D` and `tangentPlane3D` read it
 * so they need no function of their own.
 */

import { createContextKey } from "../../scene/context.js";
import type { ContextKey } from "../../scene/types.js";
import type { FunctionGraph3D } from "./function-graph3d.js";

/**
 * The enclosing `surfaceGraph3D`.
 *
 * @category Plots
 */
export interface SurfaceGraph3DScope {
	/** The surface's function. */
	function: (x: number, y: number) => number;
	/** The sampled graph: ranges, domain, `height`, `contains`. */
	graph: FunctionGraph3D;
	/** The longest side of the graph's floor, in data units: what marks size themselves by. */
	span: number;
}

/**
 * The context key a `surfaceGraph3D` provides its {@link SurfaceGraph3DScope} under.
 *
 * @category Plots
 */
export const surfaceGraph3DContext: ContextKey<
	SurfaceGraph3DScope | undefined
> = createContextKey<SurfaceGraph3DScope>("surfaceGraph3D");
