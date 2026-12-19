/**
 * `contourPlot`, `region` and `implicitRegion`: level sets of a function of
 * two variables, inside a coordinate system.
 *
 * The field is sampled on an even grid in *scene* units and evaluated through
 * `pointToCoords`, so the resolution is the same on screen whatever the axes'
 * scales, and a log axis gets the same detail at every decade. The shapes are
 * found by marching squares (`geometry/level-sets`): every level of a contour
 * plot reuses one sampling, and a region is traced as closed loops, outer
 * boundaries counter-clockwise and holes clockwise, so one fill leaves holes
 * empty.
 *
 * Each composite recomputes when its function, levels, ranges, resolution or
 * the coordinate system change; the style props it hands on unchanged are
 * bound straight through to what it draws.
 */

import type { ColorInput } from "../color/index.js";
import type { LevelLine, Point, Range, ScalarGrid } from "../geometry/index.js";
import {
	gridExtent,
	levelLines,
	levelRegions,
	levelValues,
	polylineToCurvePath,
	sampleScalarGrid,
} from "../geometry/index.js";
import type { CompositeContext } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type {
	PathBatchItem,
	PathBatchItemsProps,
	PathBatchNode,
} from "../scene/path-batch.js";
import { pathBatch } from "../scene/path-batch.js";
import type { ShapeNode, ShapeProps } from "../scene/shape.js";
import type { TextNodeProps } from "../scene/text.js";
import { text } from "../scene/text.js";
import type { SceneNode } from "../scene/types.js";
import { forwardHandlers, forwardProps } from "../shapes/forward.js";
import type { ShapeGeometry } from "../spec/bake.js";
import type { ColorRampSpec } from "../spec/colorRampProp.js";
import { resolveColorRamp } from "../spec/colorRampProp.js";
import type { CoordinateSystem } from "./coords.js";
import { requireCoords, UNDER_AXES_Z_INDEX } from "./coords.js";
import type { OutlineProps } from "./function-graph.js";
import {
	forwardedShapeProps,
	needsRebuild,
	onlyChild,
	outline,
} from "./function-graph.js";
import { defaulted, shapeKeysWithout, underAxes } from "./graph-annotations.js";

const DEFAULT_RESOLUTION = 120;
const DEFAULT_LEVEL_COUNT = 8;
const DEFAULT_FILL_OPACITY = 0.6;
const DEFAULT_REGION_FILL_OPACITY = 0.3;
const DEFAULT_LABEL_FONT_SIZE = 0.24;
/** Average glyph width as a fraction of the font size, for fitting a label on a line. */
const LABEL_GLYPH_WIDTH = 0.6;
/** Where along a piece a label is tried, as fractions of its length, in order. */
const LABEL_FRACTIONS = [0.5, 0.35, 0.65, 0.2, 0.8] as const;
/** Bisection steps to place a yes/no region's boundary between two samples. */
const BOUNDARY_BISECTIONS = 24;

/* ------------------------------------------------------------ the sampling */

/** The field sampled over a rectangle of the plot, with the mapping back to data. */
interface Sampled {
	grid: ScalarGrid;
	toData: (point: Point) => Point;
}

/**
 * Samples `f(x, y)` (data units) on an even scene-unit grid over the data
 * rectangle `xRange × yRange`, `resolution` cells along its longer side.
 */
function sampleField(
	coords: CoordinateSystem,
	f: (x: number, y: number) => number,
	xRange: Range,
	yRange: Range,
	resolution: number,
): Sampled {
	const low = coords.coordsToPoint(xRange[0], yRange[0]);
	const high = coords.coordsToPoint(xRange[1], yRange[1]);
	const width = Math.abs(high.x - low.x);
	const height = Math.abs(high.y - low.y);
	const cell = Math.max(width, height) / Math.max(1, resolution);
	const columns = cell > 0 ? Math.max(1, Math.ceil(width / cell)) : 1;
	const rows = cell > 0 ? Math.max(1, Math.ceil(height / cell)) : 1;
	const toData = (point: Point): Point => coords.pointToCoords(point);
	const grid = sampleScalarGrid(
		(u, v) => {
			const at = toData({ x: u, y: v });
			return f(at.x, at.y);
		},
		[low.x, high.x],
		[low.y, high.y],
		columns,
		rows,
	);
	return { grid, toData };
}

