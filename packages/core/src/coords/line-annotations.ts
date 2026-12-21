import type { Point } from "../geometry/index.js";
import type { CompositeContext } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { ShapeProps } from "../scene/shape.js";
import type { PropsDescriptor, SceneNode } from "../scene/types.js";
import { dot } from "../shapes/dot.js";
import { forwardProps, rawProp, shapeKeysWithout } from "../shapes/forward.js";
import { dashedLine, line } from "../shapes/line.js";
import { flatColor } from "../spec/gradient.js";
import type { Vec2 } from "../spec/layout.js";
import { DOWN, RIGHT } from "../spec/layout.js";
import type { ColorSpec } from "../themes/roles.js";
import type { CoordinateSystem } from "./coords.js";
import { requireCoords } from "./coords.js";
import { angleOfTangent, inputToGraphPoint } from "./graph-math.js";
import type { LabelContent } from "./label-content.js";
import { labelBindings, labelSlot } from "./label-content.js";
import { forwardedShapeProps, needsRebuild } from "./outline-shape.js";
import { forwardHandlersToChildren, optional } from "./plot-helpers.js";

const DEFAULT_LINE_STROKE_WIDTH = 0.03;
const DEFAULT_LABEL_FONT_SIZE = 0.28;
const DEFAULT_LABEL_GAP = 0.14;
const DEFAULT_DX = 0.5;

/**
 * What both drop-line composites ({@link verticalLineToGraph}, {@link horizontalLineToGraph}) take.
 *
 * @category Coordinate systems & graphs
 */
export interface LineToGraphProps extends Omit<ShapeProps, "label"> {
	/** The curve, in data coordinates. */
	function: (x: number) => number;
	/** The input (data units) the line is dropped from; the curve point is `(x, f(x))`. */
	x: number;
	/** Draw it solid instead of dashed. */
	solid?: boolean;
	/** Passed to `dashedLine`. */
	dashRatio?: number;
	/** Passed to `dashedLine`. */
	dashCount?: number;
	/** Passed to `dashedLine`. */
	dashLength?: number;
	/** A marker where the line meets the curve. */
	dot?: boolean;
	/** Marker radius. Defaults to the `dot` default. */
	dotRadius?: number;
	/**
	 * A caption at the axis end: plain text, or a scene node (a `mathTex`)
	 * that is placed beside the foot.
	 */
	label?: LabelContent;
	/**
	 * Caption font size.
	 * @default 0.28
	 */
	labelFontSize?: number;
	/**
	 * Gap between the axis end and the caption.
	 * @default 0.14
	 */
	labelGap?: number;
	/**
	 * Which side of the foot the caption sits on. Defaults to below (vertical line) or right
	 * (horizontal line).
	 */
	labelDirection?: Vec2;
}

/**
 * The drop lines' descriptor. `x` is the shape props' placement offset
 * there; here it is the input, so it is not forwarded.
 */
const lineToGraphProps: PropsDescriptor<LineToGraphProps> = {
	...forwardedShapeProps,
	// Read for the line's and the marker's defaults, so not forwarded as is.
	stroke: { invalidates: Invalidate.UPDATE },
	strokeWidth: { invalidates: Invalidate.UPDATE },
	function: { invalidates: Invalidate.UPDATE },
	x: { invalidates: Invalidate.UPDATE },
	solid: { default: false, invalidates: Invalidate.UPDATE },
	dashRatio: { invalidates: Invalidate.UPDATE },
	dashCount: { invalidates: Invalidate.UPDATE },
	dashLength: { invalidates: Invalidate.UPDATE },
	dot: { default: false, invalidates: Invalidate.UPDATE },
	dotRadius: { invalidates: Invalidate.UPDATE },
	label: { invalidates: Invalidate.UPDATE },
	labelFontSize: {
		default: DEFAULT_LABEL_FONT_SIZE,
		invalidates: Invalidate.UPDATE,
	},
	labelGap: { default: DEFAULT_LABEL_GAP, invalidates: Invalidate.UPDATE },
	labelDirection: { invalidates: Invalidate.UPDATE },
};

