/**
 * `mapView`: a map `f: ℝ² → ℝ²` as two planes side by side. The left plane
 * (the domain) holds the inputs, the right plane (the codomain) their images.
 * Each image follows its input, so dragging a point on the left moves its
 * image on the right. A thin composite: two `numberPlane`s, the points and
 * outlines inside them, and an arrow between.
 */

import type { ColorInput } from "../color/index.js";
import type { MatrixInput, Point, Range } from "../geometry/index.js";
import { applyToPoint, asMatrix } from "../geometry/index.js";
import { draggable } from "../interact/drag.js";
import type { Readable, Track } from "../reactive/index.js";
import { derive, isReadable } from "../reactive/index.js";
import type { CompositeContext } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import { text } from "../scene/text.js";
import type { SceneNode } from "../scene/types.js";
import { dot } from "../shapes/dot.js";
import { arrow } from "../shapes/line.js";
import { polygon } from "../shapes/polygon.js";
import { lattice } from "./lattice.js";
import type { NumberPlaneProps } from "./number-plane.js";
import { numberPlane } from "./number-plane.js";

/**
 * The map of a {@link mapView}: a matrix (or rows), or any function from an
 * input point to its image, both in data units.
 *
 * @category Coordinate systems & graphs
 */
export type MapInput = MatrixInput | ((point: Point) => Point);

/**
 * The ranges of one panel of a {@link mapView}.
 *
 * @category Coordinate systems & graphs
 */
export interface PanelRanges {
	/** Data range of x. */
	xRange: Range;
	/** Data range of y. */
	yRange: Range;
}

/**
 * Props for {@link mapView}.
 *
 * @category Coordinate systems & graphs
 */
export interface MapViewProps {
	/**
	 * The map. A matrix (or rows `[[a, b], [c, d]]`) or a function of a point.
	 * Bind a `Readable` to animate it: the images follow.
	 */
	map: MapInput;
	/**
	 * Ranges of the left plane.
	 * @default { xRange: [-3, 3, 1], yRange: [-3, 3, 1] }
	 */
	domain?: PanelRanges;
	/**
	 * Ranges of the right plane.
	 * @default { xRange: [-3, 3, 1], yRange: [-3, 3, 1] }
	 */
	codomain?: PanelRanges;
	/**
	 * Width of each plane's plotting area, in scene units.
	 * @default 4.5
	 */
	width?: number;
	/**
	 * Height of each plane's plotting area, in scene units.
	 * @default 4.5
	 */
	height?: number;
	/**
	 * Space between the planes, where the arrow goes.
	 * @default 1.6
	 */
	gap?: number;
	/** Centre of the pair. Defaults to the origin. */
	center?: Point;
	/**
	 * Input points. A `Track` is draggable (see `draggable`) and its image
	 * follows it; a plain point stays where it is.
	 */
	points?: readonly (Point | Track<Point>)[];
	/**
	 * Input polygons, each a list of vertices in the domain. Their images are
	 * drawn in the codomain, through `map` edge by edge.
	 */
	shapes?: readonly (readonly Point[])[];
	/**
	 * Let a `Track` point be dragged.
	 * @default true
	 */
	draggable?: boolean;
	/**
	 * Draw the images of the integer grid in the codomain. Needs a matrix.
	 * @default false
	 */
	imageGrid?: boolean;
	/**
	 * Interior points added along each polygon edge before it is mapped, so a
	 * curved image bends. A matrix needs none.
	 * Defaults to 0 for a matrix and 24 for a function.
	 */
	edgeSamples?: number;
	/** Text on the arrow between the planes. */
	mapLabel?: string;
	/** Colour of the points and shapes; defaults to the theme's series colours in turn. */
	pointColors?: readonly ColorInput[];
	/**
	 * Radius of a point's dot, in scene units.
	 * @default 0.11
	 */
	pointRadius?: number;
	/** Paint order; higher draws later. */
	zIndex?: number;
	/** Set to false to hide the view. */
	visible?: boolean;
	/** Nodes drawn in the domain plane, in its data units. */
	children?: readonly SceneNode[];
}

const DEFAULT_RANGES: PanelRanges = {
	xRange: [-3, 3, 1],
	yRange: [-3, 3, 1],
};

/** The map as a function of a point. */
export function mapFunction(map: MapInput): (point: Point) => Point {
	if (typeof map === "function") return map;
	const matrix = asMatrix(map);
	return (point) => applyToPoint(matrix, point);
}

