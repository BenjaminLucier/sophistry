/**
 * `violinPlot`: a violin plot, its own chart with one mirrored kernel
 * density silhouette per group and its median marked. Violins and median
 * ticks draw as one path batch. Reveals widen violins out of their centre
 * line; keyed transitions blend densities on a shared grid.
 */

import type {
	CompositeContext,
	CoordinateSystem,
	PathBatchItem,
	SceneNode,
} from "@sophistry/core";
import {
	type ColorSpec,
	defineComposite,
	Invalidate,
	pathBatch,
} from "@sophistry/core";
import type { BandKey, Point, Range } from "@sophistry/core/geometry";
import { chart } from "../chart.js";
import type { ChartLayer } from "../context.js";
import { chartLayer } from "../context.js";
import type { Channel, ColorChannel } from "../data/channels.js";
import { endSpace } from "../end-space.js";
import type { ChartProps, ChartYAxisOptions } from "../frame/types.js";
import type { JoinEnd, JoinFrame } from "../join.js";
import { createKeyedData } from "../join.js";
import { dodgeSpan } from "../math/dodge.js";
import type { JoinStaging } from "../math/join.js";
import type { ViolinProfile } from "../math/violin.js";
import {
	blendViolinProfiles,
	violinProfile,
	violinProfileRing,
} from "../math/violin.js";
import { blendCss } from "../mix.js";
import { floorAt, hasPlace, placesAll } from "../placement.js";
import type { AnyDatum, StaggerProps, TransitionProps } from "../props.js";
import { transitionDescriptor, visibilityDescriptor } from "../props.js";
import { createSeries } from "../series.js";
import { staggered } from "../stagger.js";
import { medianOf, mix, shallowEqual } from "../util.js";
import { finishStatFrames, readStatSeries } from "./frames.js";
import type { GroupTransition } from "./groups.js";
import {
	categoryName,
	createGroupData,
	DODGE_GAP,
	presetChartProps,
	updateChanged,
} from "./groups.js";

const DEFAULT_FILL_OPACITY = 0.7;
const DEFAULT_SCALE = 0.4;
const DEFAULT_NAME_FONT_SIZE = 0.28;
const DEFAULT_NUMBER_GAP = 0.16;
const MEDIAN_LINE_HALF_WIDTH = 0.18;

/**
 * Props of {@link violinPlot}. `values` is required unless `data` is
 * `number[][]`.
 *
 * @category Charts
 */
export interface ViolinPlotProps<T = unknown>
	extends TransitionProps<T>,
		StaggerProps {
	/** One violin per datum, each holding (or yielding via `values`) one group's raw sample. */
	data: readonly T[];
	/**
	 * The group's raw sample, in data units. Defaults to the datum when `data` is `number[][]`;
	 * required otherwise. Groups with fewer than 2 finite values draw no violin.
	 */
	values?: Channel<T, readonly number[]>;
	/** The name drawn under each violin. With a `series`, violins sharing a name share its slot. */
	label?: Channel<T, string>;
	/**
	 * The series each violin belongs to: colours violins through the chart's colour scale and
	 * legend; with a `label`, violins sharing a name stand side by side in its slot. `color` wins.
	 */
	series?: Channel<T, BandKey>;
	/**
	 * The legend for `series`: `"right"`, `"top"`, or `false`. As `chart`'s `legend`. Defaults to
	 * `"right"` with a series.
	 */
	legend?: boolean | "right" | "top";
	/**
	 * Gaussian kernel bandwidth, in data units. Defaults to Silverman's rule of thumb, per group.
	 */
	bandwidth?: number;
	/**
	 * How many points each violin's density is evaluated at.
	 * @default 80
	 */
	samples?: number;
	/**
	 * Half-width of a violin at its widest, as a fraction of the slot pitch. Every violin shares
	 * it, so shapes compare but absolute densities don't.
	 * @default 0.4
	 */
	scale?: number;
	/** `[min, max, step?]` in data units. Omitted, fitted to the data (including 0). */
	yRange?: Range;
	/** Width of the plotting area. */
	width: number;
	/** Height of the plotting area. */
	height: number;
	/** Centre of the plotting area. Defaults to the origin. */
	center?: Point;
	/**
	 * One colour for every violin, or `(d, i) => colour`. Wins over `colors` and `series` (whose
	 * legend then goes).
	 */
	color?: ColorChannel<T>;
	/**
	 * Colours cycled across the violins by index, or across the `series` categories. Defaults to
	 * the theme's categorical colours.
	 */
	colors?: readonly ColorSpec[];
	/**
	 * Fill opacity, 0..1.
	 * @default 0.7
	 */
	fillOpacity?: number;
	/**
	 * Draw a short tick at each group's median.
	 * @default true
	 */
	median?: boolean;
	/**
	 * The value axis: `false` hides it; an object styles it and sets its ticks.
	 * @default true
	 */
	yAxis?: boolean | ChartYAxisOptions;
	/**
	 * Reveal, 0..1: the frame first, then each violin widens out of its centre line.
	 * @default 1
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	progress?: number;
	/**
	 * Fraction of the violins' reveal spent staggering violin after violin, left to right, 0..0.95.
	 * @default 0
	 */
	stagger?: number;
	/**
	 * The data to transition to, groups matched by `label` and `series` (else by place): densities
	 * blend on a shared grid and medians move; new groups widen in, removed ones narrow out. See
	 * {@link TransitionProps}.
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	to?: readonly T[];
	zIndex?: number;
	visible?: boolean;
	/** Drawn inside the chart's coordinate context. */
	children?: readonly SceneNode[];
}