/** Forwarded to the drop line as they are: everything but its own and the defaulted. */
const LINE_TO_GRAPH_FORWARDED = shapeKeysWithout([
	"stroke",
	"strokeWidth",
	"x",
	"label",
]);

/**
 * The shared body of the two drop lines: a dashed segment from `foot` to the
 * curve, optionally a dot on the curve and a label at the foot.
 */
function lineToGraphChildren(
	ctx: CompositeContext<LineToGraphProps>,
	foot: Point,
	head: Point,
	defaultLabelDirection: Vec2,
): SceneNode[] {
	const props = ctx.props;
	const theme = ctx.theme;
	const stroke = props.stroke ?? theme.palette.muted;
	const strokeWidth = props.strokeWidth ?? DEFAULT_LINE_STROKE_WIDTH;
	const solid = props.solid === true;

	const segment = ctx.list("line", [solid ? "solid" : "dashed"], {
		create: (kind): SceneNode => {
			const node =
				kind === "solid"
					? line.create({ from: foot, to: head })
					: dashedLine.create({ from: foot, to: head });
			forwardProps(ctx, node, LINE_TO_GRAPH_FORWARDED);
			return node;
		},
		update: () => {},
	});
	for (const node of segment) {
		const target = node as SceneNode<Record<string, unknown>>;
		target.update({ from: foot, to: head, stroke, strokeWidth });
		if (!solid) {
			target.update({
				dashRatio: props.dashRatio,
				dashCount: props.dashCount,
				dashLength: props.dashLength,
			});
		}
	}

	const marker = optional(
		ctx as CompositeContext<object>,
		"dot",
		props.dot,
		() =>
			dot.create({
				zIndex: rawProp(ctx, "zIndex"),
				opacity: rawProp(ctx, "opacity"),
				progress: rawProp(ctx, "progress"),
			}),
		(node) =>
			node.update({
				center: head,
				radius: props.dotRadius,
				color: flatColor(props.stroke, theme.palette.accent, theme),
			}),
	);

	const caption = labelSlot(ctx, props.label, {
		slot: "label",
		reason: "label",
		anchor: {
			at: foot,
			direction: props.labelDirection ?? defaultLabelDirection,
			gap: props.labelGap ?? DEFAULT_LABEL_GAP,
		},
		style: {
			fontSize: props.labelFontSize ?? DEFAULT_LABEL_FONT_SIZE,
			color: theme.palette.foreground,
		},
		bindings: labelBindings(ctx),
	});

	return [...segment, ...marker, ...caption];
}

/** A drop-line composite whose foot and head `ends` places. */
function defineLineToGraph(
	name: string,
	ends: (
		props: Readonly<LineToGraphProps>,
		coords: CoordinateSystem,
	) => { foot: Point; head: Point },
	defaultLabelDirection: Vec2,
) {
	const build = (ctx: CompositeContext<LineToGraphProps>) => {
		const { foot, head } = ends(ctx.props, requireCoords(ctx, name));
		return lineToGraphChildren(ctx, foot, head, defaultLabelDirection);
	};
	return defineComposite<LineToGraphProps>({
		name,
		props: lineToGraphProps,
		setup: build,
		update: (changed, ctx) => {
			forwardHandlersToChildren(changed, ctx);
			return needsRebuild(changed) ? build(ctx) : undefined;
		},
	});
}

/**
 * A dashed line from the x axis (as drawn) up to the curve: Manim's
 * `get_vertical_line_to_graph`, and with `label` its `get_T_label`.
 *
 * @example
 * ```ts
 * import { axes, createScene, verticalLineToGraph } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const axesNode = scene.add(
 * 	axes.create({ xRange: [-3, 3, 1], yRange: [-2, 2, 1], width: 6, height: 4 }),
 * );
 * axesNode.add(verticalLineToGraph.create({ function: (x) => x * x, x: 1.5, dot: true, label: "t" }));
 * ```
 *
 * @see {@link horizontalLineToGraph}
 * @category Coordinates and plots
 */
export const verticalLineToGraph = defineLineToGraph(
	"VerticalLineToGraph",
	(props, coords) => ({
		foot: coords.coordsToPoint(props.x, coords.crossing().y),
		head: inputToGraphPoint(coords, props.function, props.x),
	}),
	DOWN,
);