function resolutionOf(resolution: number | undefined): number {
	const value = resolution ?? DEFAULT_RESOLUTION;
	return Number.isFinite(value)
		? Math.max(2, Math.round(value))
		: DEFAULT_RESOLUTION;
}

/* -------------------------------------------------------------- contourPlot */

/**
 * Props of {@link contourPlot}.
 *
 * @category Coordinate systems & graphs
 */
export interface ContourPlotProps {
	/** The field `f(x, y)`, in data coordinates. `NaN` and `±Infinity` leave a gap. */
	function: (x: number, y: number) => number;
	/**
	 * The values to draw: a list, or a count of evenly spaced levels strictly
	 * between the field's smallest and largest value over the plot.
	 * @default 8
	 */
	levels?: readonly number[] | number;
	/** The x extent sampled, in data units. Defaults to the axes' own `xRange`. */
	xRange?: Range;
	/** The y extent sampled, in data units. Defaults to the axes' own `yRange`. */
	yRange?: Range;
	/**
	 * Grid cells along the longer side of the plot. More follows curves more
	 * closely and costs one evaluation of `function` per cell corner.
	 * @default 120
	 */
	resolution?: number;
	/**
	 * Also fill the bands between levels: `levels.length + 1` of them, from
	 * below the lowest level to above the highest.
	 * @default false
	 */
	filled?: boolean;
	/** Opacity of the filled bands on top of `opacity`. @default 0.6 */
	fillOpacity?: number;
	/**
	 * Colours of the levels and bands, by where they fall between the lowest and
	 * highest level: CSS stops, a colormap name, or `(t) => colour`. Defaults to
	 * two theme series colours.
	 */
	ramp?: ColorRampSpec;
	/**
	 * How a level is coloured: `"level"` samples `ramp`, or a function returns
	 * a colour from the level, its index and the count of levels. `stroke`
	 * overrides it.
	 * @default "level"
	 */
	colorBy?:
		| "level"
		| ((level: number, index: number, count: number) => ColorInput);
	/** One colour for every line, instead of colouring by level. */
	stroke?: string;
	/** Line width in scene units. Defaults to the theme's stroke width. */
	strokeWidth?: number;
	/** Opacity 0..1. @default 1 */
	opacity?: number;
	/** Paint order. */
	zIndex?: number;
	/** `false` hides the plot. @default true */
	visible?: boolean;
	/** Reveal 0..1: fades the whole plot in. @default 1 */
	progress?: number;
	/**
	 * Write each level on its longest line, along the curve with a halo behind.
	 * A level whose lines are too short, or too near the edge, goes without.
	 * @default false
	 */
	labels?: boolean;
	/**
	 * What a label says: a string, or a node (a formula) set into the text.
	 * Defaults to the level as a number.
	 */
	labelFormat?: (level: number) => string | SceneNode;
	/** Label font size in scene units. @default 0.24 */
	labelFontSize?: number;
}

/** The point at arc length `distance` along a polyline, and the direction of its segment. */
function alongLine(
	line: LevelLine,
	distance: number,
): { point: Point; angle: number } | null {
	const points = closedPoints(line);
	let travelled = 0;
	for (let k = 0; k + 1 < points.length; k++) {
		const a = points[k] as Point;
		const b = points[k + 1] as Point;
		const length = Math.hypot(b.x - a.x, b.y - a.y);
		if (length > 0 && travelled + length >= distance) {
			const t = (distance - travelled) / length;
			return {
				point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
				angle: Math.atan2(b.y - a.y, b.x - a.x),
			};
		}
		travelled += length;
	}
	return null;
}

/** A line's vertices, with a loop's first one repeated at the end. */
function closedPoints(line: LevelLine): Point[] {
	return line.closed ? [...line.points, line.points[0] as Point] : line.points;
}

