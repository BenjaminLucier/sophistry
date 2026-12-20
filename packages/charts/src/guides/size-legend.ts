/**
 * `sizeLegend`: a key to a size encoding, a hollow reference circle per
 * value; `sizeKeyStack`: a frame's stack of them, one per size scale; and
 * the measurements a frame lays them out with.
 *
 * A value's nodes are kept for as long as either end of a transition shows
 * the value, and hidden with `visible: false` when they are not shown.
 * Each end is measured once per change of its scale, values, title or font,
 * not as `progress` or a transition's stages move.
 */

import type {
	CircleProps,
	CompositeContext,
	SceneNode,
	TextNodeProps,
} from "@sophistry/core";
import {
	circle,
	DEFAULT_FONT_WEIGHT,
	defineComposite,
	Invalidate,
	measureLabel,
	measuresText,
	text,
} from "@sophistry/core";
import type { Point } from "@sophistry/core/geometry";
import { clamp01, formatTick } from "@sophistry/core/geometry";
import type { SizeScale } from "../frame/types.js";
import { bubbleLegendValues, bubbleRadiusScale } from "../math/bubble.js";
import type { SizeLegendLayout } from "../math/legend.js";
import { sizeLegendLayout } from "../math/legend.js";
import { staggered } from "../stagger.js";
import {
	keyedMemo,
	mix,
	mixPoint,
	shallowEqual,
	stableValue,
} from "../util.js";
import { titleNode, write } from "./nodes.js";

const DEFAULT_FONT_SIZE = 0.28;
/** `scatter`'s default `sizeRange`. */
const DEFAULT_RANGE: readonly [number, number] = [0, 0.35];
/** Fraction of the key's reveal spent staggering its circles. */
const STAGGER = 0.5;
const STROKE_WIDTH = 0.02;

/**
 * A size key's keyed transition: the far end's scale and values, and how far each stage has
 * got. `chart` passes one while a keyed transition runs.
 *
 * @see https://sophistry.dev/tours/data-story/charts-that-change/
 * @category Charts
 */
export interface SizeLegendTransition {
	/** The scale at the end. */
	to: SizeScale;
	/** The values the end shows. Defaults to `values`, else the end's own round values. */
	values?: readonly number[];
	/** Progress of the exit stage, 0..1. */
	exit: number;
	/** Progress of the update stage, 0..1. */
	update: number;
	/** Progress of the enter stage, 0..1. */
	enter: number;
}

/** The stages a stack of keys transitions on: exit, update and enter progress, as `SizeLegendTransition` takes them. */
export type SizeKeyStages = Pick<
	SizeLegendTransition,
	"exit" | "update" | "enter"
>;

/**
 * Props for {@link sizeLegend}.
 *
 * @category Charts
 */
export interface SizeLegendProps {
	/** The size scale the key explains. */
	scale: SizeScale;
	/**
	 * The values to draw circles for, in order. Defaults to up to three round values of the scale.
	 */
	values?: readonly number[];
	/** How a value is written. Defaults to the axes' formatting. */
	format?: (value: number) => string;
	/** The key's top-left corner, in scene units. */
	at: Point;
	/**
	 * `"column"`: one circle per row. `"row"`: side by side, wrapping at `maxWidth`.
	 * @default "column"
	 */
	direction?: "column" | "row";
	/** With `direction: "row"`: wrap before an entry that would run past this width. */
	maxWidth?: number;
	/** A title line above the circles. */
	title?: string;
	/**
	 * Font size of the labels.
	 * @default 0.28
	 */
	fontSize?: number;
	/**
	 * Reveal, 0..1: the circles fade in one after another.
	 * @default 1
	 */
	progress?: number;
	/** A keyed data transition in progress; see {@link SizeLegendTransition}. */
	transition?: SizeLegendTransition;
	/** Paint order; higher draws later. */
	zIndex?: number;
	/** Set to `false` to hide the key. */
	visible?: boolean;
}

/** One entry of a size key: its value, circle radius and text. */
interface SizeLegendEntry {
	value: number;
	radius: number;
	label: string;
}

/** Measurement options shared by {@link sizeLegend} and the frames that place one. */
export interface SizeLegendMetrics {
	direction?: "column" | "row";
	maxWidth?: number;
	title?: string;
	fontSize?: number;
	format?: (value: number) => string;
	fontFamily: string;
}

