/**
 * `regression`: a fitted trend (least squares or LOESS) with its confidence
 * band, one per `series`, drawn as one path batch (per fit a closed band
 * item, then an open line item) in a group whose clip the reveal sweeps.
 */

import type { CompositeContext, SceneNode } from "@sophistry/core";
import {
	defineComposite,
	Invalidate,
	resolveColor as resolveThemeColor,
} from "@sophistry/core";
import type { BandKey } from "@sophistry/core/geometry";
import type { ChartLayer } from "../context.js";
import { chartLayer } from "../context.js";
import type {
	Channel,
	ColorChannel,
	DateSink,
	PositionValue,
} from "../data/channels.js";
import {
	channelValues,
	dateSinkContext,
	identity,
	indexOf,
	numberValues,
	resolveColor,
} from "../data/channels.js";
import type { Mapper } from "../end-space.js";
import { endSpace } from "../end-space.js";
import {
	createGroupJoin,
	layerTransition,
	sweepIn,
	transitionColor,
} from "../join.js";
import { morphArea } from "../math/morph.js";
import type { RegressionPoint } from "../math/regression.js";
import { regression as fitRegression, loessBand } from "../math/regression.js";
import { revealClipAlongX } from "../math/reveal.js";
import { floored, hasPlace } from "../placement.js";
import type { AnyDatum, SeriesTransitionProps } from "../props.js";
import { transitionDescriptor, visibilityDescriptor } from "../props.js";
import type { Category, GroupKey } from "../series.js";
import { createSeries, groupIndices, WHOLE } from "../series.js";
import { keyedMemo } from "../util.js";
import type { BandLine, CurveBatch } from "./shared.js";
import {
	bandLine,
	bandLineItems,
	createCurveBatch,
	groupColors,
} from "./shared.js";

const DEFAULT_FILL_OPACITY = 0.2;
/** Robustness passes for `robust={true}`. */
const ROBUST_ITERATIONS = 2;

/**
 * Props of {@link regressionPlot}: `x` and `y` default to the index and the
 * datum when `data` is `number[]`; name them otherwise.
 *
 * @category Charts
 */
export interface RegressionPlotProps<T = unknown>
	extends SeriesTransitionProps<T> {
	/** The points the fit is through: one per datum. */
	data: readonly T[];
	/**
	 * Predictor, in data units (a `Date` reads as epoch ms). Defaults to the index when `data` is
	 * `number[]`; required otherwise.
	 */
	x?: Channel<T, PositionValue>;
	/**
	 * Response, in data units. Defaults to the datum when `data` is `number[]`; required otherwise.
	 * Pairs with a non-finite member are dropped.
	 */
	y?: Channel<T, number>;
	/**
	 * The fit: `"linear"`, `"poly"` (a polynomial of `degree`) or `"loess"` (a local smooth over
	 * `bandwidth` of the points).
	 * @default "linear"
	 */
	method?: "linear" | "poly" | "loess";
	/**
	 * Polynomial degree for `method="poly"`.
	 * @default 2
	 */
	degree?: number;
	/**
	 * Fraction of the points each local fit uses, for `method="loess"`.
	 * @default 0.3
	 */
	bandwidth?: number;
	/**
	 * Make a `method="loess"` smooth robust to outliers: `true` for 2 re-weighting passes, or a
	 * number of passes.
	 * @default false
	 */
	robust?: boolean | number;
	/**
	 * Confidence level of the band around the fit, 0..1 (0 for no band): the fitted mean's t-band
	 * for least squares, the standard-error band for LOESS (see {@link loessBand}).
	 * @default 0.95
	 */
	level?: number;
	/**
	 * How many x positions the fit is drawn through.
	 * @default 50
	 */
	samples?: number;
	/**
	 * The category of each datum: one fit per category, coloured through the chart's shared colour
	 * scale and legend. `color` wins.
	 */
	series?: Channel<T, BandKey>;
	/**
	 * Line and band colour, constant or `(d, i) => colour`. Defaults to the `series` colour, else
	 * the theme's first series colour.
	 */
	color?: ColorChannel<T>;
	/**
	 * Fill opacity of the band, 0..1.
	 * @default 0.2
	 */
	fillOpacity?: number;
	/** Line width. */
	strokeWidth?: number;
	/** Opacity 0..1. @default 1 */
	opacity?: number;
	/**
	 * Reveal, 0..1: the line and its band sweep in left to right together.
	 * @default 1
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	progress?: number;
	/**
	 * The data to transition to, fits matched by `series`: shared fits morph with their bands, new
	 * ones sweep in, leaving ones fade out. See {@link SeriesTransitionProps}.
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	to?: readonly T[];
	/** Paint order. */
	zIndex?: number;
	/** Set to false to hide the fits. */
	visible?: boolean;
}