/**
 * The image of a polygon under `f`: each edge cut into `samples + 1` pieces
 * first, so a curved image bends.
 *
 * @param vertices - The polygon's vertices.
 * @param f - The map.
 * @param samples - Interior points added per edge.
 * @returns The image's vertices.
 *
 * @category Coordinate systems & graphs
 */
export function mapPolygon(
	vertices: readonly Point[],
	f: (point: Point) => Point,
	samples = 0,
): Point[] {
	const out: Point[] = [];
	const count = vertices.length;
	for (let i = 0; i < count; i++) {
		const from = vertices[i] as Point;
		const to = vertices[(i + 1) % count] as Point;
		for (let s = 0; s <= samples; s++) {
			const t = s / (samples + 1);
			out.push(
				f({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }),
			);
		}
	}
	return out;
}

const isTrack = (value: unknown): value is Track<Point> =>
	isReadable(value) && typeof (value as Track<Point>).set === "function";

/** What a view keeps between updates. */
interface ViewState {
	left: ReturnType<typeof numberPlane.create>;
	right: ReturnType<typeof numberPlane.create>;
	arrow: ReturnType<typeof arrow.create>;
	label: ReturnType<typeof text.create> | null;
}

const states = new WeakMap<object, ViewState>();

function planeProps(
	ranges: PanelRanges | undefined,
	props: Readonly<MapViewProps>,
	side: -1 | 1,
): NumberPlaneProps {
	const width = props.width ?? 4.5;
	const center = props.center ?? { x: 0, y: 0 };
	const offset = (width + (props.gap ?? 1.6)) / 2;
	const given = ranges ?? DEFAULT_RANGES;
	return {
		xRange: given.xRange,
		yRange: given.yRange,
		width,
		height: props.height ?? 4.5,
		center: { x: center.x + side * offset, y: center.y },
		zIndex: props.zIndex,
		visible: props.visible,
	};
}

function colorOf(
	props: Readonly<MapViewProps>,
	theme: CompositeContext<MapViewProps>["theme"],
	index: number,
): ColorInput {
	const given = props.pointColors;
	if (given && given.length > 0)
		return given[index % given.length] as ColorInput;
	const series = theme.palette.series;
	return series[index % series.length] as string;
}

/** The two panels' contents for the current props. */
function contents(ctx: CompositeContext<MapViewProps>) {
	const props = ctx.props;
	const f = mapFunction(props.map);
	const mapped = derive(ctx.prop("map"), mapFunction);
	const radius = props.pointRadius ?? 0.11;
	const samples =
		props.edgeSamples ?? (typeof props.map === "function" ? 24 : 0);
	const canDrag = props.draggable !== false;

	const inputs = ctx.list("inputs", props.points ?? [], {
		key: (_point, index) => index,
		create: (point, index) => dot.create(dotProps(point, index, false)),
		update: (node, point, index) =>
			node.update(dotProps(point, index, false) as never),
	});
	const images = ctx.list("images", props.points ?? [], {
		key: (_point, index) => index,
		create: (point, index) => dot.create(dotProps(point, index, true)),
		update: (node, point, index) =>
			node.update(dotProps(point, index, true) as never),
	});

	function dotProps(
		point: Point | Track<Point>,
		index: number,
		image: boolean,
	) {
		const color = colorOf(props, ctx.theme, index);
		if (image) {
			const center: Point | Readable<Point> = isReadable(point)
				? derive([point as Readable<Point>, mapped], (p, g) => g(p))
				: f(point as Point);
			return { center, radius, color, zIndex: 3 };
		}
		return {
			center: point as Point,
			radius,
			color,
			zIndex: 3,
			...(canDrag && isTrack(point)
				? { ...draggable(point), label: `Input point ${index + 1}` }
				: {}),
		};
	}

	const input = ctx.list("inputShapes", props.shapes ?? [], {
		key: (_shape, index) => index,
		create: (shape, index) => polygon.create(shapeProps(shape, index, false)),
		update: (node, shape, index) =>
			node.update(shapeProps(shape, index, false) as never),
	});
	const output = ctx.list("outputShapes", props.shapes ?? [], {
		key: (_shape, index) => index,
		create: (shape, index) => polygon.create(shapeProps(shape, index, true)),
		update: (node, shape, index) =>
			node.update(shapeProps(shape, index, true) as never),
	});

	function shapeProps(shape: readonly Point[], index: number, image: boolean) {
		const color = colorOf(props, ctx.theme, index);
		return {
			points: image ? mapPolygon(shape, f, samples) : [...shape],
			stroke: color,
			fill: color,
			fillOpacity: 0.18,
			strokeWidth: 0.035,
			zIndex: 2,
		};
	}

	const grid =
		props.imageGrid && typeof props.map !== "function"
			? [lattice.create({ matrix: props.map, strokeWidth: 0.02, opacity: 0.7 })]
			: [];

	return {
		domain: [...ctx.children, ...input, ...inputs],
		codomain: [...grid, ...output, ...images],
	};
}