/**
 * A size key's entries: the values (given, else round values of the scale) with their radii
 * and text. Non-positive values are left out.
 *
 * @internal
 */
export function sizeLegendEntries(
	scale: SizeScale,
	values: readonly number[] | undefined,
	format: ((value: number) => string) | undefined,
): SizeLegendEntry[] {
	// A scale with nothing to size (an empty end of a transition) has no key.
	if (!(scale.maxValue > 0) || !Number.isFinite(scale.maxValue)) return [];
	const shown = (values ?? bubbleLegendValues(scale.maxValue)).filter(
		(value) => Number.isFinite(value) && value > 0,
	);
	const [minRadius, maxRadius] = scale.range ?? DEFAULT_RANGE;
	const radii = bubbleRadiusScale(shown, {
		minRadius,
		maxRadius,
		maxValue: scale.maxValue,
	});
	return shown.map((value, i) => ({
		value,
		radius: radii[i] as number,
		label: format?.(value) ?? formatTick(value),
	}));
}

/**
 * Lays a size key out, its labels measured with the theme's font.
 *
 * @internal
 */
export function measureSizeLegend(
	entries: readonly SizeLegendEntry[],
	metrics: SizeLegendMetrics,
): SizeLegendLayout {
	const fontSize = metrics.fontSize ?? DEFAULT_FONT_SIZE;
	const style = {
		fontSize,
		fontFamily: metrics.fontFamily,
		fontWeight: DEFAULT_FONT_WEIGHT,
		italic: false,
		letterSpacing: 0,
	};
	return sizeLegendLayout(
		entries.map((entry) => entry.radius),
		entries.map((entry) => measureLabel(entry.label, style).width),
		{
			direction: metrics.direction ?? "column",
			rowHeight: fontSize * 1.6,
			gap: fontSize * 0.45,
			itemGap: fontSize * 1.2,
			pad: fontSize * 0.15,
			maxWidth: metrics.maxWidth,
			titleWidth:
				metrics.title === undefined || metrics.title === ""
					? undefined
					: measureLabel(metrics.title, style).width,
		},
	);
}

/** Where one entry stands on a frame, how big and how present. */
interface Placed {
	center: Point;
	label: Point;
	radius: number;
	text: string;
	presence: number;
}

/** One end of a key: its entries and their layout. */
interface SizeKeyEnd {
	entries: SizeLegendEntry[];
	layout: SizeLegendLayout;
}

/** The nodes one value draws. */
interface ValueNodes {
	circle: SceneNode<CircleProps>;
	label: SceneNode<TextNodeProps>;
}

/** What a size key keeps between updates. */
interface SizeLegendState {
	fromScale: (next: SizeScale) => SizeScale;
	toScale: (next: SizeScale | undefined) => SizeScale | undefined;
	values: (
		next: readonly number[] | undefined,
	) => readonly number[] | undefined;
	toValues: (
		next: readonly number[] | undefined,
	) => readonly number[] | undefined;
	startKey: (deps: readonly unknown[], make: () => SizeKeyEnd) => SizeKeyEnd;
	endKey: (
		deps: readonly unknown[],
		make: () => SizeKeyEnd | undefined,
	) => SizeKeyEnd | undefined;
	title: SceneNode<TextNodeProps> | undefined;
	nodes: Map<number, ValueNodes>;
}

/** Each size key node's state, kept from `setup` for its updates. */
const states = new WeakMap<object, SizeLegendState>();

const sameValues = (
	a: readonly number[] | undefined,
	b: readonly number[] | undefined,
) => a === b || (!!a && !!b && shallowEqual(a, b));

/**
 * A key to a size encoding: a hollow reference circle per value, with the value beside it,
 * drawn through the same square-root scale as the marks. `chart` draws one automatically for
 * layers sized by value (`scatter`'s `size`); use this directly for charts without a frame.
 *
 * @example
 * ```ts
 * import { sizeLegend } from "@sophistry/charts";
 *
 * sizeLegend.create({
 * 	at: { x: 3, y: 2 },
 * 	scale: { maxValue: 100, range: [0, 0.5] },
 * 	values: [25, 100],
 * 	title: "Population",
 * });
 * ```
 *
 * @see https://sophistry.dev/tours/data-story/arrays-to-charts/
 * @category Charts
 */
