/**
 * `axes`: two number lines and the coordinate system they imply. The layout is
 * shared with `numberPlane` and `complexPlane`, which draw the same axes over a
 * grid. `width` and `height` are the outer box: numbers and labels sit inside it
 * and the plotting area takes what is left. Everything placed inside is in data
 * units: the axes hand their children a space whose positions map through the
 * coordinate system.
 */

import type {
	Bounds,
	Point,
	Range,
	RangeTransition,
} from "../geometry/index.js";
import { currentRange, resolveScale } from "../geometry/index.js";
import { samePoint } from "../geometry/lerp.js";
import { rangeContains } from "../geometry/scale/range-transition.js";
import type { Readable } from "../reactive/index.js";
import type { CompositeContext } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import { measuresText } from "../scene/fonts.js";
import type { GroupNode } from "../scene/group.js";
import { group } from "../scene/group.js";
import { centerAt } from "../scene/positions.js";
import type { PropsDescriptor, SceneNode } from "../scene/types.js";
import { LEFT, ORIGIN, RIGHT, UP } from "../spec/layout.js";
import { measureLabel } from "../spec/metrics.js";
import type { AxisReach } from "./axes-fit.js";
import { fitMargins } from "./axes-fit.js";
import {
	fadingTicks,
	originBlocks,
	originWeight as originWeightOf,
	resolveOrigin,
	ticksFor,
	yieldOrigin,
} from "./axis-composition.js";
import { measureAxisNumbers, numberStyle } from "./axis-labels.js";
import type {
	AxisPosition,
	CartesianCoordinateSystem,
	XAxisPosition,
	YAxisPosition,
} from "./coords.js";
import {
	axisFacesFar,
	axisPositionValue,
	createCartesianCoords,
	createPhases,
	publishCoords,
} from "./coords.js";
import type { LabelContent } from "./label-content.js";
import { isLabelNode, labelNodeBox, labelSlot } from "./label-content.js";
import type { NumberLineProps } from "./number-line.js";
import { numberLine } from "./number-line.js";

/**
 * Everything a {@link numberLine} takes except the geometry `axes` decides for it.
 *
 * Used for the `axis`, `xAxis` and `yAxis` props of {@link axes}: tick spacing,
 * number formatting, `scale`, label placement and stroke styling all go here.
 *
 * @category Coordinate systems & graphs
 */
export type AxisOptions = Omit<
	NumberLineProps,
	"range" | "length" | "center" | "rotation" | "children" | "phases"
>;

/**
 * The keys of {@link AxisOptions} other than `progress`, read off the number
 * line's descriptor: every one is written on each update (undefined when
 * unset), so removing an option from `xAxis` reaches the line.
 */
const AXIS_OPTION_KEYS = (
	Object.keys(numberLine.descriptor) as (keyof NumberLineProps)[]
).filter(
	(key) =>
		key !== "range" &&
		key !== "length" &&
		key !== "center" &&
		key !== "rotation" &&
		key !== "children" &&
		key !== "phases" &&
		key !== "progress",
) as (keyof AxisOptions)[];

const DEFAULT_AXIS_LABEL_FONT_SIZE = 0.34;
const AXIS_LABEL_GAP = 0.22;
/** Line, ticks, numbers — `numberLine`'s phases, reused for the end labels. */
const PHASES = 3;

/**
 * Props for {@link axes} (and, by extension, {@link numberPlane} and {@link complexPlane}).
 *
 * @category Coordinate systems & graphs
 */
