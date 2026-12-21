/**
 * The shared shape prop vocabulary: styling, transform, reveal, draw-in and
 * interaction props, their descriptor and the instanceable key set.
 */

import type { Point } from "../geometry/index.js";
import type { InteractionProps } from "../interact/types.js";
import type { StrokeAlongInput } from "../spec/bake.js";
import type { PaintSpec } from "../spec/gradient.js";
import type { Placement } from "../spec/layout.js";
import type { Easing } from "../tween/easing.js";
import { Invalidate } from "./context.js";
import { interactionProps } from "./interaction-props.js";
import type { PropsDescriptor } from "./types.js";

/**
 * How a shape draws itself on when it first appears; see {@link ShapeProps.drawIn}.
 *
 * @category Scene graph
 */
export interface DrawInOptions {
	/**
	 * Seconds of clock time the stroke takes to draw.
	 * @default 1
	 */
	duration?: number;
	/**
	 * Seconds to wait, with nothing drawn, before the stroke starts.
	 * @default 0
	 */
	delay?: number;
	/**
	 * Easing curve name or function.
	 * @default `"linear"`
	 */
	easing?: Easing;
}

/**
 * Styling, transform and interaction props every shape accepts, on top of its
 * own geometry props. Lengths are scene units and angles radians; unset colours
 * come from the theme.
 *
 * @see {@link https://sophistry.dev/reference/shapes/#shared-props}
 * @category Extending
 */
export interface ShapeProps extends InteractionProps {
	/**
	 * Outline paint: a colour, a gradient (`linearGradient`, `radialGradient`,
	 * `sheen`) or `"none"`. Defaults to the theme foreground.
	 */
	stroke?: PaintSpec;
	/** Outline thickness. Defaults to the theme's stroke width. */
	strokeWidth?: number;
	/** Interior paint, like `stroke`. Only closed shapes show it. Defaults to none. */
	fill?: PaintSpec;
	/**
	 * Colours spread along the outline by arc length (often a `colorRamp`), for a
	 * path that changes colour as it goes; a gradient `stroke` runs along a
	 * straight axis instead. Pass `{ colors, scope: "polyline" }` to restart on
	 * each polyline.
	 * @see {@link https://sophistry.dev/gallery/gradients-and-strokes/}
	 */
	strokeAlong?: StrokeAlongInput;
	/**
	 * Opacity, 0..1, multiplied with enclosing groups'.
	 * @default 1
	 */
	opacity?: number;
	/**
	 * Opacity of the fill alone, 0..1, on top of `opacity`.
	 * @default 1
	 */
	fillOpacity?: number;
	/**
	 * Opacity of the outline alone, 0..1, on top of `opacity`: a faint stroke
	 * round a solid fill, or the reverse with `fillOpacity`.
	 * @default 1
	 */
	strokeOpacity?: number;
	/** Dash pattern, alternating ink and gap lengths, e.g. `[0.2, 0.1]`. Defaults to solid. */
	dash?: number[];
	/**
	 * Where in the `dash` pattern the stroke starts.
	 * @default 0
	 */
	dashOffset?: number;
	/**
	 * How stroke ends are capped.
	 * @default `"round"`
	 */
	lineCap?: CanvasLineCap;
	/**
	 * How stroke corners are joined.
	 * @default `"round"`
	 */
	lineJoin?: CanvasLineJoin;
	/**
	 * Arc-length reveal, 0..1: the fraction of the outline drawn. `draw()` and
	 * `erase()` drive it.
	 * @default 1
	 */
	progress?: number;
	/**
	 * Draws the outline on when the shape first appears: the first time it has
	 * something to paint (after a TeX formula is typeset, or when `visible`
	 * first turns true). `true` draws over one second; an object sets
	 * `duration`, `delay` and `easing`. It multiplies into `progress`, so both
	 * can be bound, and it follows the scene's clock and reduced motion (a
	 * reduced run is drawn at once). Read when the shape first appears; later
	 * changes do not replay it.
	 * @default false
	 */
	drawIn?: boolean | DrawInOptions;
	/**
	 * Paint order; higher draws later. Ties paint in tree order.
	 * @default 0
	 */
	zIndex?: number;
	/**
	 * `false` removes the shape from the frame entirely.
	 * @default true
	 */
	visible?: boolean;
	/**
	 * A `Placement` from a layout helper (`nextTo`, `arrange`, ...); adds to
	 * `x`/`y`.
	 */
	place?: Placement;
	/**
	 * Horizontal translation, applied on top of any enclosing `group`.
	 * @default 0
	 */
	x?: number;
	/**
	 * Vertical translation (up is positive on a y-up stage).
	 * @default 0
	 */
	y?: number;
	/** Rotation about `origin` in radians; positive is counter-clockwise on a y-up stage. */
	rotation?: number;
	/**
	 * Uniform scale about `origin`.
	 * @default 1
	 */
	scale?: number;
	/** Pivot for rotation/scale. Defaults to the shape's centre. */
	origin?: Point;
}

