/**
 * Grid layout, following the CSS Grid Layout algorithm: the explicit grid
 * (with repeats resolved), placing items on lines (§8), sizing the tracks
 * of each axis (§12) and aligning items within their areas.
 *
 * The columns are sized first, from the items' widths; the rows then use the
 * widths the items take in their column areas. An automatic width is
 * fit-content, as in a flex container; an automatic height is the height of
 * the rows.
 */

import {
	distribute,
	fitContent,
	layoutAbsolute,
	relativeOffset,
} from "./flexbox.js";
import {
	EPSILON,
	prepareTrack,
	type SpanItem,
	sizeTracks,
	sum,
	type Track,
} from "./grid-tracks.js";
import type {
	AvailableSpace,
	ComputeNode,
	Entry,
	MaybeSize,
	SizingInputs,
} from "./node.js";
import {
	autoEdges,
	clamp,
	hideSubtree,
	maybeClamp,
	resolveEdges,
	shrinkSpace,
} from "./node.js";
import type {
	AlignItems,
	Edges,
	JustifyContent,
	ParsedBreadth,
	ParsedPlacement,
	ParsedTemplate,
	ParsedTrack,
	Size,
} from "./style.js";
import { resolve } from "./style.js";

type Axis = "width" | "height";
type Flow = "row" | "column";

const FLOW_OF: Record<Axis, Flow> = { width: "column", height: "row" };

/** Where an item sits on one axis: a first track and a number of tracks. */
interface Slot {
	/** `undefined` until the item is placed (or when it names no line). */
	start: number | undefined;
	span: number;
}

/** How an item sits within its area on one axis. */
type SelfAlign = "start" | "end" | "center" | "stretch";

interface GridItem {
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
}

/** The tracks of one axis of the implicit grid. */
interface AxisTracks {
	defs: ParsedTrack[];
	/** Tracks of an `auto-fit` repeat that no item occupies. */
	collapsed: boolean[];
}

interface Grid {
	items: GridItem[];
	columns: AxisTracks;
	rows: AxisTracks;
}

/* ------------------------------------------------------------ track sizing */