export interface AxesProps {
	/**
	 * Data range of the x axis as `[min, max, step?]`. The optional step sets
	 * the major tick spacing.
	 *
	 * Or `{ from, to, t }` to animate the domain from one track, as on
	 * `chart` and `numberLine`: the coordinate system (so every graph
	 * inside), the axis and a `numberPlane`'s grid all map through the range
	 * blended at `t`, and ticks, numbers and grid lines cross-fade by value.
	 * A pure function of `t`, so it scrubs.
	 */
	xRange: Range | RangeTransition;
	/** Data range of the y axis as `[min, max, step?]`, or a `{ from, to, t }` transition; see `xRange`. */
	yRange: Range | RangeTransition;
	/**
	 * Scene-unit width of the outer box (not a data quantity): the plotting
	 * area, the numbers beside the axes and the axis labels all fit inside it,
	 * so the plotting area is narrower by whatever they need.
	 */
	width: number;
	/** Scene-unit height of the outer box; see `width`. */
	height: number;
	/**
	 * Centre of the outer box. Inside another `axes` it is a position, in that
	 * axes' data units; elsewhere scene units. It is *not* the data origin.
	 * Defaults to the scene origin.
	 */
	center?: Point;
	/**
	 * Styling and tick options shared by both axes, plus `position`: where
	 * each axis line is drawn across the other axis — `"zero"` (the default:
	 * at the data origin, pinned to the nearest edge when it is out of range),
	 * `"edge"` (the bottom and the left), or a data value.
	 */
	axis?: AxisOptions & { position?: AxisPosition };
	/**
	 * Overrides for the x axis, merged over `axis`. `position` also takes
	 * `"bottom"` or `"top"` (numbers above the line).
	 */
	xAxis?: AxisOptions & { position?: XAxisPosition };
	/**
	 * Overrides for the y axis, merged over `axis`. The y axis puts its
	 * numbers on the left by default. `position` also takes `"left"` or
	 * `"right"` (numbers to the right).
	 */
	yAxis?: AxisOptions & { position?: YAxisPosition };
	/** Draw arrow tips at the far ends of both axes. Unset, each axis uses its own default (no tip). */
	tip?: boolean;
	/**
	 * Placed just past the far (positive) end of the x axis, wherever it is
	 * drawn: plain text, or a scene node such as `mathTex.create({ tex: "x" })`.
	 */
	xLabel?: LabelContent;
	/**
	 * Placed just past the far (top) end of the y axis: plain text, or a scene
	 * node.
	 */
	yLabel?: LabelContent;
	/**
	 * Font size of `xLabel`/`yLabel`.
	 * @default 0.34
	 */
	axisLabelFontSize?: number;
	/**
	 * Reveal amount, 0..1, spent line, then ticks, then numbers (see `phases`).
	 * @default 1
	 */
	progress?: number;
	/**
	 * Whether `progress` is spent in three waves (axis lines, ticks, numbers
	 * and labels). `false` draws everything at once.
	 * @default true
	 */
	phases?: boolean;
	/**
	 * Whether children are clipped to the plotting area, so a graph or marker
	 * running past the axes' range is cut at the plot's edge. `false` lets
	 * them draw past it (for annotations that belong outside the plot).
	 * @default true
	 */
	clip?: boolean;
	/** Paint order; higher draws later. */
	zIndex?: number;
	/** Set to false to hide the axes and their labels. */
	visible?: boolean;
	/**
	 * Placed inside the plot. Their positions are in data units (a dot's
	 * `center`, a line's ends, a text's `x`/`y`) and their sizes in scene
	 * units (radius, stroke width, font size). Data-space components
	 * (`functionGraph` and friends) read the coordinate context as ever.
	 */
	children?: readonly SceneNode[];
}

/**
 * Descriptor entries for every {@link AxesProps} key: everything reruns the
 * layout except `progress`, which the lines and labels bind to.
 *
 * @internal Shared by the planes.
 */
export const axesProps: PropsDescriptor<AxesProps> = {
	xRange: { invalidates: Invalidate.UPDATE },
	yRange: { invalidates: Invalidate.UPDATE },
	width: { invalidates: Invalidate.UPDATE },
	height: { invalidates: Invalidate.UPDATE },
	center: { invalidates: Invalidate.UPDATE },
	axis: { invalidates: Invalidate.UPDATE },
	xAxis: { invalidates: Invalidate.UPDATE },
	yAxis: { invalidates: Invalidate.UPDATE },
	tip: { invalidates: Invalidate.UPDATE },
	xLabel: { invalidates: Invalidate.UPDATE },
	yLabel: { invalidates: Invalidate.UPDATE },
	axisLabelFontSize: {
		default: DEFAULT_AXIS_LABEL_FONT_SIZE,
		invalidates: Invalidate.UPDATE,
	},
	progress: { default: 1, invalidates: Invalidate.NONE },
	phases: { default: true, invalidates: Invalidate.NONE },
	clip: { default: true, invalidates: Invalidate.UPDATE },
	zIndex: { invalidates: Invalidate.UPDATE },
	visible: { invalidates: Invalidate.UPDATE },
	children: { kind: "children", invalidates: Invalidate.NONE },
};

