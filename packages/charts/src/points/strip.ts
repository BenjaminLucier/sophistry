/**
 * `strip` and `beeswarm`: one dot per value, spread across its category's
 * band (by seeded jitter, or packed without overlap). One `circle`
 * instances node per layer.
 */

import { defineComposite, Invalidate } from "@sophistry/core";
import type { BandKey } from "@sophistry/core/geometry";
import type { MarkTransition } from "../batch.js";
import type { Channel, ColorChannel, DateSink } from "../data/channels.js";
import { indexOf, resolveChannel } from "../data/channels.js";
import type { JoinEnd } from "../join.js";
import { beeswarmOffsets } from "../math/dodge.js";
import { jitterOffsets } from "../math/jitter.js";
import type { AnyDatum, KeyedTransitionProps, RevealProps } from "../props.js";
import {
	keyedTransitionDescriptor,
	revealDescriptor,
	visibilityDescriptor,
} from "../props.js";
import type { TooltipSpec } from "../tooltip.js";
import type { AnyDotProps, DotSide } from "./dot-layer.js";
import { dotDefinition } from "./dot-layer.js";

const DEFAULT_JITTER_WIDTH = 0.6;

/**
 * What {@link strip} and {@link beeswarm} share.
 *
 * @category Charts
 */
export interface DotDistributionProps<T>
	extends KeyedTransitionProps<T>,
		RevealProps {
	/** One dot per datum. */
	data: readonly T[];
	/** The value, in data units. Defaults to the datum when `data` is `number[]`. Non-finite values draw no dot. */
	value?: Channel<T, number>;
	/** Which group a dot belongs to: a category on the band axis. Omitted, every dot shares one line through the middle. */
	category?: Channel<T, BandKey>;
	/**
	 * `"vertical"` puts categories along x and values up y; `"horizontal"` puts values along x.
	 * @default "vertical"
	 */
	orientation?: "vertical" | "horizontal";
	/**
	 * Dot radius.
	 * @default 0.07
	 */
	radius?: number;
	/** The series each dot belongs to: colours dots through the chart's shared colour scale and legend. `color` wins. */
	series?: Channel<T, BandKey>;
	/**
	 * With a `series`: give each series its own sub-band, side by side, within its category's band.
	 * @default false
	 */
	dodge?: boolean;
	/** Dot fill, constant or `(d, i) => colour`. Defaults to the `series` colour, else the theme's first series colour. */
	color?: ColorChannel<T>;
	/**
	 * Fill opacity, 0..1.
	 * @default 1
	 */
	fillOpacity?: number;
	opacity?: number;
	/**
	 * Reveal, 0..1: each dot fades in place as its radius grows.
	 * @default 1
	 */
	progress?: number;
	/** Hover tooltip: `true` for a row per channel (`category`, `series`, `value`), or a template, function or options. */
	tooltip?: TooltipSpec<T>;
	/** How dots move when `data` changes outside a `to` blend; see {@link MarkTransition}. */
	transition?: MarkTransition;
	zIndex?: number;
	visible?: boolean;
}

/**
 * Props of {@link strip}.
 *
 * @category Charts
 */
export interface StripProps<T = unknown> extends DotDistributionProps<T> {
	/**
	 * How far dots spread across their band, as a fraction of it.
	 * @default 0.6
	 */
	width?: number;
	/**
	 * What each dot's jitter hashes: something stable about the datum, so dots keep their place
	 * when others come and go. Defaults to its `key` if given, else its index.
	 */
	jitterKey?: Channel<T, string | number>;
	/**
	 * Varies the jitter pattern.
	 * @default 0
	 */
	seed?: number;
}

/**
 * Props of {@link beeswarm}.
 *
 * @category Charts
 */
export interface BeeswarmProps<T = unknown> extends DotDistributionProps<T> {
	/**
	 * Extra room between neighbouring dots.
	 * @default 0.01
	 */
	gap?: number;
	/**
	 * `"both"` packs the swarm around the band's centre line; `"positive"` stacks it up (or right)
	 * from the band's lower edge, like a dot plot.
	 * @default "both"
	 */
	side?: "both" | "positive";
	/**
	 * With `side="positive"` and no `category`: the value on the cross axis the dots stand on, in
	 * data units (a dot plot's baseline inside a core `axes`). Omitted, they stand on the plot's
	 * edge.
	 */
	baseline?: number;
}

const dotProps = {
	data: { default: [], invalidates: Invalidate.UPDATE },
	value: { invalidates: Invalidate.UPDATE },
	category: { invalidates: Invalidate.UPDATE },
	orientation: { invalidates: Invalidate.UPDATE },
	radius: { invalidates: Invalidate.UPDATE },
	series: { invalidates: Invalidate.UPDATE },
	dodge: { invalidates: Invalidate.UPDATE },
	...keyedTransitionDescriptor,
	color: { invalidates: Invalidate.UPDATE },
	fillOpacity: { invalidates: Invalidate.UPDATE },
	opacity: { invalidates: Invalidate.UPDATE },
	progress: { default: 1, invalidates: Invalidate.UPDATE },
	...revealDescriptor,
	tooltip: { invalidates: Invalidate.UPDATE },
	transition: { invalidates: Invalidate.UPDATE },
	...visibilityDescriptor,
} as const;

