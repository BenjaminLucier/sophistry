/**
 * A composite that draws one outline computed from its own props and the
 * enclosing coordinate system, with theme defaults for `stroke` and
 * `strokeWidth`. The shared shell of `lattice` and `linearImage`: the outline
 * is recomputed when a computed prop or the coordinate system changes, and the
 * other style props are bound straight through to the shape, so animating one
 * never recomputes the outline.
 */

import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { ShapeNode, ShapeProps } from "../scene/shape.js";
import { shapeProps } from "../scene/shape.js";
import type { Definition, PropsDescriptor } from "../scene/types.js";
import { forwardHandlers, forwardProps } from "../shapes/forward.js";
import type { ShapeGeometry } from "../spec/bake.js";
import type { Theme } from "../themes/index.js";
import type { CartesianCoordinateSystem } from "./coords.js";
import { requireAxes } from "./coords.js";
import type { OutlineProps } from "./function-graph.js";
import {
	forwardedShapeProps,
	needsRebuild,
	onlyChild,
	outline,
	SHAPE_KEYS,
} from "./function-graph.js";

/** The theme defaults of the two style props an outline composite resolves itself. */
export interface OutlineStyle {
	stroke: string;
	strokeWidth: number;
}

/** The style keys the composite sets itself rather than binding. */
const THEMED = ["stroke", "strokeWidth"] as const;

/** Handlers and the themed keys: none of them recompute the outline. */
const KEEPS_OUTLINE: readonly string[] = [
	...SHAPE_KEYS.filter((key) => shapeProps[key].kind === "event"),
	...THEMED,
];

/**
 * Defines the composite.
 *
 * @param name - The component's name, also named in the error when there is no enclosing axes.
 * @param props - The composite's own props (everything but the shape props).
 * @param geometry - The outline, in scene units, for the current props and system.
 * @param style - The theme defaults for `stroke` and `strokeWidth`.
 *
 * @internal
 */
export function defineOutlineComposite<P extends ShapeProps>(
	name: string,
	props: PropsDescriptor<Omit<P, keyof ShapeProps>>,
	geometry: (
		props: Readonly<P>,
		coords: CartesianCoordinateSystem,
	) => ShapeGeometry,
	style: (theme: Theme) => OutlineStyle,
): Definition<P> {
	const descriptor = {
		...forwardedShapeProps,
		stroke: { invalidates: Invalidate.UPDATE },
		strokeWidth: { invalidates: Invalidate.UPDATE },
		...props,
	} as unknown as PropsDescriptor<P>;
	const apply = (
		shape: ShapeNode<OutlineProps>,
		given: Readonly<ShapeProps>,
		theme: Theme,
	) => {
		const fallback = style(theme);
		shape.set("stroke", given.stroke ?? fallback.stroke);
		shape.set("strokeWidth", given.strokeWidth ?? fallback.strokeWidth);
	};
	return defineComposite<P>({
		name,
		props: descriptor,
		setup: (ctx) => {
			const shape = outline.create({
				outline: geometry(ctx.props, requireAxes(ctx, name)),
			});
			forwardProps(
				ctx,
				shape,
				SHAPE_KEYS.filter((key) => !THEMED.includes(key as never)),
			);
			apply(shape, ctx.props, ctx.theme);
			return [shape];
		},
		update: (changed, ctx) => {
			const shape = onlyChild<ShapeNode<OutlineProps>>(ctx);
			forwardHandlers(changed, ctx, shape);
			apply(shape, ctx.props, ctx.theme);
			if (needsRebuild(changed, KEEPS_OUTLINE)) {
				shape.set("outline", geometry(ctx.props, requireAxes(ctx, name)));
			}
			return undefined;
		},
	});
}
