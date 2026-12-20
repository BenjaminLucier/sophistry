/**
 * The frame's stack of size keys: measuring and flowing each key's size legend
 * and the `sizeKeyStack` composite that lays them out.
 */

import type { CompositeContext, SceneNode } from "@sophistry/core";
import { defineComposite, Invalidate } from "@sophistry/core";
import type { Point } from "@sophistry/core/geometry";
import { mixPoint } from "../util.js";
import { write } from "./nodes.js";
import type {
	SizeKeyStages,
	SizeLegendMetrics,
	SizeLegendProps,
} from "./size-legend.js";
import {
	measureSizeLegend,
	sizeLegend,
	sizeLegendEntries,
} from "./size-legend.js";

/**
 * One key of a frame's stack of size keys: the scale its sized layers draw on at each end of a
 * keyed transition, and the first such layer's channel name.
 *
 * @internal
 */
export interface SizeKey {
	maxValue: number;
	to?: number;
	range: readonly [number, number];
	label?: string;
}

/**
 * A key's laid-out size, and how far it is there at all (0 at an end without one).
 *
 * @internal
 */
export interface SizeKeyExtent {
	width: number;
	height: number;
	presence: number;
}

/**
 * A stack of size keys at each end of a keyed transition: the stack's size and each key's
 * place in it.
 *
 * @internal
 */
export interface SizeKeysEnds {
	from: SizeKeyExtent;
	to: SizeKeyExtent | undefined;
	/** Each key's top-left corner from the stack's: `x` to the right, `y` down. */
	offsets: { from: readonly Point[]; to: readonly Point[] | undefined };
}

/**
 * Each key of a stack measured at each end, before the stack is flowed ({@link flowSizeKeys}).
 *
 * @internal
 */
export interface SizeKeyMeasures {
	from: readonly SizeKeyExtent[];
	to: readonly SizeKeyExtent[] | undefined;
}

/**
 * How a stack of keys flows into columns: a key that would run past `maxHeight` starts a new
 * column `gap` to the right.
 *
 * @internal
 */
interface SizeKeyColumns {
	maxHeight: number;
	gap: number;
}

/** A stack's key's title: a given `title` names the first key, every other key its layers' channel. */
function sizeKeyTitle(
	key: SizeKey,
	index: number,
	given: string | undefined,
): string | undefined {
	return index === 0 && given !== undefined ? given : key.label;
}

/**
 * Measures each key of a stack at each end (presence 0 where an end sizes nothing). Undefined
 * without keys. Separate from {@link flowSizeKeys} so a re-flow doesn't re-measure text.
 *
 * @internal
 */
export function measureSizeKeyExtents(
	keys: readonly SizeKey[],
	options: Omit<SizeLegendMetrics, "title"> & {
		title?: string;
		values?: readonly number[];
	},
): SizeKeyMeasures | undefined {
	if (keys.length === 0) return undefined;
	const measure = (
		key: SizeKey,
		index: number,
		maxValue: number,
	): SizeKeyExtent => {
		if (!(maxValue > 0) || !Number.isFinite(maxValue))
			return { width: 0, height: 0, presence: 0 };
		const layout = measureSizeLegend(
			sizeLegendEntries(
				{ maxValue, range: key.range },
				options.values,
				options.format,
			),
			{ ...options, title: sizeKeyTitle(key, index, options.title) },
		);
		return { width: layout.width, height: layout.height, presence: 1 };
	};
	const rescales = keys.some((key) => key.to !== undefined);
	return {
		from: keys.map((key, i) => measure(key, i, key.maxValue)),
		to: rescales
			? keys.map((key, i) => measure(key, i, key.to ?? key.maxValue))
			: undefined,
	};
}

/**
 * Flows a stack's measured keys at each end: one under another `gap` apart, starting a new
 * column when one would run past `columns.maxHeight`. A key absent at an end takes no room.
 *
 * @internal
 */
export function flowSizeKeys(
	measures: SizeKeyMeasures | undefined,
	gap: number,
	columns?: SizeKeyColumns,
): SizeKeysEnds | undefined {
	if (!measures) return undefined;
	const flow = (extents: readonly SizeKeyExtent[]) => {
		const offsets: Point[] = [];
		let x = 0;
		let y = 0;
		let column = 0;
		let height = 0;
		let filled = false;
		for (const extent of extents) {
			const shown = extent.presence > 0;
			if (
				shown &&
				filled &&
				columns &&
				y + extent.height > columns.maxHeight + 1e-9
			) {
				x += column + columns.gap;
				y = 0;
				column = 0;
				filled = false;
			}
			offsets.push({ x, y });
			if (!shown) continue;
			column = Math.max(column, extent.width);
			height = Math.max(height, y + extent.height);
			y += extent.height + gap;
			filled = true;
		}
		return {
			extent: {
				width: x + column,
				height,
				presence: Math.max(0, ...extents.map((extent) => extent.presence)),
			},
			offsets,
		};
	};
	const from = flow(measures.from);
	const to = measures.to ? flow(measures.to) : undefined;
	return {
		from: from.extent,
		to: to?.extent,
		offsets: { from: from.offsets, to: to?.offsets },
	};
}

/**
 * Measures a stack of size keys and flows it ({@link measureSizeKeyExtents},
 * {@link flowSizeKeys}). Undefined without keys.
 *
 * @internal
 */
export function measureSizeKeys(
	keys: readonly SizeKey[],
	options: Omit<SizeLegendMetrics, "title"> & {
		title?: string;
		values?: readonly number[];
	},
	gap: number,
	columns?: SizeKeyColumns,
): SizeKeysEnds | undefined {
	return flowSizeKeys(measureSizeKeyExtents(keys, options), gap, columns);
}

