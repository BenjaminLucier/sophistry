/**
 * The shared `strip` and `beeswarm` engine: each dot's data side, band
 * placement, join frame, tooltip and circle layer, and the layer definition
 * both composites run. Internal to `strip` and `beeswarm`.
 */

import type { CircleProps, CompositeContext, SceneNode } from "@sophistry/core";
import { circle } from "@sophistry/core";
import type { BandKey, Point } from "@sophistry/core/geometry";
import { bandSpan } from "../band.js";
import { createBatchedMark } from "../batch.js";
import { type ChartLayer, chartLayer } from "../context.js";
import type { Channel, ColorChannel, DateSink } from "../data/channels.js";
import {
	colorResolver,
	dateSinkContext,
	identity,
	numberValues,
	resolveChannel,
} from "../data/channels.js";
import type { EndSpace } from "../end-space.js";
import { endSpace } from "../end-space.js";
import type { ChartFrame } from "../frame/types.js";
import { markItemsOf } from "../item-tooltip.js";
import type { JoinEnd, JoinFrame } from "../join.js";
import {
	createKeyedData,
	joinFrames,
	layerTransition,
	transitionColor,
} from "../join.js";
import { dodgeSpan } from "../math/dodge.js";
import { uniqueKeys } from "../math/ordinal.js";
import { blendCss } from "../mix.js";
import { floored } from "../placement.js";
import type { AnyDatum } from "../props.js";
import { createSeries, dodgeSlotsFor } from "../series.js";
import { orderRanks, staggered } from "../stagger.js";
import type { TooltipState } from "../tooltip.js";
import { datumValue, tooltipContext, tooltipText } from "../tooltip.js";
import { keyedMemo, mix, mixPoint } from "../util.js";
import type { PointHandlers } from "./shared.js";
import {
	createItemHandlers,
	NO_HANDLERS,
	stableShared,
	tooltipsOn,
} from "./shared.js";
import type { BeeswarmProps, StripProps } from "./strip.js";

const DEFAULT_RADIUS = 0.07;

export type AnyDotProps = StripProps<AnyDatum> & BeeswarmProps<AnyDatum>;

/** A band across the values, in scene units along the cross axis. */
interface CrossBand {
	center: number;
	size: number;
	low: number;
}

/** One dataset's dots in data units, one entry per datum. */
export interface DotSide {
	data: readonly unknown[];
	values: number[];
	categories: (BandKey | undefined)[] | undefined;
}

/** A dot on one frame: its value in data units, where across the values it sits (scene units), and its fill. */
interface DotState {
	value: number;
	cross: number;
	fill: string;
}

function blendDot(a: DotState, b: DotState, u: number): DotState {
	return {
		value: mix(a.value, b.value, u),
		cross: mix(a.cross, b.cross, u),
		fill: a.fill === b.fill ? a.fill : blendCss(a.fill, b.fill, u),
	};
}

type DodgeSlots = ReturnType<typeof dodgeSlotsFor>;

/** Where across its band each dot sits: one cross-axis scene coordinate per datum. */
export type Place = (
	props: AnyDotProps,
	alongs: readonly number[],
	groups: readonly (readonly [number[], CrossBand])[],
	radius: number,
	end: JoinEnd,
	side: DotSide,
	dates: DateSink | null,
) => number[];

interface DotItem {
	key: BandKey;
	center: Point;
	radius: number;
	fill: string;
	opacity: number;
	frame: JoinFrame<DotState>;
}

export interface DotLayerState {
	layer: ChartLayer;
	tooltip: TooltipState | null;
	keyed: ReturnType<typeof createKeyedData<AnyDatum>>;
	series: ReturnType<typeof createSeries<AnyDatum>>;
	dots: ReturnType<
		typeof createBatchedMark<
			DotItem,
			CircleProps,
			SceneNode<CircleProps>,
			keyof CircleProps
		>
	>;
	sides: {
		from: ReturnType<typeof keyedMemo<DotSide>>;
		to: ReturnType<typeof keyedMemo<DotSide>>;
	};
	shared: (next: Record<string, unknown>) => Record<string, unknown>;
	handlers: PointHandlers;
	current: { props: AnyDotProps; frame: ChartFrame | null };
}

