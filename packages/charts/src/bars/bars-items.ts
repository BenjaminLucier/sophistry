/**
 * Bars items: build each key's state from the join, its box, reference
 * outline and label, then rank the reveal.
 */

import type { CoordinateSystem, Theme } from "@sophistry/core";
import { resolveColor } from "@sophistry/core";
import type { BandKey, Bounds } from "@sophistry/core/geometry";
import { colorResolver } from "../data/channels.js";
import { barLabelValues, mixBarLabelValues } from "../math/barLabels.js";
import { blendCss, mixBounds } from "../mix.js";
import { hasPlace } from "../placement.js";
import { orderRanks, staggered } from "../stagger.js";
import { mix } from "../util.js";
import type { BarLabelEntry } from "./bar-labels.js";
import { barLabelEntries, barLabelSettings } from "./bar-labels.js";
import type { BarsProps } from "./bars.js";
import type { BarsChannels } from "./bars-channels.js";
import type { BarGeometry } from "./bars-geometry.js";
import type { BarItem, BarState, OutlineItem } from "./bars-state.js";
import { DEFAULT_FILL_OPACITY } from "./bars-state.js";
import type { BarSide } from "./side.js";

/** The frame's drawn bars, reference outlines and labels. */
export interface BarItems {
	items: BarItem[];
	outlineItems: OutlineItem[];
	labelEntries: BarLabelEntry[];
	fillOpacity: number;
}

