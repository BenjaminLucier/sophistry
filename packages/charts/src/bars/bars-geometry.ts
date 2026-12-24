/**
 * Bars geometry: where each end's bars sit in data units and scene units,
 * their boxes, and the scaling a reveal and presence apply.
 */

import type { CoordinateSystem } from "@sophistry/core";
import type { BandScale, Bounds } from "@sophistry/core/geometry";
import { growsFromZero } from "../band.js";
import type { LayerPlot } from "../context.js";
import { endSpace } from "../end-space.js";
import type { JoinEnd } from "../join.js";
import { floorAt, hasPlace, placedSpan } from "../placement.js";
import type { BarReveal } from "../props.js";
import type { BarData } from "./bars-state.js";
import { FULL_BAND } from "./bars-state.js";
import type { BarSide } from "./side.js";

/** The plot and helpers one frame's bars map through. */
export interface BarGeometry {
	vertical: boolean;
	band: BandScale | undefined;
	swapping: boolean;
	grows: boolean;
	shrinks: boolean;
	barOf(
		side: BarSide<unknown>,
		index: number,
		scale?: BandScale,
		system?: CoordinateSystem,
	): BarData | null;
	boxOf(bar: BarData, width: number, system?: CoordinateSystem): Bounds;
	coordsAt(end: JoinEnd | undefined): CoordinateSystem;
	bandAt(end: JoinEnd | undefined): BandScale | undefined;
	scaleAbout(
		box: Bounds,
		anchor: number,
		f: number,
		system: CoordinateSystem,
	): Bounds;
}

/** Build the frame's plot geometry from one side and the reveal mode. */
export function createBarGeometry(
	plot: LayerPlot,
	coords: CoordinateSystem,
	mode: BarReveal,
	vertical: boolean,
	own: BarSide<unknown>,
): BarGeometry {
	const band = vertical ? plot.xBand : plot.yBand;
	/**
	 * Where each end draws while an axis changes kind across the transition
	 * (each end's bars through its own plot, blended in scene units).
	 */
	const space = endSpace(plot, coords);
	const swapping = space.swapping;
	/** The band axis's scale at one end mid-swap, else the chart's current scale. */
	const bandAt = (end: JoinEnd | undefined) =>
		end === undefined ? band : space.band(end, vertical ? "x" : "y");
	/** The plot a bar of one end maps through: that end's mid-swap, else the chart's. */
	const coordsAt = (end: JoinEnd | undefined) =>
		end === undefined ? coords : space.coords(end);
	const valueAxis = vertical ? "y" : "x";
	/** The value axis's baseline, in data units. */
	const baseline = (system: CoordinateSystem = coords) =>
		vertical ? system.crossing().y : system.crossing().x;
	/** Where a bar starts, in data units: its `base`, or the value axis's baseline. */
	const footOf = (
		side: BarSide<unknown>,
		index: number,
		system: CoordinateSystem = coords,
	) => side.bases?.[index] ?? baseline(system);
	const valueRange = vertical ? coords.yRange() : coords.xRange();
	/**
	 * Bars grow from a real zero or their own `base`; one that would stand on
	 * the edge of a truncated or log axis fades in instead.
	 */
	const grows =
		mode === "fade"
			? false
			: mode === "grow" && own.bases !== undefined
				? true
				: growsFromZero(valueRange);
	/** Whether a bar entering or leaving can shrink to its foot (else it fades). */
	const shrinks = own.bases !== undefined || growsFromZero(valueRange);

	/** A bar in data units: where its band starts, its share of it, and its two ends. */
	const barOf = (
		side: BarSide<unknown>,
		index: number,
		scale: BandScale | undefined = band,
		system: CoordinateSystem = coords,
	): BarData | null => {
		const value = side.values[index];
		const foot = footOf(side, index, system);
		const key = side.categories[index];
		if (!scale || value === undefined || !Number.isFinite(value)) return null;
		if (key === undefined || !Number.isFinite(foot)) return null;
		// A bar on the baseline shows its value alone; one with a `base`, an interval.
		if (!side.bases && !hasPlace(system, valueAxis, value)) return null;
		const ends = placedSpan(system, valueAxis, foot, value);
		if (!ends) return null;
		const start = scale.start(key);
		if (start === undefined) return null;
		const sub = side.subbands?.[index] ?? FULL_BAND;
		if (!Number.isFinite(sub[0]) || !Number.isFinite(sub[1])) return null;
		return { start, sub, foot: ends[0], value: ends[1] };
	};
	/** A bar's full box in scene units, before any reveal. */
	const boxOf = (
		bar: BarData,
		width: number,
		system: CoordinateSystem = coords,
	): Bounds => {
		const start = bar.start + width * bar.sub[0];
		const end = bar.start + width * bar.sub[1];
		const from = Math.min(bar.foot, bar.value);
		const to = Math.max(bar.foot, bar.value);
		const a = vertical
			? system.coordsToPoint(start, from)
			: system.coordsToPoint(from, start);
		const b = vertical
			? system.coordsToPoint(end, to)
			: system.coordsToPoint(to, end);
		return {
			minX: Math.min(a.x, b.x),
			maxX: Math.max(a.x, b.x),
			minY: Math.min(a.y, b.y),
			maxY: Math.max(a.y, b.y),
		};
	};
	/** The box scaled toward `anchor` (data units, on the value axis) by `f`. */
	const scaleAbout = (
		box: Bounds,
		anchor: number,
		f: number,
		system: CoordinateSystem,
	): Bounds => {
		const from = floorAt(system, valueAxis, anchor);
		const foot = vertical
			? system.coordsToPoint(0, from).y
			: system.coordsToPoint(from, 0).x;
		return vertical
			? {
					...box,
					minY: foot + (box.minY - foot) * f,
					maxY: foot + (box.maxY - foot) * f,
				}
			: {
					...box,
					minX: foot + (box.minX - foot) * f,
					maxX: foot + (box.maxX - foot) * f,
				};
	};

	return {
		vertical,
		band,
		swapping,
		grows,
		shrinks,
		barOf,
		boxOf,
		coordsAt,
		bandAt,
		scaleAbout,
	};
}
