/**
 * The shape definition contract: clipping areas, instance marks and the
 * options `defineShape` reads to build a shape's outline and style.
 */

import type { Point, Polyline } from "../geometry/index.js";
import type { ShapeGeometry } from "../spec/bake.js";
import type { Theme } from "../themes/types.js";
import type { ShapeProps } from "./shape-props.js";
import type { PositionMap, PropsDescriptor } from "./types.js";

/**
 * A region a shape is cut to, in its own space: closed rings (see
 * {@link ShapeOptions.extent}).
 *
 * @category Extending
 */
export interface ShapeArea {
	readonly rings: readonly Polyline[];
}

/**
 * Options for {@link defineShape}.
 *
 * @typeParam P - The shape's props.
 * @typeParam I - The props declared instanceable (see `Definition`).
 *
 * @category Extending
 */
export interface ShapeOptions<P extends ShapeProps, I extends keyof P = never> {
	/** PascalCase display and codegen name (`"Circle"`). */
	name: string;
	/** One entry per prop: `...shapeProps` plus the shape's own. */
	props: PropsDescriptor<P, I>;
	/**
	 * The untransformed outline in the shape's own units, from the props it
	 * reads (unset props are absent: apply their defaults here). Reruns only
	 * when a prop invalidating `Invalidate.GEOMETRY` changes, and only once
	 * something needs the outline. It may return a `Promise` (a font, a worker
	 * result): the shape is left out of the frame until the first one
	 * resolves, and a newer request supersedes an older one.
	 */
	geometry: (props: Readonly<P>) => ShapeGeometry | Promise<ShapeGeometry>;
	/**
	 * Where the outline sits, read on its own: the shape's position prop (a
	 * circle's `center`). With it `geometry` can build the outline about the
	 * origin and depend only on its size, so moving the shape never reruns it:
	 * the move is a new matrix. Give its prop `Invalidate.TRANSFORM`. Wins over
	 * `ShapeGeometry.offset`.
	 */
	offset?: (props: Readonly<P>) => Point | undefined;
	/**
	 * Which props are positions: returns `props` with each one (a `center`, a
	 * line's ends, a polygon's points) passed through `map`. Called, inside a
	 * data space (an `axes`), before `geometry`, `offset` and `styleProps`
	 * read the props, so they see positions in scene units and everything
	 * else (radius, stroke width) as written. Give every position prop
	 * `Invalidate.GEOMETRY` or `Invalidate.TRANSFORM` as usual: a changed
	 * mapping reruns both.
	 */
	positions?: (props: Readonly<P>, map: PositionMap) => Readonly<P>;
	/**
	 * For a shape that reaches as far as the area it is drawn in (a line that
	 * runs on past both ends of a clip): returns `props` with that reach
	 * resolved against `area`. Called after `positions`, before `geometry`,
	 * `offset` and `styleProps` read the props, with the regions the shape is
	 * clipped to (an `axes`' plotting area, a clipping `group`) in the
	 * shape's own space; with no clip, the scene's visible frame. Return
	 * `props` itself when nothing was resolved. Give the props it reads
	 * `Invalidate.GEOMETRY`: a changed area (a resized or moved clip, a
	 * panned camera) reruns `geometry`. The shape's own `x`, `y`, `rotation`
	 * and `scale` are not part of `area`.
	 */
	extent?: (props: Readonly<P>, area: readonly ShapeArea[]) => Readonly<P>;
	/**
	 * The props the style is baked from, when a shape derives a paint from
	 * its other props or the theme (an arrow fills a closed tip with its
	 * stroke colour, a dot paints its one `color`). Reruns whenever the style
	 * is rebuilt (a `Invalidate.STYLE` prop or the theme changed), so give every
	 * prop it reads `Invalidate.STYLE`. Defaults to the props as set.
	 */
	styleProps?: (props: Readonly<P>, theme: Theme) => Readonly<ShapeProps>;
	/**
	 * How `instances()` may draw an item of this shape as a batched `circle`
	 * or `rect` mark (the renderer's fastest path): the disc or box the
	 * outline *is*, about the origin of `geometry`'s units (placed by
	 * `offset`), or null when these props make something else (a rounded
	 * rect). Give it only when the outline is exactly that disc or box.
	 * Without it, instanced items are drawn as their outlines.
	 */
	instanceMark?: (props: Readonly<P>) => InstanceMark | null;
}

/**
 * What a shape's {@link ShapeOptions.instanceMark} returns: an item drawn as a
 * disc of `radius` or an axis-aligned box of `halfWidth` by `halfHeight`,
 * centred on the origin of the shape's own units.
 *
 * @example
 * ```ts
 * import { defineShape, type ShapeProps, shapeProps, Invalidate } from "@sophistry/core";
 * import { circlePolyline } from "@sophistry/core/geometry";
 *
 * interface DiscProps extends ShapeProps {
 * 	radius: number;
 * }
 *
 * export const disc = defineShape<DiscProps>({
 * 	name: "Disc",
 * 	props: { ...shapeProps, radius: { default: 1, invalidates: Invalidate.GEOMETRY } },
 * 	geometry: (props) => ({ closed: true, polylines: [circlePolyline(0, 0, props.radius)] }),
 * 	instanceMark: (props) => ({ kind: "circle", radius: props.radius }),
 * });
 * ```
 *
 * @category Instancing
 */
export type InstanceMark =
	| { kind: "circle"; radius: number }
	| { kind: "rect"; halfWidth: number; halfHeight: number };