/** What an axes layout keeps between updates. */
export interface AxesState {
	phase: (index: number) => Readable<number>;
	coordsFor: (
		xMin: number,
		xMax: number,
		xStep: number | undefined,
		yMin: number,
		yMax: number,
		yStep: number | undefined,
		width: number,
		height: number,
		centerX: number,
		centerY: number,
		xScale: AxisOptions["scale"],
		yScale: AxisOptions["scale"],
		xBase: number | undefined,
		yBase: number | undefined,
	) => CartesianCoordinateSystem;
	/** The plotting area of a system, kept per system so an unchanged one is the same clip. */
	areaOf: (coords: CartesianCoordinateSystem) => Bounds;
	/** The group the caller's children live in: the data space. */
	content: GroupNode | null;
	xLine: SceneNode<NumberLineProps> | null;
	yLine: SceneNode<NumberLineProps> | null;
	xLabel: SceneNode[];
	yLabel: SceneNode[];
}

/** The cartesian system of one set of axes values. Immutable. */
function cartesian(
	xMin: number,
	xMax: number,
	xStep: number | undefined,
	yMin: number,
	yMax: number,
	yStep: number | undefined,
	width: number,
	height: number,
	centerX: number,
	centerY: number,
	xScale: AxisOptions["scale"],
	yScale: AxisOptions["scale"],
	xBase: number | undefined,
	yBase: number | undefined,
): CartesianCoordinateSystem {
	return createCartesianCoords({
		xRange: xStep === undefined ? [xMin, xMax] : [xMin, xMax, xStep],
		yRange: yStep === undefined ? [yMin, yMax] : [yMin, yMax, yStep],
		width,
		height,
		center: { x: centerX, y: centerY },
		// The axis components and `coordsToPoint` must share one `Scale`, or a log axis
		// would label its decades in one place and plot its graph in another.
		xScale,
		yScale,
		xBase,
		yBase,
	});
}

/**
 * The state an axes layout needs. Call once, in `setup`.
 *
 * @internal Shared by the planes.
 */
export function createAxesState<
	P extends { progress?: number; phases?: boolean },
>(ctx: CompositeContext<P>): AxesState {
	return {
		phase: createPhases(
			ctx.prop("progress"),
			PHASES,
			ctx.prop("phases" as keyof P) as Readable<boolean | undefined>,
		),
		coordsFor: ctx.memo(cartesian),
		areaOf: ctx.memo((coords: CartesianCoordinateSystem) => coords.area()),
		content: null,
		xLine: null,
		yLine: null,
		xLabel: [],
		yLabel: [],
	};
}

/**
 * Every axis option, set or not, so an option removed from `xAxis` is unset
 * on the line. Spread it into a `numberLine`'s props when a composite
 * updates the line from options that may drop a key.
 *
 * @param options - The axis's options.
 * @returns The options with every key present.
 * @category Axis building blocks
 */
export function numberLineProps(options: AxisOptions): AxisOptions {
	const full: Record<string, unknown> = {};
	for (const key of AXIS_OPTION_KEYS) full[key] = options[key];
	return full as AxisOptions;
}

/** The sign of an axis's `numberDirection`, or `fallback` when unset. */
function directionOf(
	direction: Point | undefined,
	fallback: Point,
): { x: number; y: number } {
	return direction
		? { x: Math.sign(direction.x), y: Math.sign(direction.y) }
		: fallback;
}

/**
 * Builds (or brings up to date) the axes' nodes for `props`: the x and y
 * number lines, then the end labels. Does not publish the system or place
 * the caller's children; the composite does.
 *
 * `width`/`height` are the outer box: the numbers and end labels are measured
 * and the plotting area (what the coordinate system maps to) is what is left.
 *
 * @internal Shared by the planes.
 * @returns The nodes, in paint order, and the coordinate system.
 */