function resolvePlacement(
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
function expandTemplate(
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
				repetitions = Math.floor(fit(extent.max) + EPSILON);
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

interface Placement {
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
function placeItems(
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
	for (const item of items) {
		if (
			item.slots.row.start !== undefined &&
			item.slots.column.start !== undefined
		) {
			continue;
		}
		const at = { row: 0, column: 0 };
		const span = item.slots[minor].span;
		if (item.slots[minor].start !== undefined) {
			const wanted = startOf(item, minor);
			if (dense) {
				cursorMajor = 0;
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
				cursorMajor = 0;
				cursorMinor = 0;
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
function implicitTracks(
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

const alignOf = (
	value: AlignItems | "start" | "end" | "center" | "stretch",
) => {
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
function trackPositions(
	sizes: number[],
	gutters: number[],
	free: number,
	mode: JustifyContent | "stretch",
): number[] {
	const [start, between] = distribute(
		mode === "stretch" ? "flex-start" : mode,
		free,
		sizes.length,
	);
	const positions: number[] = [];
	let offset = start;
	sizes.forEach((size, i) => {
		positions.push(offset);
		offset += size + ((gutters[i] as number | undefined) ?? 0) + between;
	});
	return positions;
}

/**
 * Sizes a grid container and, with `inputs.perform`, lays out its children.
 *
 * @param entry - The container.
 * @param inputs - Known size, containing block, available space, mode.
 * @param compute - Sizes (or lays out) a child.
 * @returns The container's border-box size.
 */
export function layoutGrid(
	entry: Entry,
	inputs: SizingInputs,
	compute: ComputeNode,
): Size {
	const style = entry.style;
	const { known, parentSize, available, perform } = inputs;

	/* ------------------------------------------------- the container's box */

	const own = (
		value: Parameters<typeof resolve>[0],
		basis: number | undefined,
		axis: Axis,
	) => (inputs.contentAxis === axis ? undefined : resolve(value, basis));
	const padding = resolveEdges(style.padding, parentSize.width);
	const border = resolveEdges(style.border, parentSize.width);
	const inset: Size = {
		width: padding.left + padding.right + border.left + border.right,
		height: padding.top + padding.bottom + border.top + border.bottom,
	};
	const min: MaybeSize = {
		width: own(style.minSize.width, parentSize.width, "width"),
		height: own(style.minSize.height, parentSize.height, "height"),
	};
	const max: MaybeSize = {
		width: own(style.maxSize.width, parentSize.width, "width"),
		height: own(style.maxSize.height, parentSize.height, "height"),
	};
	const styled: MaybeSize = {
		width:
			known.width ??
			maybeClamp(
				own(style.size.width, parentSize.width, "width"),
				min.width,
				max.width,
			),
		height:
			known.height ??
			maybeClamp(
				own(style.size.height, parentSize.height, "height"),
				min.height,
				max.height,
			),
	};
	const outerWidth =
		styled.width === undefined
			? undefined
			: Math.max(styled.width, inset.width);
	const outerHeight =
		styled.height === undefined
			? undefined
			: Math.max(styled.height, inset.height);
	if (!perform && outerWidth !== undefined && outerHeight !== undefined) {
		return { width: outerWidth, height: outerHeight };
	}
	const innerOf = (value: number | undefined, extra: number) =>
		value === undefined ? undefined : Math.max(0, value - extra);
	const innerMin: MaybeSize = {
		width: innerOf(min.width, inset.width),
		height: innerOf(min.height, inset.height),
	};
	const innerMax: MaybeSize = {
		width: innerOf(max.width, inset.width),
		height: innerOf(max.height, inset.height),
	};
	const inner: MaybeSize = {
		width: outerWidth === undefined ? undefined : outerWidth - inset.width,
		height: outerHeight === undefined ? undefined : outerHeight - inset.height,
	};
	const availableInner: Size<AvailableSpace> = {
		width:
			inner.width ??
			shrinkSpace(
				typeof available.width === "number" && max.width !== undefined
					? Math.min(available.width, max.width)
					: available.width,
				inset.width,
			),
		height: inner.height ?? "max-content",
	};

	const flow: Entry[] = [];
	const absolute: Entry[] = [];
	for (const child of entry.children) {
		if (child.style.display === "none") {
			if (perform) hideSubtree(child);
		} else if (child.style.position === "absolute") {
			absolute.push(child);
		} else {
			flow.push(child);
		}
	}

	const gapOf = (axis: Axis) => resolve(style.gap[axis], inner[axis]) ?? 0;

	/* -------------------------------------------------- the grid and its items */

	const buildGrid = (): Grid => {
		const columnsTemplate = expandTemplate(
			style.gridTemplateColumns,
			{
				definite: inner.width,
				min: innerMin.width,
				max: innerMax.width,
			},
			gapOf("width"),
		);
		const rowsTemplate = expandTemplate(
			style.gridTemplateRows,
			{
				definite: inner.height,
				min: innerMin.height,
				max: innerMax.height,
			},
			gapOf("height"),
		);
		const items: GridItem[] = flow.map((child) => {
			const cs = child.style;
			return {
				entry: child,
				slots: {
					column: resolvePlacement(
						cs.gridColumn,
						columnsTemplate.tracks.length,
					),
					row: resolvePlacement(cs.gridRow, rowsTemplate.tracks.length),
				},
				justify: alignOf(
					cs.justifySelf === "auto" ? style.justifyItems : cs.justifySelf,
				),
				align: alignOf(
					cs.alignSelf === "auto" ? style.alignItems : cs.alignSelf,
				),
				// Percentages wait for the column area; until then they count as zero.
				margin: resolveEdges(cs.margin, undefined),
				autoMargin: autoEdges(cs.margin),
				areaWidth: 0,
				width: 0,
			};
		});
		const placement = placeItems(
			items,
			{
				row: rowsTemplate.tracks.length,
				column: columnsTemplate.tracks.length,
			},
			style.gridAutoFlow,
		);
		return {
			items,
			columns: implicitTracks(
				columnsTemplate,
				style.gridAutoColumns,
				placement.columns,
				placement.columnOffset,
				items,
				"column",
			),
			rows: implicitTracks(
				rowsTemplate,
				style.gridAutoRows,
				placement.rows,
				placement.rowOffset,
				items,
				"row",
			),
		};
	};
	const hasAutoRepeat = (axis: Axis) =>
		(axis === "width"
			? style.gridTemplateColumns
			: style.gridTemplateRows
		).some(
			(item) =>
				item.kind === "repeat" &&
				(item.count === "auto-fill" || item.count === "auto-fit"),
		);
	let grid = buildGrid();

	/** Collapsed `auto-fit` tracks take no gutter. */
	const guttersOf = (tracks: AxisTracks, gap: number): number[] => {
		const count = tracks.defs.length;
		const gutters: number[] = [];
		for (let i = 0; i + 1 < count; i++) {
			let trailing = tracks.collapsed[i + 1] as boolean;
			for (let j = i + 2; trailing && j < count; j++) {
				trailing = tracks.collapsed[j] as boolean;
			}
			gutters.push(tracks.collapsed[i] || trailing ? 0 : gap);
		}
		return gutters;
	};

	const insetOf = (child: Entry, axis: Axis, basis: number | undefined) => {
		const childPadding = resolveEdges(child.style.padding, basis);
		const childBorder = resolveEdges(child.style.border, basis);
		return axis === "width"
			? childPadding.left +
					childPadding.right +
					childBorder.left +
					childBorder.right
			: childPadding.top +
					childPadding.bottom +
					childBorder.top +
					childBorder.bottom;
	};
	const marginSum = (item: GridItem, axis: Axis) =>
		axis === "width"
			? item.margin.left + item.margin.right
			: item.margin.top + item.margin.bottom;

	/** The items as the sizing algorithm sees them along one axis. */
	const spanItems = (axis: Axis): SpanItem[] =>
		grid.items.map((item) => {
			const child = item.entry;
			const cs = child.style;
			const slot = item.slots[FLOW_OF[axis]];
			const start = slot.start as number;
			// Columns come first, so the rows know the item's width.
			const columns = axis === "width";
			const known: MaybeSize = {
				width: columns ? undefined : item.width,
				height: undefined,
			};
			const basis: MaybeSize = {
				width: columns ? undefined : item.areaWidth,
				height: undefined,
			};
			const outer = marginSum(item, axis);
			const measure = (
				mode: "min-content" | "max-content",
				ignoreOwn: boolean,
			) =>
				compute(child, {
					known,
					parentSize: basis,
					available: {
						width: columns ? mode : item.width,
						height: columns ? "max-content" : mode,
					},
					perform: false,
					contentAxis: ignoreOwn ? axis : undefined,
				})[axis];
			const floor = insetOf(child, axis, basis.width);
			const cache = new Map<string, number>();
			const memo = (key: string, make: () => number) => {
				let value = cache.get(key);
				if (value === undefined) {
					value = make();
					cache.set(key, value);
				}
				return value;
			};
			return {
				start,
				end: start + slot.span,
				minContent: () =>
					memo(
						"min",
						() => Math.max(measure("min-content", false), floor) + outer,
					),
				maxContent: () =>
					memo(
						"max",
						() => Math.max(measure("max-content", false), floor) + outer,
					),
				minimum: (contentBased) =>
					memo(`minimum${contentBased}`, () => {
						const explicit = resolve(cs.minSize[axis], undefined);
						const largest = resolve(cs.maxSize[axis], undefined);
						let size: number;
						if (explicit !== undefined) {
							size = explicit;
						} else if (contentBased) {
							// A definite size is its own min-content contribution, even
							// for an item that could shrink below its content.
							const specified = resolve(cs.size[axis], undefined);
							size =
								specified ??
								(cs.overflow === "hidden" ? 0 : measure("min-content", true));
							if (largest !== undefined) size = Math.min(size, largest);
						} else {
							size = 0;
						}
						return Math.max(size, floor) + outer;
					}),
			};
		});

	const stretchColumns = style.justifyContent === undefined;
	const stretchRows = style.alignContent === "stretch";

	/** Sizes one axis' tracks against `space`; returns the sizes and gutters. */
	const sizeAxis = (
		axis: Axis,
		space: number | "min-content" | "max-content",
	) => {
		const tracks = axis === "width" ? grid.columns : grid.rows;
		const gutters = guttersOf(tracks, gapOf(axis));
		const sized: Track[] = tracks.defs.map((def, i) =>
			tracks.collapsed[i]
				? {
						min: { kind: "fixed", value: 0 },
						max: { kind: "fixed", value: 0 },
						base: 0,
						limit: 0,
					}
				: prepareTrack(def, typeof space === "number" ? space : undefined),
		);
		sizeTracks(
			sized,
			gutters,
			spanItems(axis),
			space,
			axis === "width" ? stretchColumns : stretchRows,
		);
		return { sizes: sized.map((track) => track.base), gutters };
	};
	const total = (sized: { sizes: number[]; gutters: number[] }) =>
		sum(sized.sizes) + sum(sized.gutters);

	/* -------------------------------------------------------------- columns */

	if (inner.width === undefined) {
		const minContent = total(sizeAxis("width", "min-content"));
		const maxContent = total(sizeAxis("width", "max-content"));
		inner.width = clamp(
			fitContent(availableInner.width, minContent, maxContent),
			innerMin.width,
			innerMax.width,
		);
		availableInner.width = inner.width;
		if (hasAutoRepeat("width")) grid = buildGrid();
	}
	const innerWidth = inner.width;
	const columns = sizeAxis("width", innerWidth);
	const columnPositions = trackPositions(
		columns.sizes,
		columns.gutters,
		innerWidth - total(columns),
		style.justifyContent ?? "flex-start",
	);
	const columnArea = (item: GridItem) => {
		const slot = item.slots.column;
		const first = slot.start as number;
		const last = first + slot.span - 1;
		return {
			start: columnPositions[first] as number,
			size:
				(columnPositions[last] as number) +
				(columns.sizes[last] as number) -
				(columnPositions[first] as number),
		};
	};

	// The width each item takes in its column area.
	for (const item of grid.items) {
		const cs = item.entry.style;
		const area = columnArea(item);
		item.areaWidth = area.size;
		item.margin = resolveEdges(cs.margin, area.size);
		const margins = item.margin.left + item.margin.right;
		const stretches =
			item.justify === "stretch" &&
			cs.size.width.kind === "auto" &&
			cs.aspectRatio === undefined &&
			!item.autoMargin.left &&
			!item.autoMargin.right;
		if (stretches) {
			item.width = clamp(
				area.size - margins,
				resolve(cs.minSize.width, area.size),
				resolve(cs.maxSize.width, area.size),
			);
		} else {
			item.width = compute(item.entry, {
				known: { width: undefined, height: undefined },
				parentSize: { width: area.size, height: undefined },
				available: {
					width: Math.max(0, area.size - margins),
					height: "max-content",
				},
				perform: false,
			}).width;
		}
	}

	/* ----------------------------------------------------------------- rows */

	if (inner.height === undefined) {
		inner.height = clamp(
			total(sizeAxis("height", "max-content")),
			innerMin.height,
			innerMax.height,
		);
	}
	const innerHeight = inner.height;
	const rows = sizeAxis("height", innerHeight);
	const rowPositions = trackPositions(
		rows.sizes,
		rows.gutters,
		innerHeight - total(rows),
		style.alignContent,
	);

	const width = innerWidth + inset.width;
	const height = innerHeight + inset.height;
	if (!perform) return { width, height };

	/* ------------------------------------------------------ writing boxes */

	const contentLeft = border.left + padding.left;
	const contentTop = border.top + padding.top;
	for (const item of grid.items) {
		const child = item.entry;
		const cs = child.style;
		const rowSlot = item.slots.row;
		const firstRow = rowSlot.start as number;
		const lastRow = firstRow + rowSlot.span - 1;
		const areaTop = rowPositions[firstRow] as number;
		const areaHeight =
			(rowPositions[lastRow] as number) +
			(rows.sizes[lastRow] as number) -
			areaTop;
		const column = columnArea(item);
		const margin = { ...item.margin };
		const marginHeight = margin.top + margin.bottom;
		const stretches =
			item.align === "stretch" &&
			cs.size.height.kind === "auto" &&
			cs.aspectRatio === undefined &&
			!item.autoMargin.top &&
			!item.autoMargin.bottom;
		const stretchedHeight = stretches
			? clamp(
					areaHeight - marginHeight,
					resolve(cs.minSize.height, areaHeight),
					resolve(cs.maxSize.height, areaHeight),
				)
			: undefined;
		const size = compute(child, {
			known: { width: item.width, height: stretchedHeight },
			parentSize: { width: column.size, height: areaHeight },
			available: {
				width: item.width,
				height: stretchedHeight ?? Math.max(0, areaHeight - marginHeight),
			},
			perform: true,
		});

		const place = (
			areaStart: number,
			areaSize: number,
			itemSize: number,
			startMargin: number,
			endMargin: number,
			autoStart: boolean,
			autoEnd: boolean,
			alignment: SelfAlign,
		): [offset: number, startMargin: number, endMargin: number] => {
			const free =
				areaSize -
				itemSize -
				(autoStart ? 0 : startMargin) -
				(autoEnd ? 0 : endMargin);
			if ((autoStart || autoEnd) && free > 0) {
				const share = free / (autoStart && autoEnd ? 2 : 1);
				const start = autoStart ? share : startMargin;
				const end = autoEnd ? share : endMargin;
				return [areaStart + start, start, end];
			}
			const start = autoStart ? 0 : startMargin;
			const end = autoEnd ? 0 : endMargin;
			if (alignment === "end") {
				return [areaStart + areaSize - end - itemSize, start, end];
			}
			if (alignment === "center") {
				return [areaStart + start + free / 2, start, end];
			}
			return [areaStart + start, start, end];
		};
		const [x, marginLeft, marginRight] = place(
			column.start,
			column.size,
			size.width,
			margin.left,
			margin.right,
			item.autoMargin.left,
			item.autoMargin.right,
			item.justify,
		);
		const [y, marginTop, marginBottom] = place(
			areaTop,
			areaHeight,
			size.height,
			margin.top,
			margin.bottom,
			item.autoMargin.top,
			item.autoMargin.bottom,
			item.align,
		);
		const offset = relativeOffset(child, {
			width: column.size,
			height: areaHeight,
		});
		child.box = {
			...child.box,
			x: contentLeft + x + offset.width,
			y: contentTop + y + offset.height,
			margin: {
				top: marginTop,
				right: marginRight,
				bottom: marginBottom,
				left: marginLeft,
			},
		};
	}

	layoutAbsolute(absolute, compute, {
		width,
		height,
		border,
		// The static position is in the padding box: padding does not inset it.
		padding: { top: 0, right: 0, bottom: 0, left: 0 },
		mainStart: "left",
		crossStart: "top",
		row: true,
		justifyContent:
			style.justifyItems === "end"
				? "flex-end"
				: style.justifyItems === "center"
					? "center"
					: "flex-start",
		alignItems: style.alignItems,
	});

	entry.box = { ...entry.box, width, height, padding, border };
	return { width, height };
}