function build(ctx: CompositeContext<MapViewProps>): SceneNode[] {
	const props = ctx.props;
	const { domain, codomain } = contents(ctx);
	let state = states.get(ctx.node);
	const gap = props.gap ?? 1.6;
	const center = props.center ?? { x: 0, y: 0 };
	const arrowProps = {
		from: { x: center.x - gap / 2 + 0.2, y: center.y },
		to: { x: center.x + gap / 2 - 0.2, y: center.y },
		stroke: ctx.theme.palette.muted,
		tipFill: ctx.theme.palette.muted,
		strokeWidth: 0.04,
		visible: props.visible,
	};
	const labelProps = {
		text: props.mapLabel ?? "",
		x: center.x,
		y: center.y + 0.35,
		color: ctx.theme.palette.muted,
		fontSize: 0.34,
		visible: props.visible,
	};
	if (!state) {
		state = {
			left: numberPlane.create({
				...planeProps(props.domain, props, -1),
				children: domain,
			}),
			right: numberPlane.create({
				...planeProps(props.codomain, props, 1),
				children: codomain,
			}),
			arrow: arrow.create(arrowProps),
			label: null,
		};
		states.set(ctx.node, state);
	} else {
		state.left.update({
			...planeProps(props.domain, props, -1),
			children: domain,
		} as never);
		state.right.update({
			...planeProps(props.codomain, props, 1),
			children: codomain,
		} as never);
		state.arrow.update(arrowProps as never);
	}
	if (props.mapLabel) {
		if (state.label) state.label.update(labelProps as never);
		else state.label = text.create(labelProps);
	} else if (state.label) {
		state.label.dispose();
		state.label = null;
	}
	return [
		state.left,
		state.right,
		state.arrow,
		...(state.label ? [state.label] : []),
	];
}

/**
 * A map `f: ℝ² → ℝ²` as a domain plane and a codomain plane: inputs on the
 * left, their images on the right, and an arrow between. Give `points` as
 * tracks and each can be dragged on the left, its image following on the
 * right; give `shapes` and their images are drawn through the map; give a
 * matrix and `imageGrid` and the grid's image shows too. `children` land in the
 * domain plane, in its data units.
 *
 * It is two `numberPlane`s and the nodes in them, so everything a plane
 * takes (ranges, a `lattice`, a `linearImage`) works the same way.
 *
 * @example
 * ```ts
 * import { createScene, mapView, trackPoint } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body, units: 12 });
 * const input = trackPoint(1, 1);
 * scene.add(
 * 	mapView.create({
 * 		map: [[1, 1], [0, 1]],
 * 		points: [input],
 * 		shapes: [[{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]],
 * 		mapLabel: "A",
 * 	}),
 * );
 * ```
 *
 * @see {@link lattice}
 * @see {@link linearImage}
 * @category Coordinate systems & graphs
 */
export const mapView = defineComposite<MapViewProps>({
	name: "MapView",
	props: {
		map: { invalidates: Invalidate.UPDATE },
		domain: { invalidates: Invalidate.UPDATE },
		codomain: { invalidates: Invalidate.UPDATE },
		width: { default: 4.5, invalidates: Invalidate.UPDATE },
		height: { default: 4.5, invalidates: Invalidate.UPDATE },
		gap: { default: 1.6, invalidates: Invalidate.UPDATE },
		center: { invalidates: Invalidate.UPDATE },
		points: { invalidates: Invalidate.UPDATE },
		shapes: { invalidates: Invalidate.UPDATE },
		draggable: { default: true, invalidates: Invalidate.UPDATE },
		imageGrid: { default: false, invalidates: Invalidate.UPDATE },
		edgeSamples: { invalidates: Invalidate.UPDATE },
		mapLabel: { invalidates: Invalidate.UPDATE },
		pointColors: { invalidates: Invalidate.UPDATE },
		pointRadius: { default: 0.11, invalidates: Invalidate.UPDATE },
		zIndex: { invalidates: Invalidate.UPDATE },
		visible: { default: true, invalidates: Invalidate.UPDATE },
		children: { kind: "children", invalidates: Invalidate.UPDATE },
	},
	setup: build,
	update: (_changed, ctx) => build(ctx),
});
