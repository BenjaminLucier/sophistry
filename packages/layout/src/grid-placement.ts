/**
 * CSS Grid placement and alignment: resolving explicit and implicit tracks,
 * placing items on lines, and aligning them within their areas.
 */

import { distribute } from "./flexbox.js";
import { EPSILON, sum } from "./grid-tracks.js";
import type {
	AxisTracks,
	Flow,
	GridItem,
	SelfAlign,
	Slot,
} from "./grid-types.js";
import type {
	AlignItems,
	JustifyContent,
	ParsedBreadth,
	ParsedPlacement,
	ParsedTemplate,
	ParsedTrack,
} from "./style.js";

export function resolvePlacement(
	placement: ParsedPlacement,
	explicitCount: number,
): Slot {
	const index = (line: number) =>
		line > 0 ? line - 1 : explicitCount + line + 1;
	const { start, end, span } = placement;
	if (start !== undefined && end !== undefined) {
		const a = index(start);
		const b = index(end);
		return { start: Math.min(a, b), span: Math.max(1, Math.abs(b - a)) };
	}
	if (start !== undefined) return { start: index(start), span: span ?? 1 };
	if (end !== undefined) {
		const span1 = span ?? 1;
		return { start: index(end) - span1, span: span1 };
	}
	return { start: undefined, span: span ?? 1 };
}

/** The explicit tracks of one axis, with `auto-fill` and `auto-fit` repeats resolved. */
export function expandTemplate(
	template: ParsedTemplate,
	extent: { definite?: number; min?: number; max?: number },
	gap: number,
): { tracks: ParsedTrack[]; autoFit: boolean[] } {
	const trackLength = (def: ParsedTrack): number => {
		const length = (breadth: ParsedBreadth) =>
			breadth.kind === "length"
				? breadth.value
				: breadth.kind === "percent" && extent.definite !== undefined
					? breadth.value * extent.definite
					: undefined;
		const max = length(def.max);
		const min = length(def.min);
		return max !== undefined ? Math.max(max, min ?? 0) : (min ?? 0);
	};
	let repetitions = 1;
	const auto = template.find(
		(entry) =>
			entry.kind === "repeat" &&
			(entry.count === "auto-fill" || entry.count === "auto-fit"),
	);
	if (auto && auto.kind === "repeat") {
		let fixedCount = 0;
		let fixedSum = 0;
		for (const entry of template) {
			if (entry === auto) continue;
			const tracks = entry.kind === "track" ? [entry.track] : entry.tracks;
			const times = entry.kind === "repeat" ? (entry.count as number) : 1;
			fixedCount += tracks.length * times;
			fixedSum += sum(tracks.map(trackLength)) * times;
		}
		const perRepeat = sum(auto.tracks.map(trackLength));
		const denominator = perRepeat + auto.tracks.length * gap;
		const fit = (size: number) =>
			(size - fixedSum - (fixedCount - 1) * gap) / denominator;
		if (denominator > 0) {
			if (extent.definite !== undefined) {
				repetitions = Math.floor(fit(extent.definite) + EPSILON);
			} else if (extent.max !== undefined) {
				const most = Math.max(extent.max, extent.min ?? 0);
				repetitions = Math.floor(fit(most) + EPSILON);
			} else if (extent.min !== undefined) {
				repetitions = Math.ceil(fit(extent.min) - EPSILON);
			}
			repetitions = Math.max(1, repetitions);
		}
	}
	const tracks: ParsedTrack[] = [];
	const autoFit: boolean[] = [];
	for (const entry of template) {
		if (entry.kind === "track") {
			tracks.push(entry.track);
			autoFit.push(false);
			continue;
		}
		const times = typeof entry.count === "number" ? entry.count : repetitions;
		for (let n = 0; n < times; n++) {
			for (const track of entry.tracks) {
				tracks.push(track);
				autoFit.push(entry.count === "auto-fit");
			}
		}
	}
	return { tracks, autoFit };
}

export interface Placement {
	rows: number;
	columns: number;
	rowOffset: number;
	columnOffset: number;
}

/**
 * Places every item on lines of the implicit grid (§8.5): items with both
 * positions first, then those locked to a line of the flow's major axis, then
 * the rest in order with a cursor, sparse or dense. Writes each item's slots
 * and returns the grid's size and where its explicit grid starts.
 */