export function axesLayout<P extends object>(
	ctx: CompositeContext<P>,
	state: AxesState,
	props: Readonly<AxesProps>,
): { nodes: SceneNode[]; coords: CartesianCoordinateSystem } {
	const theme = ctx.theme;
	const fontFamily = theme.defaults.fontFamily;
	// Numbers and labels are measured text: rerun when a font finishes loading.
	measuresText(ctx);
	const xScale = props.xAxis?.scale ?? props.axis?.scale;
	const yScale = props.yAxis?.scale ?? props.axis?.scale;
	const xBase = props.xAxis?.base ?? props.axis?.base;
	const yBase = props.yAxis?.base ?? props.axis?.base;
	const xRange = currentRange(props.xRange, xScale, xBase);
	const yRange = currentRange(props.yRange, yScale, yBase);
	const center = props.center ?? ORIGIN;

	const xPosition = props.xAxis?.position ?? props.axis?.position;
	const yPosition = props.yAxis?.position ?? props.axis?.position;
	/**
	 * Where each axis line is drawn, in data units: the y value the x axis
	 * runs along and the x value the y axis stands at. The data origin pinned
	 * into the plotting area unless a `position` says otherwise; `crossing()`
	 * (the baseline graphs and annotations measure from) stays at the origin.
	 */
	const xAxisAt = axisPositionValue(xPosition, yRange);
	const yAxisAt = axisPositionValue(yPosition, xRange);

	const { position: _sharedPosition, ...sharedRest } = props.axis ?? {};
	const shared: AxisOptions = {
		tip: props.tip,
		zIndex: props.zIndex,
		visible: props.visible,
		...sharedRest,
	};

	const { position: _xPosition, ...xRest } = props.xAxis ?? {};
	const xMerged: AxisOptions = { ...shared, ...xRest };
	// A top axis writes its numbers above the line, away from the plot.
	const xOptions: AxisOptions =
		axisFacesFar(xPosition) && xMerged.numberDirection === undefined
			? { ...xMerged, numberDirection: UP }
			: xMerged;

	const { position: _yPosition, ...yRest } = props.yAxis ?? {};
	const yMerged: AxisOptions = { ...shared, ...yRest };
	const yDirection =
		yMerged.numberDirection ?? (axisFacesFar(yPosition) ? RIGHT : LEFT);

	const labelSize = props.axisLabelFontSize ?? DEFAULT_AXIS_LABEL_FONT_SIZE;
	const labelStyle = numberStyle(labelSize, fontFamily);
	const lineHeight = (() => {
		const { ascent, descent } = measureLabel("0123456789", labelStyle);
		return ascent + descent;
	})();
	const labelBox = (content: LabelContent | undefined) => {
		if (!content) return null;
		if (isLabelNode(content)) {
			// A node is measured once it has a size (a formula typesets later);
			// the label's own rerun then makes room for it.
			const box = labelNodeBox(content);
			return box
				? { width: box.maxX - box.minX, height: box.maxY - box.minY }
				: null;
		}
		return {
			width: measureLabel(content, labelStyle).width,
			height: lineHeight,
		};
	};
	const reachOf = (
		options: AxisOptions,
		range: Range | RangeTransition,
		direction: { x: number; y: number },
		across: number,
		content: LabelContent | undefined,
	): AxisReach => ({
		numbers:
			options.visible === false
				? { width: 0, height: 0, gap: 0 }
				: measureAxisNumbers(options, range, fontFamily),
		direction,
		across,
		label: options.visible === false ? null : labelBox(content),
	});
	const xReach = reachOf(
		xOptions,
		props.xRange,
		directionOf(xOptions.numberDirection, { x: 0, y: -1 }),
		yScaleUnit(props, yRange, xAxisAt),
		props.xLabel,
	);
	const yReach = reachOf(
		yMerged,
		props.yRange,
		directionOf(yDirection, { x: -1, y: 0 }),
		xScaleUnit(props, xRange, yAxisAt),
		props.yLabel,
	);
	const margins = fitMargins(
		props.width,
		props.height,
		xReach,
		yReach,
		AXIS_LABEL_GAP,
	);
	const plotWidth = Math.max(
		props.width - margins.left - margins.right,
		props.width * MIN_PLOT_SHARE,
	);
	const plotHeight = Math.max(
		props.height - margins.top - margins.bottom,
		props.height * MIN_PLOT_SHARE,
	);
	// Scene y runs up: the bottom margin is at the box's low y.
	const plotCenter = {
		x: center.x - props.width / 2 + margins.left + plotWidth / 2,
		y: center.y - props.height / 2 + margins.bottom + plotHeight / 2,
	};
	const coords = state.coordsFor(
		xRange[0],
		xRange[1],
		xRange[2],
		yRange[0],
		yRange[1],
		yRange[2],
		plotWidth,
		plotHeight,
		plotCenter.x,
		plotCenter.y,
		xScale,
		yScale,
		xBase,
		yBase,
	);
	/** Where the axes are drawn, in scene units. Everything positional below hangs off this one point. */
	const crossing = coords.coordsToPoint(yAxisAt, xAxisAt);

	/**
	 * How strongly the x axis writes a "0" where the y axis's "0" would be,
	 * 0..1: both lines through the origin, and x's 0 tick at its weight — 1
	 * on a plain range, fading in or out while a transition carries 0 onto
	 * or off the x axis.
	 */
	const crossesAtOrigin =
		xAxisAt === 0 &&
		yAxisAt === 0 &&
		rangeContains(xRange, 0) &&
		rangeContains(yRange, 0);
	const originWeight = originWeightOf(
		xOptions,
		() => crossesAtOrigin,
		props.xRange,
		(given) =>
			fadingTicks(
				(at) =>
					ticksFor(
						{
							scale: xScale,
							base: xBase,
							timeZone: xOptions.timeZone,
							step: xOptions.step,
						},
						at,
					).majors,
				given,
				xRange,
			),
	);

	/**
	 * The y axis differs in two defaults: its numbers sit to the left, and it
	 * drops the origin's label when the x axis is already showing one. Two "0"s
	 * meeting at a right angle is the single most common way axes look untidy;
	 * while a transition fades x's "0", y's fades the other way.
	 */
	/** Neither "0" is written where the other axis's line runs through it. */
	const origin = resolveOrigin(
		crossesAtOrigin,
		originWeight,
		originBlocks(xRange, yRange, xOptions.numberDirection, yDirection),
	);
	const yOptions: AxisOptions = {
		numberDirection: axisFacesFar(yPosition) ? RIGHT : LEFT,
		...yieldOrigin(yMerged, origin.yYield),
	};

	const phased = ctx.prop("phases" as keyof P) as Readable<boolean | undefined>;
	const xLineProps = {
		...numberLineProps(
			origin.xYield > 0 ? yieldOrigin(xOptions, origin.xYield) : xOptions,
		),
		range: props.xRange,
		length: plotWidth,
		center: samePoint(state.xLine?.get("center"), {
			x: plotCenter.x,
			y: crossing.y,
		}),
		progress: ctx.prop("progress" as keyof P) as Readable<number | undefined>,
		phases: phased,
	};
	const yLineProps = {
		...numberLineProps(yOptions),
		range: props.yRange,
		length: plotHeight,
		center: samePoint(state.yLine?.get("center"), {
			x: crossing.x,
			y: plotCenter.y,
		}),
		rotation: Math.PI / 2,
		progress: ctx.prop("progress" as keyof P) as Readable<number | undefined>,
		phases: phased,
	};
	if (state.xLine) state.xLine.update(xLineProps);
	else state.xLine = numberLine.create(xLineProps);
	if (state.yLine) state.yLine.update(yLineProps);
	else state.yLine = numberLine.create(yLineProps);

	const labelColor = theme.palette.foreground;
	const nodes: SceneNode[] = [state.xLine, state.yLine];

	/** One end label: kept while it is set, disposed when it is cleared. */
	const endLabel = (
		slot: "xLabel" | "yLabel",
		content: LabelContent | undefined,
		at: Point,
		direction: Point,
		halo: AxisOptions["numberHalo"],
	): SceneNode[] =>
		labelSlot(ctx, content, {
			slot,
			reason: slot as keyof P,
			anchor: { at, direction, gap: AXIS_LABEL_GAP },
			style: { fontSize: labelSize, color: labelColor, halo },
			bindings: { zIndex: props.zIndex, progress: state.phase(2) },
		});
	state.xLabel = endLabel(
		"xLabel",
		props.xLabel,
		coords.coordsToPoint(xRange[1], xAxisAt),
		RIGHT,
		xOptions.numberHalo,
	);
	state.yLabel = endLabel(
		"yLabel",
		props.yLabel,
		coords.coordsToPoint(yAxisAt, yRange[1]),
		UP,
		yOptions.numberHalo,
	);
	nodes.push(...state.xLabel, ...state.yLabel);
	return { nodes, coords };
}