function drawDots(
	ctx: CompositeContext<AnyDotProps>,
	state: DotLayerState,
	name: string,
	place: Place,
): SceneNode[] {
	const props = ctx.props;
	const { layer, tooltip } = state;
	const frame = layer.frame();
	const coords = layer.coords();
	if (!coords)
		throw new Error(`${name} must be placed inside a chart or axes.`);
	const dates = ctx.context(dateSinkContext);
	const theme = ctx.theme;
	state.current = { props, frame };
	const vertical = props.orientation !== "horizontal";

	const sideOf = (data: readonly unknown[], end: JoinEnd) =>
		state.sides[end]([data, props.value, props.category, dates], () => {
			const read = resolveChannel(
				props.category as Channel<unknown, BandKey> | undefined,
				undefined,
				"category",
				dates,
			);
			return {
				data,
				values: numberValues(
					data,
					props.value as Channel<unknown, number>,
					identity,
					"value",
					dates,
				),
				categories: read
					? data.map((d, i) => read(d, i) as BandKey | undefined)
					: undefined,
			};
		});
	const from = sideOf(props.data, "from");
	const to = props.to ? sideOf(props.to, "to") : undefined;
	const finite = (side: DotSide) =>
		side.values.flatMap((v, i) => (Number.isFinite(v) ? [i] : []));
	const series = state.series({
		data: props.data,
		series: props.series,
		overridden: props.color !== undefined,
		mark: { symbol: "circle" },
		dates,
	});
	const keyed = state.keyed({
		data: props.data,
		to: props.to,
		key: props.key,
		series: props.series,
		of: series.of,
		drawn: drawnFor(state, from, to, finite),
		blend: props.blend,
		staging: props.staging,
		chartStages: frame?.join,
		enterStagger: props.enterStagger,
		// Entering dots in `staggerOrder`: low values first, or by key hash.
		enterRanks: (entering, _join, toIndex) =>
			orderRanks(
				entering,
				props.staggerOrder,
				(key) => to?.values[toIndex(key)] ?? Number.NaN,
			),
		dates,
	});
	/** A side's extents: the values along one axis, the categories across. */
	const extentOf = (side: DotSide) => {
		const along = { values: side.values };
		const across = side.categories
			? {
					categories: side.categories.filter(
						(k): k is BandKey => k !== undefined && k !== null,
					),
				}
			: undefined;
		return vertical ? { x: across, y: along } : { x: along, y: across };
	};
	layer.report({
		...extentOf(from),
		color: transitionColor(series.extent, keyed.toOf),
		transition: layerTransition(keyed, props.staging, to ? extentOf(to) : {}),
	});

	/** Each dot's sub-band when dodging. */
	const dodging: DodgeSlots | undefined =
		props.dodge === true && series.of
			? dodgeSlotsFor(series.of, series.categories, series.scale)
			: undefined;
	const toOf = keyed.toOf;
	const toDodging: DodgeSlots | undefined =
		props.dodge === true && toOf
			? dodgeSlotsFor(toOf, uniqueKeys(toOf), series.scale)
			: undefined;
	const space = endSpace(frame, coords);
	const radius = props.radius ?? DEFAULT_RADIUS;

	/** One side's dots across the values, in scene units, by datum index (NaN for a dot not drawn). */
	const crossesOf = (
		side: DotSide,
		slots: DodgeSlots | undefined,
		end: JoinEnd,
	): number[] => {
		const system = space.coords(end);
		const alongs = side.values.map((v) => {
			if (!Number.isFinite(v)) return Number.NaN;
			return vertical
				? system.coordsToPoint(0, v).y
				: system.coordsToPoint(v, 0).x;
		});
		// One group per band: a category, or a category's series when dodging.
		const groups = new Map<unknown, Map<unknown, [number[], CrossBand]>>();
		const all: [number[], CrossBand][] = [];
		alongs.forEach((along, i) => {
			if (!Number.isFinite(along)) return;
			const key = side.categories?.[i];
			const sub = slots?.of(i);
			const inner =
				groups.get(key) ?? new Map<unknown, [number[], CrossBand]>();
			groups.set(key, inner);
			let entry = inner.get(sub);
			if (!entry) {
				entry = [
					[],
					bandOf(space, vertical, side, slots, i, end, baselineOf(props)),
				];
				inner.set(sub, entry);
				all.push(entry);
			}
			entry[0].push(i);
		});
		return place(props, alongs, all, radius, end, side, dates);
	};
	// Each side's places depend on the plot, so they re-run when it moves,
	// while the join below only when they changed.
	const fromCrosses = crossesOf(from, dodging, "from");
	const toCrosses = to ? crossesOf(to, toDodging, "to") : undefined;

	const fillOf = colorResolver(
		props.color as ColorChannel<unknown>,
		theme.palette.series.slice(0, 1),
		theme.palette.foreground,
		theme,
	);
	const frames = joinFrames<DotState>(
		keyed,
		(end, index) => {
			const side = end === "from" ? from : to;
			const crosses = end === "from" ? fromCrosses : toCrosses;
			if (!side || !crosses) return undefined;
			const cross = crosses[index] as number;
			if (!Number.isFinite(cross)) return undefined;
			const of = end === "from" ? series.of : keyed.toOf;
			return {
				value: side.values[index] as number,
				cross,
				fill: series.colorOf(of?.[index]) ?? fillOf(side.data[index], index),
			};
		},
		blendDot,
		space.swapping,
	);
	const keys = keyed.keys;
	const stagger = props.stagger ?? 0;
	const order =
		stagger > 0
			? orderRanks(
					keys,
					props.staggerOrder,
					(key) => frames.get(key)?.state.value ?? Number.NaN,
				)
			: undefined;
	const count = keyed.active ? keys.length : props.data.length;
	const progress = layer.progress(props.progress) ?? 1;
	const opacity = props.opacity ?? 1;
	const items: DotItem[] = [];
	keys.forEach((key, i) => {
		const own = frames.get(key);
		if (!own || !(own.presence > 0)) return;
		const t =
			staggered(progress, order?.[i] ?? 0, count, stagger) * own.presence;
		if (!(t > 0)) return;
		const center = space.shape(
			own,
			(dot, _end, system) =>
				vertical
					? { x: dot.cross, y: system.coordsToPoint(0, dot.value).y }
					: { x: system.coordsToPoint(dot.value, 0).x, y: dot.cross },
			mixPoint,
		);
		if (!center) return;
		// The radius grows as the dot fades in.
		items.push({
			key,
			center,
			radius: radius * t,
			fill: own.state.fill,
			opacity: opacity * t,
			frame: own,
		});
	});
	state.dots.update(
		items,
		state.shared({
			stroke: "none",
			fillOpacity: props.fillOpacity,
			zIndex: props.zIndex,
			visible: props.visible,
			...state.handlers.props(
				tooltipsOn(tooltip, props.tooltip),
				`${name}, ${items.length} dots`,
			),
		}) as never,
		{ transition: props.transition, animate: !keyed.active && progress >= 1 },
	);
	state.handlers.refresh();
	return [state.dots.node];
}

