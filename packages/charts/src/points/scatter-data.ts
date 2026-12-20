/**
 * Scatter data readers: each end's channels, the time-keyed timeline and the
 * marker objects a moment produces.
 */

import type { BandKey, Point } from "@sophistry/core/geometry";
import type { Channel, PositionValue } from "../data/channels.js";
import {
	channelValues,
	identity,
	indexOf,
	numberValues,
} from "../data/channels.js";
import { keyframeAt } from "../math/keyframes.js";
import { uniqueKeys } from "../math/ordinal.js";
import type { SymbolName } from "../math/symbol.js";
import { blendCss } from "../mix.js";
import type { AnyDatum } from "../props.js";
import { clampNonNegative, maxOf, mix } from "../util.js";
import type { ScatterProps } from "./scatter.js";

/** One key's marker on a frame, in data units, before projection. */
export interface Marker {
	key: BandKey;
	x: number;
	y: number;
	radius: number;
	fill: string;
	symbol: SymbolName;
	/** 0..1: entering, leaving, or arriving through `time`; scales radius and fade. */
	presence: number;
	/** The datum its tooltip and symbol read, and its index in its dataset. */
	datum: unknown;
	index: number;
	/** Where it is drawn in scene units while an axis changes kind; otherwise unset. */
	scene?: Point;
	/** Its position among the drawn markers (and the node's items), once drawn. */
	slot?: number;
}

/** One dataset's channels, by datum index. */
export interface Side {
	data: readonly unknown[];
	xs: number[];
	ys: number[];
	/** With `size`: each datum's value, and the value its own scale takes to the largest radius. */
	sizes: number[] | undefined;
	sizeMax: number | undefined;
}

/** With `time`: each key's moments, in time order. */
export interface Timeline {
	tracks: Map<BandKey, { times: number[]; points: Point[]; rows: number[] }>;
	/** Keys in first-seen data order. */
	keys: BandKey[];
	last: number;
	/** Each row's category, with a `series`. */
	of: (BandKey | null | undefined)[] | undefined;
	/** Half the shortest step between moments: the default fade. */
	fade: number;
}

/** One dataset's channels. */
export function readSide(
	props: ScatterProps<AnyDatum>,
	data: readonly unknown[],
	dates: Parameters<typeof numberValues>[4],
): Side {
	const sizes =
		props.size === undefined
			? undefined
			: numberValues(
					data,
					props.size as Channel<unknown, number>,
					undefined,
					"size",
					dates,
				);
	return {
		data,
		xs: numberValues(
			data,
			props.x as Channel<unknown, PositionValue>,
			indexOf,
			"x",
			dates,
		),
		ys: numberValues(
			data,
			props.y as Channel<unknown, PositionValue>,
			identity,
			"y",
			dates,
		),
		sizes,
		sizeMax: sizes
			? (props.sizeMaxValue ?? maxOf(sizes.map(clampNonNegative), 0))
			: undefined,
	};
}

/** With `time`: each key's moments, in time order. */
export function readTimeline(
	props: ScatterProps<AnyDatum>,
	from: Side,
	dates: Parameters<typeof numberValues>[4],
): Timeline | undefined {
	if (props.time === undefined) return undefined;
	const data = props.data;
	const { xs, ys } = from;
	const times = numberValues(
		data,
		props.time as Channel<unknown, number>,
		undefined,
		"time",
		dates,
	);
	const names: (BandKey | null | undefined)[] =
		props.key !== undefined
			? channelValues(data, props.key, undefined, "key", dates)
			: props.series !== undefined
				? channelValues(data, props.series, undefined, "series", dates)
				: data.map(() => 0);
	const tracks: Timeline["tracks"] = new Map();
	const order = data
		.map((_, i) => i)
		.filter(
			(i) =>
				Number.isFinite(times[i]) &&
				Number.isFinite(xs[i]) &&
				Number.isFinite(ys[i]) &&
				names[i] !== null &&
				names[i] !== undefined,
		)
		.sort((a, b) => (times[a] as number) - (times[b] as number) || a - b);
	let last = Number.NEGATIVE_INFINITY;
	for (const i of order) {
		const name = names[i] as BandKey;
		const time = times[i] as number;
		const point = { x: xs[i] as number, y: ys[i] as number };
		let track = tracks.get(name);
		if (!track) {
			track = { times: [], points: [], rows: [] };
			tracks.set(name, track);
		}
		// Two rows at one moment: the later one wins.
		if (track.times[track.times.length - 1] === time) {
			track.points[track.points.length - 1] = point;
			track.rows[track.rows.length - 1] = i;
		} else {
			track.times.push(time);
			track.points.push(point);
			track.rows.push(i);
		}
		last = Math.max(last, time);
	}
	// Keys in first-seen data order, so paint order follows the data.
	const keys = uniqueKeys(names).filter((name) => tracks.has(name));
	const moments = [...new Set(order.map((i) => times[i] as number))].sort(
		(a, b) => a - b,
	);
	let gap = Number.POSITIVE_INFINITY;
	for (let k = 1; k < moments.length; k++)
		gap = Math.min(gap, (moments[k] as number) - (moments[k - 1] as number));
	return {
		tracks,
		keys,
		last,
		of:
			props.series === undefined
				? undefined
				: channelValues(data, props.series, undefined, "series", dates),
		fade: Number.isFinite(gap) ? gap / 2 : 0,
	};
}

/** With `time`: each key's marker at the moment, interpolated between its keyframes. */
export function timedMarkers(
	line: Timeline,
	spec: {
		props: ScatterProps<AnyDatum>;
		at: number;
		radiusAt: (row: number) => number;
		fillAt: (row: number) => string;
		symbolOf: (datum: unknown, index: number) => SymbolName;
	},
): Marker[] {
	const { props, at } = spec;
	const fade = Math.max(0, props.timeFade ?? line.fade);
	const out: Marker[] = [];
	for (const name of line.keys) {
		const track = line.tracks.get(name);
		if (!track) continue;
		const first = track.times[0] as number;
		const last = track.times[track.times.length - 1] as number;
		// Before its first moment and after its last, a key grows in and
		// shrinks away where it stands then, over `fade` (in place, never
		// flying in).
		const presence =
			at < first
				? fade > 0
					? 1 - (first - at) / fade
					: 0
				: at > last
					? fade > 0
						? 1 - (at - last) / fade
						: 0
					: 1;
		if (!(presence > 0)) continue;
		const span = keyframeAt(track.times, Math.min(last, Math.max(first, at)));
		if (!span) continue;
		const a = track.rows[span.lo] as number;
		const b = track.rows[span.hi] as number;
		const near = span.u < 0.5 ? a : b;
		const datum = props.data[near];
		const fillA = spec.fillAt(a);
		const fillB = spec.fillAt(b);
		const pa = track.points[span.lo] as Point;
		const pb = track.points[span.hi] as Point;
		out.push({
			key: name,
			x: mix(pa.x, pb.x, span.u),
			y: mix(pa.y, pb.y, span.u),
			datum,
			index: near,
			radius: mix(spec.radiusAt(a), spec.radiusAt(b), span.u),
			fill: fillA === fillB ? fillA : blendCss(fillA, fillB, span.u),
			symbol: spec.symbolOf(datum, near),
			presence,
		});
	}
	return out;
}