/** The plotting area never shrinks below this share of the box. */
const MIN_PLOT_SHARE = 0.1;

/** Where `value` of the y axis lies along it, 0 at its low end (the fraction the x axis line sits at). */
function yScaleUnit(
	props: Readonly<AxesProps>,
	range: Range,
	value: number,
): number {
	const scale = props.yAxis?.scale ?? props.axis?.scale;
	const base = props.yAxis?.base ?? props.axis?.base;
	return unitOf(scale, base, range, value);
}

/** Where `value` of the x axis lies along it, 0 at its low end. */
function xScaleUnit(
	props: Readonly<AxesProps>,
	range: Range,
	value: number,
): number {
	const scale = props.xAxis?.scale ?? props.axis?.scale;
	const base = props.xAxis?.base ?? props.axis?.base;
	return unitOf(scale, base, range, value);
}

function unitOf(
	scale: AxisOptions["scale"],
	base: number | undefined,
	range: Range,
	value: number,
): number {
	const unit = resolveScale(scale, [range[0], range[1]], base).toUnit(value);
	return Number.isFinite(unit) ? Math.min(1, Math.max(0, unit)) : 0;
}

/**
 * The group the caller's children live in: the axes' data space, clipped to
 * the plotting area. Kept between updates and updated in place.
 *
 * @internal Shared by the planes.
 */