/** The cross-axis value a baseline-standing swarm rests on (data units), if it has one. */
const baselineOf = (props: AnyDotProps): number | undefined =>
	props.side === "positive" ? props.baseline : undefined;

/** The band a dot sits in, in scene units across the values; a sub-band of it when dodging. */
function bandOf(
	space: EndSpace,
	vertical: boolean,
	side: DotSide,
	slots: DodgeSlots | undefined,
	index: number,
	end: JoinEnd,
	baseline: number | undefined,
): CrossBand {
	const band = categoryBandOf(
		space,
		vertical,
		side.categories?.[index],
		!!side.categories,
		end,
		baseline,
	);
	const slot = slots?.of(index);
	if (!slots || slot === undefined) return band;
	const [lo, hi] = dodgeSpan(slot, slots.count, 0);
	const low = band.low + lo * band.size;
	const size = (hi - lo) * band.size;
	return { center: low + size / 2, size, low };
}

/** A category's band at one end, in scene units across the values (the whole plot without categories). */
function categoryBandOf(
	space: EndSpace,
	vertical: boolean,
	category: BandKey | undefined,
	categorised: boolean,
	end: JoinEnd,
	baseline: number | undefined,
): CrossBand {
	const system = space.coords(end);
	const area = system.area();
	const [lo, hi] = vertical ? [area.minX, area.maxX] : [area.minY, area.maxY];
	const stand =
		baseline === undefined
			? lo
			: vertical
				? floored(system).coordsToPoint(baseline, 0).x
				: floored(system).coordsToPoint(0, baseline).y;
	const whole =
		baseline === undefined
			? { center: (lo + hi) / 2, size: hi - lo, low: lo }
			: { center: stand, size: hi - lo, low: stand };
	if (!categorised) return whole;
	const span = bandSpan(space.band(end, vertical ? "x" : "y"), category);
	if (!span) return whole;
	const a = vertical
		? system.coordsToPoint(span[0], 0).x
		: system.coordsToPoint(0, span[0]).y;
	const b = vertical
		? system.coordsToPoint(span[1], 0).x
		: system.coordsToPoint(0, span[1]).y;
	return { center: (a + b) / 2, size: Math.abs(b - a), low: Math.min(a, b) };
}