/**
 * The sibling that falls out for free: a dashed line from the y axis across to
 * the curve, still indexed by the *input* `x` rather than by a height, so the
 * two read the same at a call site.
 *
 * @example
 * ```ts
 * import { axes, createScene, horizontalLineToGraph } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const axesNode = scene.add(
 * 	axes.create({ xRange: [-3, 3, 1], yRange: [-2, 2, 1], width: 6, height: 4 }),
 * );
 * axesNode.add(horizontalLineToGraph.create({ function: (x) => x * x, x: 1.5 }));
 * ```
 *
 * @see {@link verticalLineToGraph}
 * @category Coordinates and plots
 */
export const horizontalLineToGraph = defineLineToGraph(
	"HorizontalLineToGraph",
	(props, coords) => ({
		foot: coords.coordsToPoint(coords.crossing().x, props.function(props.x)),
		head: inputToGraphPoint(coords, props.function, props.x),
	}),
	RIGHT,
);

/**
 * Props for {@link secantSlopeGroup}. Style props apply to the secant line (and the triangle legs' width).
 *
 * @category Coordinate systems & graphs
 */
export interface SecantSlopeGroupProps extends ShapeProps {
	/** The curve, in data coordinates. */
	function: (x: number) => number;
	/** The left-hand input, in data units. */
	x: number;
	/**
	 * The step in data units. Animate it towards zero and the secant becomes the tangent.
	 * @default 0.5
	 */
	dx?: number;
	/** Length of the secant. Defaults to the plot's width. */
	length?: number;
	/**
	 * The Δx / Δy legs between the two points.
	 * @default true
	 */
	triangle?: boolean;
	/**
	 * Markers on the two points.
	 * @default true
	 */
	dots?: boolean;
	/** Caption for the horizontal leg, e.g. "Δx": text or a scene node. Omitted by default. */
	dxLabel?: LabelContent;
	/** Caption for the vertical leg, e.g. "Δy": text or a scene node. Omitted by default. */
	dyLabel?: LabelContent;
	/**
	 * Caption font size.
	 * @default 0.28
	 */
	labelFontSize?: number;
	/** Colour for the legs and their labels. Defaults to the theme accent. */
	triangleStroke?: ColorSpec;
}

/** Forwarded to the secant and the legs as they are. */
const SECANT_FORWARDED = shapeKeysWithout(["stroke", "strokeWidth", "x"]);