/** Build the frame's items, outlines and labels. */
export function buildBarItems(
	props: Readonly<BarsProps<unknown>>,
	channels: BarsChannels,
	geometry: BarGeometry,
	coords: CoordinateSystem,
	theme: Theme,
	progress: number,
): BarItems {
	const { series, keyed, own, far, vertical, mode } = channels;
	const { band, swapping, grows, shrinks, scaleAbout } = geometry;
	const { barOf, boxOf, coordsAt, bandAt } = geometry;
	const colorAt = colorResolver(
		props.color,
		props.colors ?? theme.palette.series,
		theme.palette.foreground,
		theme,
	);
	const colorFor = (side: BarSide<unknown>, index: number) =>
		series.colorOf(side.series?.[index]) ?? colorAt(side.data[index], index);
	/** The value a bar's tooltip shows: a stacked segment's own, else where it ends. */
	const shownValue = (side: BarSide<unknown>, index: number) =>
		(side.stacked ? side.own[index] : side.values[index]) as number;
	/** Both ends' label values blended for a bar both have. */
	const mixLabelValues = (
		a: BarSide<unknown>,
		ai: number,
		b: BarSide<unknown>,
		bi: number,
		u: number,
	) => mixBarLabelValues(barLabelValues(a, ai), barLabelValues(b, bi), u);

	/** A bar's reference end, when it has a finite one. */
	const referenceFor = (side: BarSide<unknown>, index: number) => {
		const value = side.references?.[index];
		return value !== undefined &&
			Number.isFinite(value) &&
			hasPlace(coords, vertical ? "y" : "x", value)
			? value
			: undefined;
	};

	/** Two reference ends blended; one alone stands still. */
	const mixReference = (
		a: number | undefined,
		b: number | undefined,
		u: number,
	) => (a !== undefined && b !== undefined ? mix(a, b, u) : (a ?? b));

	/** What the bar of `key` is on this frame. */
	const stateOf = (key: BandKey): BarState<unknown> | null => {
		const fi = keyed.fromIndex(key);
		const ti = keyed.toIndex(key);
		// An axis changing kind: each end's bar through its own plot.
		if (swapping && far) return swapState(fi, ti, key);
		if (!band) return null;
		const a = fi >= 0 ? barOf(own, fi) : null;
		if (!far) {
			if (!a) return null;
			return {
				side: own,
				index: fi,
				bar: a,
				presence: 1,
				color: colorFor(own, fi),
				value: shownValue(own, fi),
				...barLabelValues(own, fi),
				reference: referenceFor(own, fi),
			};
		}
		const b = ti >= 0 ? barOf(far, ti) : null;
		if (a && b) {
			const u = keyed.update;
			const near = u < 0.5;
			return {
				side: near ? own : far,
				index: near ? fi : ti,
				bar: {
					start: mix(a.start, b.start, u),
					sub: [mix(a.sub[0], b.sub[0], u), mix(a.sub[1], b.sub[1], u)],
					foot: mix(a.foot, b.foot, u),
					value: mix(a.value, b.value, u),
				},
				presence: 1,
				color: blendCss(colorFor(own, fi), colorFor(far, ti), u),
				value: mix(shownValue(own, fi), shownValue(far, ti), u),
				...mixLabelValues(own, fi, far, ti, u),
				reference: mixReference(
					referenceFor(own, fi),
					referenceFor(far, ti),
					u,
				),
			};
		}
		if (a)
			return {
				side: own,
				index: fi,
				bar: a,
				presence: 1 - keyed.exit,
				color: colorFor(own, fi),
				value: shownValue(own, fi),
				...barLabelValues(own, fi),
				reference: referenceFor(own, fi),
			};
		if (b)
			return {
				side: far,
				index: ti,
				bar: b,
				presence: keyed.enterOf(key),
				color: colorFor(far, ti),
				value: shownValue(far, ti),
				...barLabelValues(far, ti),
				reference: referenceFor(far, ti),
			};
		return null;
	};
	/** The bar while an axis changes kind mid-transition, mapped through each end's plot. */
	const swapState = (
		fi: number,
		ti: number,
		key: BandKey,
	): BarState<unknown> | null => {
		const other = far ?? own;
		const at = (side: BarSide<unknown>, index: number, end: "from" | "to") => {
			if (index < 0) return null;
			const scale = bandAt(end);
			const bar = scale ? barOf(side, index, scale, coordsAt(end)) : null;
			return bar && scale ? { bar, width: scale.bandwidth } : null;
		};
		const a = at(own, fi, "from");
		const b = at(other, ti, "to");
		if (a && b) {
			const u = keyed.update;
			const near = u < 0.5;
			return {
				side: near ? own : other,
				index: near ? fi : ti,
				bar: near ? a.bar : b.bar,
				end: near ? "from" : "to",
				box: mixBounds(
					boxOf(a.bar, a.width, coordsAt("from")),
					boxOf(b.bar, b.width, coordsAt("to")),
					u,
				),
				presence: 1,
				color: blendCss(colorFor(own, fi), colorFor(other, ti), u),
				value: mix(shownValue(own, fi), shownValue(other, ti), u),
				...mixLabelValues(own, fi, other, ti, u),
			};
		}
		if (a)
			return {
				side: own,
				index: fi,
				bar: a.bar,
				end: "from",
				width: a.width,
				presence: 1 - keyed.exit,
				color: colorFor(own, fi),
				value: shownValue(own, fi),
				...barLabelValues(own, fi),
			};
		if (b)
			return {
				side: other,
				index: ti,
				bar: b.bar,
				end: "to",
				width: b.width,
				presence: keyed.enterOf(key),
				color: colorFor(other, ti),
				value: shownValue(other, ti),
				...barLabelValues(other, ti),
			};
		return null;
	};

	/** A random reveal order: by a hash of each bar's key. */
	let hashed: Map<BandKey, number> | undefined;
	if (props.staggerOrder === "random" && props.stagger) {
		const order = orderRanks(keyed.keys, props.staggerOrder, () => 0);
		hashed = new Map();
		keyed.keys.forEach((key, i) => {
			hashed?.set(key, order[i] as number);
		});
	}
	const count = hashed ? keyed.keys.length : (band?.domain.length ?? 1);
	/** Whether a bar shrinks to its foot as it leaves (else it fades). */
	const presenceScales = shrinks && mode !== "fade";
	const fillOpacity = props.fillOpacity ?? DEFAULT_FILL_OPACITY;
	const labels = barLabelSettings({
		labels: props.labels,
		labelFontSize: props.labelFontSize,
		vertical,
		coords,
		theme,
		normalized: own.normalized,
	});

	const items: BarItem[] = [];
	const outlineItems: OutlineItem[] = [];
	const labelEntries: BarLabelEntry[] = [];
	for (const key of keyed.keys) {
		const bar = stateOf(key);
		if (!bar || bar.presence <= 0) continue;
		/** A bar's place in the reveal: along the band axis, top-down when horizontal; or by key hash. */
		let rank = 0;
		if (hashed) rank = hashed.get(key) ?? 0;
		else {
			const category = bar.side.categories[bar.index];
			if (band && category !== undefined) {
				const slot = band.index(category);
				rank = vertical ? slot : band.domain.length - 1 - slot;
			}
		}
		const t = staggered(progress, rank, count, props.stagger ?? 0);
		// Growing, not wiping: the reveal scales the bar's length off its
		// foot (the baseline, or its base), which is how a chart is read
		// being built. Entering and leaving bars grow and shrink the same
		// way, about their own foot.
		/** The bar at full length on this frame: before its reveal and presence. */
		let rest: Bounds | null = null;
		if (bar.box) rest = bar.box;
		else {
			const width = bar.width ?? (bar.end ? undefined : band?.bandwidth);
			if (width !== undefined) rest = boxOf(bar.bar, width, coordsAt(bar.end));
		}
		if (!rest) continue;
		const system = coordsAt(bar.end);
		const reveal = grows ? t : 1;
		// Not started: no zero-length outline lying on the axis.
		if (reveal <= 0) continue;
		/** A full-length box as the bar is on this frame: scaled by its presence and its reveal. */
		const shown = (full: Bounds, foot: number): Bounds => {
			let scaled = full;
			if (bar.presence < 1 && presenceScales)
				scaled = scaleAbout(scaled, foot, bar.presence, system);
			if (reveal < 1)
				scaled = scaleAbout(
					scaled,
					mode === "stack" ? 0 : foot,
					reveal,
					system,
				);
			return scaled;
		};
		const box = shown(rest, bar.bar.foot);
		/** The bar's fade: the reveal when it can't grow, and its presence when it can't shrink. */
		const fade = (presenceScales ? 1 : bar.presence) * (grows ? 1 : t);
		items.push({ key, box, fill: bar.color, opacity: fade, state: bar });
		if (
			props.reference !== undefined &&
			bar.reference !== undefined &&
			!bar.end
		) {
			const width = band?.bandwidth;
			if (width !== undefined) {
				outlineItems.push({
					key,
					box: shown(
						boxOf({ ...bar.bar, value: bar.reference }, width, system),
						bar.bar.foot,
					),
					color: props.referenceColor
						? resolveColor(props.referenceColor, theme)
						: bar.color,
					opacity: fade,
				});
			}
		}
		if (labels.position !== "none" || labels.options?.total) {
			// A stack grows as `value × t` about zero, so each segment's own
			// length (and the stack's total) is its value × t too.
			const foot = bar.side.stacked || mode === "stack" ? 0 : bar.bar.foot;
			barLabelEntries(
				labels,
				{
					key,
					datum: bar.side.data[bar.index],
					index: bar.index,
					value: bar.value,
					share: bar.share,
					total: bar.total,
					presence: bar.presence,
					grown: box,
					rest,
					opacity: fade,
					t,
					counted: (value) => (grows ? foot + (value - foot) * t : value),
					color: bar.color,
					backward: bar.bar.value < bar.bar.foot,
					fillOpacity,
				},
				theme,
				{ zIndex: props.zIndex, visible: props.visible },
				labelEntries,
			);
		}
	}

	return { items, outlineItems, labelEntries, fillOpacity };
}
