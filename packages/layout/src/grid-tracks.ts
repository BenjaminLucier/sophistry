/**
 * CSS Grid track sizing: resolving track functions and distributing space to
 * base sizes and growth limits for one axis.
 */

import type { ParsedBreadth, ParsedTrack } from "./style.js";
import { resolve } from "./style.js";

/** Tolerance for comparing accumulated lengths. */
export const EPSILON = 1e-6;

type MinFunction =
	| { kind: "fixed"; value: number }
	| { kind: "auto" | "min-content" | "max-content" };

type MaxFunction =
	| { kind: "fixed"; value: number }
	| { kind: "auto" | "min-content" | "max-content" }
	| { kind: "fit-content"; limit: number }
	| { kind: "flex"; factor: number };

export interface Track {
	min: MinFunction;
	max: MaxFunction;
	base: number;
	limit: number;
	/** The limit just became finite, so the next step may still raise it. */
	infinitelyGrowable?: boolean;
}

/** An item as the track sizing algorithm sees it: the tracks it spans and its outer contributions. */
export interface SpanItem {
	start: number;
	end: number;
	/**
	 * `contentBased`: the automatic minimum size applies, up to `areaLimit`, the
	 * most the spanned tracks can hold.
	 */
	minimum(contentBased: boolean, areaLimit: number): number;
	minContent(): number;
	maxContent(): number;
}

const isIntrinsicMin = (track: Track) => track.min.kind !== "fixed";
const isContentMin = (track: Track) =>
	track.min.kind === "min-content" || track.min.kind === "max-content";
const isMaxContentMin = (track: Track) => track.min.kind === "max-content";
const isIntrinsicMax = (track: Track) =>
	track.max.kind === "min-content" ||
	track.max.kind === "max-content" ||
	track.max.kind === "auto" ||
	track.max.kind === "fit-content";
const isMaxContentMax = (track: Track) =>
	track.max.kind === "max-content" ||
	track.max.kind === "auto" ||
	track.max.kind === "fit-content";
const isFlexible = (track: Track) => track.max.kind === "flex";

/** Turns a parsed track into the form sizing works on; percentages need a definite `basis`. */
export function prepareTrack(
	def: ParsedTrack,
	basis: number | undefined,
): Track {
	const fixed = (breadth: ParsedBreadth): number | undefined => {
		if (breadth.kind === "length") return breadth.value;
		if (breadth.kind === "percent" && basis !== undefined) {
			return breadth.value * basis;
		}
		return undefined;
	};
	const minLength = fixed(def.min);
	const min: MinFunction =
		minLength !== undefined
			? { kind: "fixed", value: minLength }
			: def.min.kind === "min-content" || def.min.kind === "max-content"
				? { kind: def.min.kind }
				: { kind: "auto" };
	const maxLength = fixed(def.max);
	let max: MaxFunction;
	if (maxLength !== undefined) {
		max = { kind: "fixed", value: maxLength };
	} else if (def.max.kind === "fr") {
		max = { kind: "flex", factor: def.max.value };
	} else if (def.max.kind === "fit-content") {
		const limit = resolve(def.max.limit, basis);
		max = { kind: "fit-content", limit: limit ?? Number.POSITIVE_INFINITY };
	} else if (def.max.kind === "min-content" || def.max.kind === "max-content") {
		max = { kind: def.max.kind };
	} else {
		max = { kind: "auto" };
	}
	return { min, max, base: 0, limit: 0 };
}

export function sum(values: Iterable<number>): number {
	let total = 0;
	for (const value of values) total += value;
	return total;
}

/**
 * Shares `remaining` over `indices` by weight (equally when the weights are
 * all zero), up to the room each track has, adding to `increase`. Returns
 * what did not fit.
 */
function share(
	remaining: number,
	indices: number[],
	increase: Map<number, number>,
	capacity: (index: number) => number,
	weightOf: (index: number) => number = () => 1,
): number {
	let left = remaining;
	let active = indices;
	while (left > EPSILON && active.length > 0) {
		const total = sum(active.map(weightOf));
		const next: number[] = [];
		let used = 0;
		for (const i of active) {
			const portion =
				total > 0 ? (left * weightOf(i)) / total : left / active.length;
			const taken = increase.get(i) ?? 0;
			const take = Math.min(portion, Math.max(0, capacity(i) - taken));
			increase.set(i, taken + take);
			used += take;
			if (take >= portion - EPSILON) next.push(i);
		}
		left -= used;
		if (used <= 0) break;
		active = next;
	}
	return left;
}

/**
 * Distributes the extra space items need over the tracks they span (§12.5.1).
 * Every item is measured against the sizes as they stood before this call,
 * and each track takes the largest increase any item asks of it.
 */