function lineLength(line: LevelLine): number {
	const points = closedPoints(line);
	let total = 0;
	for (let k = 0; k + 1 < points.length; k++) {
		const a = points[k] as Point;
		const b = points[k + 1] as Point;
		total += Math.hypot(b.x - a.x, b.y - a.y);
	}
	return total;
}

/** A baseline direction that reads left to right: never upside down. */
function upright(angle: number): number {
	let a = angle;
	while (a > Math.PI / 2) a -= Math.PI;
	while (a <= -Math.PI / 2) a += Math.PI;
	return a;
}

/** Where a level's label goes, or `null` when no line has room for it. */
function labelSpot(
	lines: readonly LevelLine[],
	width: number,
	area: { minX: number; minY: number; maxX: number; maxY: number },
): { point: Point; angle: number } | null {
	const margin = width / 2;
	const ranked = lines
		.map((line) => ({ line, length: lineLength(line) }))
		.filter((entry) => entry.length >= width * 1.5)
		.sort((a, b) => b.length - a.length);
	for (const { line, length } of ranked) {
		for (const fraction of LABEL_FRACTIONS) {
			const spot = alongLine(line, length * fraction);
			if (!spot) continue;
			const { x, y } = spot.point;
			if (
				x - margin >= area.minX &&
				x + margin <= area.maxX &&
				y - margin >= area.minY &&
				y + margin <= area.maxY
			) {
				return { point: spot.point, angle: upright(spot.angle) };
			}
		}
	}
	return null;
}

function levelLabel(level: number): string {
	return String(Number(level.toPrecision(6)));
}

/** The sampled field, its levels and each level's lines, in scene units. */
interface ContourData {
	grid: ScalarGrid;
	levels: number[];
	lines: LevelLine[][];
}

function contourData(
	field: (x: number, y: number) => number,
	levels: readonly number[] | number,
	xRange: Range,
	yRange: Range,
	resolution: number,
	coords: CoordinateSystem,
): ContourData {
	const { grid } = sampleField(coords, field, xRange, yRange, resolution);
	const resolved = levelValues(levels, gridExtent(grid));
	return {
		grid,
		levels: resolved,
		lines: resolved.map((level) => levelLines(grid, level)),
	};
}

/**
 * The bands between consecutive levels as loops: band `k` lies between level
 * `k - 1` and level `k`, the first and last open-ended. A band is the region
 * above its lower level with the region above its upper one cut out, which
 * the reversed loops of the second do under one nonzero fill.
 */
function contourBands(
	grid: ScalarGrid,
	levels: readonly number[],
): Point[][][] {
	if (levels.length === 0) return [];
	const above = levels.map((level) => levelRegions(grid, level, "above"));
	return Array.from({ length: levels.length + 1 }, (_, k) => {
		if (k === 0) return levelRegions(grid, levels[0] as number, "below");
		const lower = above[k - 1] as Point[][];
		const upper = above[k];
		return upper
			? [...lower, ...upper.map((loop) => loop.toReversed())]
			: lower;
	});
}

/** A level's colour: `colorBy` if it is a function, else the ramp at its place between `extent`. */
function colorOf(
	props: Readonly<ContourPlotProps>,
	ramp: (t: number) => string,
	level: number,
	index: number,
	count: number,
	extent: readonly [number, number],
): string {
	if (typeof props.colorBy === "function") {
		return String(props.colorBy(level, index, count));
	}
	const span = extent[1] - extent[0];
	return ramp(span > 0 ? (level - extent[0]) / span : 0.5);
}

type TextNode = SceneNode<TextNodeProps>;

type Batch = PathBatchNode<PathBatchItemsProps>;

interface ContourState {
	lines: Batch;
	fills: Batch;
	data: typeof contourData;
	bands: typeof contourBands;
}

const states = new WeakMap<object, ContourState>();

interface LabelEntry {
	level: number;
	sample: string | SceneNode;
	point: Point;
	angle: number;
}

