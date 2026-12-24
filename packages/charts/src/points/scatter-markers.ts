/**
 * Scatter markers: build each key's marker from the join, rank the reveal,
 * draw the present ones and project their centres.
 */

import type { CoordinateSystem, Theme } from "@sophistry/core";
import type { BandKey } from "@sophistry/core/geometry";
import type { ColorChannel, Quantity } from "../data/channels.js";
import { resolveColor, resolveQuantity } from "../data/channels.js";
import { endSpace } from "../end-space.js";
import type { ChartFrame } from "../frame/types.js";
import type { JoinFrame } from "../join.js";
import { joinFrames } from "../join.js";
import { bubbleRadiusScale } from "../math/bubble.js";
import type { SymbolName } from "../math/symbol.js";
import { blendCss } from "../mix.js";
import type { AnyDatum } from "../props.js";
import { projectPoints } from "../raster.js";
import { orderRanks, staggered } from "../stagger.js";
import { mix } from "../util.js";
import type { ScatterProps } from "./scatter.js";
import type { ScatterChannels } from "./scatter-channels.js";
import type { Marker, Side } from "./scatter-data.js";
import { timedMarkers } from "./scatter-data.js";
import type {
	DrawnMarkers,
	MarkerFrame,
	ScatterState,
} from "./scatter-state.js";
import { DEFAULT_RADIUS, DEFAULT_SIZE_RANGE } from "./scatter-state.js";

/** One marker's state at one end: data units, radius, fill. */
interface MarkerState {
	x: number;
	y: number;
	radius: number;
	fill: string;
}

const blendState = (
	a: MarkerState,
	b: MarkerState,
	u: number,
): MarkerState => ({
	x: mix(a.x, b.x, u),
	y: mix(a.y, b.y, u),
	radius: mix(a.radius, b.radius, u),
	fill: a.fill === b.fill ? a.fill : blendCss(a.fill, b.fill, u),
});

/** The markers and projected items a frame draws. */
export interface ScatterMarks {
	markers: Marker[];
	drawn: DrawnMarkers;
	centers: Float64Array;
	items: readonly Marker[];
	progress: number;
	opacity: number;
}

