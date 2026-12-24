/**
 * Bars output: offer item tooltips, update the batched rect and reference
 * outline nodes, and draw the labels in a keyed list.
 */

import type { CompositeContext, SceneNode } from "@sophistry/core";
import { text, UNDER_AXES_Z_INDEX } from "@sophistry/core";
import type { LayerPlot } from "../context.js";
import { itemTooltipHandlers } from "../item-tooltip.js";
import type { KeyedData } from "../join.js";
import type { AnyDatum } from "../props.js";
import type { TooltipState } from "../tooltip.js";
import { tooltipText } from "../tooltip.js";
import type { BarsProps } from "./bars.js";
import type { BarItems } from "./bars-items.js";
import type { BarsState } from "./bars-state.js";
import { createOutlineMark, DEFAULT_REFERENCE_WIDTH } from "./bars-state.js";
import { tooltipProps } from "./shared.js";

/** Update the bar, outline and label nodes; return the frame's nodes. */
export function renderBars(
	ctx: CompositeContext<BarsProps<AnyDatum>>,
	state: BarsState,
	props: Readonly<BarsProps<unknown>>,
	plot: LayerPlot,
	tooltip: TooltipState | null,
	keyed: KeyedData,
	marks: BarItems,
	progress: number,
): SceneNode[] {
	const { items, outlineItems, labelEntries, fillOpacity } = marks;
	const vertical = props.orientation !== "horizontal";
	const bandAxis = vertical ? "x" : "y";
	const along = vertical ? "y" : "x";
	const handlers = itemTooltipHandlers(
		tooltip,
		(item) => {
			const own = state.rects.itemAt(item)?.state;
			if (!own) return undefined;
			return tooltipText(
				props.tooltip,
				() => [
					{
						channel: "category",
						of: props.category,
						value: own.side.categories[own.index],
						format: plot.format(bandAxis),
					},
					{
						channel: "series",
						of: props.series,
						value: own.side.series?.[own.index],
						format: plot.format("series"),
						color: own.color,
					},
					{
						channel: "value",
						of: props.value,
						value: own.value,
						format: plot.format(along),
					},
				],
				own.side.data[own.index],
				own.index,
				tooltip ?? undefined,
			);
		},
		(item) => {
			const box = state.rects.itemAt(item)?.box;
			return box ? { x: (box.minX + box.maxX) / 2, y: box.maxY } : undefined;
		},
		() => "Bars",
		state.layer,
	);
	state.rects.update(
		items,
		{
			fillOpacity,
			strokeWidth: props.strokeWidth,
			zIndex: (props.zIndex ?? 0) + UNDER_AXES_Z_INDEX,
			visible: props.visible,
			...tooltipProps(tooltip, props.tooltip, handlers),
		} as never,
		{
			transition: props.transition,
			// Only data changes move through the tween bank; a reveal or a
			// `to` blend is exact on every frame.
			animate: !keyed.active && progress >= 1,
		},
	);
	let outlineNodes: SceneNode[] = [];
	if (props.reference !== undefined) {
		state.outlines ??= createOutlineMark();
		const outlines = state.outlines;
		const behind = props.referencePlacement !== "over";
		outlines.update(
			outlineItems,
			{
				fillOpacity: 0,
				strokeWidth: props.referenceStrokeWidth ?? DEFAULT_REFERENCE_WIDTH,
				// Half a step either side of the bars, so nothing else sits between.
				zIndex:
					(props.zIndex ?? 0) + UNDER_AXES_Z_INDEX + (behind ? -0.5 : 0.5),
				visible: props.visible,
			} as never,
			{
				transition: props.transition,
				animate: !keyed.active && progress >= 1,
			},
		);
		outlineNodes = [outlines.node];
	}
	const labelNodes = ctx.list("labels", labelEntries, {
		key: (entry) => entry.key,
		create: (entry) => text.create(entry.props),
		update: (node, entry) => {
			node.update(entry.props);
		},
	});
	return [state.rects.node, ...outlineNodes, ...labelNodes];
}
