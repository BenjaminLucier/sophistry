/**
 * Radar axis name phase: each axis's anchored `text` name, clear of the ring
 * by `labelGap`, measured once per string.
 */

import type { CompositeContext, SceneNode, Theme } from "@sophistry/core";
import type { BandKey, Point } from "@sophistry/core/geometry";
import type { RadarAxisFrame } from "../math/radar.js";
import { radarLabelOffset } from "../math/radar.js";
import type { AnyDatum } from "../props.js";
import { textWidth } from "../text-width.js";
import type { RadarChartProps } from "./radar-chart.js";
import type { RadarState } from "./radar-state.js";
import { DEFAULT_LABEL_FONT_SIZE, DEFAULT_LABEL_GAP } from "./radar-state.js";
import type { KeyedLabel } from "./shared.js";
import { labelList } from "./shared.js";

/** Build and draw the axis names for one frame. */
export function drawRadarLabels(
	ctx: CompositeContext<RadarChartProps<AnyDatum>>,
	state: RadarState,
	props: RadarChartProps<AnyDatum>,
	spec: {
		theme: Theme;
		axisByKey: ReadonlyMap<BandKey, RadarAxisFrame>;
		axisKeys: readonly BandKey[];
		drawable: boolean;
		outerPoint: (axis: RadarAxisFrame | undefined) => Point;
		framePhase: number;
		named: boolean;
		axisNames: readonly string[] | undefined;
		toLabels: readonly string[] | undefined;
		update: number;
	},
): SceneNode[] {
	const {
		theme,
		axisByKey,
		axisKeys,
		drawable,
		outerPoint,
		framePhase,
		named,
		axisNames,
		toLabels,
		update,
	} = spec;
	// Axis names, clear of the ring by the gap, their inner side facing the chart.
	const names: KeyedLabel[] = [];
	if (drawable && (props.axisLabels === true || named)) {
		const fontSize = props.labelFontSize ?? DEFAULT_LABEL_FONT_SIZE;
		const fontFamily = theme.defaults.fontFamily;
		const lineHeight = state.lineHeight(fontSize, fontFamily);
		const font = `${fontSize}|${fontFamily}`;
		if (state.widthsFont !== font) {
			state.widths = new Map();
			state.widthsFont = font;
		}
		for (const key of axisKeys) {
			const axis = axisByKey.get(key);
			const weight = axis?.weight ?? 0;
			if (!axis || !(weight > 0)) continue;
			// The name: `data`'s for an axis it has, until the update's
			// midpoint; else `to`'s.
			const text =
				axis.from >= 0 && (axis.to < 0 || update < 0.5)
					? axisNames?.[axis.from]
					: toLabels?.[axis.to];
			if (!text) continue;
			// The name's width, measured once per string.
			let width = state.widths.get(text);
			if (width === undefined) {
				width = textWidth(text, fontSize, fontFamily);
				state.widths.set(text, width);
			}
			const vertex = outerPoint(axis);
			const offset = radarLabelOffset(
				axis.angle,
				{ width, height: lineHeight },
				props.labelGap ?? DEFAULT_LABEL_GAP,
			);
			names.push({
				key,
				props: {
					text,
					x: vertex.x + offset.x,
					y: vertex.y + offset.y,
					fontSize,
					color: theme.palette.foreground,
					opacity: weight,
					zIndex: props.zIndex,
					visible: props.visible,
					progress: framePhase,
				},
			});
		}
	}
	return labelList(ctx, "names", names);
}
