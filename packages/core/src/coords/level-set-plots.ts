/**
 * `contourPlot`, `region` and `implicitRegion`: level sets of a function of
 * two variables, inside a coordinate system. Fields are sampled in scene
 * units through `pointToCoords`; regions are closed loops whose holes stay
 * empty under one fill.
 */

import type { Point, Range } from "../geometry/index.js";
import { levelRegions, polylineToCurvePath } from "../geometry/index.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { ShapeNode, ShapeProps } from "../scene/shape.js";
import {
	forwardHandlers,
	forwardProps,
	shapeKeysWithout,
} from "../shapes/forward.js";
import type { ShapeGeometry } from "../spec/bake.js";
import { roles } from "../themes/roles.js";
import type { CoordinateSystem } from "./coords.js";
import { requireCoords } from "./coords.js";
import {
	DEFAULT_RESOLUTION,
	resolutionOf,
	sampleField,
} from "./level-set-field.js";
import type { OutlineProps } from "./outline-shape.js";
import {
	forwardedShapeProps,
	needsRebuild,
	onlyChild,
	outline,
} from "./outline-shape.js";
import { defaulted, underAxes } from "./plot-helpers.js";

export type { ContourPlotProps } from "./contour-plot.js";
export { contourPlot } from "./contour-plot.js";

const DEFAULT_REGION_FILL_OPACITY = 0.3;
/** Bisection steps to place a yes/no region's boundary between two samples. */
const BOUNDARY_BISECTIONS = 24;

/** Props every region shares: the shape style, the extent sampled and the resolution. */
interface RegionBase extends ShapeProps {
	/** The x extent filled, in data units. Defaults to the axes' own `xRange`. */
	xRange?: Range;
	/** The y extent filled, in data units. Defaults to the axes' own `yRange`. */
	yRange?: Range;
	/**
	 * Grid cells along the longer side of the plot; the boundary is interpolated
	 * between them.
	 * @default 120
	 */
	resolution?: number;
}

/**
 * Props of {@link region}. Style props apply to the filled shape.
 *
 * @category Coordinate systems & graphs
 */
export interface RegionProps extends RegionBase {
	/** The region is where this is `true`, in data coordinates. */
	where: (x: number, y: number) => boolean;
}

/**
 * Props of {@link implicitRegion}. Give `below` or `above`.
 *
 * @category Coordinate systems & graphs
 */
export interface ImplicitRegionProps extends RegionBase {
	/** The field `f(x, y)`, in data coordinates. */
	function: (x: number, y: number) => number;
	/** Fills `f(x, y) ≤ below`. */
	below?: number;
	/** Fills `f(x, y) ≥ above`. Ignored when `below` is given. */
	above?: number;
}

/** Loops as one closed outline in scene units. */
function regionOutline(loops: Point[][]): ShapeGeometry {
	return {
		curvePaths: loops.map((loop) => polylineToCurvePath(loop, true)),
		closed: true,
	};
}

function regionLoops(
	props: Readonly<RegionBase & Partial<RegionProps & ImplicitRegionProps>>,
	coords: CoordinateSystem,
): Point[][] {
	const xRange = props.xRange ?? coords.xRange();
	const yRange = props.yRange ?? coords.yRange();
	const resolution = resolutionOf(props.resolution);
	if (props.where) {
		const where = props.where;
		const { grid, toData } = sampleField(
			coords,
			(x, y) => (where(x, y) ? -1 : 1),
			xRange,
			yRange,
			resolution,
		);
		const holds = (p: Point) => {
			const at = toData(p);
			return where(at.x, at.y);
		};
		// A yes/no field has no values between samples to interpolate: find the edge.
		const refine = (inside: Point, outside: Point): Point => {
			let a = inside;
			let b = outside;
			for (let k = 0; k < BOUNDARY_BISECTIONS; k++) {
				const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
				if (holds(mid)) a = mid;
				else b = mid;
			}
			return a;
		};
		return levelRegions(grid, 0, "below", { refine });
	}
	if (!props.function) return [];
	const { grid } = sampleField(
		coords,
		props.function,
		xRange,
		yRange,
		resolution,
	);
	if (props.below !== undefined)
		return levelRegions(grid, props.below, "below");
	if (props.above !== undefined)
		return levelRegions(grid, props.above, "above");
	return [];
}

