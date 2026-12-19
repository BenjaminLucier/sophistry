/**
 * `covarianceEllipse` and `quadraticEllipse`: ellipses defined by a matrix,
 * drawn in data coordinates.
 *
 * An `ellipse` shape's radii are lengths in scene units, so it cannot be
 * given sizes in data units. These two take the matrix in data units, find the
 * ellipse (`ellipseFromCovariance`, `ellipseFromQuadraticForm` in the geometry
 * entry) and draw its outline through the enclosing coordinate system, so it
 * follows a non-uniform scale and bends on a logarithmic axis.
 */

import type { EllipseGeometry, Matrix2, Point } from "../geometry/index.js";
import {
	ellipseFromCovariance,
	ellipseFromQuadraticForm,
	ellipsePoints,
	polylineToCurvePath,
} from "../geometry/index.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { ShapeNode, ShapeProps } from "../scene/shape.js";
import { forwardHandlers, forwardProps } from "../shapes/forward.js";
import type { ShapeGeometry } from "../spec/bake.js";
import type { CoordinateSystem } from "./coords.js";
import { requireCoords } from "./coords.js";
import type { OutlineProps } from "./function-graph.js";
import {
	forwardedShapeProps,
	needsRebuild,
	onlyChild,
	outline,
	SHAPE_KEYS,
} from "./function-graph.js";

const DEFAULT_SAMPLES = 128;

/**
 * Props of {@link covarianceEllipse}. Style props apply to the outline.
 *
 * @category Coordinate systems & graphs
 */
export interface CovarianceEllipseProps extends ShapeProps {
	/** The distribution's mean, in data units. Defaults to the origin. */
	mean?: Point;
	/** The covariance `[[var x, cov], [cov, var y]]`, in data units squared. */
	covariance: Matrix2;
	/**
	 * Radius in standard deviations along each principal axis.
	 * @default 1
	 */
	sigmas?: number;
	/** The share of a bivariate normal's mass inside, 0 to 1 exclusive. Overrides `sigmas`. */
	probability?: number;
	/**
	 * Points the outline is sampled at, so it can bend on a non-linear axis.
	 * @default 128
	 */
	samples?: number;
}

/**
 * Props of {@link quadraticEllipse}. Style props apply to the outline.
 *
 * @category Coordinate systems & graphs
 */
export interface QuadraticEllipseProps extends ShapeProps {
	/** The centre `c`, in data units. Defaults to the origin. */
	center?: Point;
	/** The symmetric, positive-definite matrix `A` of `(x − c)ᵀ A (x − c) = level`. */
	matrix: Matrix2;
	/**
	 * The level `k`.
	 * @default 1
	 */
	level?: number;
	/**
	 * Points the outline is sampled at, so it can bend on a non-linear axis.
	 * @default 128
	 */
	samples?: number;
}

/** The ellipse's outline through the coordinate system; nothing when there is no ellipse. */
function ellipseOutline(
	ellipse: EllipseGeometry | null,
	coords: CoordinateSystem,
	samples: number | undefined,
): ShapeGeometry {
	if (!ellipse) return { curvePaths: [], closed: true };
	const ring = ellipsePoints(ellipse, samples ?? DEFAULT_SAMPLES).map((at) =>
		coords.coordsToPoint(at.x, at.y),
	);
	return { curvePaths: [polylineToCurvePath(ring, true)], closed: true };
}

/** One definition for both: they differ only in how the ellipse is found. */
function defineMatrixEllipse<P extends ShapeProps & { samples?: number }>(
	name: string,
	own: object,
	find: (props: Readonly<P>) => EllipseGeometry | null,
) {
	return defineComposite<P>({
		name,
		props: {
			...forwardedShapeProps,
			samples: { default: DEFAULT_SAMPLES, invalidates: Invalidate.UPDATE },
			...own,
		} as never,
		setup: (ctx) => {
			const curve = outline.create({
				outline: ellipseOutline(
					find(ctx.props),
					requireCoords(ctx, name),
					ctx.props.samples,
				),
			});
			forwardProps(ctx, curve, SHAPE_KEYS);
			return [curve];
		},
		update: (changed, ctx) => {
			const curve = onlyChild<ShapeNode<OutlineProps>>(ctx);
			forwardHandlers(changed, ctx, curve);
			if (needsRebuild(changed)) {
				curve.set(
					"outline",
					ellipseOutline(
						find(ctx.props),
						requireCoords(ctx, name),
						ctx.props.samples,
					),
				);
			}
			return undefined;
		},
	});
}

/**
 * The ellipse of a bivariate normal's contour in data units: centred on
 * `mean`, its axes along the covariance's eigenvectors, its semi-axes `sigmas`
 * standard deviations (or the radius holding `probability` of the mass). A
 * singular covariance draws a segment. Must be inside a coordinate system.
 *
 * @example
 * ```ts
 * import { axes, covarianceEllipse, createScene } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const plot = scene.add(
 * 	axes.create({ xRange: [-4, 4, 1], yRange: [-4, 4, 1], width: 6, height: 6 }),
 * );
 * plot.add(
 * 	covarianceEllipse.create({
 * 		mean: { x: 1, y: 0 },
 * 		covariance: [[2, 1], [1, 1]],
 * 		probability: 0.95,
 * 	}),
 * );
 * ```
 *
 * @see {@link quadraticEllipse}
 * @category Coordinate systems & graphs
 */
export const covarianceEllipse = defineMatrixEllipse<CovarianceEllipseProps>(
	"CovarianceEllipse",
	{
		mean: { invalidates: Invalidate.UPDATE },
		covariance: { invalidates: Invalidate.UPDATE },
		sigmas: { default: 1, invalidates: Invalidate.UPDATE },
		probability: { invalidates: Invalidate.UPDATE },
	},
	(props) => ellipseFromCovariance(props),
);

/**
 * The level set `(x − c)ᵀ A (x − c) = level` in data units, an ellipse when
 * `A` is positive definite (and nothing otherwise). The long axis lies along
 * the eigenvector of the smaller eigenvalue. Must be inside a coordinate system.
 *
 * @example
 * ```ts
 * import { axes, createScene, quadraticEllipse } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const plot = scene.add(
 * 	axes.create({ xRange: [-3, 3, 1], yRange: [-3, 3, 1], width: 6, height: 6 }),
 * );
 * plot.add(quadraticEllipse.create({ matrix: [[2, 0.5], [0.5, 1]], level: 4 }));
 * ```
 *
 * @see {@link covarianceEllipse}
 * @category Coordinate systems & graphs
 */
export const quadraticEllipse = defineMatrixEllipse<QuadraticEllipseProps>(
	"QuadraticEllipse",
	{
		center: { invalidates: Invalidate.UPDATE },
		matrix: { invalidates: Invalidate.UPDATE },
		level: { default: 1, invalidates: Invalidate.UPDATE },
	},
	(props) => ellipseFromQuadraticForm(props),
);
