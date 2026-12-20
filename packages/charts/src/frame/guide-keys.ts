/**
 * A chart's keys: the colour bar, the legend and the size keys, placed
 * around the plot and kept by role. Internal to the frame; not exported from
 * the package entry.
 */

import type { Point } from "@sophistry/core/geometry";
import { samePoint } from "@sophistry/core/geometry";
import { colorbar } from "../guides/colorbar.js";
import { legend } from "../guides/legend.js";
import { sizeKeyStack } from "../guides/size-keys.js";
import {
	AXIS_LABEL_GAP,
	COLORBAR_THICKNESS,
	halfLine,
	KEYS_GAP,
	LEGEND_GAP,
} from "./guide-metrics.js";
import { yLabelClearance } from "./guide-titles.js";
import type { GuideWriter } from "./guide-writer.js";
import type { GuideFrame } from "./guides.js";
import { keysRoom } from "./layout.js";

/* ------------------------------------------------------------- keys */

/** The colour bar, legend and size keys, in paint order, kept by role. */
export function drawKeys(frame: GuideFrame, writer: GuideWriter): void {
	const { keep, previous } = writer;
	const { props: chart, x2, layout, keys, legendProgress } = frame;
	const { area } = frame.coords;
	const labelSize = layout.titleSize;
	const clearance = yLabelClearance(frame);

	/** The legend's top-left corner: past a right axis's numbers, or above a top axis's and the y axis's title. */
	let legendAt: Point;
	if (keys.guidesPosition === "top") {
		legendAt = {
			x: area.minX,
			y: area.maxY + layout.topAxisRoom + clearance + keysRoom(layout.keysNow),
		};
	} else {
		// An x axis along the top ends in its title at the legend's corner:
		// start the column under it.
		const drop =
			(layout.xFar && chart.xLabel) || (x2.has && chart.x2Label)
				? halfLine(labelSize) + AXIS_LABEL_GAP
				: 0;
		legendAt = {
			x: area.maxX + layout.rightAxisRoom + LEGEND_GAP,
			y: area.maxY - drop,
		};
	}
	/** The size key's top-left corner: under the colour legend, or where the legend would start. */
	const sizeAt = (): Point => {
		const top = keys.sizePosition === "top";
		const legendBox = top ? layout.legendRow : layout.legendColumn;
		const size = top ? layout.sizeRow : layout.sizeColumn;
		// The gap between the keys goes with either when its end lists nothing.
		const both = (legendBox?.presence ?? 0) * (size?.presence ?? 1);
		if (legendBox && keys.sizePosition === "right" && layout.keysColumn?.beside)
			return {
				x: legendAt.x + legendBox.width + LEGEND_GAP * both,
				y: legendAt.y,
			};
		return {
			x: legendAt.x,
			y: legendAt.y - (legendBox ? legendBox.height + KEYS_GAP * both : 0),
		};
	};
	const bar = keys.ramp;
	if (bar) {
		/** The colour bar's bottom-left corner: right of the plot, after a legend there. */
		const keysNow = layout.keysNow;
		const legendWidth =
			keys.guidesPosition === "right"
				? (keysNow?.width ?? 0) + LEGEND_GAP * (keysNow?.presence ?? 1)
				: 0;
		keep("colorbar", colorbar, {
			domain: bar.domain,
			scale: bar.scale,
			ramp: bar.colormap,
			at: samePoint(previous("colorbar", "at"), {
				x: area.maxX + layout.rightAxisRoom + LEGEND_GAP + legendWidth,
				y: area.minY,
			}),
			length: layout.plotHeight,
			thickness: COLORBAR_THICKNESS,
			label: chart.colorbarLabel,
			progress: legendProgress,
			zIndex: chart.zIndex,
			visible: chart.visible,
		});
	}
	const position = keys.legendPosition;
	if (position)
		keep("legend", legend, {
			entries: keys.legendEntries,
			at: samePoint(previous("legend", "at"), legendAt),
			direction: position === "top" ? "row" : "column",
			maxWidth: position === "top" ? layout.plotWidth : undefined,
			title: chart.legendTitle,
			fontSize: chart.legendFontSize,
			progress: legendProgress,
			transition: keys.legendTransition,
			zIndex: chart.zIndex,
			visible: chart.visible,
		});
	if (keys.sizeKeys.length > 0)
		keep("sizeKeys", sizeKeyStack, {
			keys: keys.sizeKeys,
			offsets: layout.sizeOffsets,
			at: samePoint(previous("sizeKeys", "at"), sizeAt()),
			title: keys.sizeOptions.title,
			values: keys.sizeOptions.values,
			format: keys.sizeOptions.format,
			direction: keys.sizePosition === "top" ? "row" : "column",
			maxWidth: keys.sizePosition === "top" ? layout.plotWidth : undefined,
			fontSize: chart.legendFontSize,
			progress: legendProgress,
			stages: keys.sizeStages,
			zIndex: chart.zIndex,
			visible: chart.visible,
		});
}