type Fits = Map<GroupKey, RegressionPoint[]>;
/** One dataset's fits, one per group, in data units. */
function fitsOf(
	data: readonly unknown[],
	of: readonly Category[] | undefined,
	props: RegressionPlotProps<AnyDatum>,
	dates: DateSink | null,
): Fits {
	const xs = numberValues(
		data,
		props.x as Channel<unknown, PositionValue>,
		indexOf,
		"x",
		dates,
	);
	const ys = numberValues(
		data,
		props.y as Channel<unknown, number>,
		identity,
		"y",
		dates,
	);
	const method = props.method ?? "linear";
	const out: Fits = new Map();
	for (const [key, indices] of groupIndices(xs.length, of)) {
		const x = indices.map((i) => xs[i] as number);
		const y = indices.map((i) => ys[i] as number);
		out.set(
			key,
			method === "loess"
				? loessBand(x, y, {
						bandwidth: props.bandwidth,
						samples: props.samples,
						level: props.level,
						iterations:
							props.robust === true
								? ROBUST_ITERATIONS
								: typeof props.robust === "number"
									? props.robust
									: 0,
					})
				: fitRegression(x, y, {
						degree: method === "poly" ? (props.degree ?? 2) : 1,
						level: props.level,
						samples: props.samples,
					}),
		);
	}
	return out;
}

/** A fit's line and band in scene units through `system` (an empty band when it has none). */
function shapeOf(points: readonly RegressionPoint[], system: Mapper): BandLine {
	const line = points.map((p) => system.coordsToPoint(p.x, p.y));
	// Unsigned, so a fit already in scene units under a reversed y keeps its band.
	if (!points.some((p) => Math.abs(p.high - p.low) > 0))
		return bandLine(line, [], []);
	const base = floored(system);
	return bandLine(
		line,
		points.map((p) => system.coordsToPoint(p.x, p.high)),
		points.map((p) =>
			hasPlace(system, "x", p.x)
				? base.coordsToPoint(p.x, p.low)
				: system.coordsToPoint(p.x, p.low),
		),
	);
}

/** A fit through `coords`, read left to right, to morph mid-swap in that morph's units. */
function sceneFit(
	points: readonly RegressionPoint[],
	coords: Mapper,
): RegressionPoint[] {
	const system = floored(coords);
	const out = points.map((p) => {
		const at = system.coordsToPoint(p.x, p.y);
		return {
			x: at.x,
			y: at.y,
			low: system.coordsToPoint(p.x, p.low).y,
			high: system.coordsToPoint(p.x, p.high).y,
		};
	});
	return out.length > 1 &&
		(out[0] as RegressionPoint).x > (out[out.length - 1] as RegressionPoint).x
		? out.reverse()
		: out;
}

/**
 * A fit at update progress `u` between two fits: the fitted value and both band ends resampled onto
 * one shared x grid and blended per x, so the line stays inside its band.
 */
function morphFit(
	a: readonly RegressionPoint[],
	b: readonly RegressionPoint[],
	u: number,
): readonly RegressionPoint[] {
	if (u <= 0) return a;
	if (u >= 1) return b;
	const band = morphArea(
		a.map((p) => ({ x: p.x, y1: p.high, y2: p.low })),
		b.map((p) => ({ x: p.x, y1: p.high, y2: p.low })),
		u,
	);
	const line = morphArea(
		a.map((p) => ({ x: p.x, y1: p.y, y2: p.y })),
		b.map((p) => ({ x: p.x, y1: p.y, y2: p.y })),
		u,
	);
	return line.map((p, i) => ({
		x: p.x,
		y: p.y1,
		low: band[i]?.y2 ?? p.y1,
		high: band[i]?.y1 ?? p.y1,
	}));
}