/** Build the frame's markers, stagger ranks, drawn list and projected items. */
export function buildScatterMarkers(
	state: ScatterState,
	props: ScatterProps<AnyDatum>,
	frame: ChartFrame | null,
	coords: CoordinateSystem,
	channels: ScatterChannels,
	theme: Theme,
): ScatterMarks {
	const { from, to, series, toSeries, keyed, timeline } = channels;
	const radiusOf = state.radiusOf([props.radius], () =>
		resolveQuantity(props.radius as Quantity<unknown>, () => DEFAULT_RADIUS),
	);
	const colorOf = state.colorOf([props.color], () =>
		resolveColor(props.color as ColorChannel<unknown>, theme),
	);
	const fallback = theme.palette.series[0] ?? theme.palette.foreground;
	const symbolOf = (datum: unknown, index: number): SymbolName =>
		typeof props.symbol === "function"
			? props.symbol(datum, index)
			: (props.symbol ?? "circle");
	/**
	 * With `size`: one radius per datum (area ∝ value), scaled to `sizeMaxValue`, else the chart's
	 * shared maximum at that end, else the dataset's own.
	 */
	const radiiOf = (side: Side | undefined, end: "from" | "to") => {
		if (!side?.sizes) return undefined;
		const [minRadius, maxRadius] = props.sizeRange ?? DEFAULT_SIZE_RANGE;
		const shared = frame?.sizeDomain?.[end];
		const memo = end === "from" ? state.radii.from : state.radii.to;
		return memo([side, minRadius, maxRadius, props.sizeMaxValue, shared], () =>
			bubbleRadiusScale(side.sizes as number[], {
				minRadius,
				maxRadius,
				maxValue: props.sizeMaxValue ?? shared ?? side.sizeMax,
			}),
		);
	};
	const fromRadii = radiiOf(from, "from");
	const toRadii = radiiOf(to, "to");
	const space = endSpace(frame, coords);

	const markers = state.markers(
		[
			from,
			to,
			fromRadii,
			toRadii,
			radiusOf,
			colorOf,
			props.symbol,
			series.scale,
			series.scaled,
			toSeries?.scale,
			fallback,
			keyed.keys,
			keyed.t,
			keyed.stages,
			keyed.active,
			frame?.ends,
			timeline,
			props.at,
			props.timeFade,
		],
		(): Marker[] => {
			if (timeline) {
				return timedMarkers(timeline, {
					props,
					at: props.at ?? timeline.last,
					radiusAt: (row) => fromRadii?.[row] ?? radiusOf(props.data[row], row),
					fillAt: (row) =>
						colorOf?.(props.data[row], row) ??
						(series.scaled ? series.colorOf(timeline.of?.[row]) : undefined) ??
						fallback,
					symbolOf,
				});
			}
			const stateOf = (
				end: "from" | "to",
				index: number,
			): MarkerState | undefined => {
				const side = end === "from" ? from : to;
				if (!side) return undefined;
				const x = side.xs[index] as number;
				const y = side.ys[index] as number;
				if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
				const datum = side.data[index];
				const own = end === "from" ? series : toSeries;
				const radii = end === "from" ? fromRadii : toRadii;
				return {
					x,
					y,
					radius: Math.max(0, radii?.[index] ?? radiusOf(datum, index)),
					fill:
						colorOf?.(datum, index) ??
						own?.colorOf(own.of?.[index]) ??
						fallback,
				};
			};
			const frames = joinFrames(keyed, stateOf, blendState, space.swapping);
			const out: Marker[] = [];
			for (const [key, own] of frames) {
				const side = (own.end === "from" ? from : to) as Side;
				const datum = side.data[own.index];
				const marker: Marker = {
					key,
					x: own.state.x,
					y: own.state.y,
					radius: own.state.radius,
					fill: own.state.fill,
					symbol: symbolOf(datum, own.index),
					presence: own.presence,
					datum,
					index: own.index,
				};
				if (space.swapping) {
					// Mid-swap the two ends' values share no units: the tip reads
					// the nearer end's, and `scene` places it.
					marker.scene = space.place(own as JoinFrame<MarkerState>, (s) => s);
					if (own.pair) {
						const near = own.end === "from" ? own.pair.a : own.pair.b;
						marker.x = near.x;
						marker.y = near.y;
					}
				}
				out.push(marker);
			}
			return out;
		},
	);

	// Each key's place in the reveal: along x (where it first stands) or by
	// key hash; read from the data so a transition doesn't reshuffle it.
	const stagger = props.stagger ?? 0;
	const order = state.ranks(
		[stagger > 0, props.staggerOrder, keyed.keys, from, to, timeline],
		() => {
			if (!(stagger > 0)) return undefined;
			const keys = timeline ? timeline.keys : keyed.keys;
			return orderRanks(keys, props.staggerOrder, (key) => {
				if (timeline)
					return timeline.tracks.get(key)?.points[0]?.x ?? Number.NaN;
				const at = keyed.fromIndex(key);
				if (at >= 0) return from.xs[at] ?? Number.NaN;
				const there = keyed.toIndex(key);
				return there >= 0 && to ? (to.xs[there] ?? Number.NaN) : Number.NaN;
			});
		},
	);
	const rankKeys = timeline ? timeline.keys : keyed.keys;
	const rankOf = state.rankOf([order, rankKeys], () => {
		if (!order) return undefined;
		const map = new Map<BandKey, number>();
		rankKeys.forEach((key, i) => {
			map.set(key, order[i] as number);
		});
		return map;
	});
	const total = timeline ? timeline.keys.length : keyed.keys.length;

	// The drawn markers and their data-unit positions: redone only when the
	// markers change, so a pan only re-projects.
	const drawn = state.drawn([markers], () => {
		const list: Marker[] = [];
		for (const own of markers) {
			if (!(own.presence > 0)) continue;
			own.slot = list.length;
			list.push(own);
		}
		const n = list.length;
		const xs = new Float64Array(n);
		const ys = new Float64Array(n);
		let placed = false;
		for (let i = 0; i < n; i++) {
			const own = list[i] as Marker;
			xs[i] = own.x;
			ys[i] = own.y;
			if (own.scene) placed = true;
		}
		return { list, xs, ys, placed };
	});

	// The reveal: each marker traces its outline (its `progress`),
	// staggered along x (or by hash); markers
	// entering or leaving the join also grow or shrink with their presence.
	const progress = state.layer.progress(props.progress) ?? 1;
	const opacity = props.opacity ?? 1;
	const last = state.lastItems;
	let items: readonly Marker[];
	if (
		last &&
		last.drawn === drawn &&
		last.coords === coords &&
		last.progress === progress &&
		last.rankOf === rankOf &&
		last.stagger === stagger
	)
		items = last.items;
	else {
		// Projected centres: one pass over typed arrays into the frame's
		// buffer (reused while the count holds); the channels read them.
		const n = drawn.list.length;
		let centers = state.frame.centers;
		if (centers.length !== 2 * n) centers = new Float64Array(2 * n);
		projectPoints(coords, drawn.xs, drawn.ys, centers);
		// Only while an axis changes kind do markers stand somewhere the
		// projection does not put them; the rest of the time this pass is
		// skipped (it is a scan of every marker per frame).
		if (drawn.placed) {
			for (let i = 0; i < n; i++) {
				const at = (drawn.list[i] as Marker).scene;
				if (at) {
					centers[2 * i] = at.x;
					centers[2 * i + 1] = at.y;
				}
			}
		}
		state.frame = { centers, progress, rankOf, total, stagger };
		// A new array, so the node reconciles and its channels read the frame.
		// A marker the plot has no place for is left out.
		items = drawn.list.filter((_, i) =>
			Number.isFinite(
				(centers[2 * i] as number) + (centers[2 * i + 1] as number),
			),
		);
		state.lastItems = { drawn, coords, progress, rankOf, stagger, items };
	}
	const centers = state.frame.centers;

	return { markers, drawn, centers, items, progress, opacity };
}

/**
 * A marker's reveal on a frame (its `progress`): the layer's, times the marker's presence while it enters or
 * leaves, then staggered by its rank.
 */
export function markerReveal(frame: MarkerFrame, own: Marker): number {
	const shown =
		own.presence >= 1
			? frame.progress
			: frame.progress * Math.max(0, own.presence);
	if (!frame.rankOf) return shown;
	return staggered(
		shown,
		frame.rankOf.get(own.key) ?? 0,
		frame.total,
		frame.stagger,
	);
}