/** The `drawn` function the join reads, stable while the sides are. */
const drawnFns = new WeakMap<
	object,
	{ a: DotSide; b?: DotSide; fn: unknown }
>();
function drawnFor(
	state: object,
	from: DotSide,
	to: DotSide | undefined,
	finite: (side: DotSide) => number[],
): (data: readonly unknown[]) => number[] {
	const last = drawnFns.get(state);
	if (last && last.a === from && last.b === to)
		return last.fn as (data: readonly unknown[]) => number[];
	const a = finite(from);
	const b = to ? finite(to) : [];
	const fn = (data: readonly unknown[]) =>
		data === from.data ? a : data === to?.data ? b : [];
	drawnFns.set(state, { a: from, b: to, fn });
	return fn;
}

/** A dot's tooltip: a row per channel. */
function tipText(state: DotLayerState, own: JoinFrame<DotState>) {
	const { props, frame } = state.current;
	const vertical = props.orientation !== "horizontal";
	const data = own.end === "to" ? props.to : props.data;
	const datum = data?.[own.index];
	return tooltipText(
		props.tooltip,
		() => [
			{
				channel: "category",
				of: props.category,
				value: datumValue(props.category, datum, own.index),
				format: frame?.format(vertical ? "x" : "y"),
			},
			{
				channel: "series",
				of: props.series,
				value: datumValue(props.series, datum, own.index),
				format: frame?.format("series"),
				color: own.state.fill,
			},
			{
				channel: "value",
				of: props.value,
				value: own.state.value,
				format: frame?.format(vertical ? "y" : "x"),
			},
		],
		datum,
		own.index,
		state.tooltip ?? undefined,
	);
}

/** `setup` and `update` of one dot layout. */
export function dotDefinition(name: string, place: Place) {
	const states = new WeakMap<object, DotLayerState>();
	const run = (ctx: CompositeContext<AnyDotProps>) =>
		drawDots(ctx, states.get(ctx.node) as DotLayerState, name, place);
	return {
		setup: (ctx: CompositeContext<AnyDotProps>) => {
			const layer = chartLayer(ctx);
			const tooltip = ctx.context(tooltipContext);
			const state: DotLayerState = {
				layer,
				tooltip,
				keyed: createKeyedData<AnyDatum>(),
				series: createSeries<AnyDatum>(layer),
				dots: createBatchedMark<
					DotItem,
					CircleProps,
					SceneNode<CircleProps>,
					keyof CircleProps
				>(circle as never, {
					channels: {
						center: (item) => item.center,
						radius: (item) => item.radius,
						fill: (item) => item.fill,
						opacity: (item) => item.opacity,
					},
					enter: { radius: 0 },
					exit: { radius: 0 },
				}),
				sides: { from: keyedMemo(), to: keyedMemo() },
				shared: stableShared(),
				handlers: NO_HANDLERS,
				current: { props: ctx.props, frame: null },
			};
			state.handlers = createItemHandlers(
				state.layer,
				tooltip,
				markItemsOf(state.dots),
				(own) => tipText(state, own.frame),
				(own) => own.center,
			);
			states.set(ctx.node, state);
			return run(ctx);
		},
		update: (_changed: unknown, ctx: CompositeContext<AnyDotProps>) => run(ctx),
	};
}
