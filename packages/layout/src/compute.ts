/**
 * The entry point and the dispatcher: `computeLayout` builds the working
 * tree, sizes and places the root, and reads the boxes back out.
 * `computeNode` routes each node to its algorithm and caches the sizes
 * measured along the way, so the many probes a flex layout makes cost one
 * computation per distinct question.
 */

import { layoutFlex } from "./flexbox.js";
import { layoutGrid } from "./grid.js";
import type {
	AvailableSpace,
	Entry,
	MeasureFunction,
	SizingInputs,
} from "./node.js";
import {
	clamp,
	hideSubtree,
	maybeClamp,
	resolveEdges,
	shrinkSpace,
	zeroBox,
} from "./node.js";
import type { Edges, LayoutStyle, Size } from "./style.js";
import { resolve, resolveStyle } from "./style.js";

/** A node to lay out: a style, and either children or a way to measure its content. */
export interface LayoutNode {
	style?: LayoutStyle;
	children?: readonly LayoutNode[];
	/** Sizes a leaf's content (text, an image). Ignored on a node with children. */
	measure?: MeasureFunction;
}

/** Where one node ended up. `x` and `y` are its border box's offset from its parent's border box. */
export interface LayoutBox {
	x: number;
	y: number;
	width: number;
	height: number;
	margin: Edges<number>;
	padding: Edges<number>;
	border: Edges<number>;
	/** One box per input child, in order; children that are not displayed get a zero box. */
	children: LayoutBox[];
}

function buildEntry(node: LayoutNode): Entry {
	return {
		style: resolveStyle(node.style ?? {}),
		children: (node.children ?? []).map(buildEntry),
		measure: node.measure,
		cache: [],
		box: zeroBox(),
	};
}

function readBox(entry: Entry): LayoutBox {
	return { ...entry.box, children: entry.children.map(readBox) };
}

/**
 * Lays out a tree. The root is sized like an absolutely positioned element:
 * its `width` and `height` when given (percentages resolve against a numeric
 * `available`), otherwise as wide as its content up to `available.width`,
 * and as tall as its content. It sits at its top-left margin.
 *
 * @param root - The tree.
 * @param available - The space the root is laid out in.
 * @returns The root's box, with every descendant's.
 */
export function computeLayout(
	root: LayoutNode,
	available: Size<AvailableSpace>,
): LayoutBox {
	const entry = buildEntry(root);
	const parentSize = {
		width: typeof available.width === "number" ? available.width : undefined,
		height: typeof available.height === "number" ? available.height : undefined,
	};
	if (entry.style.display === "none") {
		hideSubtree(entry);
		return readBox(entry);
	}
	const margin = resolveEdges(entry.style.margin, parentSize.width);
	const size = computeNode(entry, {
		known: { width: undefined, height: undefined },
		parentSize,
		available: {
			width: shrinkSpace(available.width, margin.left + margin.right),
			height: shrinkSpace(available.height, margin.top + margin.bottom),
		},
		perform: true,
		outOfFlow: true,
	});
	entry.box = {
		...entry.box,
		x: margin.left,
		y: margin.top,
		width: size.width,
		height: size.height,
		margin,
	};
	return readBox(entry);
}

const same = <T>(a: T, b: T): boolean =>
	a === b || (Number.isNaN(a) && Number.isNaN(b));

const sameSize = <T>(a: Size<T>, b: Size<T>): boolean =>
	a === b || (same(a.width, b.width) && same(a.height, b.height));

/** Whether two size-only calls ask the same question of a node. */
const sameInputs = (a: SizingInputs, b: SizingInputs): boolean =>
	a.contentAxis === b.contentAxis &&
	sameSize(a.known, b.known) &&
	sameSize(a.available, b.available) &&
	sameSize(a.parentSize, b.parentSize) &&
	same(a.percentHeight, b.percentHeight) &&
	!a.autoHeight === !b.autoHeight &&
	!a.outOfFlow === !b.outOfFlow;

/**
 * Sizes one node and, with `inputs.perform`, lays out its subtree. Size-only
 * calls are cached per node for the rest of the layout.
 */
function computeNode(entry: Entry, inputs: SizingInputs): Size {
	if (entry.style.display === "none") {
		if (inputs.perform) hideSubtree(entry);
		return { width: 0, height: 0 };
	}
	if (inputs.perform) return run(entry, inputs);
	const cached = entry.cache.find((call) => sameInputs(call.inputs, inputs));
	if (cached) return cached.size;
	const size = run(entry, inputs);
	entry.cache.push({ inputs, size });
	return size;
}

/**
 * Decides both dimensions of a node that has an aspect ratio and at most one
 * definite dimension. The dimension that follows from the ratio is at least
 * its content (the automatic minimum), unless the node says otherwise.
 */