/**
 * Descriptor entries for every {@link ShapeProps} key, each invalidating the
 * cheapest stage that is right: paints `STYLE`, placement `TRANSFORM`,
 * `progress`/`zIndex`/`visible` `SPEC`, interaction props the interaction
 * record. Spread it into a shape's own descriptor:
 *
 * ```ts
 * props: { ...shapeProps, radius: { invalidates: Invalidate.GEOMETRY, instanceable: true } }
 * ```
 *
 * @category Extending
 */
export const shapeProps: PropsDescriptor<ShapeProps, ShapeInstanceable> =
	Object.freeze({
		...interactionProps,
		stroke: { invalidates: Invalidate.STYLE, instanceable: true },
		strokeWidth: { invalidates: Invalidate.STYLE, instanceable: true },
		fill: { invalidates: Invalidate.STYLE, instanceable: true },
		strokeAlong: { invalidates: Invalidate.STYLE },
		opacity: { default: 1, invalidates: Invalidate.STYLE, instanceable: true },
		fillOpacity: {
			default: 1,
			invalidates: Invalidate.STYLE,
			instanceable: true,
		},
		strokeOpacity: { default: 1, invalidates: Invalidate.STYLE },
		dash: { invalidates: Invalidate.STYLE },
		dashOffset: {
			default: 0,
			invalidates: Invalidate.STYLE,
			instanceable: true,
		},
		lineCap: { default: "round", invalidates: Invalidate.STYLE },
		lineJoin: { default: "round", invalidates: Invalidate.STYLE },
		progress: { default: 1, invalidates: Invalidate.SPEC, instanceable: true },
		drawIn: { invalidates: Invalidate.NONE },
		zIndex: { default: 0, invalidates: Invalidate.SPEC },
		visible: { default: true, invalidates: Invalidate.SPEC },
		place: { invalidates: Invalidate.TRANSFORM },
		x: { default: 0, invalidates: Invalidate.TRANSFORM, instanceable: true },
		y: { default: 0, invalidates: Invalidate.TRANSFORM, instanceable: true },
		rotation: {
			default: 0,
			invalidates: Invalidate.TRANSFORM,
			instanceable: true,
		},
		scale: {
			default: 1,
			invalidates: Invalidate.TRANSFORM,
			instanceable: true,
		},
		origin: { invalidates: Invalidate.TRANSFORM },
	});

/**
 * The {@link ShapeProps} keys `shapeProps` marks `instanceable`: what every
 * shape lets `instances()` drive per item. A shape declaring its own
 * instanceable keys adds to it:
 * `defineShape<LineProps, ShapeInstanceable | "from" | "to">(...)`.
 *
 * `progress` is each item's arc-length reveal (as on a single shape): shared
 * by every item in `instances()`'s `shared`, per item as a channel. See
 * `instances`.
 *
 * @category Extending
 */
export type ShapeInstanceable =
	| "stroke"
	| "strokeWidth"
	| "fill"
	| "opacity"
	| "fillOpacity"
	| "dashOffset"
	| "progress"
	| "x"
	| "y"
	| "rotation"
	| "scale";
