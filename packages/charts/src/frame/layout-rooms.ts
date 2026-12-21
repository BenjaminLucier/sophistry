/**
 * A chart layout's pure measurements and rooms: axis number and category
 * extents, the space keys take, heading room, plot extents and reserved
 * margin bands. Internal to the frame; {@link createChartLayout} wires them
 * to the chart.
 */

import type {
	AxisOptions,
	XAxisPosition,
	YAxisPosition,
} from "@sophistry/core";
import { axisPositionValue, crossingValue } from "@sophistry/core";
import type {
	BandScale,
	Bounds,
	Range,
	RangeTransition,
} from "@sophistry/core/geometry";
import { clamp01, isRangeTransition } from "@sophistry/core/geometry";
import { textWidth } from "../text-width.js";
import type { MergedAxisOptions } from "./fit.js";
import {
	KEYS_GAP,
	type KeyExtent,
	LEGEND_GAP,
	TITLE_FONT_SIZE,
	TITLE_GAP,
} from "./guide-metrics.js";
import type { ChartLayerExtent, ChartMargin, ChartSide } from "./types.js";

/** A category name's font size when the axis gives none. */
export const DEFAULT_CATEGORY_FONT_SIZE = 0.28;
/** The gap between a band axis's line and its names when the axis gives none. */
export const DEFAULT_CATEGORY_NUMBER_GAP = 0.16;
/** The subtitle's font size when none is given. */
export const DEFAULT_SUBTITLE_FONT_SIZE = 0.3;
/** The gap between the title and the subtitle under it. */
export const SUBTITLE_GAP = 0.14;
/** The least of `width` (or `height`) the plot keeps when the guides beside it would take more. */
export const MIN_PLOT_SHARE = 0.4;
/** The sides of the plotting area, in the order margins are read. */
const SIDES = ["top", "right", "bottom", "left"] as const;

/** Room on the two sides of one axis of the plot. */
export interface Sides {
	low: number;
	high: number;
}

/* ------------------------------------------------------------ measurement */

/** The widest category name a band axis writes, in scene units; 0 when it writes none. */
export function bandNamesWidth(
	options: MergedAxisOptions,
	band: BandScale,
	fontFamily: string,
): number {
	const size = options.numberFontSize ?? DEFAULT_CATEGORY_FONT_SIZE;
	let width = 0;
	band.domain.forEach((key, index) => {
		const text = options.categoryLabel?.(key, index) ?? String(key);
		if (text) width = Math.max(width, textWidth(text, size, fontFamily));
	});
	return width;
}

/** The chart-only keys stripped, for an axis's options to reach `numberLine`. */
export function numberLineOptions(options: MergedAxisOptions): AxisOptions {
	const {
		scale,
		categories: _categories,
		categoryLabel: _categoryLabel,
		padding: _padding,
		zero: _zero,
		nice: _nice,
		margin: _margin,
		reverse: _reverse,
		clamp: _clamp,
		slot: _slot,
		visible: _visible,
		line: _line,
		position: _position,
		zeroLine: _zeroLine,
		...rest
	} = options as MergedAxisOptions & { alignTicks?: boolean };
	delete (rest as { alignTicks?: boolean }).alignTicks;
	return { ...rest, scale: scale === "band" ? undefined : scale };
}

/** What an axis's `numberLine` is given: the transition while one runs, else the resolved range. */
export function axisRange(
	given: Range | RangeTransition | undefined,
	resolved: Range,
): Range | RangeTransition {
	return isRangeTransition(given) ? given : resolved;
}

/* ------------------------------------------------------------- pure rooms */

/**
 * Two ends' rooms mixed at `t`; a group's panel keeps the larger, since the
 * group's grid holds still through a transition.
 */
export function mixRoom(
	from: number,
	to: number,
	t: number,
	grouped: boolean,
): number {
	if (from === to) return from;
	if (grouped) return Math.max(from, to);
	return from + (to - from) * t;
}

/** A room measured at a range, or at each end of a range transition and mixed by its progress. */
export function roomOver(
	range: Range | RangeTransition,
	measure: (at: Range) => number,
	grouped: boolean,
): number {
	if (!isRangeTransition(range)) return measure(range);
	return mixRoom(
		measure(range.from),
		measure(range.to),
		clamp01(range.t),
		grouped,
	);
}