export function axesContent(
	state: AxesState,
	children: readonly SceneNode[],
	coords: CartesianCoordinateSystem,
	clip: boolean | undefined,
): SceneNode {
	state.content ??= group.create({});
	const content = state.content;
	content.setPositions(coords);
	content.set("clip", clip === false ? undefined : state.areaOf(coords));
	content.setChildren(children);
	return content;
}

/** Per-node axes state. */
const states = new WeakMap<object, AxesState>();

function layout(ctx: CompositeContext<AxesProps>): SceneNode[] {
	let state = states.get(ctx.node);
	if (!state) {
		state = createAxesState(ctx);
		states.set(ctx.node, state);
	}
	const props = ctx.props;
	const { nodes, coords } = axesLayout(ctx, state, props);
	publishCoords(ctx, coords);
	return [...nodes, axesContent(state, ctx.children, coords, props.clip)];
}

/**
 * Two number lines and the coordinate system they imply (Manim's `Axes`).
 * `width`/`height` are the plotting area and `center` its middle; data space is
 * `xRange` by `yRange`. The axes cross at the data origin, or the nearest edge
 * when it is out of range; an axis's `position` moves its line without moving
 * that origin. Children plot in data space (they read `coordsContext`); use
 * `coordsOf(node)` from outside. Every prop can be written or bound; a change
 * that moves the mapping publishes a new coordinate system, and everything
 * plotted inside follows.
 *
 * @example
 * ```ts
 * import {
	axes,
	coordsOf,
	createScene,
} from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const plot = scene.add(
 * 	axes.create({ xRange: [-5, 5, 1], yRange: [-3, 3, 1], width: 10, height: 6, xLabel: "x" }),
 * );
 * coordsOf(plot)?.coordsToPoint(1, 2); // { x: 1, y: 2 }
 * ```
 *
 * @see {@link https://sophistry.dev/guides/coordinate-systems/}
 * @see {@link numberPlane}
 * @category Coordinate systems & graphs
 */
export const axes = defineComposite<AxesProps>({
	name: "Axes",
	positions: centerAt,
	props: axesProps,
	setup: layout,
	update: (_changed, ctx) => layout(ctx),
});
