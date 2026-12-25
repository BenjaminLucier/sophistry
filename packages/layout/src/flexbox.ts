/**
 * Flex layout, following the CSS Flexible Box Layout algorithm (§9): flex base
 * sizes, lines, flexible lengths, cross sizes, stretching, alignment, then
 * absolutely positioned children. Two deliberate deviations follow browsers: a
 * column container settles its width first, and automatic width is fit-content
 * while automatic height is always content height. Offsets stay logical until
 * boxes are written.
 */

import {
	layoutAbsolute,
	OPPOSITE,
	relativeOffset,
	type Side,
} from "./absolute.js";
import type {
	AvailableSpace,
	ComputeNode,
	Entry,
	MaybeSize,
	SizingInputs,
} from "./node.js";
import {
	autoEdges,
	clamp,
	hideSubtree,
	maybeClamp,
	resolveEdges,
	shrinkSpace,
} from "./node.js";
import type {
	AlignContent,
	AlignItems,
	Edges,
	JustifyContent,
	Size,
} from "./style.js";
import { resolve } from "./style.js";

export { layoutAbsolute, relativeOffset } from "./absolute.js";

/** Tolerance for comparing accumulated lengths. */
const EPSILON = 1e-6;

/** One in-flow child, with everything the algorithm works out for it. */
interface Item {
	entry: Entry;
	size: MaybeSize;
	min: MaybeSize;
	max: MaybeSize;
	margin: Edges<number>;
	autoMargin: Edges<boolean>;
	/** Padding plus border, per axis. */
	inset: Size;
	align: AlignItems;
	/** The cross size taken as definite while measuring, when there is one. */
	definiteCross: number | undefined;
	flexBase: number;
	minMain: number;
	maxMain: number | undefined;
	hypotheticalMain: number;
	/** The main size being resolved, then the final one. */
	target: number;
	frozen: boolean;
	violation: number;
	hypotheticalCross: number;
	targetCross: number;
	mainOffset: number;
	crossOffset: number;
}

/**
 * Start offset and extra space between items, for a distribution of `free`
 * over `count` items. `reversed` says the offsets run from the physical end.
 */
export function distribute(
	mode: JustifyContent | AlignContent,
	free: number,
	count: number,
	reversed = false,
): [start: number, between: number] {
	switch (mode) {
		case "flex-end":
			return [free, 0];
		case "center":
			return [free / 2, 0];
		case "space-between":
			return free > 0 && count > 1 ? [0, free / (count - 1)] : [0, 0];
		// With no free space to share, these two fall back to "safe center":
		// the physical start, even where the items run backwards.
		case "space-around":
			return free > 0
				? [free / count / 2, free / count]
				: [reversed ? free : 0, 0];
		case "space-evenly":
			return free > 0
				? [free / (count + 1), free / (count + 1)]
				: [reversed ? free : 0, 0];
		default:
			return [0, 0];
	}
}

/** The fit-content size between two intrinsic sizes, for an available space. */
export function fitContent(
	available: AvailableSpace,
	minContent: number,
	maxContent: number,
): number {
	if (available === "min-content") return minContent;
	if (available === "max-content") return maxContent;
	return Math.max(minContent, Math.min(available, maxContent));
}

function capSpace(
	space: AvailableSpace,
	max: number | undefined,
): AvailableSpace {
	return typeof space === "number" && max !== undefined
		? Math.min(space, max)
		: space;
}

function sum(values: Iterable<number>): number {
	let total = 0;
	for (const value of values) total += value;
	return total;
}

/**
 * Sizes a flex container and, with `inputs.perform`, lays out its children.
 *
 * @param entry - The container.
 * @param inputs - Known size, containing block, available space, mode.
 * @param compute - Sizes (or lays out) a child.
 * @returns The container's border-box size.
 */
