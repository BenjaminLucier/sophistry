/**
 * The box layer behind `boxPlot`: its props, box state and keyed blending,
 * its path-batch and outlier-dot drawing, and its reveal. Internal: the
 * preset is the public API.
 */

import type {
	CircleProps,
	CompositeContext,
	CoordinateSystem,
	PathBatchItem,
	SceneNode,
} from "@sophistry/core";
import {
	type ColorSpec,
	circle,
	defineComposite,
	Invalidate,
	pathBatch,
} from "@sophistry/core";
import type { BandKey, Point } from "@sophistry/core/geometry";
import { clamp01 } from "@sophistry/core/geometry";
import type { BatchItem } from "../batch.js";
import { createBatchedMark } from "../batch.js";
import type { ChartLayer } from "../context.js";
import { chartLayer } from "../context.js";
import type { Channel, ColorChannel } from "../data/channels.js";
import { endSpace } from "../end-space.js";
import type { JoinEnd, JoinFrame } from "../join.js";
import { createKeyedData } from "../join.js";
import type { BoxplotStats } from "../math/boxplot.js";
import { boxplotStats } from "../math/boxplot.js";
import { dodgeSpan } from "../math/dodge.js";
import type { JoinStaging } from "../math/join.js";
import { blendCss } from "../mix.js";
import { floorAt, hasPlace } from "../placement.js";
import type { AnyDatum } from "../props.js";
import { visibilityDescriptor } from "../props.js";
import { createSeries } from "../series.js";
import { staggered } from "../stagger.js";
import { mix } from "../util.js";
import { finishStatFrames, readStatSeries } from "./frames.js";
import type { GroupTransition } from "./groups.js";
import { DODGE_GAP } from "./groups.js";

/* ------------------------------------------------------------------ layer */

export const DEFAULT_WHISKER_SCALE = 1.5;
const DEFAULT_FILL_OPACITY = 0.75;
const OUTLIER_RADIUS = 0.06;
/** Where each part of one box's reveal ends, as a share of it: box, whiskers, outliers. */
const BOX_END = 0.5;
const WHISKER_END = 0.85;

