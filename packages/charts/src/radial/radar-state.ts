/**
 * Radar chart defaults and the state kept between updates: the layer, the
 * keyed join, the series, each run's path batch, cached sweep wedges and the
 * memoised axis and label readers.
 */

import type {
	PathBatchItemsProps,
	PathBatchNode,
	SceneNode,
} from "@sophistry/core";
import type { BandKey, Point } from "@sophistry/core/geometry";
import type { ChartLayer } from "../context.js";
import type { createKeyedData } from "../join.js";
import type { KeyedJoin } from "../math/join.js";
import type { RadarAxisFrame } from "../math/radar.js";
import type { AnyDatum, StaggerOrder } from "../props.js";
import type { createSeries } from "../series.js";
import type { groupsOf, hashSlotsOf } from "./radar-data.js";
import type { createFarScale } from "./shared.js";

export const DEFAULT_STROKE_WIDTH = 0.02;
export const DEFAULT_FILL_OPACITY = 0.25;
export const DEFAULT_GRID_RINGS = 4;
export const DEFAULT_LABEL_FONT_SIZE = 0.28;
/** Scene units past the outer ring a sweep wedge reaches, so no polygon pokes out of it. */
export const SWEEP_REACH = 0.28;
/** Scene units between the outer ring and an axis name's box. */
export const DEFAULT_LABEL_GAP = 0.12;
/** The string whose ink sets an axis name's box height: one line height per font, as `AnchoredLabel`. */
export const LINE_REFERENCE = "0123456789";
/** What a radar keeps between updates. */
export interface RadarState {
	layer: ChartLayer;
	keyed: ReturnType<typeof createKeyedData<AnyDatum>>;
	series: ReturnType<typeof createSeries<AnyDatum>>;
	farScale: ReturnType<typeof createFarScale>;
	/** Each run's inner group and path batch, by its outer group (see the file header). */
	runs: WeakMap<
		SceneNode,
		{ inner: SceneNode; batch: PathBatchNode<PathBatchItemsProps> }
	>;
	/** The last update's sweep wedges by fraction, so a still frame keeps its clips by identity. */
	wedges: Map<number, Point[] | undefined>;
	groups: typeof groupsOf;
	toGroups: typeof groupsOf;
	fromAxisKeys: (keys: BandKey[]) => BandKey[];
	toAxisKeys: (keys: BandKey[] | undefined) => BandKey[] | undefined;
	axisJoin: (
		from: readonly BandKey[],
		to: readonly BandKey[] | undefined,
	) => KeyedJoin | undefined;
	axes: (next: RadarAxisFrame[]) => RadarAxisFrame[];
	hashSlots: typeof hashSlotsOf;
	lineHeight: (fontSize: number, fontFamily: string) => number;
	widths: Map<string, number>;
	widthsFont: string;
	enterRanks: (
		order: StaggerOrder | undefined,
	) => (entering: readonly BandKey[]) => readonly number[];
}

export const states = new WeakMap<object, RadarState>();
