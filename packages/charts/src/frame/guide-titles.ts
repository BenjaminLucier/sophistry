/**
 * A chart's titles: the primary and secondary axis labels, the title and
 * the subtitle. Internal to the frame; not exported from the package entry.
 */

import type { AxisOptions } from "@sophistry/core";
import { anchoredLabelProps, RIGHT, text, UP } from "@sophistry/core";
import type { Point } from "@sophistry/core/geometry";
import type { GuideAxes } from "./guide-axes.js";
import { AXIS_LABEL_GAP, TITLE_FONT_SIZE, TITLE_GAP } from "./guide-metrics.js";
import type { GuideWriter } from "./guide-writer.js";
import type { GuideFrame } from "./guides.js";
import {
	DEFAULT_SUBTITLE_FONT_SIZE,
	keysRoom,
	SUBTITLE_GAP,
} from "./layout.js";

/* ----------------------------------------------------------- titles */

/** One anchored title in `slot`. */
function title(
	frame: GuideFrame,
	writer: GuideWriter,
	slot: string,
	content: string,
	options: {
		at: Point;
		direction: Point;
		gap: number;
		fontSize: number;
		color?: string;
		halo?: AxisOptions["numberHalo"];
	},
) {
	const { props: chart, theme, frameProgress } = frame;
	const labelColor = theme.palette.foreground;
	return writer.keep(
		slot,
		text,
		anchoredLabelProps({
			text: content,
			at: options.at,
			direction: options.direction,
			gap: options.gap,
			fontSize: options.fontSize,
			color: options.color ?? labelColor,
			zIndex: chart.zIndex,
			progress: frameProgress,
			halo: options.halo,
		}),
	);
}

/** The x and y axis titles, kept by role. */
export function drawAxisLabels(
	frame: GuideFrame,
	axes: GuideAxes,
	writer: GuideWriter,
): void {
	const { props: chart, x, y, layout } = frame;
	const { coords, titlesAt } = frame.coords;
	const { haloOf } = axes;
	const labelSize = layout.titleSize;
	if (chart.xLabel)
		title(frame, writer, "xLabel", chart.xLabel, {
			at: { x: coords.coordsToPoint(x.range[1], 0).x, y: titlesAt.y },
			direction: RIGHT,
			// Past a right axis's numbers, which share the corner.
			gap: AXIS_LABEL_GAP + layout.rightAxisRoom,
			fontSize: labelSize,
			halo: haloOf(x.options),
		});
	if (chart.yLabel)
		title(frame, writer, "yLabel", chart.yLabel, {
			at: { x: titlesAt.x, y: coords.coordsToPoint(0, y.range[1]).y },
			direction: UP,
			// Above a top axis's numbers, which share the corner.
			gap: AXIS_LABEL_GAP + layout.topAxisRoom,
			fontSize: labelSize,
			halo: haloOf(y.options),
		});
}

/** How far above the plotting area the y axes' titles reach, if there are any. */
export function yLabelClearance(frame: GuideFrame): number {
	const { props: chart, y2, layout } = frame;
	const labelSize = layout.titleSize;
	return chart.yLabel || (y2.has && chart.y2Label)
		? labelSize + AXIS_LABEL_GAP
		: 0;
}

/** The secondary y axis's title, kept by role. */
export function drawSecondaryYLabel(
	frame: GuideFrame,
	axes: GuideAxes,
	writer: GuideWriter,
): void {
	const { props: chart, y2, layout } = frame;
	const { area } = frame.coords;
	const labelSize = layout.titleSize;
	if (y2.has && chart.y2Label)
		title(frame, writer, "y2Label", chart.y2Label, {
			at: { x: area.maxX, y: area.maxY },
			direction: UP,
			gap: AXIS_LABEL_GAP + layout.topAxisRoom,
			fontSize: labelSize,
			halo: axes.haloOf(y2.options),
		});
}

/** The secondary x axis's title, kept by role. */
export function drawSecondaryXLabel(
	frame: GuideFrame,
	axes: GuideAxes,
	writer: GuideWriter,
): void {
	const { props: chart, x2, layout } = frame;
	const { area } = frame.coords;
	const labelSize = layout.titleSize;
	if (x2.has && x2.options.visible !== false && chart.x2Label)
		title(frame, writer, "x2Label", chart.x2Label, {
			at: { x: area.maxX, y: area.maxY },
			direction: RIGHT,
			// Past a right axis's numbers, which share the corner.
			gap: AXIS_LABEL_GAP + layout.rightAxisRoom,
			fontSize: labelSize,
			halo: axes.haloOf(x2.options),
		});
}

/** The chart's title and subtitle, kept by role. */
export function drawChartTitles(frame: GuideFrame, writer: GuideWriter): void {
	const { props: chart, theme, layout, keys } = frame;
	const { area } = frame.coords;
	/** Room the subtitle (or the title, without one) leaves under itself. */
	const titleClearance =
		layout.topAxisRoom +
		yLabelClearance(frame) +
		(keys.guidesPosition === "top" ? keysRoom(layout.keysNow) : 0);
	const subtitleSize = chart.subtitleFontSize ?? DEFAULT_SUBTITLE_FONT_SIZE;
	if (chart.title)
		title(frame, writer, "title", chart.title, {
			at: { x: layout.center.x, y: area.maxY },
			direction: UP,
			// Clear the y axis's own title, a top legend, and the subtitle.
			gap:
				TITLE_GAP +
				titleClearance +
				(chart.subtitle ? subtitleSize + SUBTITLE_GAP : 0),
			fontSize: chart.titleFontSize ?? TITLE_FONT_SIZE,
		});
	if (chart.subtitle)
		title(frame, writer, "subtitle", chart.subtitle, {
			at: { x: layout.center.x, y: area.maxY },
			direction: UP,
			gap: TITLE_GAP + titleClearance,
			fontSize: subtitleSize,
			color: theme.palette.muted,
		});
}
