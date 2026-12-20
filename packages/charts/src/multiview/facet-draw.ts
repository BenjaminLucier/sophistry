/**
 * Facet drawing: measures the grid's guides and row titles, lays out the
 * panels, updates each panel's chart and draws the shared guides and titles.
 * Internal.
 */

import type { CompositeContext, SceneNode } from "@sophistry/core";
import { text } from "@sophistry/core";
import type { BandKey } from "@sophistry/core/geometry";
import { clamp01 } from "@sophistry/core/geometry";
import { resolveChannel } from "../data/channels.js";
import { halfLine } from "../frame/guide-metrics.js";
import type { SideRoom } from "../math/facet.js";
import {
	facetGrid,
	facetSlots,
	outerEdge,
	panelProgress,
} from "../math/facet.js";
import { uniqueKeys } from "../math/ordinal.js";
import type { AnyDatum } from "../props.js";
import { sameRatios, spanRatios } from "./chart-group.js";
import type { FacetPanel, FacetProps } from "./facet.js";
import type { FacetState, PanelEntry } from "./facet-layout.js";
import { syncPanels } from "./facet-layout.js";
import type { GroupGuideOptions } from "./group-guides.js";
import { PANELS_END_WITH_GUIDES } from "./group-guides.js";

const DEFAULT_PANEL_TITLE_FONT_SIZE = 0.3;
/** Across a column gap: room for the end numbers of two shared x axes to sit side by side. */
const DEFAULT_GAP = 0.55;
/** Above each panel's plot, below its title, when the panels share x and the gap holds titles only. */
const DEFAULT_GAP_Y = 0.25;
/** Between the grid's right-hand guides (or plots) and the row titles in the margin. */
const ROW_TITLE_GAP = 0.2;