/* ------------------------------------------------------------------ layer */

interface ViolinsProps<T = unknown> {
	data: readonly T[];
	groups: readonly (readonly number[])[];
	slots: (index: number) => BandKey;
	/** Violins sharing a slot stand side by side, one sub-slot per series. */
	dodge: boolean;
	series?: Channel<T, BandKey>;
	stagger: number;
	bandwidth?: number;
	samples?: number;
	scale: number;
	median: boolean;
	color?: ColorChannel<T>;
	colors?: readonly ColorSpec[];
	fillOpacity?: number;
	zIndex?: number;
	visible?: boolean;
	transition?: GroupTransition<T>;
	blend?: number;
	staging?: JoinStaging;
	enterStagger?: number;
}

/** One group's violin before it is placed: its density's profile and median. */
interface ViolinShape {
	profile: ViolinProfile | null;
	median: number | undefined;
}

/** A violin in data units: where it stands, its density's profile, its median and colour. */
interface ViolinState {
	center: number;
	half: number;
	/** Null for a group too small for a density (its median may still show). */
	profile: ViolinProfile | null;
	median: number | undefined;
	color: string;
}

/** Two violins blended at `u`: place in data units, densities on a shared grid, the median in data units, colours in OKLCH. */
function blendViolin(a: ViolinState, b: ViolinState, u: number): ViolinState {
	return {
		center: mix(a.center, b.center, u),
		half: mix(a.half, b.half, u),
		profile: blendViolinProfiles(a.profile, b.profile, u),
		median:
			a.median === undefined || b.median === undefined
				? u < 0.5
					? a.median
					: b.median
				: mix(a.median, b.median, u),
		color: blendCss(a.color, b.color, u),
	};
}

/** One end's violins before they are placed, cached by groups and KDE options: the KDE runs only when data changes. */
function shapesCache() {
	let last:
		| {
				args: unknown[];
				value: (ViolinShape | null)[] | undefined;
		  }
		| undefined;
	return (
		groups: readonly (readonly number[])[] | undefined,
		bandwidth: number | undefined,
		samples: number | undefined,
		withMedian: boolean,
	) => {
		const args = [groups, bandwidth, samples, withMedian];
		if (last && shallowEqual(last.args, args)) return last.value;
		const value = groups?.map((group) => {
			const profile = violinProfile(group, { bandwidth, samples });
			const middle = withMedian ? medianOf(group) : undefined;
			return profile || middle !== undefined
				? { profile, median: middle }
				: null;
		});
		last = { args, value };
		return value;
	};
}

