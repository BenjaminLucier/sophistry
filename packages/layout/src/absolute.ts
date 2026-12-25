/**
 * Absolutely positioned layout: insets on the containing block, with the
 * static position as fallback where an axis has neither inset set.
 */

import type { ComputeNode, Entry, MaybeSize } from "./node.js";
import { clamp, resolveEdges } from "./node.js";
import type {
	AlignItems,
	AlignSelf,
	Edges,
	JustifyContent,
	JustifyItems,
	JustifySelf,
	Size,
} from "./style.js";
import { resolve } from "./style.js";

/** A box side name. */
export type Side = keyof Edges<number>;

/** The side across from `side`. */
export const OPPOSITE: Record<Side, Side> = {
	top: "bottom",
	bottom: "top",
	left: "right",
	right: "left",
};

/** The shift a relatively positioned node's insets give it. */
export function relativeOffset(entry: Entry, containingBlock: MaybeSize): Size {
	const inset = entry.style.inset;
	const left = resolve(inset.left, containingBlock.width);
	const right = resolve(inset.right, containingBlock.width);
	const top = resolve(inset.top, containingBlock.height);
	const bottom = resolve(inset.bottom, containingBlock.height);
	return {
		width: left ?? (right === undefined ? 0 : -right),
		height: top ?? (bottom === undefined ? 0 : -bottom),
	};
}

export interface AbsoluteContext {
	width: number;
	height: number;
	border: Edges<number>;
	padding: Edges<number>;
	mainStart: Side;
	crossStart: Side;
	row: boolean;
	justifyContent: JustifyContent;
	alignItems: AlignItems | "normal";
	/** Whether the container scrolls, so its content may run past its end edge. */
	scrolls: boolean;
	/** How a child's own `justifySelf` reads on the main axis; a flex container ignores it. */
	justifySelf?: (value: JustifyItems) => JustifyContent;
}

/** Where the static position sits an only child along a physical axis. */
type StaticAlign = "start" | "center" | "end";

function staticAlign(
	from: Side,
	mode: JustifyContent | AlignItems | "normal",
): StaticAlign {
	if (mode === "center" || mode === "space-around" || mode === "space-evenly") {
		return "center";
	}
	const forwards = from === "left" || from === "top";
	return (mode === "flex-end") === forwards ? "end" : "start";
}

/** The room between the static position and the edges of the padding box. */
function staticSpace(
	align: StaticAlign,
	extent: number,
	paddingStart: number,
	paddingEnd: number,
): number {
	if (align === "start") return extent - paddingStart;
	if (align === "end") return extent - paddingEnd;
	return extent - Math.abs(paddingStart - paddingEnd);
}

function staticOffset(
	align: StaticAlign,
	extent: number,
	size: number,
	marginStart: number,
	marginEnd: number,
): number {
	const free = extent - size - marginStart - marginEnd;
	const share = align === "end" ? free : align === "center" ? free / 2 : 0;
	return share + marginStart;
}

/**
 * Used margins between two set insets: `auto` ones take the free space.
 * `keepStart` keeps an overflowing box at its start edge, as the inline axis does.
 */
function shareFree(
	free: number,
	[start, end]: [number, number],
	auto: { start: boolean; end: boolean },
	keepStart = false,
): [number, number] {
	if (auto.start && auto.end) {
		return keepStart && free < 0 ? [0, free] : [free / 2, free / 2];
	}
	if (auto.start) return [free - end, end];
	if (auto.end) return [start, free - start];
	return [start, end];
}

/** How a box sits between two set insets; `normal` stretches but never moves it. */
type InsetAlign = "normal" | "start" | "center" | "end" | "stretch";

function insetAlign(value: AlignSelf | JustifySelf): InsetAlign {
	switch (value) {
		case "auto":
			return "normal";
		case "flex-start":
			return "start";
		case "flex-end":
			return "end";
		default:
			return value;
	}
}

/**
 * The start edge of a box between the insets `start` and `end` of a padding
 * box `extent` long, `size` being its margin box. A box larger than that area
 * keeps to the padding box, its start edge first; one that scrolls has no end.
 */
function alignBetween(
	align: InsetAlign,
	extent: number,
	start: number,
	end: number,
	size: number,
	scrolls: boolean,
): number {
	if (align === "normal") return start;
	const areaEnd = Math.max(start, extent - end);
	const free = areaEnd - start - size;
	const offset =
		start + (align === "end" ? free : align === "center" ? free / 2 : 0);
	if (free >= 0) return offset;
	const lowest = Math.min(0, start);
	const highest = scrolls
		? Number.POSITIVE_INFINITY
		: Math.max(extent, areaEnd) - size;
	return Math.max(lowest, Math.min(offset, highest));
}

/**
 * Lays out absolutely positioned children against the container's padding
 * box. An axis with neither inset set takes the static position: where the
 * child would sit as the container's only flex item.
 */
