/**
 * The slice data and transition plumbing pie, polar-area, radial-bar and
 * waffle charts share: reading the value and label channels, ring order at
 * both ends of a transition, sweep stagger ranks, slice label text, and the
 * path batch paints every slice chart uses.
 */

import type {
	ColorSpec,
	CompositeContext,
	PathBatchItemsProps,
	Theme,
} from "@sophistry/core";
import { resolveColor as resolveThemeColor } from "@sophistry/core";
import type { BandKey } from "@sophistry/core/geometry";
import { clampNonNegative } from "@sophistry/core/geometry";
import type { Channel } from "../data/channels.js";
import { identity, numberValues, resolveChannel } from "../data/channels.js";
import type { JoinFrame } from "../join.js";
import type { KeyedJoin } from "../math/join.js";
import { ringOrder } from "../math/pie.js";

const DEFAULT_SLICE_STROKE_WIDTH = 0.02;

/** The memoised value and label readers of a slice chart's `setup`. */
export interface SliceChannels {
	values: (data: readonly unknown[], value: unknown) => number[];
	labels: (
		data: readonly unknown[],
		label: unknown,
	) => readonly string[] | undefined;
}

/** `setup`'s value and label channel readers, memoised on their inputs. */
export function createSliceChannels<P>(
	ctx: CompositeContext<P>,
	options: { clamp?: boolean } = {},
): SliceChannels {
	return {
		values: ctx.memo((data: readonly unknown[], value: unknown) => {
			const read = numberValues(
				data,
				value as Channel<unknown, number> | undefined,
				identity,
				"value",
			);
			return options.clamp ? read.map(clampNonNegative) : read;
		}),
		labels: ctx.memo((data: readonly unknown[], channel: unknown) => {
			const read = resolveChannel(
				channel as Channel<unknown, string> | undefined,
				undefined,
				"label",
			);
			return read ? data.map((d, i) => read(d, i)) : undefined;
		}),
	};
}

/** Both ends' ring orders. */
export interface RingOrders {
	from: readonly BandKey[];
	to: readonly BandKey[];
}

/**
 * The ring order at each end: one order unless the keys both ends have are
 * reordered. Memoise it on the join (kept by identity while the keys hold).
 */
export function ringOrders(
	join: KeyedJoin | undefined,
	keys: readonly BandKey[],
): RingOrders {
	if (!join) return { from: keys, to: keys };
	const from = [...join.from.keys()];
	const to = [...join.to.keys()];
	return { from: ringOrder(from, to, "from"), to: ringOrder(from, to, "to") };
}

/** With `stagger`: each end's wedges in sweep order (empty wedges left out). */
export function sweepRanksOf(
	stagger: number | undefined,
	fromSlots: ReadonlyMap<BandKey, number>,
	toSlots: ReadonlyMap<BandKey, number> | undefined,
	values: readonly number[],
	toValues: readonly number[] | undefined,
) {
	if (stagger === undefined) return undefined;
	const rank = (
		slots: ReadonlyMap<BandKey, number> | undefined,
		numbers: readonly number[] | undefined,
	) => {
		if (!slots || !numbers) return undefined;
		const out = new Map<BandKey, number>();
		for (const [key, index] of [...slots].sort((a, b) => a[1] - b[1]))
			if (clampNonNegative(numbers[index] as number) > 0)
				out.set(key, out.size);
		return out;
	};
	return { from: rank(fromSlots, values), to: rank(toSlots, toValues) };
}

/** A slice's label: the datum's label from the end it reads, else its share as it stands. */
export function sliceLabelText(
	labels: readonly string[] | undefined,
	toLabels: readonly string[] | undefined,
	own: JoinFrame<unknown>,
	fraction: number,
): string {
	return (
		(own.end === "from" ? labels : toLabels)?.[own.index] ??
		`${Math.round(fraction * 100)}%`
	);
}

/** The props a slice's accessible name carries; undefined unless the chart is named. */
export function sliceName(
	ariaLabel: string | undefined,
	text: string,
): string | undefined {
	return ariaLabel === undefined ? undefined : `${ariaLabel}: ${text}`;
}

/** Props of a radial slice chart that configure its shared path batch. */
export interface SliceBatchProps {
	stroke?: ColorSpec;
	strokeWidth?: number;
	fillOpacity?: number;
	zIndex?: number;
	visible?: boolean;
	ariaLabel?: string;
}

/**
 * The shared path batch's style and accessibility props for a slice chart:
 * background-coloured outline, fill opacity, paint order, and the batch's
 * accessible name and per-item labels when the chart has one.
 */
export function sliceBatchProps<P extends SliceBatchProps>(
	props: Readonly<P>,
	theme: Theme,
	itemLabel: (item: number) => string | undefined,
): Partial<PathBatchItemsProps> {
	const named = props.ariaLabel !== undefined;
	return {
		stroke: resolveThemeColor(props.stroke ?? theme.palette.background, theme),
		strokeWidth: props.strokeWidth ?? DEFAULT_SLICE_STROKE_WIDTH,
		fillOpacity: props.fillOpacity ?? 1,
		zIndex: props.zIndex ?? 0,
		visible: props.visible ?? true,
		label: named ? props.ariaLabel : undefined,
		role: named ? "img" : undefined,
		itemLabel: named ? itemLabel : undefined,
	} as Partial<PathBatchItemsProps>;
}