interface ViolinsState {
	layer: ChartLayer;
	keyed: ReturnType<typeof createKeyedData<AnyDatum>>;
	series: ReturnType<typeof createSeries<AnyDatum>>;
	shapes: ReturnType<typeof shapesCache>;
	toShapes: ReturnType<typeof shapesCache>;
	batch: SceneNode;
}

const violinsStates = new WeakMap<object, ViolinsState>();

function drawViolins(
	ctx: CompositeContext<ViolinsProps<AnyDatum>>,
): SceneNode[] {
	const state = violinsStates.get(ctx.node) as ViolinsState;
	const props = ctx.props;
	const { layer } = state;
	const frame = layer.frame();
	const coords = layer.coords();
	if (!coords) return [state.batch];
	const theme = ctx.theme;
	const transition = props.transition;

	const read = readStatSeries(ctx, state, props);
	const { keyed, dodging, toDodging } = read;
	const shapes =
		state.shapes(props.groups, props.bandwidth, props.samples, props.median) ??
		[];
	const toShapes = state.toShapes(
		transition?.groups,
		props.bandwidth,
		props.samples,
		props.median,
	);

	const space = endSpace(frame, coords);
	/**
	 * One end's violin centre lines and widest half-widths, in data units: the slot's centre and
	 * `scale`, or a sub-slot when dodging.
	 */
	const placesOf = (
		end: JoinEnd,
		data: readonly unknown[],
		slotOf: (index: number) => BandKey,
		dodge: typeof dodging,
	) => {
		const band = space.band(end, "x");
		return data.map((_, index) => {
			const key = slotOf(index);
			const start = band?.start(key);
			const middle =
				band && start !== undefined ? start + band.bandwidth / 2 : index + 0.5;
			const slot = dodge?.of(index);
			if (!dodge || slot === undefined || dodge.count <= 1)
				return { center: middle, half: props.scale };
			const [from, to] = dodgeSpan(slot, dodge.count, DODGE_GAP);
			const left = middle - props.scale;
			return {
				center: left + props.scale * (from + to),
				half: props.scale * (to - from),
			};
		});
	};
	const places = placesOf("from", props.data, props.slots, dodging);
	const toPlaces = transition
		? placesOf("to", transition.to, transition.slots.to.of, toDodging)
		: undefined;

	const { frames, order, progress } = finishStatFrames(
		ctx,
		state,
		props,
		read,
		{
			stats: shapes,
			toStats: toShapes,
			places,
			toPlaces,
			make: (own, place, color) => ({
				...place,
				profile: own.profile,
				median: own.median,
				color,
			}),
			blend: blendViolin,
		},
	);
	/** Left to right: the stagger order, by where each key's violin stands (or would, with no sample). */
	const keys = keyed.keys;
	const foreground = theme.palette.foreground;

	const items: PathBatchItem[] = [];
	keys.forEach((key, i) => {
		const own = frames.get(key) as JoinFrame<ViolinState> | undefined;
		if (!own || own.presence <= 0) return;
		/** How wide this violin has opened, 0..1, its presence in the join folded in. */
		const t =
			staggered(progress, order?.[i] ?? 0, keys.length, props.stagger) *
			own.presence;
		if (!(t > 0)) return;
		for (const item of violinItems(
			coords,
			own.state,
			t,
			props.scale,
			foreground,
		))
			items.push(item);
	});

	state.batch.update({
		items,
		stroke: "none",
		fillOpacity: props.fillOpacity ?? DEFAULT_FILL_OPACITY,
		zIndex: props.zIndex,
		visible: props.visible,
	} as never);
	return [state.batch];
}

/**
 * A violin's outline above the axis's low end: closed flat on it where the
 * samples run on to values the axis has no place for.
 */
function placedRing(
	coords: CoordinateSystem,
	ring: readonly Point[],
): readonly Point[] {
	if (placesAll(coords)) return ring;
	const shown = ring.map((at) => hasPlace(coords, "y", at.y));
	const count = ring.length;
	return ring.flatMap((at, i) => {
		if (shown[i]) return [at];
		if (!shown[(i + 1) % count] && !shown[(i + count - 1) % count]) return [];
		return [{ x: at.x, y: floorAt(coords, "y", at.y) }];
	});
}