export function placeItems(
	items: GridItem[],
	explicit: Record<Flow, number>,
	autoFlow: string,
): Placement {
	const dense = autoFlow.endsWith("dense");
	const major: Flow = autoFlow.startsWith("column") ? "column" : "row";
	const minor: Flow = major === "row" ? "column" : "row";

	const offset: Record<Flow, number> = { row: 0, column: 0 };
	for (const flow of ["row", "column"] as const) {
		for (const item of items) {
			const start = item.slots[flow].start;
			if (start !== undefined) offset[flow] = Math.max(offset[flow], -start);
		}
		for (const item of items) {
			const slot = item.slots[flow];
			if (slot.start !== undefined) slot.start += offset[flow];
		}
	}
	const count: Record<Flow, number> = {
		row: offset.row + explicit.row,
		column: offset.column + explicit.column,
	};
	const occupied = new Set<string>();
	const cell = (row: number, column: number) => `${row},${column}`;
	const overlaps = (item: GridItem, at: Record<Flow, number>): boolean => {
		for (let r = 0; r < item.slots.row.span; r++) {
			for (let c = 0; c < item.slots.column.span; c++) {
				if (occupied.has(cell(at.row + r, at.column + c))) return true;
			}
		}
		return false;
	};
	const place = (item: GridItem, at: Record<Flow, number>) => {
		item.slots.row.start = at.row;
		item.slots.column.start = at.column;
		for (let r = 0; r < item.slots.row.span; r++) {
			for (let c = 0; c < item.slots.column.span; c++) {
				occupied.add(cell(at.row + r, at.column + c));
			}
		}
		for (const flow of ["row", "column"] as const) {
			count[flow] = Math.max(count[flow], at[flow] + item.slots[flow].span);
		}
	};
	const startOf = (item: GridItem, flow: Flow) =>
		item.slots[flow].start as number;

	// 1. Items that name both positions.
	for (const item of items) {
		if (
			item.slots.row.start !== undefined &&
			item.slots.column.start !== undefined
		) {
			place(item, {
				row: startOf(item, "row"),
				column: startOf(item, "column"),
			});
		}
	}

	// 2. Items locked to a line of the major axis.
	const cursorWithin = new Map<number, number>();
	for (const item of items) {
		if (item.slots[major].start === undefined) continue;
		if (item.slots[minor].start !== undefined) continue;
		const line = startOf(item, major);
		let position = dense ? 0 : (cursorWithin.get(line) ?? 0);
		const at = { row: 0, column: 0 };
		at[major] = line;
		for (;;) {
			at[minor] = position;
			if (!overlaps(item, at)) break;
			position++;
		}
		place(item, at);
		cursorWithin.set(line, position + item.slots[minor].span);
	}

	// 3. The size of the implicit grid along the minor axis.
	for (const item of items) {
		const slot = item.slots[minor];
		count[minor] = Math.max(
			count[minor],
			slot.start === undefined ? slot.span : slot.start + slot.span,
		);
	}

	// 4. Everything else, with the cursor.
	let cursorMajor = 0;
	let cursorMinor = 0;
	// Cells only ever fill up, so dense packing has no earlier hole left for an
	// item of the same shape: its search resumes where the last one ended.
	const holes = new Map<string, Record<Flow, number>>();
	for (const item of items) {
		if (
			item.slots.row.start !== undefined &&
			item.slots.column.start !== undefined
		) {
			continue;
		}
		const at = { row: 0, column: 0 };
		const span = item.slots[minor].span;
		const shape = `${item.slots[minor].start},${span},${item.slots[major].span}`;
		const hole = holes.get(shape);
		if (item.slots[minor].start !== undefined) {
			const wanted = startOf(item, minor);
			if (dense) {
				cursorMajor = hole?.[major] ?? 0;
			} else if (wanted < cursorMinor) {
				cursorMajor++;
			}
			cursorMinor = wanted;
			at[minor] = wanted;
			for (;;) {
				at[major] = cursorMajor;
				if (!overlaps(item, at)) break;
				cursorMajor++;
			}
		} else {
			if (dense) {
				cursorMajor = hole?.[major] ?? 0;
				cursorMinor = hole?.[minor] ?? 0;
			}
			for (;;) {
				at[major] = cursorMajor;
				at[minor] = cursorMinor;
				if (cursorMinor + span <= count[minor] && !overlaps(item, at)) break;
				cursorMinor++;
				if (cursorMinor + span > count[minor]) {
					cursorMinor = 0;
					cursorMajor++;
				}
			}
		}
		if (dense) holes.set(shape, at);
		place(item, at);
	}
	return {
		rows: count.row,
		columns: count.column,
		rowOffset: offset.row,
		columnOffset: offset.column,
	};
}

/** The tracks of the implicit grid for one axis, from the explicit ones and the auto sizes. */
export function implicitTracks(
	explicit: { tracks: ParsedTrack[]; autoFit: boolean[] },
	auto: ParsedTrack[],
	count: number,
	offset: number,
	items: GridItem[],
	flow: Flow,
): AxisTracks {
	const defs: ParsedTrack[] = [];
	const collapsed: boolean[] = [];
	for (let i = 0; i < count; i++) {
		const index = i - offset;
		if (index >= 0 && index < explicit.tracks.length) {
			defs.push(explicit.tracks[index] as ParsedTrack);
			collapsed.push(
				(explicit.autoFit[index] as boolean) &&
					!items.some((item) => {
						const slot = item.slots[flow];
						const start = slot.start as number;
						return i >= start && i < start + slot.span;
					}),
			);
		} else {
			const position =
				index < 0
					? ((index % auto.length) + auto.length) % auto.length
					: (index - explicit.tracks.length) % auto.length;
			defs.push(auto[position] as ParsedTrack);
			collapsed.push(false);
		}
	}
	return { defs, collapsed };
}

/* --------------------------------------------------------------- the layout */

export const alignOf = (
	value: AlignItems | "normal" | "start" | "end",
): SelfAlign => {
	switch (value) {
		case "flex-start":
		case "start":
			return "start";
		case "flex-end":
		case "end":
			return "end";
		default:
			return value;
	}
};

/** Distance from a track's start to the next track's start, for each track. */
export function trackPositions(
	sizes: number[],
	gutters: number[],
	free: number,
	mode: JustifyContent | "stretch",
	collapsed: boolean[],
): number[] {
	const [start, between] = distribute(
		mode === "stretch" ? "flex-start" : mode,
		free,
		collapsed.filter((track) => !track).length,
	);
	const last = collapsed.lastIndexOf(false);
	const positions: number[] = [];
	let offset = start;
	sizes.forEach((size, i) => {
		positions.push(offset);
		offset += size + ((gutters[i] as number | undefined) ?? 0);
		if (!collapsed[i] && i < last) offset += between;
	});
	return positions;
}