/** What a regression keeps between updates. */
interface RegressionState {
	layer: ChartLayer;
	series: ReturnType<typeof createSeries<AnyDatum>>;
	join: ReturnType<typeof createGroupJoin>;
	from: (deps: readonly unknown[], make: () => Fits) => Fits;
	to: (deps: readonly unknown[], make: () => Fits) => Fits;
	shapes: (
		deps: readonly unknown[],
		make: () => Map<GroupKey, BandLine>,
	) => Map<GroupKey, BandLine>;
	batch: CurveBatch;
}

const states = new WeakMap<object, RegressionState>();

function draw(
	ctx: CompositeContext<RegressionPlotProps<AnyDatum>>,
): SceneNode[] {
	const state = states.get(ctx.node) as RegressionState;
	const props = ctx.props;
	const { layer } = state;
	const frame = layer.frame();
	const coords = layer.coords();
	if (!coords)
		throw new Error("RegressionPlot must be placed inside a chart or axes.");
	const dates = ctx.context(dateSinkContext);
	const theme = ctx.theme;
	const series = state.series({
		data: props.data,
		series: props.series,
		overridden: props.color !== undefined,
		mark: { line: true },
		dates,
	});
	const fitDeps = [
		props.x,
		props.y,
		props.method,
		props.degree,
		props.bandwidth,
		props.robust,
		props.level,
		props.samples,
		dates,
	];
	const fits = state.from([props.data, series.of, ...fitDeps], () =>
		fitsOf(props.data, series.of, props, dates),
	);
	const far = props.to;
	const toFits = far
		? state.to([far, props.series, ...fitDeps], () =>
				fitsOf(
					far,
					props.series === undefined
						? undefined
						: channelValues(far, props.series, undefined, "series", dates),
					props,
					dates,
				),
			)
		: undefined;
	const join = state.join({
		fromGroups: [...fits.keys()],
		toGroups: toFits ? [...toFits.keys()] : undefined,
		blend: props.blend,
		staging: props.staging,
		chartStages: frame?.join,
		enterStagger: props.enterStagger,
	});
	const extentOf = (side: Fits) => {
		const points = [...side.values()].flat();
		return {
			x: { values: points.map((p) => p.x) },
			y: { values: points.flatMap((p) => [p.low, p.high]) },
		};
	};
	layer.report({
		...extentOf(fits),
		color: transitionColor(series.extent, join.toCategories),
		transition: layerTransition(
			join,
			props.staging,
			toFits ? extentOf(toFits) : {},
		),
	});
	const progress = layer.progress(props.progress) ?? 1;
	const space = endSpace(frame, coords);
	/** Each fit's line and band in scene units on this frame. */
	const shapes = state.shapes(
		[
			fits,
			toFits,
			coords,
			frame?.ends,
			frame?.join,
			join.active ? join.t : -1,
			join.active ? props.enterStagger : 0,
		],
		() => {
			const out = new Map<GroupKey, BandLine>();
			if (!toFits) {
				for (const [key, points] of fits) out.set(key, shapeOf(points, coords));
				return out;
			}
			for (const key of join.groups) {
				const a = fits.get(key);
				const b = toFits.get(key);
				// Mid-swap, each end's fit through its own plot, morphed in scene
				// units along the axis changing kind, data units along the other.
				if (a && b)
					out.set(
						key,
						space.morph(a, b, join.update, {
							scene: sceneFit,
							morph: morphFit,
							build: shapeOf,
						}),
					);
				else if (a) out.set(key, shapeOf(a, space.coords("from")));
				else if (b) {
					const whole = shapeOf(b, space.coords("to"));
					const cut = sweepIn(
						{
							lines: whole.lines,
							rings: whole.bands,
						},
						join.enterOf(key as BandKey),
					);
					out.set(key, { lines: cut.lines, bands: cut.rings });
				}
			}
			return out;
		},
	);
	/** One front for every fit, across their joint extent. */
	const sweep = revealClipAlongX(
		[...shapes.values()].flatMap((shape) =>
			shape.bands.length > 0 ? shape.bands : shape.lines,
		),
		progress,
	);
	const groupColor = groupColors(layer, series, join);
	const explicitColor = resolveColor(props.color, theme);
	const colorOf = (key: GroupKey) => {
		const scaled = groupColor(key);
		if (scaled !== undefined) return scaled;
		const index =
			key === WHOLE
				? props.data.length > 0
					? 0
					: -1
				: (series.of?.indexOf(key as BandKey) ?? -1);
		return index >= 0 && explicitColor
			? explicitColor(props.data[index], index)
			: undefined;
	};
	const fallback = resolveThemeColor(
		theme.palette.series[0] ?? theme.palette.foreground,
		theme,
	);
	const items = bandLineItems(
		join.groups,
		(key) => shapes.get(key),
		(key) => join.fade(key),
		colorOf,
		fallback,
		"band",
	);
	state.batch.update(
		items,
		{
			stroke: fallback,
			strokeWidth: props.strokeWidth,
			fillOpacity: props.fillOpacity ?? DEFAULT_FILL_OPACITY,
			opacity: props.opacity,
			progress: progress > 0 ? 1 : 0,
			zIndex: props.zIndex,
			visible: props.visible,
		},
		sweep ?? undefined,
	);
	return [state.batch.node];
}