function distributeSpace(
	tracks: Track[],
	gutters: number[],
	group: SpanItem[],
	grows: "base" | "limit",
	affected: (track: Track) => boolean,
	contribution: (item: SpanItem) => number,
	/** For base sizes: the tracks that may grow past their limits. */
	beyondLimits: (track: Track) => boolean = () => true,
	weightOf: (track: Track) => number = () => 1,
): void {
	const infinity = Number.POSITIVE_INFINITY;
	const planned = new Map<number, number>();
	const trackAt = (i: number) => tracks[i] as Track;
	const sizeOf = (track: Track) =>
		grows === "base" || track.limit === infinity ? track.base : track.limit;
	const fitLimit = (track: Track) =>
		track.max.kind === "fit-content" ? track.max.limit : infinity;
	const room = (i: number) => {
		const track = trackAt(i);
		const cap =
			grows === "base"
				? track.limit
				: track.limit === infinity || track.infinitelyGrowable
					? fitLimit(track)
					: track.limit;
		return cap - sizeOf(track);
	};
	const roomBeyond = (i: number) =>
		grows === "base" ? infinity : fitLimit(trackAt(i)) - sizeOf(trackAt(i));
	for (const item of group) {
		const indices: number[] = [];
		let spanned = 0;
		for (let i = item.start; i < item.end; i++) {
			const track = trackAt(i);
			spanned += sizeOf(track);
			if (i > item.start) spanned += gutters[i - 1] as number;
			if (affected(track)) indices.push(i);
		}
		if (indices.length === 0) continue;
		const increase = new Map<number, number>(indices.map((i) => [i, 0]));
		const beyond = share(
			contribution(item) - spanned,
			indices,
			increase,
			room,
			(i) => weightOf(trackAt(i)),
		);
		const targets = indices.filter((i) => beyondLimits(trackAt(i)));
		share(beyond, targets.length > 0 ? targets : indices, increase, (i) =>
			roomBeyond(i),
		);
		for (const [i, value] of increase) {
			planned.set(i, Math.max(planned.get(i) ?? 0, value));
		}
	}
	for (const [i, extra] of planned) {
		const track = trackAt(i);
		if (grows === "base") {
			track.base += extra;
		} else {
			track.infinitelyGrowable = track.limit === infinity;
			track.limit = sizeOf(track) + extra;
		}
	}
}

/** The size of one fraction when `space` is to be filled by tracks `start` up to `end` (§12.7.1). */
function findFractionSize(
	tracks: Track[],
	gutters: number[],
	start: number,
	end: number,
	space: number,
): number {
	let leftover = space;
	let flexible: number[] = [];
	for (let i = start; i < end; i++) {
		if (i > start) leftover -= gutters[i - 1] as number;
		const track = tracks[i] as Track;
		if (isFlexible(track)) flexible.push(i);
		else leftover -= track.base;
	}
	const factorOf = (i: number) =>
		((tracks[i] as Track).max as { factor: number }).factor;
	for (;;) {
		if (flexible.length === 0) return 0;
		const total = Math.max(1, sum(flexible.map(factorOf)));
		const size = Math.max(0, leftover) / total;
		const inflexible = flexible.filter(
			(i) => size * factorOf(i) < (tracks[i] as Track).base - EPSILON,
		);
		if (inflexible.length === 0) return size;
		for (const i of inflexible) leftover -= (tracks[i] as Track).base;
		flexible = flexible.filter((i) => !inflexible.includes(i));
	}
}

/**
 * Sizes tracks in place (§12): initial sizes, intrinsic sizes from the
 * items, growing to fill a definite space, fractions, then stretching `auto`
 * tracks. `space` is the length to fill, or `"min-content"` / `"max-content"`
 * when the container's own intrinsic size is being found. On return each
 * track's `base` is its size.
 */
