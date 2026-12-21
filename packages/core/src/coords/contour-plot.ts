import type { ColorInput } from "../color/index.js";
import type { LevelLine, Point, Range, ScalarGrid } from "../geometry/index.js";
import {
	gridExtent,
	levelLines,
	levelRegions,
	levelValues,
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
import type { TextNodeProps } from "../scene/text.js";
import { text } from "../scene/text.js";
import type { SceneNode } from "../scene/types.js";
import { forwardProps } from "../shapes/forward.js";
import type { ColorRampSpec } from "../spec/colorRampProp.js";
import { resolveColorRamp } from "../spec/colorRampProp.js";
import type { CoordinateSystem } from "./coords.js";
import { requireCoords, UNDER_AXES_Z_INDEX } from "./coords.js";
import {
	DEFAULT_RESOLUTION,
	resolutionOf,
	sampleField,
} from "./level-set-field.js";
import { defaulted } from "./plot-helpers.js";

const DEFAULT_LEVEL_COUNT = 8;
const DEFAULT_FILL_OPACITY = 0.6;
const DEFAULT_LABEL_FONT_SIZE = 0.24;
/** Average glyph width as a fraction of the font size, for fitting a label on a line. */
const LABEL_GLYPH_WIDTH = 0.6;
/** Where along a piece a label is tried, as fractions of its length, in order. */
const LABEL_FRACTIONS = [0.5, 0.35, 0.65, 0.2, 0.8] as const;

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
	 * Also fill the bands between consecutive levels (`levels.length - 1` of
	 * them). Ground below the lowest level and above the highest stays empty, so
	 * give levels that reach past the field to fill it all.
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
 * `k` and level `k + 1`. A band is the region above its lower level with the
 * region above its upper one cut out, which the reversed loops of the second
 * do under one nonzero fill.
 */
function contourBands(
	grid: ScalarGrid,
	levels: readonly number[],
): Point[][][] {
	const above = levels.map((level) => levelRegions(grid, level, "above"));
	return levels
		.slice(1)
		.map((_, k) => [
			...(above[k] as Point[][]),
			...(above[k + 1] as Point[][]).map((loop) => loop.toReversed()),
		]);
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
		state.bands(grid, levels).forEach((loops, k) => {
			if (loops.length === 0) return;
			const middle = ((levels[k] as number) + (levels[k + 1] as number)) / 2;
			fillItems.push({
				polylines: loops,
				closed: true,
				fill: colorOf(props, ramp, middle, k, levels.length - 1, extent),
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
 * and `labels` writes each level along its longest line.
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
 * @category Coordinates and plots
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