/** Brings the batches up to date and returns the label nodes. */
function drawContours(ctx: CompositeContext<ContourPlotProps>): SceneNode[] {
	const state = states.get(ctx.node) as ContourState;
	const props = ctx.props;
	const coords = requireCoords(ctx, "ContourPlot");
	const { grid, levels, lines } = state.data(
		props.function,
		props.levels ?? DEFAULT_LEVEL_COUNT,
		props.xRange ?? coords.xRange(),
		props.yRange ?? coords.yRange(),
		resolutionOf(props.resolution),
		coords,
	);
	const theme = ctx.theme;
	const ramp = resolveColorRamp(props.ramp, () => [
		theme.palette.series[1] ?? theme.palette.muted,
		theme.palette.series[0] ?? theme.palette.foreground,
	]);
	const extent: [number, number] = [
		levels[0] ?? 0,
		levels[levels.length - 1] ?? 0,
	];

	const lineItems: PathBatchItem[] = [];
	levels.forEach((level, index) => {
		const stroke =
			props.stroke ?? colorOf(props, ramp, level, index, levels.length, extent);
		for (const line of lines[index] as LevelLine[]) {
			lineItems.push({
				polylines: [closedPoints(line)],
				closed: false,
				stroke,
			});
		}
	});
	state.lines.update({ items: lineItems, stroke: props.stroke ?? "none" });

	const fillItems: PathBatchItem[] = [];
	if (props.filled) {
		// Each band is coloured at its middle; the two open ends step half a gap past the levels.
		const step =
			levels.length > 1 ? (extent[1] - extent[0]) / (levels.length - 1) : 1;
		const padded: [number, number] = [
			extent[0] - step / 2,
			extent[1] + step / 2,
		];
		state.bands(grid, levels).forEach((loops, k) => {
			if (loops.length === 0) return;
			const lo =
				k > 0 ? (levels[k - 1] as number) : (levels[0] as number) - step;
			const hi =
				k < levels.length
					? (levels[k] as number)
					: (levels[k - 1] as number) + step;
			fillItems.push({
				polylines: loops,
				closed: true,
				fill: colorOf(props, ramp, (lo + hi) / 2, k, levels.length + 1, padded),
				stroke: "none",
			});
		});
	}
	state.fills.update({ items: fillItems });

	const fontSize = props.labelFontSize ?? DEFAULT_LABEL_FONT_SIZE;
	const format = props.labelFormat ?? levelLabel;
	const entries: LabelEntry[] = props.labels
		? levels.flatMap((level, index) => {
				const sample = format(level);
				const glyphs = typeof sample === "string" ? sample.length : 3;
				const spot = labelSpot(
					lines[index] as LevelLine[],
					glyphs * fontSize * LABEL_GLYPH_WIDTH,
					coords.area(),
				);
				return spot ? [{ level, sample, ...spot }] : [];
			})
		: [];
	const place = (node: TextNode, entry: LabelEntry) =>
		node.update({
			text:
				typeof entry.sample === "string"
					? entry.sample
					: [{ inline: entry.sample }],
			x: entry.point.x,
			y: entry.point.y,
			rotation: entry.angle,
			fontSize,
			color: theme.palette.foreground,
		});
	return ctx.list("labels", entries, {
		key: (entry) => entry.level,
		create: (entry) => {
			const node = text.create({ text: "", halo: true });
			forwardProps(ctx, node, ["opacity", "zIndex", "visible"]);
			place(node, entry);
			return node;
		},
		update: (node, entry) => place(node, entry),
	});
}

/**
 * Contour lines of `function(x, y)` inside a coordinate system: each level is
 * where the field equals it, found by marching squares with linear
 * interpolation on one shared sampling (`resolution`), with saddles resolved
 * by the cell's mean. Levels are a list or a count; lines are coloured by
 * level from a `ramp` (or one `stroke`), `filled` adds the bands between them,
 * and `labels` writes each level along its longest line. A new `function`,
 * levels, range or coordinate system contours again.
 *
 * @example
 * ```ts
 * import { axes, contourPlot, createScene } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const plot = scene.add(
 * 	axes.create({ xRange: [-3, 3, 1], yRange: [-3, 3, 1], width: 6, height: 6 }),
 * );
 * plot.add(
 * 	contourPlot.create({
 * 		function: (x, y) => Math.exp(-(x * x + y * y) / 2),
 * 		levels: [0.1, 0.3, 0.6, 0.9],
 * 		labels: true,
 * 	}),
 * );
 * ```
 *
 * @see {@link implicitFunction}
 * @see {@link implicitRegion}
 * @category Coordinate systems & graphs
 */
