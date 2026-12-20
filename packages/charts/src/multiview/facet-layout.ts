/**
 * Facet panel state, splitting and share keys: rows at each end are split
 * per panel and kept by identity, and each panel entry keeps its wrapper,
 * chart, scope and slot between updates. Internal.
 */

import type {
	CompositeContext,
	ContainerNode,
	SceneNode,
} from "@sophistry/core";
import { group as groupNode } from "@sophistry/core";
import type { BandKey } from "@sophistry/core/geometry";
import { chart } from "../chart.js";
import { resolveChannel } from "../data/channels.js";
import type { FacetSlot, FacetSlots } from "../math/facet.js";
import type { AnyDatum } from "../props.js";
import { shallowEqual } from "../util.js";
import type { ChartGroup, ChartGroupScope } from "./chart-group.js";
import { chartGroupContext } from "./chart-group.js";
import type { FacetPanel, FacetProps } from "./facet.js";
import type { GroupGuides } from "./group-guides.js";

/** The share key of a slot: its row and column categories. */
const slotKey = (slot: Pick<FacetSlot, "rowKey" | "columnKey">) =>
	JSON.stringify([slot.rowKey ?? null, slot.columnKey ?? null]);

/** A panel without rows: one shared list, so an empty panel is not rebuilt. */
const NO_ROWS: readonly unknown[] = Object.freeze([]);

/** One panel's nodes and the rows it was built from. */
export interface PanelEntry {
	wrapper: ContainerNode;
	plot: SceneNode;
	scope: ChartGroupScope;
	data: unknown[];
	to: unknown[] | undefined;
	slot: FacetSlot;
}

/** What a facet keeps between updates. */
export interface FacetState {
	group: ChartGroup;
	guides: GroupGuides;
	modes: { x: string; y: string };
	stacked: { x: boolean; y: boolean };
	panels: Map<string, PanelEntry>;
	rowTitles: SceneNode[];
	/** Rows per panel at each end, kept by identity while their content holds. */
	split: {
		data: readonly unknown[] | undefined;
		to: readonly unknown[] | undefined;
		row: unknown;
		column: unknown;
		from: Map<string, unknown[]>;
		toRows: Map<string, unknown[]> | undefined;
	} | null;
	ratios: { widths?: readonly number[]; heights?: readonly number[] };
}

export const facetStates = new WeakMap<object, FacetState>();

/** A panel's share key on an axis: the grid's, its column's or row's, or none. */
function shareKey(
	state: FacetState,
	axis: "x" | "y",
	slot: FacetSlot,
): string | undefined {
	const own = state.modes[axis];
	if (own === "shared") return axis;
	if (own === "column") return `${axis}:col:${slot.column}`;
	if (own === "row") return `${axis}:row:${slot.row}`;
	return undefined;
}

/** Rows per panel, at each end; a panel's list keeps its identity while its rows are the same. */
function splitRows(
	ctx: CompositeContext<FacetProps<AnyDatum>>,
	state: FacetState,
) {
	const props = ctx.props;
	const last = state.split;
	if (
		last &&
		last.data === props.data &&
		last.to === props.to &&
		last.row === props.row &&
		last.column === props.column
	)
		return last;
	const row = resolveChannel(props.row, undefined, "row");
	const column = resolveChannel(props.column, undefined, "column");
	const split = (
		rows: readonly AnyDatum[] | undefined,
		before: Map<string, unknown[]> | undefined,
	) => {
		if (!rows) return undefined;
		const out = new Map<string, unknown[]>();
		rows.forEach((datum, i) => {
			const key = slotKey({
				rowKey: row?.(datum, i) as BandKey | undefined,
				columnKey: column?.(datum, i) as BandKey | undefined,
			});
			const list = out.get(key);
			if (list) list.push(datum);
			else out.set(key, [datum]);
		});
		if (before)
			for (const [key, list] of out) {
				const kept = before.get(key);
				if (kept && shallowEqual(kept, list)) out.set(key, kept);
			}
		return out;
	};
	state.split = {
		data: props.data,
		to: props.to,
		row: props.row,
		column: props.column,
		from: split(props.data, last?.from) ?? new Map(),
		toRows: split(props.to, last?.toRows),
	};
	return state.split;
}

/** Makes, updates and disposes the panels for a layout, returning their slot ids. */
export function syncPanels(
	ctx: CompositeContext<FacetProps<AnyDatum>>,
	state: FacetState,
	layout: FacetSlots,
): string[] {
	const props = ctx.props;
	const group = state.group;
	const rows = splitRows(ctx, state);

	// The panels: made once per slot, their layers rebuilt only when their rows change.
	const ids = layout.slots.map(slotKey);
	const seen = new Set<string>();
	layout.slots.forEach((slot, i) => {
		const id = ids[i] as string;
		seen.add(id);
		const data = rows.from.get(id) ?? (NO_ROWS as unknown[]);
		const to = rows.toRows
			? (rows.toRows.get(id) ?? (NO_ROWS as unknown[]))
			: undefined;
		const panel: FacetPanel<AnyDatum> = {
			data,
			to,
			row: slot.rowKey,
			column: slot.columnKey,
			index: slot.index,
		};
		const keys = {
			x: shareKey(state, "x", slot),
			y: shareKey(state, "y", slot),
		};
		let entry = state.panels.get(id);
		if (!entry) {
			const plot = chart.create({
				width: 1,
				height: 1,
				children: props.panel(panel),
			});
			const wrapper = groupNode.create({}) as unknown as ContainerNode;
			const scope: ChartGroupScope = {
				group,
				keys,
				place: { row: slot.row, column: slot.column },
			};
			wrapper.provide(chartGroupContext, scope);
			wrapper.setChildren([plot]);
			entry = { wrapper, plot, scope, data, to, slot };
			state.panels.set(id, entry);
		} else {
			if (entry.data !== data || entry.to !== to) {
				entry.plot.set("children" as never, props.panel(panel) as never);
				entry.data = data;
				entry.to = to;
			}
			if (
				entry.slot.row !== slot.row ||
				entry.slot.column !== slot.column ||
				entry.scope.keys.x !== keys.x ||
				entry.scope.keys.y !== keys.y
			) {
				// A panel's column (or row) changed with the categories: a new scope rejoins.
				entry.scope = {
					group,
					keys,
					place: { row: slot.row, column: slot.column },
				};
				entry.wrapper.provide(chartGroupContext, entry.scope);
			}
			entry.slot = slot;
		}
	});
	for (const [id, entry] of state.panels)
		if (!seen.has(id)) {
			entry.wrapper.dispose();
			state.panels.delete(id);
		}
	return ids;
}