/**
 * A fitted trend with its confidence band over the data's x extent: least
 * squares (a line or polynomial) or a LOESS smooth. Draw it over a
 * `scatter` of the same data. See the `regression` and `loessBand` maths for
 * the fits alone.
 *
 * @example
 * ```ts
 * import { chart, regressionPlot, scatter } from "@sophistry/charts";
 * const rows = [1, 2, 3, 4].map((x) => ({ x, y: Math.sqrt(x) }));
 * chart.create({
 * 	width: 8,
 * 	height: 4,
 * 	children: [
 * 		scatter.create({ data: rows, x: "x", y: "y" }),
 * 		regressionPlot.create({ data: rows, x: "x", y: "y", method: "loess" }),
 * 	],
 * });
 * ```
 * @see https://sophistry.dev/reference/charts/
 * @category Charts
 */
export const regressionPlot = defineComposite<RegressionPlotProps<AnyDatum>>({
	name: "RegressionPlot",
	props: {
		data: { default: [], invalidates: Invalidate.UPDATE },
		x: { invalidates: Invalidate.UPDATE },
		y: { invalidates: Invalidate.UPDATE },
		method: { invalidates: Invalidate.UPDATE },
		degree: { invalidates: Invalidate.UPDATE },
		bandwidth: { invalidates: Invalidate.UPDATE },
		robust: { invalidates: Invalidate.UPDATE },
		level: { invalidates: Invalidate.UPDATE },
		samples: { invalidates: Invalidate.UPDATE },
		series: { invalidates: Invalidate.UPDATE },
		color: { invalidates: Invalidate.UPDATE },
		fillOpacity: { invalidates: Invalidate.UPDATE },
		strokeWidth: { invalidates: Invalidate.UPDATE },
		opacity: { invalidates: Invalidate.UPDATE },
		progress: { default: 1, invalidates: Invalidate.UPDATE },
		...transitionDescriptor,
		...visibilityDescriptor,
	},
	setup: (ctx) => {
		const layer = chartLayer(ctx);
		states.set(ctx.node, {
			layer,
			series: createSeries<AnyDatum>(layer),
			join: createGroupJoin(),
			from: keyedMemo(),
			to: keyedMemo(),
			shapes: keyedMemo(),
			batch: createCurveBatch(),
		});
		return draw(ctx);
	},
	update: (_changed, ctx) => draw(ctx),
});
