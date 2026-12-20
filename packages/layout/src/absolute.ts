/**
 * Absolutely positioned layout: insets on the containing block, with the
 * static position as fallback where an axis has neither inset set.
 */

import type { ComputeNode, Entry, MaybeSize } from "./node.js";
import { applyAspectRatio, maybeClamp, resolveEdges } from "./node.js";
import type { AlignItems, Edges, JustifyContent, Size } from "./style.js";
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
	alignItems: AlignItems;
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
		const spaceWidth = Math.max(
			0,
			box.width - (left ?? 0) - (right ?? 0) - margin.left - margin.right,
		);
		const spaceHeight = Math.max(
			0,
			box.height - (top ?? 0) - (bottom ?? 0) - margin.top - margin.bottom,
		);
		let size = applyAspectRatio(
			{
				width:
					resolve(cs.size.width, box.width) ??
					(left !== undefined && right !== undefined ? spaceWidth : undefined),
				height:
					resolve(cs.size.height, box.height) ??
					(top !== undefined && bottom !== undefined ? spaceHeight : undefined),
			},
			cs.aspectRatio,
		);
		size = {
			width: maybeClamp(size.width, min.width, max.width),
			height: maybeClamp(size.height, min.height, max.height),
		};
		const parentSize = { width: box.width, height: box.height };
		const final = compute(child, {
			known: size,
			parentSize,
			available: {
				width: size.width ?? spaceWidth,
				height: size.height ?? spaceHeight,
			},
			perform: true,
		});

		// The static position, as the only flex item.
		const contentWidth = box.width - padding.left - padding.right;
		const contentHeight = box.height - padding.top - padding.bottom;
		const staticOffset = (
			side: Side,
			extent: number,
			itemSize: number,
			startMargin: number,
			endMargin: number,
			mode: JustifyContent | AlignItems,
		) => {
			const free = extent - itemSize - startMargin - endMargin;
			const shift =
				mode === "flex-end"
					? free
					: mode === "center" ||
							mode === "space-around" ||
							mode === "space-evenly"
						? free / 2
						: 0;
			const offset = shift + startMargin;
			const contentStart =
				side === "left" || side === "right"
					? border.left + padding.left
					: border.top + padding.top;
			return side === "left" || side === "top"
				? contentStart + offset
				: contentStart + extent - offset - itemSize;
		};
		const staticFor = (side: Side, mode: JustifyContent | AlignItems) => {
			const horizontal = side === "left" || side === "right";
			return staticOffset(
				side,
				horizontal ? contentWidth : contentHeight,
				horizontal ? final.width : final.height,
				margin[side],
				margin[OPPOSITE[side]],
				mode,
			);
		};
		const align = cs.alignSelf === "auto" ? context.alignItems : cs.alignSelf;
		const horizontalSide = context.row ? context.mainStart : context.crossStart;
		const verticalSide = context.row ? context.crossStart : context.mainStart;
		const horizontalMode = context.row ? context.justifyContent : align;
		const verticalMode = context.row ? align : context.justifyContent;

		const x =
			left !== undefined
				? border.left + left + margin.left
				: right !== undefined
					? width - border.right - right - margin.right - final.width
					: staticFor(horizontalSide, horizontalMode);
		const y =
			top !== undefined
				? border.top + top + margin.top
				: bottom !== undefined
					? height - border.bottom - bottom - margin.bottom - final.height
					: staticFor(verticalSide, verticalMode);
		child.box = { ...child.box, x, y, margin };
	}
}