/** One violin's items in scene units, widened `t` out of its centre line: its body, then its median tick. */
function violinItems(
	coords: CoordinateSystem,
	violin: ViolinState,
	t: number,
	scale: number,
	foreground: string,
): PathBatchItem[] {
	const centre = violin.center;
	/** A data-space x, `t` of the way out from the centre line. */
	const widen = (x: number) => centre + (x - centre) * t;
	const items: PathBatchItem[] = [];
	if (violin.profile) {
		const ring = placedRing(
			coords,
			violinProfileRing(violin.profile, centre, violin.half),
		);
		if (ring.length > 0)
			items.push({
				closed: true,
				fill: violin.color,
				stroke: "none",
				polylines: [ring.map((at) => coords.coordsToPoint(widen(at.x), at.y))],
			});
	}
	if (violin.median !== undefined && hasPlace(coords, "y", violin.median)) {
		/** The median tick's half-width: in proportion to the violin's. */
		const tick =
			scale > 0
				? (MEDIAN_LINE_HALF_WIDTH * violin.half) / scale
				: MEDIAN_LINE_HALF_WIDTH;
		items.push({
			closed: false,
			stroke: foreground,
			polylines: [
				[
					coords.coordsToPoint(widen(centre - tick), violin.median),
					coords.coordsToPoint(widen(centre + tick), violin.median),
				],
			],
		});
	}
	return items;
}

/**
 * The violins of a {@link violinPlot}, centred in their slots or sub-slots;
 * with a `transition`, one per join key. Internal: the preset is the API.
 */