/** Whether an axis's line stands on the plot's low edge (bottom, left), where its numbers hang outside. */
export function atLowEdge(
	position: XAxisPosition | YAxisPosition,
	band: boolean,
	other: Range,
	otherBand: boolean,
): boolean {
	if (band && position === "zero") return true;
	const at =
		position === "zero"
			? otherBand
				? Math.min(other[0], other[1])
				: crossingValue(other)
			: axisPositionValue(position, other);
	return at === other[0];
}

/** The layers' reserved margins: the widest request per side. */
export function widestMargins(
	reports: readonly ChartLayerExtent[],
): Required<ChartMargin> {
	const sides = { top: 0, right: 0, bottom: 0, left: 0 };
	for (const report of reports) {
		const own = report.margin;
		if (!own) continue;
		for (const side of SIDES)
			sides[side] = Math.max(sides[side], own[side] ?? 0);
	}
	return sides;
}

/**
 * The keys on the right: the legend, then the size keys under it, or beside
 * it when the two stacked would run past `maxHeight` (read only then).
 */
export function keysColumnOf(
	legend: KeyExtent | undefined,
	size: KeyExtent | undefined,
	maxHeight: () => number,
): (KeyExtent & { beside: boolean }) | undefined {
	if (!legend && !size) return undefined;
	if (!legend || !size) {
		const only = (legend ?? size) as KeyExtent;
		return { ...only, beside: false };
	}
	// The gaps between the keys go with either when its end lists nothing.
	const both = legend.presence * size.presence;
	const presence = Math.max(legend.presence, size.presence);
	const stacked = legend.height + KEYS_GAP * both + size.height;
	return stacked <= maxHeight()
		? {
				width: Math.max(legend.width, size.width),
				height: stacked,
				presence,
				beside: false,
			}
		: {
				width: legend.width + LEGEND_GAP * both + size.width,
				height: Math.max(legend.height, size.height),
				presence,
				beside: true,
			};
}

/** The keys above the plot: the legend's rows, then the size key's under them. */
export function keysRowOf(
	legend: KeyExtent | undefined,
	size: KeyExtent | undefined,
): KeyExtent | undefined {
	if (!legend && !size) return undefined;
	return {
		width: Math.max(legend?.width ?? 0, size?.width ?? 0),
		height:
			(legend?.height ?? 0) +
			(legend && size ? KEYS_GAP * legend.presence * size.presence : 0) +
			(size?.height ?? 0),
		presence: Math.max(legend?.presence ?? 0, size?.presence ?? 0),
	};
}

/** The room keys above the plot take: the gap before them (as present as they are) and their rows. */
export function keysRoom(keys: KeyExtent | undefined): number {
	return LEGEND_GAP * (keys?.presence ?? 1) + (keys?.height ?? 0);
}

/** The room the title and subtitle take above everything else, with the gap under them. */
export function headingRoom(heading: {
	title?: string;
	titleFontSize?: number;
	subtitle?: string;
	subtitleFontSize?: number;
}): number {
	const subtitle = heading.subtitle
		? (heading.subtitleFontSize ?? DEFAULT_SUBTITLE_FONT_SIZE) * 1.2
		: 0;
	const title = heading.title
		? (heading.titleFontSize ?? TITLE_FONT_SIZE) * 1.2 +
			(subtitle > 0 ? SUBTITLE_GAP : 0)
		: 0;
	return title + subtitle > 0 ? TITLE_GAP + title + subtitle : 0;
}

/** The plot's extent along one axis: what `total` leaves after the guides, down to `MIN_PLOT_SHARE` of it. */
export function plotExtent(total: number, sides: Sides): number {
	return Math.max(total * MIN_PLOT_SHARE, total - sides.low - sides.high);
}

/** How far the plot's centre sits from the footprint's: toward the side with less room. */
export function centerOffset(shrink: number, sides: Sides): number {
	const total = sides.low + sides.high;
	return total > 0 ? (shrink * (sides.low - sides.high)) / (2 * total) : 0;
}

/**
 * A side's reserved margin in scene units: the band beside `box`, past
 * `numbers` (that side's axis numbers), `depth` deep.
 */
export function marginBand(
	box: Bounds,
	side: ChartSide,
	depth: number,
	numbers: number,
): Bounds {
	switch (side) {
		case "top": {
			const minY = box.maxY + numbers;
			return { ...box, minY, maxY: minY + depth };
		}
		case "bottom": {
			const maxY = box.minY - numbers;
			return { ...box, minY: maxY - depth, maxY };
		}
		case "right": {
			const minX = box.maxX + numbers;
			return { ...box, minX, maxX: minX + depth };
		}
		default: {
			const maxX = box.minX - numbers;
			return { ...box, minX: maxX - depth, maxX };
		}
	}
}
