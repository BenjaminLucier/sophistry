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

import { fitContent, layoutAbsolute, relativeOffset } from "./flexbox.js";
import {
	alignOf,
	expandTemplate,
	implicitTracks,
	placeItems,
	resolvePlacement,
	trackPositions,
} from "./grid-placement.js";
import {
	EPSILON,
	prepareTrack,
	type SpanItem,
	sizeTracks,
	sum,
	type Track,
} from "./grid-tracks.js";
import {
	type Axis,
	type AxisTracks,
	FLOW_OF,
	type Grid,
	type GridItem,
	type SelfAlign,
	type Slot,
} from "./grid-types.js";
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
import type { JustifyContent, JustifyItems, Size } from "./style.js";
import { resolve } from "./style.js";

const justifyInArea = (value: JustifyItems | "normal"): JustifyContent =>
	value === "end" ? "flex-end" : value === "center" ? "center" : "flex-start";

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

	/** The height percentages resolve against while the content's height is found. */
	const percentHeight =
		inner.height === undefined
			? innerOf(inputs.percentHeight, inset.height)
			: undefined;
	const definiteHeight =
		percentHeight ?? (inputs.autoHeight ? undefined : inner.height);
	const gapOf = (axis: Axis, basis: number | undefined) =>
		resolve(style.gap[axis], basis) ?? 0;

	/* -------------------------------------------------- the grid and its items */

	const buildGrid = (): Grid => {
		const columnsTemplate = expandTemplate(
			style.gridTemplateColumns,
			{
				definite: inner.width,
				min: innerOf(
					resolve(style.minSize.width, parentSize.width),
					inset.width,
				),
				max: innerOf(
					resolve(style.maxSize.width, parentSize.width),
					inset.width,
				),
			},
			gapOf("width", inner.width),
		);
		const rowsTemplate = expandTemplate(
			style.gridTemplateRows,
			{
				definite: innerOf(inputs.percentHeight, inset.height) ?? definiteHeight,
				min: innerOf(
					resolve(style.minSize.height, parentSize.height),
					inset.height,
				),
				max: innerOf(
					resolve(style.maxSize.height, parentSize.height),
					inset.height,
				),
			},
			gapOf("height", percentHeight ?? inner.height),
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
				areaHeight: undefined,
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

	const stretches = (align: SelfAlign) =>
		align === "normal" || align === "stretch";
	const fillsRow = (item: GridItem) =>
		stretches(item.align) && !item.autoMargin.top && !item.autoMargin.bottom;

	/**
	 * The height an item takes from its area before its width is known: its own
	 * percentage, or the area's where it stretches. A ratio turns it to a width.
	 */
	const heightInArea = (item: GridItem): number | undefined => {
		const cs = item.entry.style;
		const area = item.areaHeight;
		if (area === undefined) return undefined;
		const own = resolve(cs.size.height, area);
		if (own === undefined && !fillsRow(item)) return undefined;
		return Math.max(
			clamp(
				own ?? area - marginSum(item, "height"),
				resolve(cs.minSize.height, area),
				resolve(cs.maxSize.height, area),
			),
			insetOf(item.entry, "height", item.areaWidth),
		);
	};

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
				height: columns ? heightInArea(item) : undefined,
			};
			const basis: MaybeSize = {
				width: columns ? undefined : item.areaWidth,
				height: columns ? item.areaHeight : undefined,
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
			const contentSize = (mode: "min-content" | "max-content") =>
				Math.max(measure(mode, false), floor) + outer;
			let smallest: number | undefined;
			let largest: number | undefined;
			return {
				start,
				end: start + slot.span,
				minContent: () => (smallest ??= contentSize("min-content")),
				maxContent: () => (largest ??= contentSize("max-content")),
				minimum: (contentBased, areaLimit) => {
					const least = resolve(cs.minSize[axis], undefined);
					const most = resolve(cs.maxSize[axis], undefined);
					const specified = resolve(cs.size[axis], undefined);
					let size = 0;
					if (specified !== undefined) {
						size = clamp(specified, least, most);
					} else if (cs.minSize[axis].kind !== "auto") {
						size = least ?? 0;
					} else if (contentBased && cs.overflow !== "hidden") {
						const content = clamp(
							measure("min-content", cs.aspectRatio === undefined),
							undefined,
							most,
						);
						size = Math.min(content, areaLimit - outer);
					}
					return Math.max(size, floor) + outer;
				},
			};
		});

	const stretchColumns = style.justifyContent === undefined;
	const stretchRows = style.alignContent === "stretch";

	/** Sizes one axis' tracks against `space`; returns the sizes and gutters. */
	const sizeAxis = (
		axis: Axis,
		space: number | "min-content" | "max-content",
		basis: number | undefined,
	) => {
		if (axis === "width") {
			// Percentage margins of an earlier pass do not count here.
			for (const item of grid.items) {
				if (item.areaWidth === 0) continue;
				item.margin = resolveEdges(item.entry.style.margin, undefined);
			}
		}
		const tracks = axis === "width" ? grid.columns : grid.rows;
		const gutters = guttersOf(tracks, gapOf(axis, basis));
		const sized: Track[] = tracks.defs.map((def, i) =>
			tracks.collapsed[i]
				? {
						min: { kind: "fixed", value: 0 },
						max: { kind: "fixed", value: 0 },
						base: 0,
						limit: 0,
					}
				: prepareTrack(def, basis),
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
	type Sized = ReturnType<typeof sizeAxis>;
	const total = (sized: Sized) => sum(sized.sizes) + sum(sized.gutters);

	/* ---------------------------------------------------- columns, then rows */

	const areaOf = (
		slot: Slot,
		positions: number[],
		sizes: number[],
	): { start: number; size: number } => {
		const first = slot.start as number;
		const last = first + slot.span - 1;
		const start = positions[first] as number;
		return {
			start,
			size: (positions[last] as number) + (sizes[last] as number) - start,
		};
	};

	/** The width an item takes in a column area `area` wide. */
	const widthInArea = (item: GridItem, area: number): number => {
		const cs = item.entry.style;
		const available = area - item.margin.left - item.margin.right;
		const fillsColumn =
			stretches(item.justify) &&
			!item.autoMargin.left &&
			!item.autoMargin.right;
		const ratio = cs.aspectRatio;
		const height = ratio === undefined ? undefined : heightInArea(item);
		const fromHeight =
			ratio !== undefined &&
			(resolve(cs.size.height, item.areaHeight) !== undefined ||
				(height !== undefined && item.align === "stretch"));
		if (
			ratio !== undefined &&
			height !== undefined &&
			!fromHeight &&
			!fillsColumn &&
			cs.size.width.kind === "auto"
		) {
			// A row that the item fills by default sets its width through the ratio,
			// whatever its content.
			return Math.max(
				clamp(
					height * ratio,
					resolve(cs.minSize.width, area),
					resolve(cs.maxSize.width, area),
				),
				insetOf(item.entry, "width", area),
			);
		}
		const fillsArea =
			fillsColumn &&
			cs.size.width.kind === "auto" &&
			(!fromHeight || item.justify === "stretch");
		if (fillsArea) {
			const transferred = (size: Parameters<typeof resolve>[0]) => {
				const limit = resolve(size, item.areaHeight);
				return limit === undefined || cs.aspectRatio === undefined
					? undefined
					: limit * cs.aspectRatio;
			};
			return clamp(
				clamp(
					available,
					transferred(cs.minSize.height),
					transferred(cs.maxSize.height),
				),
				resolve(cs.minSize.width, area),
				resolve(cs.maxSize.width, area),
			);
		}
		return compute(item.entry, {
			known: { width: undefined, height: fromHeight ? height : undefined },
			parentSize: { width: area, height: item.areaHeight },
			available: { width: Math.max(0, available), height: "max-content" },
			perform: false,
		}).width;
	};

	/** Sizes the columns against `space`, and the items' widths in them. */
	const layoutColumns = (space: AvailableSpace) => {
		const sized = sizeAxis(
			"width",
			space,
			typeof space === "number" ? space : undefined,
		);
		const positions = trackPositions(
			sized.sizes,
			sized.gutters,
			(typeof space === "number" ? space : total(sized)) - total(sized),
			style.justifyContent ?? "flex-start",
			grid.columns.collapsed,
		);
		for (const item of grid.items) {
			const area = areaOf(item.slots.column, positions, sized.sizes);
			item.areaWidth = area.size;
			item.margin = resolveEdges(item.entry.style.margin, area.size);
			// Rows are sized for widths that do not depend on their heights.
			item.areaHeight = undefined;
			item.width = widthInArea(item, area.size);
		}
		return { ...sized, positions };
	};

	const relativeRows =
		style.gap.height.kind === "percent" ||
		grid.rows.defs.some(
			({ min, max }) =>
				min.kind === "percent" || max.kind === "percent" || max.kind === "fr",
		);
	/** Whether the container's height is known, by now, as a length to fill. */
	let filling = inner.height !== undefined && !inputs.autoHeight;
	const positionRows = (sized: Sized, space: number) => ({
		...sized,
		positions: trackPositions(
			sized.sizes,
			sized.gutters,
			space - total(sized),
			style.alignContent,
			grid.rows.collapsed,
		),
	});
	/** Sizes the rows for the widths the items have, at their natural sizes until `filling`. */
	const sizeRows = () =>
		sizeAxis(
			"height",
			filling ? (inner.height as number) : (percentHeight ?? "max-content"),
			percentHeight ?? (filling ? inner.height : undefined),
		);
	const heightOf = (natural: Sized) =>
		inner.height ?? clamp(total(natural), innerMin.height, innerMax.height);

	/** Whether an item's width follows from its area's height, through its ratio. */
	const followsRows = (item: GridItem) => {
		const cs = item.entry.style;
		return (
			cs.aspectRatio !== undefined &&
			cs.size.width.kind !== "length" &&
			((cs.size.height.kind === "auto" && fillsRow(item)) ||
				cs.size.height.kind === "percent" ||
				cs.minSize.height.kind === "percent" ||
				cs.maxSize.height.kind === "percent")
		);
	};
	const twoPasses = grid.items.some(followsRows);
	/** Gives those items their areas' heights, for sizing the columns again. */
	const settleAreaHeights = (rows: ReturnType<typeof positionRows>) => {
		for (const item of grid.items) {
			if (followsRows(item)) {
				const area = areaOf(item.slots.row, rows.positions, rows.sizes);
				item.areaHeight = area.size;
			}
		}
	};

	if (inner.width === undefined) {
		const intrinsic = (mode: "min-content" | "max-content"): number => {
			if (!twoPasses) return total(sizeAxis("width", mode, undefined));
			layoutColumns(mode);
			const natural = sizeRows();
			settleAreaHeights(positionRows(natural, heightOf(natural)));
			const size = total(sizeAxis("width", mode, undefined));
			for (const item of grid.items) item.areaHeight = undefined;
			return size;
		};
		const space = availableInner.width;
		const minContent = space === "max-content" ? 0 : intrinsic("min-content");
		const maxContent = space === "min-content" ? 0 : intrinsic("max-content");
		inner.width = clamp(
			fitContent(space, minContent, maxContent),
			innerMin.width,
			innerMax.width,
		);
		availableInner.width = inner.width;
		if (hasAutoRepeat("width")) grid = buildGrid();
	}
	const innerWidth = inner.width;
	let columns = layoutColumns(innerWidth);
	const natural = sizeRows();
	const innerHeight = heightOf(natural);
	const width = innerWidth + inset.width;
	const height = innerHeight + inset.height;
	if (!perform) return { width, height };

	const wasFilling = filling;
	inner.height = innerHeight;
	filling = true;
	const overflows = total(natural) > innerHeight + EPSILON;
	let sizedRows = natural;
	if (!wasFilling) {
		// Rows that outgrow a maximum height overflow at their natural sizes.
		sizedRows =
			overflows && !relativeRows && !twoPasses
				? {
						sizes: natural.sizes,
						gutters: guttersOf(grid.rows, gapOf("height", innerHeight)),
					}
				: sizeRows();
	}
	let rows = positionRows(sizedRows, innerHeight);
	if (twoPasses) {
		// The areas are those before percentages take their share of a height that
		// the content or a minimum sets.
		const fills = wasFilling || total(natural) >= innerHeight - EPSILON;
		const first = fills
			? natural
			: sizeAxis("height", innerHeight, percentHeight);
		settleAreaHeights(positionRows(first, innerHeight));
		const { sizes } = columns;
		columns = layoutColumns(innerWidth);
		if (columns.sizes.some((size, i) => size !== sizes[i])) {
			rows = positionRows(sizeRows(), innerHeight);
		}
		settleAreaHeights(rows);
		for (const item of grid.items) {
			if (followsRows(item)) item.width = widthInArea(item, item.areaWidth);
		}
	}

	/* ------------------------------------------------------ writing boxes */

	const contentLeft = border.left + padding.left;
	const contentTop = border.top + padding.top;
	for (const item of grid.items) {
		const child = item.entry;
		const cs = child.style;
		const row = areaOf(item.slots.row, rows.positions, rows.sizes);
		const areaTop = row.start;
		const areaHeight = row.size;
		const column = areaOf(item.slots.column, columns.positions, columns.sizes);
		const margin = { ...item.margin };
		const marginHeight = margin.top + margin.bottom;
		const fillsArea =
			fillsRow(item) &&
			cs.size.height.kind === "auto" &&
			(cs.aspectRatio === undefined || item.align === "stretch");
		const stretchedHeight = fillsArea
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
			if (autoStart || autoEnd) return [areaStart + start, start, end];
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
		justifyContent: justifyInArea(style.justifyItems),
		justifySelf: justifyInArea,
		alignItems: style.alignItems,
		scrolls: style.overflow === "hidden",
	});

	entry.box = { ...entry.box, width, height, padding, border };
	return { width, height };
}