export function sizeTracks(
	tracks: Track[],
	gutters: number[],
	items: SpanItem[],
	space: number | "min-content" | "max-content",
	stretchAuto: boolean,
): void {
	const infinity = Number.POSITIVE_INFINITY;
	const gutterTotal = sum(gutters);
	for (const track of tracks) {
		track.base = track.min.kind === "fixed" ? track.min.value : 0;
		track.limit = track.max.kind === "fixed" ? track.max.value : infinity;
		if (track.limit < track.base) track.limit = track.base;
	}
	const raiseLimits = () => {
		for (const track of tracks) {
			if (track.limit < track.base) track.limit = track.base;
		}
	};
	const contentBased = (item: SpanItem): boolean => {
		let autoMin = false;
		let flexible = false;
		for (let i = item.start; i < item.end; i++) {
			const track = tracks[i] as Track;
			if (track.min.kind === "auto") autoMin = true;
			if (isFlexible(track)) flexible = true;
		}
		return autoMin && !(item.end - item.start > 1 && flexible);
	};

	const minimumOf = (item: SpanItem): number => {
		let areaLimit = 0;
		for (let i = item.start; i < item.end; i++) {
			const { max } = tracks[i] as Track;
			areaLimit += max.kind === "fixed" ? max.value : infinity;
			if (i > item.start) areaLimit += gutters[i - 1] as number;
		}
		return item.minimum(contentBased(item), areaLimit);
	};

	// Items that span a single track, unless it is flexible.
	const rawLimit = tracks.map(() => -1);
	for (const item of items) {
		if (item.end - item.start !== 1) continue;
		const index = item.start;
		const track = tracks[index] as Track;
		if (isFlexible(track)) continue;
		if (track.min.kind === "auto") {
			track.base = Math.max(track.base, minimumOf(item));
		} else if (track.min.kind === "min-content") {
			track.base = Math.max(track.base, item.minContent());
		} else if (track.min.kind === "max-content") {
			track.base = Math.max(track.base, item.maxContent());
		}
		if (track.max.kind === "min-content") {
			rawLimit[index] = Math.max(rawLimit[index] as number, item.minContent());
		} else if (isMaxContentMax(track)) {
			rawLimit[index] = Math.max(rawLimit[index] as number, item.maxContent());
		}
	}
	tracks.forEach((track, i) => {
		const raw = rawLimit[i] as number;
		if (raw < 0) return;
		track.limit =
			track.max.kind === "fit-content" ? Math.min(raw, track.max.limit) : raw;
	});
	raiseLimits();

	// Items that span several tracks, none flexible, by increasing span.
	const spanning = items.filter((item) => item.end - item.start > 1);
	const plain = spanning.filter(
		(item) =>
			!tracks.slice(item.start, item.end).some((track) => isFlexible(track)),
	);
	const spans = [...new Set(plain.map((item) => item.end - item.start))].sort(
		(a, b) => a - b,
	);
	for (const span of spans) {
		const group = plain.filter((item) => item.end - item.start === span);
		distributeSpace(
			tracks,
			gutters,
			group,
			"base",
			isIntrinsicMin,
			minimumOf,
			isIntrinsicMax,
		);
		distributeSpace(
			tracks,
			gutters,
			group,
			"base",
			isContentMin,
			(item) => item.minContent(),
			isIntrinsicMax,
		);
		distributeSpace(
			tracks,
			gutters,
			group,
			"base",
			isMaxContentMin,
			(item) => item.maxContent(),
			isMaxContentMax,
		);
		raiseLimits();
		distributeSpace(tracks, gutters, group, "limit", isIntrinsicMax, (item) =>
			item.minContent(),
		);
		distributeSpace(tracks, gutters, group, "limit", isMaxContentMax, (item) =>
			item.maxContent(),
		);
		for (const track of tracks) track.infinitelyGrowable = false;
	}
	// Items in a flexible track, together, growing only flexible tracks.
	const flexing = items.filter((item) =>
		tracks.slice(item.start, item.end).some((track) => isFlexible(track)),
	);
	const flexWeight = (track: Track) =>
		track.max.kind === "flex" ? track.max.factor : 0;
	const growFlexible = (
		affected: (track: Track) => boolean,
		contribution: (item: SpanItem) => number,
	) =>
		distributeSpace(
			tracks,
			gutters,
			flexing,
			"base",
			(track) => isFlexible(track) && affected(track),
			contribution,
			() => true,
			flexWeight,
		);
	growFlexible(isIntrinsicMin, minimumOf);
	growFlexible(isContentMin, (item) => item.minContent());
	growFlexible(isMaxContentMin, (item) => item.maxContent());
	for (const track of tracks) {
		if (track.limit === infinity || track.limit < track.base) {
			track.limit = track.base;
		}
	}

	// Maximize: grow up to the growth limits.
	if (space === "max-content") {
		for (const track of tracks) track.base = track.limit;
	} else if (typeof space === "number") {
		let free = space - sum(tracks.map((track) => track.base)) - gutterTotal;
		let active = tracks.filter((track) => track.base < track.limit);
		while (free > EPSILON && active.length > 0) {
			const share = free / active.length;
			const next: Track[] = [];
			for (const track of active) {
				const take = Math.min(share, track.limit - track.base);
				track.base += take;
				free -= take;
				if (take >= share - EPSILON) next.push(track);
			}
			active = next;
		}
	}

	// Expand the fractions.
	const flexible = tracks.filter(isFlexible);
	if (flexible.length > 0 && space !== "min-content") {
		let fraction: number;
		if (typeof space === "number") {
			fraction = findFractionSize(tracks, gutters, 0, tracks.length, space);
		} else {
			fraction = 0;
			for (const track of flexible) {
				const factor = (track.max as { factor: number }).factor;
				fraction = Math.max(
					fraction,
					factor > 1 ? track.base / factor : track.base,
				);
			}
			for (const item of items) {
				if (
					!tracks.slice(item.start, item.end).some((track) => isFlexible(track))
				) {
					continue;
				}
				fraction = Math.max(
					fraction,
					findFractionSize(
						tracks,
						gutters,
						item.start,
						item.end,
						item.maxContent(),
					),
				);
			}
		}
		for (const track of flexible) {
			const size = fraction * (track.max as { factor: number }).factor;
			if (size > track.base) track.base = size;
		}
	}

	// Stretch the `auto` tracks over what is left.
	if (stretchAuto && typeof space === "number") {
		const free = space - sum(tracks.map((track) => track.base)) - gutterTotal;
		const autos = tracks.filter((track) => track.max.kind === "auto");
		if (free > EPSILON && autos.length > 0) {
			for (const track of autos) track.base += free / autos.length;
		}
	}
}

/* --------------------------------------------------------------- placement */

/** A placement's line indices in the explicit grid, or just a span when it names none. */