export function layoutFlex(
	entry: Entry,
	inputs: SizingInputs,
	compute: ComputeNode,
): Size {
	const style = entry.style;
	const { known, parentSize, available, perform } = inputs;

	const alignItems =
		style.alignItems === "normal" ? "stretch" : style.alignItems;
	const row =
		style.flexDirection === "row" || style.flexDirection === "row-reverse";
	const reverse = style.flexDirection.endsWith("-reverse");
	const wrap = style.flexWrap !== "nowrap";
	const mainStart: Side = row
		? reverse
			? "right"
			: "left"
		: reverse
			? "bottom"
			: "top";
	const mainEnd = OPPOSITE[mainStart];
	const crossStart: Side = row
		? style.flexWrap === "wrap-reverse"
			? "bottom"
			: "top"
		: style.flexWrap === "wrap-reverse"
			? "right"
			: "left";
	const crossEnd = OPPOSITE[crossStart];
	const mainOf = <T>(size: Size<T>): T => (row ? size.width : size.height);
	const crossOf = <T>(size: Size<T>): T => (row ? size.height : size.width);
	const fromAxes = <T>(main: T, cross: T): Size<T> =>
		row ? { width: main, height: cross } : { width: cross, height: main };

	const own = (
		value: Parameters<typeof resolve>[0],
		basis: number | undefined,
		axis: "width" | "height",
	) => (inputs.contentAxis === axis ? undefined : resolve(value, basis));
	const padding = resolveEdges(style.padding, parentSize.width);
	const border = resolveEdges(style.border, parentSize.width);
	const inset: Size = {
		width: padding.left + padding.right + border.left + border.right,
		height: padding.top + padding.bottom + border.top + border.bottom,
	};
	const min: MaybeSize = {
		width: own(style.minSize.width, parentSize.width, "width"),
		height: own(style.minSize.height, parentSize.height, "height"),
	};
	const max: MaybeSize = {
		width: own(style.maxSize.width, parentSize.width, "width"),
		height: own(style.maxSize.height, parentSize.height, "height"),
	};
	const styled: MaybeSize = {
		width:
			known.width ??
			maybeClamp(
				own(style.size.width, parentSize.width, "width"),
				min.width,
				max.width,
			),
		height:
			known.height ??
			maybeClamp(
				own(style.size.height, parentSize.height, "height"),
				min.height,
				max.height,
			),
	};
	const outerWidth =
		styled.width === undefined
			? undefined
			: Math.max(styled.width, inset.width);
	const outerHeight =
		styled.height === undefined
			? undefined
			: Math.max(styled.height, inset.height);
	if (!perform && outerWidth !== undefined && outerHeight !== undefined) {
		return { width: outerWidth, height: outerHeight };
	}

	const innerMin: MaybeSize = {
		width:
			min.width === undefined
				? undefined
				: Math.max(0, min.width - inset.width),
		height:
			min.height === undefined
				? undefined
				: Math.max(0, min.height - inset.height),
	};
	const innerMax: MaybeSize = {
		width:
			max.width === undefined
				? undefined
				: Math.max(0, max.width - inset.width),
		height:
			max.height === undefined
				? undefined
				: Math.max(0, max.height - inset.height),
	};
	const inner: MaybeSize = {
		width: outerWidth === undefined ? undefined : outerWidth - inset.width,
		height: outerHeight === undefined ? undefined : outerHeight - inset.height,
	};
	const availableInner: Size<AvailableSpace> = {
		width:
			inner.width ??
			shrinkSpace(capSpace(available.width, max.width), inset.width),
		height:
			inner.height ??
			shrinkSpace(capSpace(available.height, max.height), inset.height),
	};

	/** The height percentages inside resolve against, when there is one. */
	const definiteHeight =
		inputs.percentHeight !== undefined
			? Math.max(0, inputs.percentHeight - inset.height)
			: inputs.autoHeight
				? undefined
				: inner.height;
	const ownHeight =
		inputs.contentAxis === "height"
			? resolve(style.size.height, parentSize.height)
			: undefined;
	const maxHeight = Math.min(
		ownHeight ?? Number.POSITIVE_INFINITY,
		resolve(style.maxSize.height, parentSize.height) ??
			Number.POSITIVE_INFINITY,
	);
	/** Where the lines of a wrapping column break when its height is not definite. */
	const columnLimit =
		maxHeight === Number.POSITIVE_INFINITY
			? undefined
			: Math.max(
					0,
					Math.max(
						maxHeight,
						resolve(style.minSize.height, parentSize.height) ?? 0,
					) - inset.height,
				);

	const flow: Entry[] = [];
	const absolute: Entry[] = [];
	for (const child of entry.children) {
		if (child.style.display === "none") {
			if (perform) hideSubtree(child);
		} else if (child.style.position === "absolute") {
			absolute.push(child);
		} else {
			flow.push(child);
		}
	}

	/**
	 * A child's outer intrinsic size along one physical axis, for sizing the
	 * container before its own size is known. Percentages count as `auto`,
	 * except heights when the container's height is definite.
	 */
	const contribution = (
		child: Entry,
		axis: "width" | "height",
		mode: "min-content" | "max-content",
	): number => {
		const cs = child.style;
		const margin = resolveEdges(cs.margin, undefined);
		const outerMargin =
			axis === "width"
				? margin.left + margin.right
				: margin.top + margin.bottom;
		const childPadding = resolveEdges(cs.padding, undefined);
		const childBorder = resolveEdges(cs.border, undefined);
		const childInset =
			axis === "width"
				? childPadding.left +
					childPadding.right +
					childBorder.left +
					childBorder.right
				: childPadding.top +
					childPadding.bottom +
					childBorder.top +
					childBorder.bottom;
		const basis = axis === "height" ? definiteHeight : undefined;
		const align = cs.alignSelf === "auto" ? alignItems : cs.alignSelf;
		const stretchedHeight =
			row &&
			!wrap &&
			definiteHeight !== undefined &&
			align === "stretch" &&
			cs.size.height.kind === "auto" &&
			cs.margin.top.kind !== "auto" &&
			cs.margin.bottom.kind !== "auto"
				? clamp(
						definiteHeight - margin.top - margin.bottom,
						resolve(cs.minSize.height, definiteHeight),
						resolve(cs.maxSize.height, definiteHeight),
					)
				: undefined;
		// A column item with an indefinite percentage basis is as tall as its content.
		const usesContent =
			!row &&
			axis === "height" &&
			cs.flexBasis.kind === "percent" &&
			basis === undefined;
		const specified = usesContent ? undefined : resolve(cs.size[axis], basis);
		const measure = (contentAxis?: "width" | "height", space = mode) =>
			compute(child, {
				known: { width: undefined, height: stretchedHeight },
				parentSize: { width: undefined, height: definiteHeight },
				available: {
					width: axis === "width" ? space : "max-content",
					height: axis === "width" ? "max-content" : space,
				},
				perform: false,
				contentAxis,
			})[axis];
		const flexBasis =
			(axis === "width") === row ? resolve(cs.flexBasis, basis) : undefined;
		let value: number;
		// The narrowest a wrapping row can be ignores the base sizes.
		if (flexBasis === undefined || (row && wrap && mode === "min-content")) {
			value = specified ?? measure(usesContent ? axis : undefined);
		} else {
			// §9.9.3: the base size caps an item that cannot grow, and is the
			// least an item that cannot shrink takes. A column's lines break at
			// the base sizes themselves.
			value = row ? (specified ?? measure()) : flexBasis;
			if (cs.flexGrow === 0) value = Math.min(value, flexBasis);
			if (cs.flexShrink === 0) value = Math.max(value, flexBasis);
			if (cs.minSize[axis].kind === "auto" && cs.overflow !== "hidden") {
				const content = measure(
					cs.aspectRatio === undefined ? axis : undefined,
					"min-content",
				);
				value = Math.max(value, Math.min(specified ?? content, content));
			}
		}
		const clamped = clamp(
			value,
			resolve(cs.minSize[axis], basis),
			resolve(cs.maxSize[axis], basis),
		);
		return Math.max(clamped, childInset) + outerMargin;
	};

	// The width is settled first, as block layout settles the inline size
	// before anything else, so percentages inside resolve against it.
	if (inner.width === undefined) {
		const skipMin = availableInner.width === "max-content";
		const skipMax = availableInner.width === "min-content";
		let minContent = 0;
		let maxContent = 0;
		const heightLimit = definiteHeight ?? columnLimit;
		if (row) {
			const gap = resolve(style.gap.width, undefined) ?? 0;
			const gaps = gap * Math.max(0, flow.length - 1);
			maxContent = gaps;
			minContent = wrap ? 0 : gaps;
			for (const child of flow) {
				if (!skipMax) maxContent += contribution(child, "width", "max-content");
				const smallest = contribution(child, "width", "min-content");
				minContent = wrap
					? Math.max(minContent, smallest)
					: minContent + smallest;
			}
			maxContent = Math.max(maxContent, minContent);
		} else if (wrap && heightLimit !== undefined) {
			// A wrapping column is as wide as its lines, broken at its height.
			const mainGap = resolve(style.gap.height, inner.height) ?? 0;
			const crossGap = resolve(style.gap.width, undefined) ?? 0;
			let lineCount = 0;
			let lineWidth = 0;
			let used = 0;
			let total = 0;
			for (const child of flow) {
				minContent = Math.max(
					minContent,
					contribution(child, "width", "min-content"),
				);
				const childWidth = contribution(child, "width", "max-content");
				const childHeight = contribution(child, "height", "max-content");
				if (
					lineCount > 0 &&
					used + mainGap + childHeight > heightLimit + EPSILON
				) {
					total += lineWidth;
					lineWidth = 0;
					used = 0;
					lineCount++;
				} else if (lineCount === 0) {
					lineCount = 1;
				} else {
					used += mainGap;
				}
				used += childHeight;
				lineWidth = Math.max(lineWidth, childWidth);
			}
			maxContent = total + lineWidth + crossGap * Math.max(0, lineCount - 1);
		} else {
			for (const child of flow) {
				if (!skipMin) {
					minContent = Math.max(
						minContent,
						contribution(child, "width", "min-content"),
					);
				}
				if (!skipMax) {
					maxContent = Math.max(
						maxContent,
						contribution(child, "width", "max-content"),
					);
				}
			}
		}
		inner.width = clamp(
			Math.max(0, fitContent(availableInner.width, minContent, maxContent)),
			innerMin.width,
			innerMax.width,
		);
		availableInner.width = inner.width;
	}

	const containingBlock: MaybeSize = {
		width: inner.width,
		height: definiteHeight,
	};
	const initialMainInner = mainOf(inner);
	let crossInner = crossOf(inner);
	const availableMain = mainOf(availableInner);
	const availableCross = crossOf(availableInner);
	const mainGap =
		resolve(
			row ? style.gap.width : style.gap.height,
			mainOf(containingBlock),
		) ?? 0;
	const crossGap =
		resolve(
			row ? style.gap.height : style.gap.width,
			crossOf(containingBlock),
		) ?? 0;

	const items: Item[] = flow.map((child) => {
		const cs = child.style;
		const childPadding = resolveEdges(cs.padding, containingBlock.width);
		const childBorder = resolveEdges(cs.border, containingBlock.width);
		return {
			entry: child,
			size: {
				width: resolve(cs.size.width, containingBlock.width),
				height: resolve(cs.size.height, containingBlock.height),
			},
			min: {
				width: resolve(cs.minSize.width, containingBlock.width),
				height: resolve(cs.minSize.height, containingBlock.height),
			},
			max: {
				width: resolve(cs.maxSize.width, containingBlock.width),
				height: resolve(cs.maxSize.height, containingBlock.height),
			},
			margin: resolveEdges(cs.margin, containingBlock.width),
			autoMargin: autoEdges(cs.margin),
			inset: {
				width:
					childPadding.left +
					childPadding.right +
					childBorder.left +
					childBorder.right,
				height:
					childPadding.top +
					childPadding.bottom +
					childBorder.top +
					childBorder.bottom,
			},
			align: cs.alignSelf === "auto" ? alignItems : cs.alignSelf,
			definiteCross: undefined,
			flexBase: 0,
			minMain: 0,
			maxMain: undefined,
			hypotheticalMain: 0,
			target: 0,
			frozen: false,
			violation: 0,
			hypotheticalCross: 0,
			targetCross: 0,
			mainOffset: 0,
			crossOffset: 0,
		};
	});
	const marginMain = (item: Item) =>
		item.margin[mainStart] + item.margin[mainEnd];
	const marginCross = (item: Item) =>
		item.margin[crossStart] + item.margin[crossEnd];
	const crossAutoMargin = (item: Item) =>
		item.autoMargin[crossStart] || item.autoMargin[crossEnd];
	const hasDefiniteHeight = (item: Item): boolean => {
		if (item.entry.style.aspectRatio !== undefined) return true;
		if (row) return item.size.height !== undefined || isStretched(item);
		if (definiteHeight !== undefined) return true;
		const { flexBasis } = item.entry.style;
		return flexBasis.kind === "auto"
			? item.size.height !== undefined
			: flexBasis.kind === "length";
	};
	/** The height a row's item has from its ratio alone, where content may exceed it. */
	const ratioHeight = (item: Item): number | undefined => {
		const { aspectRatio, size } = item.entry.style;
		return row &&
			aspectRatio !== undefined &&
			size.height.kind === "auto" &&
			!isStretched(item)
			? clamp(item.target / aspectRatio, item.min.height, item.max.height)
			: undefined;
	};
	const isStretched = (item: Item) =>
		item.align === "stretch" &&
		crossOf(item.entry.style.size).kind === "auto" &&
		crossOf(item.size) === undefined &&
		!crossAutoMargin(item);

	/** The height a column item's ratio gives it, where its width is definite. */
	const ratioMain = (item: Item): number | undefined => {
		const { aspectRatio, size } = item.entry.style;
		return aspectRatio !== undefined &&
			item.definiteCross !== undefined &&
			size.height.kind === "auto"
			? item.definiteCross / aspectRatio
			: undefined;
	};
	/** The child's size along the main axis, measured under `mode`. */
	const measureMain = (
		item: Item,
		mode: AvailableSpace,
		ignoreOwnSize = false,
	): number => {
		const measured: SizingInputs = {
			known: fromAxes(undefined, item.definiteCross),
			parentSize: containingBlock,
			available: fromAxes(
				mode,
				item.definiteCross ?? shrinkSpace(availableCross, marginCross(item)),
			),
			perform: false,
			contentAxis: ignoreOwnSize ? (row ? "width" : "height") : undefined,
		};
		if (!row && item.entry.style.aspectRatio !== undefined) {
			measured.percentHeight = ratioMain(item);
		}
		return mainOf(compute(item.entry, measured));
	};

	/** The fit-content width of a column's item, its own height aside. */
	const contentWidth = (item: Item): number =>
		compute(item.entry, {
			known: { width: undefined, height: undefined },
			parentSize: containingBlock,
			available: {
				width: shrinkSpace(availableCross, marginCross(item)),
				height: "max-content",
			},
			perform: false,
			contentAxis: "height",
		}).width;

	// §9.2.3: flex base size and hypothetical main size.
	for (const item of items) {
		const cs = item.entry.style;
		const insetMain = mainOf(item.inset);
		const minCross = crossOf(item.min);
		const maxCross = crossOf(item.max);
		// A stretched item in a single-line container with a definite cross
		// size has a definite cross size too.
		const definiteCrossInner = crossOf(containingBlock);
		item.definiteCross = maybeClamp(
			crossOf(item.size) ??
				(!wrap && definiteCrossInner !== undefined && isStretched(item)
					? definiteCrossInner - marginCross(item)
					: undefined),
			minCross,
			maxCross,
		);
		if (item.definiteCross !== undefined) {
			item.definiteCross = Math.max(item.definiteCross, crossOf(item.inset));
		}

		const basis = resolve(cs.flexBasis, mainOf(containingBlock));
		const ratio = cs.aspectRatio;
		const crossToMain = (cross: number | undefined) =>
			ratio === undefined || cross === undefined
				? undefined
				: row
					? cross * ratio
					: cross / ratio;
		const transferred = crossToMain(item.definiteCross);
		const limited = (main: number) =>
			clamp(
				main,
				crossToMain(Math.max(minCross ?? 0, crossOf(item.inset))),
				crossToMain(maxCross),
			);
		// A column item whose height follows from its width is as tall as the
		// ratio makes it, not only as its content.
		const ignoreOwnSize =
			row ||
			ratio === undefined ||
			transferred !== undefined ||
			mainOf(item.size) !== undefined;
		let base: number;
		if (basis !== undefined) {
			base = basis;
		} else if (
			// A percentage of an indefinite size is `content`, not `auto`.
			cs.flexBasis.kind !== "percent" &&
			mainOf(item.size) !== undefined
		) {
			base = mainOf(item.size) as number;
		} else if (transferred !== undefined) {
			base = transferred;
		} else {
			base = limited(
				measureMain(
					item,
					availableMain === "min-content" ? "min-content" : "max-content",
					ignoreOwnSize,
				),
			);
		}
		item.flexBase = Math.max(base, insetMain);

		// §4.5: the automatic minimum size of a flex item.
		const explicitMin = mainOf(item.min);
		item.maxMain = mainOf(item.max);
		let minMain: number;
		if (explicitMin !== undefined) {
			minMain = explicitMin;
		} else if (
			cs.overflow === "hidden" ||
			mainOf(cs.minSize).kind === "percent"
		) {
			minMain = 0;
		} else {
			let content = limited(measureMain(item, "min-content", ignoreOwnSize));
			if (transferred !== undefined) {
				// A percentage of an indefinite height leaves the ratio's height.
				content =
					mainOf(cs.size).kind === "percent" && mainOf(item.size) === undefined
						? transferred
						: Math.max(transferred, content);
			} else if (!row && ignoreOwnSize && ratio !== undefined) {
				// The height the ratio gives the item at its content's width.
				content = Math.max(content, limited(contentWidth(item) / ratio));
			}
			const suggested = content;
			minMain = Math.min(mainOf(item.size) ?? suggested, suggested);
			if (item.maxMain !== undefined) minMain = Math.min(minMain, item.maxMain);
		}
		item.minMain = Math.max(minMain, insetMain);
		item.hypotheticalMain = clamp(item.flexBase, item.minMain, item.maxMain);
	}

	// Only a column's height can still be unknown: it is the content's.
	let mainInner =
		initialMainInner ??
		clamp(
			Math.max(
				0,
				mainGap * Math.max(0, items.length - 1) +
					sum(items.map((item) => item.hypotheticalMain + marginMain(item))),
			),
			mainOf(innerMin),
			mainOf(innerMax),
		);

	const lines: Item[][] = [];
	if (!wrap || items.length === 0) {
		lines.push(items);
	} else {
		const breakAt =
			mainOf(containingBlock) ??
			(row ? undefined : columnLimit) ??
			Number.POSITIVE_INFINITY;
		let line: Item[] = [];
		let used = 0;
		for (const item of items) {
			const outer = item.hypotheticalMain + marginMain(item);
			if (line.length > 0 && used + mainGap + outer > breakAt + EPSILON) {
				lines.push(line);
				line = [];
				used = 0;
			}
			used += (line.length > 0 ? mainGap : 0) + outer;
			line.push(item);
		}
		lines.push(line);
		// Lines broke at the largest height allowed; the container is then as
		// tall as its longest line.
		if (initialMainInner === undefined) {
			const lengths = lines.map(
				(line) =>
					mainGap * Math.max(0, line.length - 1) +
					sum(line.map((item) => item.hypotheticalMain + marginMain(item))),
			);
			mainInner = clamp(
				Math.max(0, ...lengths),
				mainOf(innerMin),
				mainOf(innerMax),
			);
		}
	}

	for (const line of lines) {
		resolveFlexibleLengths(line, mainInner, mainGap, marginMain, mainOf);
	}

	for (const item of items) {
		const minCross = crossOf(item.min);
		const maxCross = crossOf(item.max);
		const specified = crossOf(item.size);
		const { aspectRatio } = item.entry.style;
		let cross: number;
		if (specified !== undefined) {
			cross = specified;
		} else if (!wrap && crossInner !== undefined && isStretched(item)) {
			cross = crossInner - marginCross(item);
		} else if (
			!row &&
			wrap &&
			aspectRatio !== undefined &&
			item.size.height === undefined
		) {
			// Lines are as wide as the content asks; the item keeps its ratio.
			cross = item.target * aspectRatio;
		} else {
			cross = crossOf(
				compute(item.entry, {
					known: fromAxes(item.target, undefined),
					parentSize: containingBlock,
					available: fromAxes(
						item.target,
						crossInner !== undefined
							? Math.max(0, crossInner - marginCross(item))
							: shrinkSpace(availableCross, marginCross(item)),
					),
					perform: false,
					autoHeight: !row && !hasDefiniteHeight(item),
				}),
			);
		}
		item.hypotheticalCross = Math.max(
			clamp(cross, minCross, maxCross),
			crossOf(item.inset),
		);
	}

	const lineCross: number[] = lines.map((line) =>
		Math.max(
			0,
			...line.map((item) => item.hypotheticalCross + marginCross(item)),
		),
	);
	if (!wrap) {
		lineCross[0] =
			crossInner ??
			clamp(lineCross[0] ?? 0, crossOf(innerMin), crossOf(innerMax));
	}
	if (crossInner === undefined) {
		crossInner = clamp(
			sum(lineCross) + crossGap * Math.max(0, lines.length - 1),
			crossOf(innerMin),
			crossOf(innerMax),
		);
	}
	if (wrap && style.alignContent === "stretch") {
		const extra =
			crossInner - sum(lineCross) - crossGap * Math.max(0, lines.length - 1);
		if (extra > 0) {
			for (let i = 0; i < lineCross.length; i++) {
				lineCross[i] = (lineCross[i] as number) + extra / lineCross.length;
			}
		}
	}

	lines.forEach((line, index) => {
		for (const item of line) {
			item.targetCross = isStretched(item)
				? Math.max(
						clamp(
							(lineCross[index] as number) - marginCross(item),
							crossOf(item.min),
							crossOf(item.max),
						),
						crossOf(item.inset),
					)
				: item.hypotheticalCross;
		}
	});

	const width = outerWidth ?? (row ? mainInner : crossInner) + inset.width;
	const height = outerHeight ?? (row ? crossInner : mainInner) + inset.height;
	if (!perform) return { width, height };

	const usedMargins = new Map<Item, Edges<number>>();
	for (const line of lines) {
		const gaps = mainGap * Math.max(0, line.length - 1);
		let autoCount = 0;
		let occupied = gaps;
		for (const item of line) {
			occupied += item.target;
			for (const side of [mainStart, mainEnd]) {
				if (item.autoMargin[side]) autoCount++;
				else occupied += item.margin[side];
			}
		}
		const free = mainInner - occupied;
		const autoValue = autoCount > 0 && free > 0 ? free / autoCount : 0;
		const [start, between] =
			autoCount > 0 && free > 0
				? [0, 0]
				: distribute(
						style.justifyContent ?? "flex-start",
						free,
						line.length,
						reverse,
					);
		let offset = start;
		for (const item of line) {
			const margins = { ...item.margin };
			for (const side of [mainStart, mainEnd]) {
				if (item.autoMargin[side]) margins[side] = autoValue;
			}
			offset += margins[mainStart];
			item.mainOffset = offset;
			offset += item.target + margins[mainEnd] + mainGap + between;
			usedMargins.set(item, margins);
		}
	}

	const crossGaps = crossGap * Math.max(0, lines.length - 1);
	const [lineStart, lineBetween] = wrap
		? distribute(
				style.alignContent,
				crossInner - sum(lineCross) - crossGaps,
				lines.length,
				style.flexWrap === "wrap-reverse",
			)
		: [0, 0];
	let lineOffset = lineStart;
	lines.forEach((line, index) => {
		const size = lineCross[index] as number;
		for (const item of line) {
			const margins = usedMargins.get(item) as Edges<number>;
			const autoStart = item.autoMargin[crossStart];
			const autoEnd = item.autoMargin[crossEnd];
			if (autoStart || autoEnd) {
				const free =
					size -
					item.targetCross -
					(autoStart ? 0 : margins[crossStart]) -
					(autoEnd ? 0 : margins[crossEnd]);
				const share = free > 0 ? free / (autoStart && autoEnd ? 2 : 1) : 0;
				if (autoStart) margins[crossStart] = share;
				if (autoEnd) margins[crossEnd] = share;
				item.crossOffset = lineOffset + margins[crossStart];
				continue;
			}
			let within: number;
			switch (item.align) {
				case "flex-end":
					within = size - item.targetCross - margins[crossEnd];
					break;
				case "center":
					within =
						margins[crossStart] +
						(size -
							item.targetCross -
							margins[crossStart] -
							margins[crossEnd]) /
							2;
					break;
				default:
					within = margins[crossStart];
			}
			item.crossOffset = lineOffset + within;
		}
		lineOffset += size + crossGap + lineBetween;
	});

	const contentLeft = border.left + padding.left;
	const contentTop = border.top + padding.top;
	const contentStart = (side: Side) =>
		side === "left" || side === "right" ? contentLeft : contentTop;
	const place = (
		side: Side,
		extent: number,
		offset: number,
		size: number,
	): number =>
		side === "left" || side === "top"
			? contentStart(side) + offset
			: contentStart(side) + extent - offset - size;

	for (const item of items) {
		const size = compute(item.entry, {
			known: fromAxes(item.target, item.targetCross),
			parentSize: containingBlock,
			available: fromAxes(item.target, item.targetCross),
			perform: true,
			autoHeight: !hasDefiniteHeight(item),
			percentHeight: ratioHeight(item),
		});
		const main = place(mainStart, mainInner, item.mainOffset, mainOf(size));
		const cross = place(
			crossStart,
			crossInner,
			item.crossOffset,
			crossOf(size),
		);
		const position = fromAxes(main, cross);
		const offset = relativeOffset(item.entry, containingBlock);
		item.entry.box = {
			...item.entry.box,
			x: position.width + offset.width,
			y: position.height + offset.height,
			margin: usedMargins.get(item) as Edges<number>,
		};
	}

	layoutAbsolute(absolute, compute, {
		width,
		height,
		border,
		padding,
		mainStart,
		crossStart,
		row,
		justifyContent: style.justifyContent ?? "flex-start",
		alignItems,
		scrolls: style.overflow === "hidden",
	});

	entry.box = { ...entry.box, width, height, padding, border };
	return { width, height };
}