function midpoint(a: Point, b: Point): Point {
	return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function secantChildren(
	ctx: CompositeContext<SecantSlopeGroupProps>,
): SceneNode[] {
	const props = ctx.props;
	const coords = requireCoords(ctx, "SecantSlopeGroup");
	const theme = ctx.theme;

	const dx = props.dx ?? DEFAULT_DX;
	const start = inputToGraphPoint(coords, props.function, props.x);
	const end = inputToGraphPoint(coords, props.function, props.x + dx);
	/** The right angle of the triangle: along to `x + dx`, before rising to `function`. */
	const corner = coords.coordsToPoint(props.x + dx, props.function(props.x));

	const distance = Math.hypot(end.x - start.x, end.y - start.y);
	const angle =
		distance > 0
			? Math.atan2(end.y - start.y, end.x - start.x)
			: angleOfTangent(coords, props.function, props.x);
	const area = coords.area();
	const half = (props.length ?? area.maxX - area.minX) / 2;
	const centre = midpoint(start, end);
	const secant = {
		from: {
			x: centre.x - Math.cos(angle) * half,
			y: centre.y - Math.sin(angle) * half,
		},
		to: {
			x: centre.x + Math.cos(angle) * half,
			y: centre.y + Math.sin(angle) * half,
		},
	};

	const legStroke = props.triangleStroke ?? theme.palette.accent;
	const legWidth = props.strokeWidth ?? DEFAULT_LINE_STROKE_WIDTH;
	const triangle = props.triangle !== false;
	const anyContext = ctx as CompositeContext<object>;

	const leg = (slot: string, from: Point, to: Point) =>
		optional(
			anyContext,
			slot,
			triangle,
			() => {
				const node = line.create({ from, to });
				forwardProps(ctx, node, SECANT_FORWARDED);
				return node;
			},
			(node) =>
				node.update({ from, to, stroke: legStroke, strokeWidth: legWidth }),
		);

	const legLabel = (
		slot: "dxLabel" | "dyLabel",
		content: LabelContent | undefined,
		at: Point,
		direction: Vec2,
	) =>
		labelSlot(ctx, triangle ? content : undefined, {
			slot,
			reason: slot,
			anchor: { at, direction, gap: DEFAULT_LABEL_GAP },
			style: {
				fontSize: props.labelFontSize ?? DEFAULT_LABEL_FONT_SIZE,
				color: legStroke,
			},
			bindings: labelBindings(ctx),
		});

	const secantLine = ctx.list("secant", ["secant"], {
		create: () => {
			const node = line.create({ from: secant.from, to: secant.to });
			forwardProps(ctx, node, SECANT_FORWARDED);
			return node;
		},
	});
	for (const node of secantLine) {
		node.update({
			from: secant.from,
			to: secant.to,
			stroke: props.stroke,
			strokeWidth: props.strokeWidth,
		});
	}

	const marker = (slot: string, center: Point) =>
		optional(
			anyContext,
			slot,
			props.dots !== false,
			() =>
				dot.create({
					zIndex: rawProp(ctx, "zIndex"),
					opacity: rawProp(ctx, "opacity"),
					progress: rawProp(ctx, "progress"),
				}),
			(node) =>
				node.update({
					center,
					color: flatColor(props.stroke, theme.palette.foreground, theme),
				}),
		);

	return [
		...leg("run", start, corner),
		...leg("rise", corner, end),
		...legLabel("dxLabel", props.dxLabel, midpoint(start, corner), DOWN),
		...legLabel("dyLabel", props.dyLabel, midpoint(corner, end), RIGHT),
		...secantLine,
		...marker("startDot", start),
		...marker("endDot", end),
	];
}

/**
 * The secant through `x` and `x + dx` with its Δx/Δy triangle (Manim's
 * `get_secant_slope_group`). As `dx` reaches 0 it becomes the tangent rather than
 * losing its direction.
 *
 * @example
 * ```ts
 * import { axes, createScene, secantSlopeGroup, track, valueTo } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const axesNode = scene.add(
 * 	axes.create({ xRange: [-3, 3, 1], yRange: [-2, 2, 1], width: 6, height: 4 }),
 * );
 * const dx = track(1);
 * axesNode.add(
 * 	secantSlopeGroup.create({ function: (x) => x * x, x: 1, dx, dxLabel: "Δx", dyLabel: "Δy" }),
 * );
 * scene.play(valueTo(dx, 0.01, { duration: 2 })); // the secant turns into the tangent
 * ```
 *
 * @see {@link tangent}
 * @see {@link slopeOfSecant}
 * @category Coordinates and plots
 */
export const secantSlopeGroup = defineComposite<SecantSlopeGroupProps>({
	name: "SecantSlopeGroup",
	props: {
		...forwardedShapeProps,
		stroke: { invalidates: Invalidate.UPDATE },
		strokeWidth: { invalidates: Invalidate.UPDATE },
		function: { invalidates: Invalidate.UPDATE },
		x: { invalidates: Invalidate.UPDATE },
		dx: { default: DEFAULT_DX, invalidates: Invalidate.UPDATE },
		length: { invalidates: Invalidate.UPDATE },
		triangle: { default: true, invalidates: Invalidate.UPDATE },
		dots: { default: true, invalidates: Invalidate.UPDATE },
		dxLabel: { invalidates: Invalidate.UPDATE },
		dyLabel: { invalidates: Invalidate.UPDATE },
		labelFontSize: {
			default: DEFAULT_LABEL_FONT_SIZE,
			invalidates: Invalidate.UPDATE,
		},
		triangleStroke: { invalidates: Invalidate.UPDATE },
	},
	setup: secantChildren,
	update: (changed, ctx) => {
		forwardHandlersToChildren(changed, ctx);
		return needsRebuild(changed) ? secantChildren(ctx) : undefined;
	},
});