const REGION_DEFAULTED = ["zIndex", "fill", "fillOpacity", "stroke"] as const;

/** One definition for both region composites: they differ only in the field. */
function defineRegion<P extends RegionBase>(name: string, own: object) {
	return defineComposite<P>({
		name,
		props: {
			...forwardedShapeProps,
			fill: { invalidates: Invalidate.UPDATE },
			fillOpacity: {
				default: DEFAULT_REGION_FILL_OPACITY,
				invalidates: Invalidate.NONE,
			},
			stroke: { default: "none", invalidates: Invalidate.NONE },
			xRange: { invalidates: Invalidate.UPDATE },
			yRange: { invalidates: Invalidate.UPDATE },
			resolution: {
				default: DEFAULT_RESOLUTION,
				invalidates: Invalidate.UPDATE,
			},
			...own,
		} as never,
		setup: (ctx) => {
			const fill = outline.create({
				outline: regionOutline(
					regionLoops(ctx.props, requireCoords(ctx, name)),
				),
				zIndex: underAxes(ctx),
				fill: ctx.props.fill ?? roles.series(0),
				fillOpacity: defaulted(
					ctx,
					"fillOpacity",
					(value) => value ?? DEFAULT_REGION_FILL_OPACITY,
				),
				stroke: defaulted(ctx, "stroke", (value) => value ?? "none"),
			});
			forwardProps(ctx, fill, shapeKeysWithout(REGION_DEFAULTED));
			return [fill];
		},
		update: (changed, ctx) => {
			const shape = onlyChild<ShapeNode<OutlineProps>>(ctx);
			forwardHandlers(changed, ctx, shape);
			if (needsRebuild(changed)) {
				shape.update({
					outline: regionOutline(
						regionLoops(ctx.props, requireCoords(ctx, name)),
					),
					fill: ctx.props.fill ?? roles.series(0),
				});
			}
			return undefined;
		},
	});
}

/**
 * Fills the part of the plot where `where(x, y)` is true: sampled on a grid,
 * with the boundary placed between samples by bisection so it does not follow
 * the grid. Holes stay empty. For a region bounded by a function of `x`, use
 * `areaUnderGraph` with `bounded`.
 *
 * @see {@link implicitRegion}
 * @see {@link areaUnderGraph}
 * @category Coordinates and plots
 */
export const region = defineRegion<RegionProps>("Region", {
	where: { invalidates: Invalidate.UPDATE },
});

/**
 * Fills `f(x, y) ≤ below` (or `≥ above`) of a field: the region's boundary is
 * the contour of `f` at that level, by marching squares with linear
 * interpolation. Holes stay empty, and a region that reaches the edge of the
 * plot follows the edge.
 *
 * @example
 * ```ts
 * import { axes, createScene, implicitRegion } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const plot = scene.add(
 * 	axes.create({ xRange: [-2, 2, 1], yRange: [-2, 2, 1], width: 6, height: 6 }),
 * );
 * plot.add(implicitRegion.create({ function: (x, y) => x * x + y * y, below: 1 }));
 * ```
 *
 * @see {@link region}
 * @see {@link contourPlot}
 * @category Coordinates and plots
 */
export const implicitRegion = defineRegion<ImplicitRegionProps>(
	"ImplicitRegion",
	{
		function: { invalidates: Invalidate.UPDATE },
		below: { invalidates: Invalidate.UPDATE },
		above: { invalidates: Invalidate.UPDATE },
	},
);