export const contourPlot = defineComposite<ContourPlotProps>({
	name: "ContourPlot",
	props: {
		function: { invalidates: Invalidate.UPDATE },
		levels: { default: DEFAULT_LEVEL_COUNT, invalidates: Invalidate.UPDATE },
		xRange: { invalidates: Invalidate.UPDATE },
		yRange: { invalidates: Invalidate.UPDATE },
		resolution: { default: DEFAULT_RESOLUTION, invalidates: Invalidate.UPDATE },
		filled: { default: false, invalidates: Invalidate.UPDATE },
		fillOpacity: {
			default: DEFAULT_FILL_OPACITY,
			invalidates: Invalidate.NONE,
		},
		ramp: { invalidates: Invalidate.UPDATE },
		colorBy: { default: "level", invalidates: Invalidate.UPDATE },
		stroke: { invalidates: Invalidate.UPDATE },
		strokeWidth: { invalidates: Invalidate.NONE },
		opacity: { default: 1, invalidates: Invalidate.NONE },
		zIndex: { invalidates: Invalidate.NONE },
		visible: { default: true, invalidates: Invalidate.NONE },
		progress: { default: 1, invalidates: Invalidate.NONE },
		labels: { default: false, invalidates: Invalidate.UPDATE },
		labelFormat: { invalidates: Invalidate.UPDATE },
		labelFontSize: {
			default: DEFAULT_LABEL_FONT_SIZE,
			invalidates: Invalidate.UPDATE,
		},
	},
	setup: (ctx) => {
		const lines = pathBatch.create({ items: [] });
		const fills = pathBatch.create({ items: [] });
		forwardProps(ctx, lines, [
			"opacity",
			"strokeWidth",
			"visible",
			"progress",
			"zIndex",
		]);
		forwardProps(ctx, fills, ["opacity", "visible", "progress"]);
		fills.set(
			"fillOpacity",
			defaulted(ctx, "fillOpacity", (v) => v ?? DEFAULT_FILL_OPACITY),
		);
		fills.set(
			"zIndex",
			defaulted(ctx, "zIndex", (z) => (z ?? 0) + UNDER_AXES_Z_INDEX),
		);
		states.set(ctx.node, {
			lines,
			fills,
			data: ctx.memo(contourData),
			bands: ctx.memo(contourBands),
		});
		return [fills, lines, ...drawContours(ctx)];
	},
	update: (_changed, ctx) => {
		const { fills, lines } = states.get(ctx.node) as ContourState;
		return [fills, lines, ...drawContours(ctx)];
	},
});

/* ----------------------------------------------------------------- regions */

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
				fill: ctx.props.fill ?? ctx.theme.palette.series[0],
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
					fill: ctx.props.fill ?? ctx.theme.palette.series[0],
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
 * @example
 * ```ts
 * import { axes, createScene, region } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const plot = scene.add(
 * 	axes.create({ xRange: [-2, 2, 1], yRange: [-2, 2, 1], width: 6, height: 6 }),
 * );
 * plot.add(region.create({ where: (x, y) => x * x + y * y <= 1 && y >= x }));
 * ```
 *
 * @see {@link implicitRegion}
 * @see {@link areaUnderGraph}
 * @category Coordinate systems & graphs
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
 * @category Coordinate systems & graphs
 */
export const implicitRegion = defineRegion<ImplicitRegionProps>(
	"ImplicitRegion",
	{
		function: { invalidates: Invalidate.UPDATE },
		below: { invalidates: Invalidate.UPDATE },
		above: { invalidates: Invalidate.UPDATE },
	},
);