export function drawFacet(
	ctx: CompositeContext<FacetProps<AnyDatum>>,
	state: FacetState,
): SceneNode[] {
	const props = ctx.props;
	const theme = ctx.theme;
	const group = state.group;
	group.setOptions({
		color: props.color,
		shareSize:
			typeof props.scales !== "object" || props.scales.size !== "independent",
		palette: theme.palette.series,
	});

	const row = resolveChannel(props.row, undefined, "row");
	const column = resolveChannel(props.column, undefined, "column");
	const both: readonly AnyDatum[] = props.to
		? [...props.data, ...props.to]
		: props.data;
	const rowKeys = row
		? (props.rows ?? uniqueKeys(both.map((d, i) => row(d, i) as BandKey)))
		: [];
	const columnKeys = column
		? (props.columns ?? uniqueKeys(both.map((d, i) => column(d, i) as BandKey)))
		: [];
	const layout = facetSlots(rowKeys, columnKeys, props.wrap);
	const titleSize = props.panelTitleFontSize ?? DEFAULT_PANEL_TITLE_FONT_SIZE;
	/** Whether the rows are titled in the right margin: faceting by `row`, one category per grid row. */
	const marginTitled =
		props.marginTitles !== false &&
		rowKeys.length > 0 &&
		layout.rows === rowKeys.length;

	const ids = syncPanels(ctx, state, layout);

	// Room: the panels' guides (with the row titles on the right), the group's own guides.
	const panelsRoom = group.room();
	const rowTitleRoom = marginTitled ? ROW_TITLE_GAP + titleSize * 1.2 : 0;
	const panelRoom: SideRoom =
		rowTitleRoom > 0
			? { ...panelsRoom, right: panelsRoom.right + rowTitleRoom }
			: panelsRoom;
	const guideOptions: GroupGuideOptions = {
		title: props.title,
		titleFontSize: props.titleFontSize,
		xLabel: props.xLabel,
		yLabel: props.yLabel,
		axisLabelFontSize: props.axisLabelFontSize,
		legend: props.legend,
		legendWidth: props.width,
		legendTitle: props.legendTitle,
		legendFontSize: props.legendFontSize,
		sizeLegend: props.sizeLegend,
		colorbar: props.colorbar,
		colorbarLabel: props.colorbarLabel,
	};
	// The keys on the right stack within the grid of plots' height.
	const first = state.guides.measure(group, guideOptions, theme);
	guideOptions.keysHeight =
		props.autosize !== "contain"
			? props.height
			: props.height -
				panelRoom.top -
				panelRoom.bottom -
				first.vertical.top -
				first.vertical.bottom;
	const measured =
		first.sizeKeys.length > 0
			? state.guides.measure(group, guideOptions, theme)
			: first;
	/**
	 * The room above the plots of the rows below the first: with the rows titled in the
	 * margin only the top row carries (column) titles, so the gaps between rows leave room
	 * for what the lower panels draw there.
	 */
	let innerTop = panelsRoom.top;
	if (marginTitled) {
		innerTop = 0;
		for (const panel of group.panels())
			if (panel.place && panel.place.row > 0)
				innerTop = Math.max(innerTop, panel.state.room.top);
	}
	const given = props.gap;
	const spacing =
		typeof given === "number"
			? { x: given, y: given }
			: { x: given?.x ?? DEFAULT_GAP, y: given?.y ?? DEFAULT_GAP_Y };
	const own = measured.room;
	const outer: SideRoom =
		props.autosize === "pad"
			? { left: 0, right: 0, top: 0, bottom: 0 }
			: props.autosize !== "contain"
				? { left: 0, right: panelRoom.right + own.right, top: 0, bottom: 0 }
				: {
						left: panelRoom.left + own.left,
						right: panelRoom.right + own.right,
						top: panelRoom.top + own.top,
						bottom: panelRoom.bottom + own.bottom,
					};
	const free = (axis: "x" | "y") => {
		const space = props.space ?? "fixed";
		return typeof space === "string"
			? space === "free"
			: space[axis] === "free";
	};
	// Column widths and row heights: given, or by the panels' longest ranges with `space="free"`.
	const ratios = {
		widths:
			props.widths ??
			(free("x") ? spanRatios(group.panels(), "x", layout.columns) : undefined),
		heights:
			props.heights ??
			(free("y") ? spanRatios(group.panels(), "y", layout.rows) : undefined),
	};
	if (
		sameRatios(ratios.widths, state.ratios.widths) &&
		sameRatios(ratios.heights, state.ratios.heights)
	)
		Object.assign(ratios, state.ratios);
	state.ratios = ratios;
	const grid = facetGrid({
		widthRatios: ratios.widths,
		heightRatios: ratios.heights,
		rows: layout.rows,
		columns: layout.columns,
		width: props.width,
		height: props.height,
		center: props.center,
		// Independent axes write numbers on every panel: leave them room.
		gapX:
			spacing.x + (state.stacked.y ? 0 : panelsRoom.left + panelsRoom.right),
		gapY: spacing.y + innerTop + (state.stacked.x ? 0 : panelsRoom.bottom),
		outer,
	});

	const overall = props.progress ?? 1;
	const panelsEnd = measured.guided ? PANELS_END_WITH_GUIDES : 1;
	const panels = clamp01(overall / panelsEnd);
	const legendProgress =
		panelsEnd >= 1 ? 1 : clamp01((overall - panelsEnd) / (1 - panelsEnd));
	const xFar = (props.xAxis?.position ?? props.axis?.position) === "top";
	const yFar = (props.yAxis?.position ?? props.axis?.position) === "right";

	const children: SceneNode[] = [];
	layout.slots.forEach((slot, i) => {
		const entry = state.panels.get(ids[i] as string) as PanelEntry;
		const cell = grid.cells[slot.row]?.[slot.column];
		if (!cell) return;
		const panel: FacetPanel<AnyDatum> = {
			data: entry.data,
			to: entry.to,
			row: slot.rowKey,
			column: slot.columnKey,
			index: slot.index,
		};
		let title: string | undefined;
		if (props.panelTitle === false) title = undefined;
		else if (props.panelTitle) title = props.panelTitle(panel);
		else if (marginTitled)
			// The row is titled in the margin; the column over the top row.
			title =
				slot.row === 0 && slot.columnKey !== undefined
					? String(slot.columnKey)
					: undefined;
		else {
			const parts = [slot.rowKey, slot.columnKey].filter(
				(key) => key !== undefined,
			);
			title = parts.length > 0 ? parts.join(" · ") : undefined;
		}
		/** Shared axes write their numbers on the grid's outer edge only. */
		const showX =
			!state.stacked.x ||
			outerEdge(slot, layout.slots, xFar ? "top" : "bottom");
		const showY =
			!state.stacked.y ||
			outerEdge(slot, layout.slots, yFar ? "right" : "left");
		entry.plot.update({
			width: cell.width,
			height: cell.height,
			center: cell.center,
			autosize: "pad",
			legend: false,
			xRange: props.xRange,
			yRange: props.yRange,
			axis: props.axis,
			xAxis: showX ? props.xAxis : { ...props.xAxis, numbers: false },
			yAxis: showY ? props.yAxis : { ...props.yAxis, numbers: false },
			grid: props.grid,
			gridColor: props.gridColor,
			clip: props.clip,
			reveal: props.reveal,
			tip: props.tip,
			title,
			titleFontSize: titleSize,
			progress: panelProgress(
				panels,
				slot.index,
				layout.slots.length,
				props.stagger,
			),
			zIndex: props.zIndex,
			visible: props.visible,
		} as never);
		children.push(entry.wrapper);
	});

	// The row titles, in the right margin, reading downward (as seaborn and ggplot write them).
	const titledRows = marginTitled ? rowKeys : [];
	state.rowTitles = ctx.list("rowTitles", titledRows, {
		create: () => text.create({ text: "" }),
	});
	titledRows.forEach((key, index) => {
		const cell = grid.cells[index]?.[layout.columns - 1];
		const node = state.rowTitles[index] as SceneNode;
		node.update({
			text: props.rowTitle?.(key, index) ?? String(key),
			x:
				grid.plots.maxX +
				panelsRoom.right +
				ROW_TITLE_GAP +
				halfLine(titleSize),
			y: cell?.center.y ?? 0,
			rotation: -Math.PI / 2,
			fontSize: titleSize,
			color: theme.palette.foreground,
			zIndex: props.zIndex,
			visible: props.visible !== false && cell !== undefined,
			progress: clamp01(panels / 0.5),
		} as never);
		children.push(node);
	});

	children.push(
		...state.guides.draw(
			group,
			guideOptions,
			measured,
			{
				plots: grid.plots,
				panelRoom,
				frameProgress: clamp01(panels / 0.5),
				legendProgress,
				zIndex: props.zIndex,
				visible: props.visible,
			},
			theme,
		),
	);
	return children;
}