export function layoutAbsolute(
	children: Entry[],
	compute: ComputeNode,
	context: AbsoluteContext,
): void {
	const { width, height, border, padding } = context;
	const box: Size = {
		width: width - border.left - border.right,
		height: height - border.top - border.bottom,
	};
	for (const child of children) {
		const cs = child.style;
		const margin = resolveEdges(cs.margin, box.width);
		const left = resolve(cs.inset.left, box.width);
		const right = resolve(cs.inset.right, box.width);
		const top = resolve(cs.inset.top, box.height);
		const bottom = resolve(cs.inset.bottom, box.height);
		const min: MaybeSize = {
			width: resolve(cs.minSize.width, box.width),
			height: resolve(cs.minSize.height, box.height),
		};
		const max: MaybeSize = {
			width: resolve(cs.maxSize.width, box.width),
			height: resolve(cs.maxSize.height, box.height),
		};
		const align = cs.alignSelf === "auto" ? context.alignItems : cs.alignSelf;
		const mainMode =
			context.justifySelf && cs.justifySelf !== "auto"
				? context.justifySelf(cs.justifySelf)
				: context.justifyContent;
		const horizontal = context.row
			? staticAlign(context.mainStart, mainMode)
			: staticAlign(context.crossStart, align);
		const vertical = context.row
			? staticAlign(context.crossStart, align)
			: staticAlign(context.mainStart, mainMode);
		const spaceWidth = Math.max(
			0,
			(left === undefined && right === undefined
				? staticSpace(horizontal, box.width, padding.left, padding.right)
				: Math.max(0, box.width - (left ?? 0) - (right ?? 0))) -
				margin.left -
				margin.right,
		);
		const spaceHeight = Math.max(
			0,
			(top === undefined && bottom === undefined
				? staticSpace(vertical, box.height, padding.top, padding.bottom)
				: Math.max(0, box.height - (top ?? 0) - (bottom ?? 0))) -
				margin.top -
				margin.bottom,
		);
		// Two set insets stretch an `auto` size unless an explicit alignment sizes
		// it to its content. When a ratio links the axes only one stretches (the
		// width, if both could), or both where both ask for it.
		const justify = insetAlign(cs.justifySelf);
		const alignment = insetAlign(cs.alignSelf);
		const stretches = (align: InsetAlign) =>
			align === "normal" || align === "stretch";
		const ownWidth = resolve(cs.size.width, box.width);
		const ownHeight = resolve(cs.size.height, box.height);
		const canStretchWidth =
			ownWidth === undefined &&
			left !== undefined &&
			right !== undefined &&
			stretches(justify);
		const canStretchHeight =
			ownHeight === undefined &&
			top !== undefined &&
			bottom !== undefined &&
			stretches(alignment);
		const ratio = cs.aspectRatio;
		const hasRatio = ratio !== undefined;
		const stretchWidth =
			canStretchWidth &&
			(!hasRatio ||
				justify === "stretch" ||
				(ownHeight === undefined &&
					!(canStretchHeight && alignment === "stretch")));
		const stretchHeight =
			canStretchHeight &&
			(!hasRatio ||
				alignment === "stretch" ||
				(ownWidth === undefined && !stretchWidth));
		/** A height limit as the ratio carries it to the width. */
		const transferred = (limit: number | undefined) =>
			limit === undefined || ratio === undefined ? undefined : limit * ratio;
		const inputs = {
			parentSize: { width: box.width, height: box.height },
			available: { width: spaceWidth, height: spaceHeight },
			outOfFlow: true,
		};
		const known: MaybeSize = {
			width: stretchWidth
				? clamp(
						stretchHeight
							? spaceWidth
							: clamp(
									spaceWidth,
									transferred(min.height),
									transferred(max.height),
								),
						min.width,
						max.width,
					)
				: undefined,
			height: stretchHeight
				? clamp(spaceHeight, min.height, max.height)
				: undefined,
		};
		if (
			ratio !== undefined &&
			known.height !== undefined &&
			alignment === "normal" &&
			!stretches(justify)
		) {
			// A box as wide as its content grows past the insets to keep its ratio.
			const { width } = compute(child, { ...inputs, known, perform: false });
			if (width > known.height * ratio) {
				known.width = width;
				known.height = undefined;
			}
		}
		const final = compute(child, { ...inputs, known, perform: true });

		if (left !== undefined && right !== undefined) {
			const free = Math.max(0, box.width - left - right) - final.width;
			const auto = {
				start: cs.margin.left.kind === "auto",
				end: cs.margin.right.kind === "auto",
			};
			[margin.left, margin.right] = shareFree(
				free,
				[margin.left, margin.right],
				auto,
				true,
			);
		}
		if (top !== undefined && bottom !== undefined) {
			const free = Math.max(0, box.height - top - bottom) - final.height;
			const auto = {
				start: cs.margin.top.kind === "auto",
				end: cs.margin.bottom.kind === "auto",
			};
			[margin.top, margin.bottom] = shareFree(
				free,
				[margin.top, margin.bottom],
				auto,
			);
		}

		const x =
			left !== undefined
				? border.left +
					margin.left +
					(right === undefined ||
					cs.margin.left.kind === "auto" ||
					cs.margin.right.kind === "auto"
						? left
						: alignBetween(
								justify,
								box.width,
								left,
								right,
								final.width + margin.left + margin.right,
								context.scrolls,
							))
				: right !== undefined
					? width - border.right - right - margin.right - final.width
					: border.left +
						padding.left +
						staticOffset(
							horizontal,
							box.width - padding.left - padding.right,
							final.width,
							margin.left,
							margin.right,
						);
		const y =
			top !== undefined
				? border.top +
					margin.top +
					(bottom === undefined ||
					cs.margin.top.kind === "auto" ||
					cs.margin.bottom.kind === "auto"
						? top
						: alignBetween(
								alignment,
								box.height,
								top,
								bottom,
								final.height + margin.top + margin.bottom,
								context.scrolls,
							))
				: bottom !== undefined
					? height - border.bottom - bottom - margin.bottom - final.height
					: border.top +
						padding.top +
						staticOffset(
							vertical,
							box.height - padding.top - padding.bottom,
							final.height,
							margin.top,
							margin.bottom,
						);
		child.box = { ...child.box, x, y, margin };
	}
}