const violinPlotViolins = defineComposite<ViolinsProps<AnyDatum>>({
	name: "ViolinPlotViolins",
	props: {
		data: { default: [], invalidates: Invalidate.UPDATE },
		groups: { default: [], invalidates: Invalidate.UPDATE },
		slots: {
			default: (index: number) => index,
			invalidates: Invalidate.UPDATE,
		},
		dodge: { default: false, invalidates: Invalidate.UPDATE },
		series: { invalidates: Invalidate.UPDATE },
		stagger: { default: 0, invalidates: Invalidate.UPDATE },
		bandwidth: { invalidates: Invalidate.UPDATE },
		samples: { invalidates: Invalidate.UPDATE },
		scale: { default: DEFAULT_SCALE, invalidates: Invalidate.UPDATE },
		median: { default: true, invalidates: Invalidate.UPDATE },
		color: { invalidates: Invalidate.UPDATE },
		colors: { invalidates: Invalidate.UPDATE },
		fillOpacity: { invalidates: Invalidate.UPDATE },
		...visibilityDescriptor,
		transition: { invalidates: Invalidate.UPDATE },
		blend: { invalidates: Invalidate.UPDATE },
		staging: { invalidates: Invalidate.UPDATE },
		enterStagger: { invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => {
		const layer = chartLayer(ctx);
		violinsStates.set(ctx.node, {
			layer,
			keyed: createKeyedData<AnyDatum>(),
			series: createSeries<AnyDatum>(layer),
			shapes: shapesCache(),
			toShapes: shapesCache(),
			batch: pathBatch.create({ items: [] }),
		});
		return drawViolins(ctx);
	},
	update: (_changed, ctx) => drawViolins(ctx),
});

/* ----------------------------------------------------------------- preset */

interface ViolinPlotState {
	read: ReturnType<typeof createGroupData<AnyDatum>>;
	latest: ReturnType<ReturnType<typeof createGroupData<AnyDatum>>> | null;
	categoryLabel: (key: BandKey, index: number) => string;
	violins: SceneNode<ViolinsProps<AnyDatum>>;
	plot: SceneNode<ChartProps>;
	lastChart: Partial<ChartProps> | undefined;
	lastLayer: Partial<ViolinsProps<AnyDatum>> | undefined;
	children: readonly SceneNode[];
}

const presetStates = new WeakMap<object, ViolinPlotState>();

function drawPreset(
	ctx: CompositeContext<ViolinPlotProps<AnyDatum>>,
): SceneNode[] {
	const state = presetStates.get(ctx.node) as ViolinPlotState;
	const props = ctx.props;
	const read = state.read(props);
	state.latest = read;
	state.lastLayer = updateChanged(
		state.violins,
		{
			data: props.data,
			groups: read.groups,
			slots: read.ends?.from.of ?? read.slots.of,
			dodge: read.ends?.dodge ?? read.slots.named,
			series: props.series,
			stagger: props.stagger ?? 0,
			bandwidth: props.bandwidth,
			samples: props.samples,
			scale: props.scale ?? DEFAULT_SCALE,
			median: props.median !== false,
			color: props.color,
			colors: props.colors,
			fillOpacity: props.fillOpacity,
			zIndex: props.zIndex,
			visible: props.visible,
			transition: read.transition,
			blend: props.blend,
			staging: props.staging,
			enterStagger: props.enterStagger,
		},
		state.lastLayer,
		Object.is,
	);
	state.lastChart = updateChanged(
		state.plot,
		presetChartProps(props, read, {
			numberFontSize: DEFAULT_NAME_FONT_SIZE,
			numberGap: DEFAULT_NUMBER_GAP,
			// A violin floats at its values; there is no baseline to stand on.
			line: false,
			categoryLabel: state.categoryLabel,
		}),
		state.lastChart,
	);
	const children = [state.violins, ...ctx.children];
	if (!shallowEqual(children, state.children)) {
		state.children = children;
		state.plot.set("children", children as never);
	}
	return [state.plot];
}

/**
 * A violin plot: one mirrored kernel density silhouette per group, with its
 * median marked. It is its own plot, sized by `width`/`height`; don't put it
 * inside an `axes` or `chart`. Violins and median ticks draw as one path
 * batch. See {@link violinRing} for the geometry alone.
 *
 * @example
 * ```ts
 * import { violinPlot } from "@sophistry/charts";
 *
 * violinPlot.create({
 * 	data: [{ arm: "control", scores: [3, 4, 4, 5, 6, 7, 12] }],
 * 	values: "scores", label: "arm", width: 6, height: 4,
 * });
 * ```
 *
 * @see https://sophistry.dev/reference/charts/
 * @category Charts
 */
export const violinPlot = defineComposite<ViolinPlotProps<AnyDatum>>({
	name: "ViolinPlot",
	props: {
		data: { default: [], invalidates: Invalidate.UPDATE },
		values: { invalidates: Invalidate.UPDATE },
		label: { invalidates: Invalidate.UPDATE },
		series: { invalidates: Invalidate.UPDATE },
		legend: { invalidates: Invalidate.UPDATE },
		bandwidth: { invalidates: Invalidate.UPDATE },
		samples: { invalidates: Invalidate.UPDATE },
		scale: { invalidates: Invalidate.UPDATE },
		yRange: { invalidates: Invalidate.UPDATE },
		width: { default: 8, invalidates: Invalidate.UPDATE },
		height: { default: 4, invalidates: Invalidate.UPDATE },
		center: { invalidates: Invalidate.UPDATE },
		color: { invalidates: Invalidate.UPDATE },
		colors: { invalidates: Invalidate.UPDATE },
		fillOpacity: { invalidates: Invalidate.UPDATE },
		median: { invalidates: Invalidate.UPDATE },
		yAxis: { invalidates: Invalidate.UPDATE },
		progress: { default: 1, invalidates: Invalidate.UPDATE },
		stagger: { invalidates: Invalidate.UPDATE },
		...transitionDescriptor,
		...visibilityDescriptor,
		children: { kind: "children", invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => {
		const state: ViolinPlotState = {
			read: createGroupData<AnyDatum>(),
			latest: null,
			categoryLabel: (key, index) =>
				state.latest ? categoryName(state.latest, key, index) : String(key),
			violins: violinPlotViolins.create({} as never),
			plot: chart.create({ width: 8, height: 4 }),
			lastChart: undefined,
			lastLayer: undefined,
			children: [],
		};
		presetStates.set(ctx.node, state);
		return drawPreset(ctx);
	},
	update: (_changed, ctx) => drawPreset(ctx),
});