/**
 * §9.7: grows or shrinks the items of one line until they fill it, freezing
 * items as they hit their minimum or maximum.
 */
function resolveFlexibleLengths(
	line: Item[],
	mainInner: number,
	gap: number,
	marginMain: (item: Item) => number,
	mainOf: (size: Size) => number,
): void {
	const gaps = gap * Math.max(0, line.length - 1);
	const used =
		gaps + sum(line.map((item) => item.hypotheticalMain + marginMain(item)));
	const growing = used < mainInner;
	const factor = (item: Item) =>
		growing ? item.entry.style.flexGrow : item.entry.style.flexShrink;

	for (const item of line) {
		item.target = item.hypotheticalMain;
		item.frozen =
			factor(item) === 0 ||
			(growing && item.flexBase > item.hypotheticalMain) ||
			(!growing && item.flexBase < item.hypotheticalMain);
	}
	const freeSpace = () =>
		mainInner -
		gaps -
		sum(
			line.map(
				(item) =>
					(item.frozen ? item.target : item.flexBase) + marginMain(item),
			),
		);
	const initialFree = freeSpace();

	for (;;) {
		const unfrozen = line.filter((item) => !item.frozen);
		if (unfrozen.length === 0) break;
		let free = freeSpace();
		const factors = sum(unfrozen.map(factor));
		if (factors < 1) {
			const scaled = initialFree * factors;
			if (Math.abs(scaled) < Math.abs(free)) free = scaled;
		}
		if (Math.abs(free) > EPSILON) {
			if (growing) {
				for (const item of unfrozen) {
					item.target = item.flexBase + (free * factor(item)) / factors;
				}
			} else {
				const scaled = (item: Item) =>
					factor(item) * (item.flexBase - mainOf(item.inset));
				const total = sum(unfrozen.map(scaled));
				for (const item of unfrozen) {
					item.target =
						total > 0
							? item.flexBase - (Math.abs(free) * scaled(item)) / total
							: item.flexBase;
				}
			}
		} else {
			for (const item of unfrozen) item.target = item.flexBase;
		}
		let totalViolation = 0;
		for (const item of unfrozen) {
			const clamped = clamp(item.target, item.minMain, item.maxMain);
			item.violation = clamped - item.target;
			item.target = clamped;
			totalViolation += item.violation;
		}
		for (const item of unfrozen) {
			if (
				Math.abs(totalViolation) <= EPSILON ||
				(totalViolation > 0 && item.violation > 0) ||
				(totalViolation < 0 && item.violation < 0)
			) {
				item.frozen = true;
			}
		}
	}
}
