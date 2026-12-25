/**
 * Shared grid types and flow constants for placement and layout.
 */

import type { Entry } from "./node.js";
import type { Edges, ParsedTrack } from "./style.js";

export type Axis = "width" | "height";
export type Flow = "row" | "column";

export const FLOW_OF: Record<Axis, Flow> = { width: "column", height: "row" };

/** Where an item sits on one axis: a first track and a number of tracks. */
export interface Slot {
	/** `undefined` until the item is placed (or when it names no line). */
	start: number | undefined;
	span: number;
}

/**
 * How an item sits within its area on one axis. `"normal"` stretches too, except
 * where the item's ratio sets that axis.
 */
export type SelfAlign = "normal" | "start" | "end" | "center" | "stretch";

export interface GridItem {
	entry: Entry;
	slots: Record<Flow, Slot>;
	justify: SelfAlign;
	align: SelfAlign;
	/** Margins against the width of the item's area; zero until its column is known. */
	margin: Edges<number>;
	autoMargin: Edges<boolean>;
	areaWidth: number;
	/** The border-box width, once the columns are sized. */
	width: number;
	/** The height of the item's area, where its ratio makes a width of it. */
	areaHeight: number | undefined;
}

/** The tracks of one axis of the implicit grid. */
export interface AxisTracks {
	defs: ParsedTrack[];
	/** Tracks of an `auto-fit` repeat that no item occupies. */
	collapsed: boolean[];
}

export interface Grid {
	items: GridItem[];
	columns: AxisTracks;
	rows: AxisTracks;
}