export const sizeLegend = defineComposite<SizeLegendProps>({
	name: "SizeLegend",
	props: {
		scale: { default: { maxValue: 0 }, invalidates: Invalidate.UPDATE },
		values: { invalidates: Invalidate.UPDATE },
		format: { invalidates: Invalidate.UPDATE },
		at: { default: { x: 0, y: 0 }, invalidates: Invalidate.UPDATE },
		direction: { invalidates: Invalidate.UPDATE },
		maxWidth: { invalidates: Invalidate.UPDATE },
		title: { invalidates: Invalidate.UPDATE },
		fontSize: { invalidates: Invalidate.UPDATE },
		progress: { invalidates: Invalidate.UPDATE },
		transition: { invalidates: Invalidate.UPDATE },
		zIndex: { invalidates: Invalidate.UPDATE },
		visible: { invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => {
		const state: SizeLegendState = {
			fromScale: stableValue(sameScale),
			toScale: stableValue(
				(a: SizeScale | undefined, b: SizeScale | undefined) =>
					a === b || (!!a && !!b && sameScale(a, b)),
			),
			values: stableValue(sameValues),
			toValues: stableValue(sameValues),
			startKey: keyedMemo(),
			endKey: keyedMemo(),
			title: undefined,
			nodes: new Map(),
		};
		states.set(ctx.node, state);
		return renderSizeLegend(ctx, state);
	},
	update: (_changed, ctx) =>
		renderSizeLegend(ctx, states.get(ctx.node) as SizeLegendState),
});

/** Builds or updates a size key's nodes for its current props; returns them in paint order. */
function renderSizeLegend(
	ctx: CompositeContext<SizeLegendProps>,
	state: SizeLegendState,
): SceneNode[] {
	const epoch = measuresText(ctx);
	const props = ctx.props;
	const theme = ctx.theme;
	const fontFamily = theme.defaults.fontFamily;
	const fontSize = props.fontSize ?? DEFAULT_FONT_SIZE;
	const metrics: SizeLegendMetrics = {
		direction: props.direction,
		maxWidth: props.maxWidth,
		title: props.title,
		fontSize: props.fontSize,
		format: props.format,
		fontFamily,
	};
	const metricDeps = [
		props.direction,
		props.maxWidth,
		props.title,
		props.fontSize,
		props.format,
		fontFamily,
		epoch,
	];
	/** One end's entries and layout. Re-measured only when a scale or the values change, not as the stages move. */
	const endOf = (
		scale: SizeScale,
		values: readonly number[] | undefined,
	): SizeKeyEnd => {
		const entries = sizeLegendEntries(scale, values, props.format);
		return { entries, layout: measureSizeLegend(entries, metrics) };
	};
	const run = props.transition;
	const fromScale = state.fromScale({
		maxValue: props.scale.maxValue,
		range: props.scale.range,
	});
	const toScale = state.toScale(
		run ? { maxValue: run.to.maxValue, range: run.to.range } : undefined,
	);
	const values = state.values(props.values);
	// The far end's values, read apart from the stages, which move on every frame.
	const toValues = state.toValues(run?.values ?? props.values);
	const startKey = state.startKey([fromScale, values, ...metricDeps], () =>
		endOf(fromScale, values),
	);
	const endKey = state.endKey([toScale, toValues, ...metricDeps], () =>
		toScale ? endOf(toScale, toValues) : undefined,
	);
	// Every value either end shows, the start's first: one set of nodes per value.
	const own = startKey.entries.map((entry) => entry.value);
	const far = endKey?.entries.map((entry) => entry.value) ?? [];
	// (A value listed twice gets one set of nodes: a node can't appear twice among the children.)
	const shownValues = [...new Set([...own, ...far])];
	// Whether each end has a key: an end with nothing to size draws none, title included.
	const startShown = startKey.entries.length > 0;
	const endShown = endKey ? endKey.entries.length > 0 : startShown;
	const running = run !== undefined;
	const exit = run?.exit ?? 0;
	const update = run?.update ?? 0;
	const enter = run?.enter ?? 0;
	const reveal = (index: number) =>
		staggered(props.progress ?? 1, index, shownValues.length, STAGGER);
	const at = props.at;
	const offset = (p: Point): Point => ({ x: at.x + p.x, y: at.y + p.y });
	const shownAtAll = props.visible !== false;
	const zIndex = props.zIndex;
	const children: SceneNode[] = [];

	const titleAt =
		props.title === undefined ||
		props.title === "" ||
		(!startShown && !endShown)
			? undefined
			: ((startShown ? startKey.layout.title : undefined) ??
				endKey?.layout.title);
	if (titleAt) {
		// Out with the exits when the end has no key, in with the enters when the start has none.
		const shown =
			startShown === endShown
				? reveal(0)
				: reveal(0) * clamp01(startShown ? 1 - exit : enter);
		children.push(
			...titleNode(state, {
				text: props.title ?? "",
				at: offset(titleAt),
				fontSize,
				color: theme.palette.muted,
				opacity: shown,
				zIndex,
				visible: shownAtAll && shown > 0,
			}),
		);
	} else {
		// Left out of the returned children, the old title is disposed.
		state.title = undefined;
	}

	const kept = new Map<number, ValueNodes>();
	shownValues.forEach((value, index) => {
		const place = keyPlace(value, startKey, endKey, running, {
			exit,
			update,
			enter,
		});
		const shown = reveal(index) * clamp01(place?.presence ?? 0);
		const visible = shownAtAll && shown > 0 && place !== undefined;
		const center = offset(place?.center ?? { x: 0, y: 0 });
		const labelAt = offset(place?.label ?? { x: 0, y: 0 });
		const circleProps: Partial<CircleProps> = {
			center,
			radius: place?.radius ?? 0,
			fill: "none",
			stroke: theme.palette.muted,
			strokeWidth: STROKE_WIDTH,
			opacity: shown,
			zIndex,
			visible,
		};
		const labelProps: Partial<TextNodeProps> = {
			text: place?.text ?? "",
			x: labelAt.x,
			y: labelAt.y,
			align: "left",
			fontSize,
			color: theme.palette.foreground,
			opacity: shown,
			zIndex,
			visible,
		};
		let nodes = state.nodes.get(value);
		if (nodes) {
			write(nodes.circle, circleProps);
			write(nodes.label, labelProps);
		} else {
			nodes = {
				circle: circle.create(circleProps as CircleProps),
				label: text.create(labelProps as TextNodeProps),
			};
		}
		kept.set(value, nodes);
		children.push(nodes.circle, nodes.label);
	});
	// Values neither end shows any more: left out of the children, their nodes are disposed.
	state.nodes = kept;
	return children;
}

/** Where a value's entry is on this frame: either end's place, or between the two. */
function keyPlace(
	value: number,
	own: SizeKeyEnd,
	far: SizeKeyEnd | undefined,
	running: boolean,
	stages: SizeKeyStages,
): Placed | undefined {
	const i = own.entries.findIndex((entry) => entry.value === value);
	const j = far?.entries.findIndex((entry) => entry.value === value) ?? -1;
	const a =
		i >= 0
			? {
					entry: own.entries[i] as SizeLegendEntry,
					item: own.layout.items[i] as SizeLegendLayout["items"][number],
				}
			: undefined;
	const b =
		far && j >= 0
			? {
					entry: far.entries[j] as SizeLegendEntry,
					item: far.layout.items[j] as SizeLegendLayout["items"][number],
				}
			: undefined;
	const at = (end: NonNullable<typeof a>, presence: number): Placed => ({
		center: end.item.center,
		label: end.item.label,
		radius: end.entry.radius,
		text: end.entry.label,
		presence,
	});
	if (!running || !far) return a ? at(a, 1) : undefined;
	if (a && b) {
		const u = stages.update;
		if (u <= 0) return at(a, 1);
		if (u >= 1) return at(b, 1);
		return {
			center: mixPoint(a.item.center, b.item.center, u),
			label: mixPoint(a.item.label, b.item.label, u),
			radius: mix(a.entry.radius, b.entry.radius, u),
			text: u < 0.5 ? a.entry.label : b.entry.label,
			presence: 1,
		};
	}
	if (a) return at(a, 1 - stages.exit);
	return b ? at(b, stages.enter) : undefined;
}

function sameScale(a: SizeScale, b: SizeScale): boolean {
	return (
		a.maxValue === b.maxValue &&
		(a.range === b.range ||
			(!!a.range && !!b.range && shallowEqual(a.range, b.range)))
	);
}