/** Two stacks' measured keys with the same sizes, end by end. */
export function sameSizeKeyMeasures(
	a: SizeKeyMeasures | undefined,
	b: SizeKeyMeasures | undefined,
): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	const sameList = (
		p: readonly SizeKeyExtent[] | undefined,
		q: readonly SizeKeyExtent[] | undefined,
	) =>
		p === q ||
		(!!p &&
			!!q &&
			p.length === q.length &&
			p.every((extent, i) => sameKeyExtent(extent, q[i] as SizeKeyExtent)));
	return sameList(a.from, b.from) && sameList(a.to, b.to);
}

/** Two measured stacks of size keys with the same sizes and places. */
export function sameSizeKeysEnds(
	a: SizeKeysEnds | undefined,
	b: SizeKeysEnds | undefined,
): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	const same = (p: SizeKeyExtent | undefined, q: SizeKeyExtent | undefined) =>
		p === q || (!!p && !!q && sameKeyExtent(p, q));
	return (
		same(a.from, b.from) &&
		same(a.to, b.to) &&
		sameOffsets(a.offsets.from, b.offsets.from) &&
		sameOffsets(a.offsets.to, b.offsets.to)
	);
}

function sameKeyExtent(a: SizeKeyExtent, b: SizeKeyExtent): boolean {
	return (
		a.width === b.width && a.height === b.height && a.presence === b.presence
	);
}

/**
 * Each key's place in the stack now: its own end's, or while a key rescales, both ends'
 * blended by the update progress `u`.
 *
 * @internal
 */
export function sizeKeyOffsets(
	ends: SizeKeysEnds | undefined,
	u: number,
): readonly Point[] {
	if (!ends) return [];
	const { from, to } = ends.offsets;
	if (!to || u <= 0) return from;
	if (u >= 1) return to;
	return from.map((a, i) => mixPoint(a, to[i] as Point, u));
}

/** Two lists of key places, compared by value. */
export function sameOffsets(
	a: readonly Point[] | undefined,
	b: readonly Point[] | undefined,
): boolean {
	return (
		a === b ||
		(!!a &&
			!!b &&
			a.length === b.length &&
			a.every((point, i) => {
				const other = b[i] as Point;
				return point.x === other.x && point.y === other.y;
			}))
	);
}

/**
 * Props for {@link sizeKeyStack}.
 *
 * @internal
 */
export interface SizeKeyStackProps {
	keys: readonly SizeKey[];
	/** Each key's top-left corner from `at`: `x` to the right, `y` down. */
	offsets: readonly Point[];
	/** The stack's top-left corner. */
	at: Point;
	/** A title for the first key (see `sizeKeyTitle`). */
	title?: string;
	values?: readonly number[];
	format?: (value: number) => string;
	direction: "column" | "row";
	maxWidth?: number;
	fontSize?: number;
	progress?: number;
	/** The keyed transition's stages, while one runs. */
	stages?: SizeKeyStages;
	zIndex?: number;
	visible?: boolean;
}

/**
 * A frame's size keys, one {@link sizeLegend} per key at its place in the stack, each blending to
 * its far end's scale while `stages` is given. Keys are kept by position in the stack.
 *
 * @internal
 */
export const sizeKeyStack = defineComposite<SizeKeyStackProps>({
	name: "SizeKeyStack",
	props: {
		keys: { default: [], invalidates: Invalidate.UPDATE },
		offsets: { default: [], invalidates: Invalidate.UPDATE },
		at: { default: { x: 0, y: 0 }, invalidates: Invalidate.UPDATE },
		title: { invalidates: Invalidate.UPDATE },
		values: { invalidates: Invalidate.UPDATE },
		format: { invalidates: Invalidate.UPDATE },
		direction: { default: "column", invalidates: Invalidate.UPDATE },
		maxWidth: { invalidates: Invalidate.UPDATE },
		fontSize: { invalidates: Invalidate.UPDATE },
		progress: { invalidates: Invalidate.UPDATE },
		stages: { invalidates: Invalidate.UPDATE },
		zIndex: { invalidates: Invalidate.UPDATE },
		visible: { invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => stackChildren(ctx),
	update: (_changed, ctx) => stackChildren(ctx),
});

/** The stack's keys, each a size key kept by its index. */
function stackChildren(ctx: CompositeContext<SizeKeyStackProps>): SceneNode[] {
	const props = ctx.props;
	const keyProps = (key: SizeKey, index: number): Partial<SizeLegendProps> => {
		const stages = props.stages;
		const offset = props.offsets[index];
		return {
			scale: { maxValue: key.maxValue, range: key.range },
			values: props.values,
			format: props.format,
			at: {
				x: props.at.x + (offset?.x ?? 0),
				y: props.at.y - (offset?.y ?? 0),
			},
			direction: props.direction,
			maxWidth: props.maxWidth,
			title: sizeKeyTitle(key, index, props.title),
			fontSize: props.fontSize,
			progress: props.progress,
			transition:
				!stages || key.to === undefined || key.to === key.maxValue
					? undefined
					: {
							to: { maxValue: key.to, range: key.range },
							exit: stages.exit,
							update: stages.update,
							enter: stages.enter,
						},
			zIndex: props.zIndex,
			visible: props.visible,
		};
	};
	return ctx.list("keys", props.keys, {
		key: (_key, index) => index,
		create: (key, index) =>
			sizeLegend.create(keyProps(key, index) as SizeLegendProps),
		update: (node, key, index) => write(node, keyProps(key, index)),
	});
}