function resolveAspectRatio(entry: Entry, inputs: SizingInputs): SizingInputs {
	const { aspectRatio, size, minSize, maxSize, overflow } = entry.style;
	const { known, parentSize } = inputs;
	if (aspectRatio === undefined || inputs.contentAxis) return inputs;
	const limits = (axis: "width" | "height") =>
		[
			resolve(minSize[axis], parentSize[axis]),
			resolve(maxSize[axis], parentSize[axis]),
		] as const;
	const padding = resolveEdges(entry.style.padding, parentSize.width);
	const border = resolveEdges(entry.style.border, parentSize.width);
	const inset: Size = {
		width: padding.left + padding.right + border.left + border.right,
		height: padding.top + padding.bottom + border.top + border.bottom,
	};
	const own = (axis: "width" | "height") => {
		const value =
			known[axis] ??
			maybeClamp(resolve(size[axis], parentSize[axis]), ...limits(axis));
		return value === undefined ? undefined : Math.max(value, inset[axis]);
	};
	let width = own("width");
	let height = own("height");
	const widthFits = minSize.width.kind !== "auto" || overflow === "hidden";
	if (width !== undefined && height !== undefined) {
		if (!inputs.outOfFlow || known.width !== undefined || widthFits) {
			return inputs;
		}
	}

	const content = (axis: "width" | "height", percentHeight?: number) =>
		computeNode(entry, {
			...inputs,
			known: { width: axis === "width" ? undefined : width, height },
			available:
				axis === "width" && height !== undefined
					? { ...inputs.available, width: "min-content" }
					: inputs.available,
			perform: false,
			contentAxis: axis,
			percentHeight,
		})[axis];
	if (height !== undefined) {
		const natural = Math.max(width ?? height * aspectRatio, inset.width);
		// A maximum height also limits, through the ratio, how far content widens
		// a flex or grid item without a height of its own.
		const transfers = size.height.kind === "auto" && !inputs.outOfFlow;
		const [, most] = transfers ? limits("height") : [];
		const least = widthFits
			? 0
			: clamp(content("width"), undefined, scaled(most, aspectRatio));
		width = clamp(Math.max(natural, least), ...limits("width"));
		return { ...inputs, known: { width, height } };
	}
	if (width === undefined) {
		const [least, most] = limits("height");
		width = clamp(
			clamp(
				content("width"),
				scaled(Math.max(least ?? 0, inset.height), aspectRatio),
				scaled(most, aspectRatio),
			),
			...limits("width"),
		);
	}
	const percentHeight = clamp(width / aspectRatio, ...limits("height"));
	const heightFits =
		minSize.height.kind !== "auto" ||
		overflow === "hidden" ||
		size.height.kind !== "auto";
	height = clamp(
		heightFits
			? percentHeight
			: Math.max(width / aspectRatio, content("height", percentHeight)),
		...limits("height"),
	);
	return { ...inputs, known: { width, height }, percentHeight };
}

const scaled = (value: number | undefined, factor: number) =>
	value === undefined ? undefined : value * factor;

function run(entry: Entry, given: SizingInputs): Size {
	const inputs = resolveAspectRatio(entry, given);
	if (entry.style.display === "grid")
		return layoutGrid(entry, inputs, computeNode);
	if (entry.children.length === 0) return layoutLeaf(entry, inputs);
	return layoutFlex(entry, inputs, computeNode);
}

/** A node without children: its style's size, else its measured content plus padding and border. */
function layoutLeaf(entry: Entry, inputs: SizingInputs): Size {
	const style = entry.style;
	const { known, parentSize, available } = inputs;
	const padding = resolveEdges(style.padding, parentSize.width);
	const border = resolveEdges(style.border, parentSize.width);
	const insetW = padding.left + padding.right + border.left + border.right;
	const insetH = padding.top + padding.bottom + border.top + border.bottom;
	const own = (
		value: Parameters<typeof resolve>[0],
		basis: number | undefined,
		axis: "width" | "height",
	) => (inputs.contentAxis === axis ? undefined : resolve(value, basis));
	const min = {
		width: own(style.minSize.width, parentSize.width, "width"),
		height: own(style.minSize.height, parentSize.height, "height"),
	};
	const max = {
		width: own(style.maxSize.width, parentSize.width, "width"),
		height: own(style.maxSize.height, parentSize.height, "height"),
	};
	const styled = {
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

	let width = styled.width;
	let height = styled.height;
	if (width === undefined || height === undefined) {
		const measure = () =>
			entry.measure
				? entry.measure(
						{
							width:
								width === undefined ? undefined : Math.max(0, width - insetW),
							height:
								height === undefined ? undefined : Math.max(0, height - insetH),
						},
						{
							width: shrinkSpace(
								max.width === undefined || typeof available.width !== "number"
									? available.width
									: Math.min(available.width, max.width),
								insetW,
							),
							height: shrinkSpace(available.height, insetH),
						},
					)
				: { width: 0, height: 0 };
		let content = measure();
		if (width === undefined) {
			const natural = content.width + insetW;
			width = clamp(natural, min.width, max.width);
			// Wrapped content is as tall as it is at the width it really gets.
			if (width !== natural && height === undefined) content = measure();
		}
		if (height === undefined) {
			height = clamp(content.height + insetH, min.height, max.height);
		}
	}

	const size = {
		width: Math.max(width, insetW),
		height: Math.max(height, insetH),
	};
	if (inputs.perform) {
		entry.box = {
			...entry.box,
			width: size.width,
			height: size.height,
			padding,
			border,
		};
	}
	return size;
}