/** Props of the inner layer: what the preset has read, plus the style. */
export interface BoxesProps<T = unknown> {
	data: readonly T[];
	groups: readonly (readonly number[])[];
	slots: (index: number) => BandKey;
	/** Boxes sharing a slot stand side by side, one sub-slot per series. */
	dodge: boolean;
	series?: Channel<T, BandKey>;
	stagger: number;
	whiskerScale: number;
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

/** An outlier of a box in a keyed transition: its key within the box, its value, and how present it is (0..1). */
interface Outlier {
	key: string;
	value: number;
	weight: number;
}

/** A box in data units: where it stands, its summary, its colour and its outliers. */
interface BoxState {
	center: number;
	half: number;
	q1: number;
	median: number;
	q3: number;
	low: number;
	high: number;
	color: string;
	outliers: readonly Outlier[];
}

/** One outlier dot on a frame. */
interface OutlierDot extends BatchItem {
	center: Point;
	color: string;
	/** How far into its reveal: its outline traced, its fill coming up. */
	progress: number;
	opacity: number;
}

/**
 * Each outlier's key within its box: its side and place counting outward (`lo:0` nearest below,
 * `hi:0` nearest above), in ascending value.
 */
function keyedOutliers(stats: BoxplotStats): Outlier[] {
	const below = stats.outliers.filter((value) => value < stats.q1);
	return stats.outliers.map((value, i) => ({
		key:
			i < below.length
				? `lo:${below.length - 1 - i}`
				: `hi:${i - below.length}`,
		value,
		weight: 1,
	}));
}

function boxState(
	stats: BoxplotStats,
	place: { center: number; half: number },
	color: string,
): BoxState {
	return {
		center: place.center,
		half: place.half,
		q1: stats.q1,
		median: stats.median,
		q3: stats.q3,
		low: stats.low,
		high: stats.high,
		color,
		outliers: keyedOutliers(stats),
	};
}

/**
 * Two boxes blended at `u`: place and statistics in data units, colours in OKLCH, matched outliers
 * moving and the rest fading.
 */
function blendBox(a: BoxState, b: BoxState, u: number): BoxState {
	const far = new Map(b.outliers.map((o) => [o.key, o]));
	const outliers: Outlier[] = a.outliers.map((o) => {
		const match = far.get(o.key);
		return match
			? { key: o.key, value: mix(o.value, match.value, u), weight: 1 }
			: { ...o, weight: 1 - u };
	});
	const near = new Set(a.outliers.map((o) => o.key));
	for (const o of b.outliers)
		if (!near.has(o.key)) outliers.push({ ...o, weight: u });
	return {
		center: mix(a.center, b.center, u),
		half: mix(a.half, b.half, u),
		q1: mix(a.q1, b.q1, u),
		median: mix(a.median, b.median, u),
		q3: mix(a.q3, b.q3, u),
		low: mix(a.low, b.low, u),
		high: mix(a.high, b.high, u),
		color: blendCss(a.color, b.color, u),
		outliers,
	};
}

/** A key as a string, unique across key types (`1` and `"1"` differ). */
const keyString = (key: BandKey) => `${typeof key}:${String(key)}`;

/** What the layer keeps between updates. */
interface BoxesState {
	layer: ChartLayer;
	keyed: ReturnType<typeof createKeyedData<AnyDatum>>;
	series: ReturnType<typeof createSeries<AnyDatum>>;
	stats: (
		groups: readonly (readonly number[])[] | undefined,
		whiskerScale: number,
	) => (BoxplotStats | null)[] | undefined;
	toStats: (
		groups: readonly (readonly number[])[] | undefined,
		whiskerScale: number,
	) => (BoxplotStats | null)[] | undefined;
	boxes: SceneNode;
	dots: ReturnType<
		typeof createBatchedMark<
			OutlierDot,
			CircleProps,
			SceneNode<CircleProps>,
			keyof CircleProps
		>
	>;
	/** Each key's items, by box frame, so an unchanged box hands the batch the same item objects. */
	itemCache: Map<BandKey, { signature: string; items: PathBatchItem[] }>;
}

const boxesStates = new WeakMap<object, BoxesState>();

/** Each group's summary, cached by the groups and fence. */
function statsCache() {
	let last:
		| {
				groups: readonly (readonly number[])[] | undefined;
				scale: number;
				value: (BoxplotStats | null)[] | undefined;
		  }
		| undefined;
	return (
		groups: readonly (readonly number[])[] | undefined,
		whiskerScale: number,
	) => {
		if (last && last.groups === groups && last.scale === whiskerScale)
			return last.value;
		const value = groups?.map((group) => boxplotStats(group, { whiskerScale }));
		last = { groups, scale: whiskerScale, value };
		return value;
	};
}

function drawBoxes(ctx: CompositeContext<BoxesProps<AnyDatum>>): SceneNode[] {
	const state = boxesStates.get(ctx.node) as BoxesState;
	const props = ctx.props;
	const { layer } = state;
	const frame = layer.frame();
	const coords = layer.coords();
	if (!coords) return [state.boxes, state.dots.node];
	const theme = ctx.theme;
	const transition = props.transition;

	const read = readStatSeries(ctx, state, props);
	const { keyed, dodging, toDodging } = read;
	const stats = state.stats(props.groups, props.whiskerScale) ?? [];
	const toStats = state.toStats(transition?.groups, props.whiskerScale);

	const space = endSpace(frame, coords);
	/** One end's box centres and half-widths along x, in data units. */
	const placesOf = (
		end: JoinEnd,
		data: readonly unknown[],
		slotOf: (index: number) => BandKey,
		dodge: typeof dodging,
	) => {
		const band = space.band(end, "x");
		return data.map((_, index) => {
			const key = slotOf(index);
			if (!band) return { center: index + 0.5, half: 0 };
			const start = band.start(key) ?? index;
			const slot = dodge?.of(index);
			if (!dodge || slot === undefined || dodge.count <= 1) {
				return {
					center: start + band.bandwidth / 2,
					half: band.bandwidth / 2,
				};
			}
			const [from, to] = dodgeSpan(slot, dodge.count, DODGE_GAP);
			return {
				center: start + (band.bandwidth * (from + to)) / 2,
				half: (band.bandwidth * (to - from)) / 2,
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
			stats,
			toStats,
			places,
			toPlaces,
			make: (own, place, color) => boxState(own, place, color),
			blend: blendBox,
		},
	);
	/** Left to right: the stagger order, by where each key's box stands (or would, with no sample). */
	const keys = keyed.keys;
	const background = theme.palette.background;

	const items: PathBatchItem[] = [];
	const dots: OutlierDot[] = [];
	const cache = new Map<
		BandKey,
		{ signature: string; items: PathBatchItem[] }
	>();
	keys.forEach((key, i) => {
		const own = frames.get(key) as JoinFrame<BoxState> | undefined;
		if (!own || own.presence <= 0) return;
		/** This box's own reveal, its presence in the join folded in (an exit is the reveal run back). */
		const t =
			staggered(progress, order?.[i] ?? 0, keys.length, props.stagger) *
			own.presence;
		const opened = clamp01(t / BOX_END);
		const reached = clamp01((t - BOX_END) / (WHISKER_END - BOX_END));
		const outlying = clamp01((t - WHISKER_END) / (1 - WHISKER_END));
		const box = own.state;
		const drawn = boxItems(coords, box, opened, reached, background);
		const signature = drawn.signature;
		const previous = state.itemCache.get(key);
		const kept =
			previous && previous.signature === signature ? previous : drawn;
		cache.set(key, kept);
		for (const item of kept.items) items.push(item);
		if (outlying > 0) {
			const cx = coords.coordsToPoint(box.center, 0).x;
			const prefix = keyString(key);
			for (const o of box.outliers) {
				if (!hasPlace(coords, "y", o.value)) continue;
				dots.push({
					key: `${prefix}\u0001${o.key}`,
					center: { x: cx, y: coords.coordsToPoint(0, o.value).y },
					color: box.color,
					progress: outlying,
					// A matched outlier is whole; one only one end has fades with the update.
					opacity: o.weight < 1 ? o.weight : 1,
				});
			}
		}
	});
	state.itemCache = cache;

	const visible = props.visible;
	state.boxes.update({
		items,
		fillOpacity: props.fillOpacity ?? DEFAULT_FILL_OPACITY,
		zIndex: props.zIndex,
		visible,
	} as never);
	state.dots.update(dots, {
		zIndex: props.zIndex,
		visible,
	} as never);
	return [state.boxes, state.dots.node];
}

/**
 * One box's path-batch items in scene units, `opened` and `reached` of the
 * way through its reveal: its whiskers and caps (once they have begun), its
 * box and its median line (once it has begun opening). In paint order.
 */
function boxItems(
	coords: CoordinateSystem,
	box: BoxState,
	opened: number,
	reached: number,
	background: string,
): { signature: string; items: PathBatchItem[] } {
	const cx = coords.coordsToPoint(box.center, 0).x;
	/** Half the box's width in scene units. */
	const halfWidth = Math.abs(
		coords.coordsToPoint(box.half, 0).x - coords.coordsToPoint(0, 0).x,
	);
	const placed = (value: number) => hasPlace(coords, "y", value);
	const yOf = (value: number) =>
		coords.coordsToPoint(0, floorAt(coords, "y", value)).y;
	const lowPlaced = placed(box.low);
	const highPlaced = placed(box.high);
	const q3Placed = placed(box.q3);
	const medianPlaced = placed(box.median);
	const medianY = yOf(box.median);
	/** `value`, `share` of the way out from `from`, in scene y. */
	const outFrom = (from: number, value: number, share: number) =>
		from + (yOf(value) - from) * share;
	const boxTop = outFrom(medianY, box.q3, opened);
	const boxBottom = outFrom(medianY, box.q1, opened);
	const highY = outFrom(boxTop, box.high, reached);
	const lowY = outFrom(boxBottom, box.low, reached);
	const capHalf = halfWidth / 2;
	const signature = [
		cx,
		halfWidth,
		medianY,
		boxTop,
		boxBottom,
		highY,
		lowY,
		box.color,
		background,
		opened > 0,
		reached > 0,
		lowPlaced,
		highPlaced,
		q3Placed,
		medianPlaced,
	].join(" ");
	const items: PathBatchItem[] = [];
	if (reached > 0 && highPlaced) {
		// Whiskers: box edge to the fence-clipped extreme, each capped.
		items.push({
			closed: false,
			stroke: box.color,
			polylines: [
				[
					{ x: cx, y: boxTop },
					{ x: cx, y: highY },
				],
				...(q3Placed
					? [
							[
								{ x: cx, y: boxBottom },
								{ x: cx, y: lowY },
							],
						]
					: []),
				[
					{ x: cx - capHalf, y: highY },
					{ x: cx + capHalf, y: highY },
				],
				// Past the axis's low end, a whisker has no end of its own to cap.
				...(lowPlaced
					? [
							[
								{ x: cx - capHalf, y: lowY },
								{ x: cx + capHalf, y: lowY },
							],
						]
					: []),
			],
		});
	}
	if (opened > 0 && q3Placed) {
		// The box itself, q1 to q3.
		const top = Math.max(boxTop, boxBottom);
		const bottom = Math.min(boxTop, boxBottom);
		items.push({
			closed: true,
			fill: box.color,
			stroke: box.color,
			polylines: [
				[
					{ x: cx - halfWidth, y: bottom },
					{ x: cx + halfWidth, y: bottom },
					{ x: cx + halfWidth, y: top },
					{ x: cx - halfWidth, y: top },
				],
			],
		});
		// Median line, spanning the box's full width.
		if (medianPlaced)
			items.push({
				closed: false,
				stroke: background,
				polylines: [
					[
						{ x: cx - halfWidth, y: medianY },
						{ x: cx + halfWidth, y: medianY },
					],
				],
			});
	}
	return { signature, items };
}

/**
 * The boxes of a {@link boxPlot}: one cluster per group in its slot's band
 * (a sub-band when dodging); with a `transition`, one per join key, blended
 * by `blendBox`. Internal: the preset is the public API.
 */
export const boxPlotBoxes = defineComposite<BoxesProps<AnyDatum>>({
	name: "BoxPlotBoxes",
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
		whiskerScale: {
			default: DEFAULT_WHISKER_SCALE,
			invalidates: Invalidate.UPDATE,
		},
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
		boxesStates.set(ctx.node, {
			layer,
			keyed: createKeyedData<AnyDatum>(),
			series: createSeries<AnyDatum>(layer),
			stats: statsCache(),
			toStats: statsCache(),
			boxes: pathBatch.create({ items: [] }),
			dots: createBatchedMark<
				OutlierDot,
				CircleProps,
				SceneNode<CircleProps>,
				keyof CircleProps
			>(circle as never, {
				channels: {
					center: (item) => item.center,
					fill: (item) => item.color,
					stroke: (item) => item.color,
					opacity: (item) => item.opacity,
					progress: (item) => item.progress,
					radius: () => OUTLIER_RADIUS,
				},
			}),
			itemCache: new Map(),
		});
		return drawBoxes(ctx);
	},
	update: (_changed, ctx) => drawBoxes(ctx),
});