/** A strip's jitter offsets for one dataset, one per datum, from its own keys. */
function jitterOf(
	props: AnyDotProps,
	side: DotSide,
	dates: DateSink | null,
): number[] {
	const read = resolveChannel<unknown, string | number>(
		(props.jitterKey ?? props.key) as Channel<unknown, string | number>,
		indexOf,
		props.jitterKey === undefined ? "key" : "jitterKey",
		dates,
	);
	return jitterOffsets(
		side.data.map((d, i) => read(d, i) as string | number),
		{ width: props.width ?? DEFAULT_JITTER_WIDTH, seed: props.seed },
	);
}

const stripState = dotDefinition(
	"Strip",
	(props, alongs, groups, _r, end, side, dates) => {
		// Jitter is a fraction of the band, so it scales with the plot. The
		// offsets are read from the data alone (cached per side).
		const own = jitterCache(props, side, end, dates);
		const across = alongs.map(() => Number.NaN);
		for (const [members, band] of groups)
			for (const i of members)
				across[i] = band.center + (own[i] ?? 0) * band.size;
		return across;
	},
);

/** Jitter offsets, cached on the side and the jitter props. */
const jitterCaches = new WeakMap<
	DotSide,
	{ deps: unknown[]; value: number[] }
>();
function jitterCache(
	props: AnyDotProps,
	side: DotSide,
	_end: JoinEnd,
	dates: DateSink | null,
): number[] {
	const deps = [props.jitterKey, props.key, props.width, props.seed, dates];
	const last = jitterCaches.get(side);
	if (last?.deps.every((d, i) => d === deps[i])) return last.value;
	const value = jitterOf(props, side, dates);
	jitterCaches.set(side, { deps, value });
	return value;
}

const beeswarmState = dotDefinition(
	"Beeswarm",
	(props, alongs, groups, radius) => {
		const side = props.side ?? "both";
		const across = alongs.map(() => Number.NaN);
		for (const [members, box] of groups) {
			const offsets = beeswarmOffsets(
				members.map((i) => alongs[i] as number),
				radius,
				{ side, gap: props.gap ?? 0.01 },
			);
			const origin = side === "positive" ? box.low + radius : box.center;
			members.forEach((i, k) => {
				across[i] = origin + (offsets[k] as number);
			});
		}
		return across;
	},
);

/**
 * A strip plot: one dot per value, spread across its category's band by
 * seeded jitter so dots don't pile into a line. The jitter is stable, so
 * scrubbing never reshuffles it. Use {@link beeswarm} to pack dots without
 * overlap instead. One instances node.
 *
 * @example
 * ```ts
 * import { chart, strip } from "@sophistry/charts";
 *
 * chart.create({
 * 	width: 8,
 * 	height: 4,
 * 	children: [strip.create({
 * 		data: [{ group: "a", score: 3 }, { group: "b", score: 4 }],
 * 		value: "score", category: "group",
 * 	})],
 * });
 * ```
 * @see https://sophistry.dev/reference/charts/
 * @category Charts
 */
export const strip = defineComposite<StripProps<AnyDatum>>({
	name: "Strip",
	props: {
		...dotProps,
		width: { invalidates: Invalidate.UPDATE },
		jitterKey: { invalidates: Invalidate.UPDATE },
		seed: { invalidates: Invalidate.UPDATE },
	},
	setup: stripState.setup as never,
	update: stripState.update as never,
});

/**
 * A beeswarm: one dot per value, each pushed across its band just far enough
 * not to overlap, so the outline traces the distribution. Dots are packed
 * in scene units, so a swarm re-packs when the plot is resized. One
 * instances node.
 *
 * @example
 * ```ts
 * import { beeswarm, chart } from "@sophistry/charts";
 *
 * chart.create({
 * 	width: 8,
 * 	height: 4,
 * 	children: [beeswarm.create({
 * 		data: [{ group: "a", score: 3 }, { group: "b", score: 4 }],
 * 		value: "score", category: "group",
 * 	})],
 * });
 * ```
 * @see https://sophistry.dev/reference/charts/
 * @category Charts
 */
export const beeswarm = defineComposite<BeeswarmProps<AnyDatum>>({
	name: "Beeswarm",
	props: {
		...dotProps,
		gap: { invalidates: Invalidate.UPDATE },
		side: { invalidates: Invalidate.UPDATE },
		baseline: { invalidates: Invalidate.UPDATE },
	},
	setup: beeswarmState.setup as never,
	update: beeswarmState.update as never,
});
