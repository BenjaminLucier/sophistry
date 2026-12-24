/**
 * Scatter output: offer the shared tooltip points, update the batched marker
 * node and draw the trails behind it.
 */

import type { CoordinateSystem, SceneNode } from "@sophistry/core";
import { pathBatch } from "@sophistry/core";
import { polylineToCurvePath } from "@sophistry/core/geometry";
import { placedRuns } from "../curves/shared.js";
import type { ChartFrame } from "../frame/types.js";
import { trailPolyline } from "../math/keyframes.js";
import { isPlaced } from "../placement.js";
import type { AnyDatum } from "../props.js";
import {
	datumValue,
	type SharedTooltipDatum,
	sharedTooltipPoints,
	type TooltipField,
	tooltipText,
} from "../tooltip.js";
import type { ScatterProps } from "./scatter.js";
import type { ScatterChannels } from "./scatter-channels.js";
import type { Marker, Timeline } from "./scatter-data.js";
import type { ScatterMarks } from "./scatter-markers.js";
import type { ScatterState } from "./scatter-state.js";
import { DEFAULT_TRAIL_OPACITY, DEFAULT_TRAIL_WIDTH } from "./scatter-state.js";
import { tooltipsOn } from "./shared.js";

/** Offer the shared tooltip, update the marker node and trails; return the frame's nodes. */
export function renderScatter(
	state: ScatterState,
	props: ScatterProps<AnyDatum>,
	frame: ChartFrame | null,
	coords: CoordinateSystem,
	channels: ScatterChannels,
	marks: ScatterMarks,
): SceneNode[] {
	const { keyed, timeline } = channels;
	const { markers, drawn, centers, items, progress, opacity } = marks;
	const tooltip = state.tooltip;

	// The chart's shared nearest-x tip (`tooltip: { mode: "x" }`): every
	// marker standing on this frame, once the layer is drawn whole.
	if (tooltip) {
		const points = sharedTooltipPoints(
			tooltip,
			() => {
				if (props.visible === false || progress < 1) return [];
				const out: SharedTooltipDatum[] = [];
				for (const own of drawn.list) {
					if (own.presence < 1) continue;
					const slot = own.slot as number;
					const at = {
						x: centers[2 * slot] as number,
						y: centers[2 * slot + 1] as number,
					};
					if (!isPlaced(at)) continue;
					const category = datumValue(props.series, own.datum, own.index);
					out.push({
						x: own.x,
						y: own.y,
						at,
						series: category ?? undefined,
						color: own.fill,
					});
				}
				return out;
			},
			{ y: props.y, format: frame?.format },
		);
		tooltip.offerPoints(state.owner, points);
	}

	state.dots.update(
		items,
		state.shared({
			stroke: props.stroke ?? "none",
			strokeWidth: props.strokeWidth,
			opacity,
			fillOpacity: props.fillOpacity,
			zIndex: props.zIndex,
			visible: props.visible,
			...state.handlers.props(
				tooltipsOn(tooltip, props.tooltip),
				`Scatter, ${items.length} points`,
			),
		}) as never,
		{
			transition: props.transition,
			// Only data changes move through the tween bank; a reveal or a
			// `to` blend is exact on every frame.
			animate: !keyed.active && !timeline && progress >= 1,
		},
	);

	state.handlers.refresh();

	/* ------------------------------------------------------- the trails */

	const trailOption = timeline && props.trail ? props.trail : undefined;
	if (!trailOption) {
		state.trail = null;
		return [state.dots.node];
	}
	const trail = trailOption === true ? {} : trailOption;
	state.trail ??= pathBatch.create({ items: [] });
	const at = props.at ?? (timeline as Timeline).last;
	const revealed = progress > 0;
	state.trail.update({
		items: revealed
			? markers.flatMap((own) => {
					const track = (timeline as Timeline).tracks.get(own.key);
					if (!track) return [];
					const path = trailPolyline(
						track.points,
						track.times,
						at,
						trail.length,
					).map((p) => coords.coordsToPoint(p.x, p.y));
					const runs = placedRuns(path).filter((run) => run.length > 1);
					if (runs.length === 0) return [];
					return [
						{
							curvePaths: runs.map((run) => polylineToCurvePath(run, false)),
							closed: false,
							stroke: own.fill,
							// A key arriving or leaving takes its trail with it.
							opacity: Math.min(1, own.presence),
						},
					];
				})
			: [],
		strokeWidth: trail.strokeWidth ?? DEFAULT_TRAIL_WIDTH,
		opacity: (trail.opacity ?? DEFAULT_TRAIL_OPACITY) * opacity,
		zIndex: props.zIndex,
		visible: props.visible,
	} as never);
	return [state.trail, state.dots.node];
}

/** A marker's tooltip: a row per channel, or the `tooltip` prop's own. */
export function tipOf(state: ScatterState, own: Marker) {
	const { props, frame } = state.current;
	return tooltipText(
		props.tooltip,
		(): TooltipField[] => [
			{ channel: "x", of: props.x, value: own.x, format: frame?.format("x") },
			{ channel: "y", of: props.y, value: own.y, format: frame?.format("y") },
			{
				channel: "series",
				of: props.series,
				value: datumValue(props.series, own.datum, own.index),
				format: frame?.format("series"),
				color: own.fill,
			},
			{
				channel: "size",
				of: props.size,
				value: datumValue(props.size, own.datum, own.index),
				format: frame?.format("size"),
			},
		],
		own.datum,
		own.index,
		state.tooltip ?? undefined,
	);
}
