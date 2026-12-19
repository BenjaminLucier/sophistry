/**
 * `linearImage`: what a matrix does to a figure. The unit circle becomes an
 * ellipse whose semi-axes are the singular values, the unit square a
 * parallelogram spanned by the images of î and ĵ, and any list of points
 * moves with the map. Everything is computed in data units and mapped through
 * the enclosing plane.
 */

import type { Matrix, MatrixInput, Point } from "../geometry/index.js";
import {
	applyToPoint,
	asMatrix,
	IDENTITY,
	singularValueDecomposition,
} from "../geometry/index.js";
import { Invalidate } from "../scene/context.js";
import type { ShapeProps } from "../scene/shape.js";
import type { CartesianCoordinateSystem } from "./coords.js";
import { defineOutlineComposite } from "./outline-composite.js";

/**
 * What {@link linearImage} draws the image of: the unit circle, the unit
 * square, or the given points.
 *
 * @category Coordinate systems & graphs
 */
export type LinearImageSource = "unitCircle" | "unitSquare" | readonly Point[];

const DEFAULT_SAMPLES = 180;

/** The unit square's corners, counter-clockwise from the origin. */
const UNIT_SQUARE: readonly Point[] = [
	{ x: 0, y: 0 },
	{ x: 1, y: 0 },
	{ x: 1, y: 1 },
	{ x: 0, y: 1 },
];

/**
 * The image of a figure under a map, as points in data units.
 *
 * The unit circle is sampled in the frame of its own principal axes (the right
 * singular vectors), so the longest and shortest points of the ellipse are
 * always among the samples and `samples` that is a multiple of four hits
 * both axes' ends.
 *
 * @param matrix - The map (its translation moves the image).
 * @param of - `"unitCircle"`, `"unitSquare"`, or points to map.
 * @param samples - Points on the circle.
 * @returns The mapped points: a closed ring for the circle and the square.
 *
 * @example
 * ```ts
 * import { linearImagePoints } from "@sophistry/core";
 * import { linearMap } from "@sophistry/core/geometry";
 *
 * const ring = linearImagePoints(linearMap([[3, 0], [0, 1]]), "unitCircle");
 * // an ellipse 3 wide by 1 tall, as 180 points
 * ```
 *
 * @category Coordinate systems & graphs
 */
export function linearImagePoints(
	matrix: Matrix,
	of: LinearImageSource,
	samples: number = DEFAULT_SAMPLES,
): Point[] {
	if (of === "unitSquare") {
		return UNIT_SQUARE.map((corner) => applyToPoint(matrix, corner));
	}
	if (of !== "unitCircle")
		return of.map((point) => applyToPoint(matrix, point));
	const { angleIn } = singularValueDecomposition(matrix);
	const count = Math.max(3, Math.round(samples));
	const out: Point[] = [];
	for (let i = 0; i < count; i++) {
		const theta = angleIn + (2 * Math.PI * i) / count;
		out.push(applyToPoint(matrix, { x: Math.cos(theta), y: Math.sin(theta) }));
	}
	return out;
}

/**
 * Props for {@link linearImage}: any shape prop (`stroke`, `fill`,
 * `fillOpacity`, `progress`, ...), plus what to map and how.
 *
 * @category Coordinate systems & graphs
 */
export interface LinearImageProps extends ShapeProps {
	/**
	 * The map: a {@link Matrix} or rows `[[a, b], [c, d]]`. Bind a `Readable`
	 * to animate the image.
	 * @default the identity
	 */
	matrix?: MatrixInput;
	/**
	 * What to map: `"unitCircle"` (an ellipse), `"unitSquare"` (a
	 * parallelogram), or points in data units.
	 * @default "unitCircle"
	 */
	of?: LinearImageSource;
	/**
	 * Join the last point back to the first, so the outline can be filled.
	 * Defaults to true for the circle and the square and false for points.
	 */
	closed?: boolean;
	/**
	 * Points on the circle.
	 * @default 180
	 */
	samples?: number;
}

/**
 * The image of the unit circle, the unit square or a set of points under a
 * matrix, in data units. Inside a `numberPlane` or `axes`; the usual shape
 * props style it (`stroke`, `fill`, `fillOpacity`, `progress`).
 *
 * The ellipse's semi-axes are the matrix's singular values, along its left
 * singular vectors: `singularValueDecomposition` says where, and a `Readable`
 * matrix animates the picture.
 *
 * @example
 * ```ts
 * import { createScene, linearImage, numberPlane } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.add(
 * 	numberPlane.create({
 * 		xRange: [-4, 4, 1],
 * 		yRange: [-3, 3, 1],
 * 		width: 8,
 * 		height: 6,
 * 		children: [linearImage.create({ matrix: [[2, 1], [0, 1]], of: "unitCircle" })],
 * 	}),
 * );
 * ```
 *
 * @see {@link lattice}
 * @see {@link singularValueDecomposition}
 * @category Coordinate systems & graphs
 */
export const linearImage = defineOutlineComposite<LinearImageProps>(
	"LinearImage",
	{
		matrix: { invalidates: Invalidate.UPDATE },
		of: { default: "unitCircle", invalidates: Invalidate.UPDATE },
		closed: { invalidates: Invalidate.UPDATE },
		samples: { default: DEFAULT_SAMPLES, invalidates: Invalidate.UPDATE },
	},
	(props, coords: CartesianCoordinateSystem) => {
		const of = props.of ?? "unitCircle";
		const matrix =
			props.matrix === undefined ? IDENTITY : asMatrix(props.matrix);
		const ring = linearImagePoints(matrix, of, props.samples);
		const closed = props.closed ?? typeof of === "string";
		return {
			polylines: [ring.map((point) => coords.coordsToPoint(point.x, point.y))],
			closed,
		};
	},
	(theme) => ({
		stroke: theme.palette.series[1 % theme.palette.series.length] as string,
		strokeWidth: 0.04,
	}),
);
