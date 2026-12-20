/**
 * Bars defaults and the state kept between updates: the batched rect nodes,
 * the keyed join, the series and each memoised side reader.
 */

import type { RectProps, SceneNode } from "@sophistry/core";
import { rect } from "@sophistry/core";
import type { Bounds } from "@sophistry/core/geometry";
import type { BatchItem } from "../batch.js";
import { createBatchedMark } from "../batch.js";
import type { ChartLayer } from "../context.js";
import type { createKeyedData, JoinEnd } from "../join.js";
import type { AnyDatum } from "../props.js";
import type { createSeries } from "../series.js";
import type { BarsHandle } from "./bars.js";
import type { BarSide } from "./side.js";

export const DEFAULT_FILL_OPACITY = 0.75;

/** Width of a `reference` outline, in scene units. */
export const DEFAULT_REFERENCE_WIDTH = 0.03;

/** The band a bar fills when it has no `subband`: all of it. */
export const FULL_BAND: readonly [number, number] = [0, 1];

/** One bar in data units: its band's start, its share of the band, and its ends. */
export interface BarData {
	start: number;
	sub: readonly [number, number];
	foot: number;
	value: number;
}

/** What a bar is on one frame. */
export interface BarState<T> {
	/** The dataset its datum is read from (the nearer end of a transition). */
	side: BarSide<T>;
	index: number;
	bar: BarData;
	/** 0..1: how present it is while entering or leaving. */
	presence: number;
	color: string;
	/** The value its tooltip (and `labels={true}`) shows. */
	value: number;
	/** The number its labels write: `value`, or a normalized segment's share. */
	share: number;
	/** Where its `reference` outline ends, in data units, when it has one. */
	reference?: number;
	/** Its stack's total when it ends its side of the stack, else undefined. */
	total: number | undefined;
	/**
	 * While an axis changes kind mid-transition: the end whose plot the bar maps through, and its box
	 * (or band width) there.
	 */
	end?: JoinEnd;
	box?: Bounds;
	width?: number;
}

/** What one `reference` outline draws on a frame. */
export interface OutlineItem extends BatchItem {
	box: Bounds;
	color: string;
	opacity: number;
}

export type OutlineRects = ReturnType<
	typeof createBatchedMark<
		OutlineItem,
		RectProps,
		SceneNode<RectProps>,
		keyof RectProps
	>
>;

/** What one bar draws on a frame. */
export interface BarItem extends BatchItem {
	box: Bounds;
	fill: string;
	opacity: number;
	/** Its state, for the tooltip. */
	state: BarState<unknown>;
}

export type BarRects = ReturnType<
	typeof createBatchedMark<
		BarItem,
		RectProps,
		SceneNode<RectProps>,
		keyof RectProps
	>
>;

/** What a `bars` keeps between updates. */
export interface BarsState {
	layer: ChartLayer;
	keyed: ReturnType<typeof createKeyedData<AnyDatum>>;
	series: ReturnType<typeof createSeries<AnyDatum>>;
	from: (
		deps: readonly unknown[],
		make: () => BarSide<unknown>,
	) => BarSide<unknown>;
	to: (
		deps: readonly unknown[],
		make: () => BarSide<unknown>,
	) => BarSide<unknown>;
	rects: BarRects;
	/** The `reference` outlines; made when a `reference` is first given. */
	outlines: OutlineRects | undefined;
	handle: BarsHandle;
	/** The last update's full-height box of a `data` bar. */
	boxFor: (index: number) => Bounds | null;
}

export const states = new WeakMap<object, BarsState>();

/** The batched rects of a `reference`: outlines only, in the colour they stroke with. */
export function createOutlineMark(): OutlineRects {
	return createBatchedMark<
		OutlineItem,
		RectProps,
		SceneNode<RectProps>,
		keyof RectProps
	>(rect as never, {
		channels: {
			center: (item) => ({
				x: (item.box.minX + item.box.maxX) / 2,
				y: (item.box.minY + item.box.maxY) / 2,
			}),
			width: (item) => item.box.maxX - item.box.minX,
			height: (item) => item.box.maxY - item.box.minY,
			stroke: (item) => item.color,
			opacity: (item) => item.opacity,
		},
		enter: { opacity: 0 },
		exit: { opacity: 0 },
	});
}

/** The batched rects of the bars themselves. */
export function createBarRects(): BarRects {
	return createBatchedMark<
		BarItem,
		RectProps,
		SceneNode<RectProps>,
		keyof RectProps
	>(rect as never, {
		channels: {
			center: (item) => ({
				x: (item.box.minX + item.box.maxX) / 2,
				y: (item.box.minY + item.box.maxY) / 2,
			}),
			width: (item) => item.box.maxX - item.box.minX,
			height: (item) => item.box.maxY - item.box.minY,
			fill: (item) => item.fill,
			stroke: (item) => item.fill,
			opacity: (item) => item.opacity,
		},
		// Under a `transition`, a bar fades in and out in place (its
		// foot is not an item channel the bank could grow from).
		enter: { opacity: 0 },
		exit: { opacity: 0 },
	});
}
