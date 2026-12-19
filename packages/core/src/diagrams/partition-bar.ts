/**
 * `partitionBar`: a track of shares drawn as a split bar, with a draggable
 * divider between each pair of neighbours.
 */

import type { Point } from "../geometry/index.js";
import { draggable } from "../interact/drag.js";
import { scalarParam } from "../interact/param.js";
import { type Partition, partition } from "../interact/partition.js";
import type { Readable, Track } from "../reactive/index.js";
import { derive, isReadable, track } from "../reactive/index.js";
import { type CompositeContext, defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { SceneNode } from "../scene/types.js";
import { rect } from "../shapes/rect.js";
import type { TextAnchor } from "../spec/anchor.js";
import { type ColorSpec, roles } from "../themes/roles.js";
import type { Animatable } from "../tween/target.js";
import { type DiagramLabel, labelKind, placeLabel } from "./label.js";

/**
 * Props for {@link partitionBar}.
 *
 * @category Diagrams
 */
export interface PartitionBarProps {
	/**
	 * The shares. A `Track` of numbers makes the bar a control: a divider
	 * drag or an arrow key writes it, through {@link partition}. A `Readable`
	 * or a plain array draws the bar with no dividers to move. Left unbound
	 * to the node so the bar can write to it.
	 */
	values: Track<number[]> | Readable<number[]> | readonly number[];
	/**
	 * What the shares sum to.
	 * @default 1
	 */
	total?: number;
	/** Snap each divider to a multiple of this; also the arrow-key step. See {@link PartitionOptions}. */
	step?: number;
	/**
	 * The least any share may hold.
	 * @default 0
	 */
	min?: number;
	/**
	 * Whether the shares run left to right or top to bottom.
	 * @default "horizontal"
	 */
	orientation?: "horizontal" | "vertical";
	/** The middle of the bar. Defaults to the origin. */
	center?: Point;
	/**
	 * The bar's length along its axis, in scene units.
	 * @default 6
	 */
	length?: number;
	/**
	 * The bar's thickness across its axis, in scene units.
	 * @default 0.8
	 */
	thickness?: number;
	/** A colour per share. Defaults to `roles.series(i)`. */
	colors?: readonly ColorSpec[];
	/**
	 * A label per share, drawn beside the bar (below it, or to its right when
	 * vertical): text, or a scene node such as a `mathTex`. A function gives
	 * each share's text from its current value (`(value, i) => "p_" + (i + 1) + " = " + value`),
	 * redrawn as the share moves.
	 */
	labels?:
		| readonly (DiagramLabel | undefined)[]
		| ((value: number, index: number) => string);
	/** What a screen reader calls each share. Defaults to a string label, else `share 1`, `share 2`. */
	names?: readonly string[];
	/** Font size of text labels, in scene units. */
	labelFontSize?: number;
	/** Writes a share for a screen reader. Defaults to six significant digits. */
	format?: (value: number) => string;
	/**
	 * Takes the dividers out of reach of pointer and keyboard.
	 * @default false
	 */
	disabled?: boolean;
}

const DEFAULT_LENGTH = 6;
const DEFAULT_THICKNESS = 0.8;
const HANDLE_WIDTH = 0.2;
const HANDLE_OVERHANG = 0.16;
const LABEL_GAP = 0.25;

/** A share written the way it is announced: no float noise. */
function shareText(value: number): string {
	return String(Number(value.toPrecision(6)));
}

interface Geometry {
	center: Point;
	length: number;
	thickness: number;
	vertical: boolean;
	total: number;
}

function geometryOf(props: Readonly<PartitionBarProps>): Geometry {
	return {
		center: props.center ?? { x: 0, y: 0 },
		length: props.length ?? DEFAULT_LENGTH,
		thickness: props.thickness ?? DEFAULT_THICKNESS,
		vertical: props.orientation === "vertical",
		total: props.total ?? 1,
	};
}

/** Where position `at` (0 to total) falls on the bar's axis. */
function axisPoint(g: Geometry, at: number): Point {
	const fraction = g.total > 0 ? at / g.total : 0;
	return g.vertical
		? { x: g.center.x, y: g.center.y + g.length / 2 - fraction * g.length }
		: { x: g.center.x - g.length / 2 + fraction * g.length, y: g.center.y };
}

/** The running total up to (not including) share `index`. */
function prefix(values: readonly number[], index: number): number {
	let sum = 0;
	for (let k = 0; k < index; k++) sum += values[k] as number;
	return sum;
}

interface BarState {
	source: Readable<number[]>;
	writable: boolean;
	parts: Partition | null;
	count: number;
	stop: () => void;
}

const states = new WeakMap<object, BarState>();

function watch(ctx: CompositeContext<PartitionBarProps>): BarState {
	const raw = ctx.props.values;
	const existing = states.get(ctx.node);
	if (existing && existing.source === (raw as unknown)) return existing;
	existing?.stop();
	const source: Readable<number[]> = isReadable(raw)
		? (raw as Readable<number[]>)
		: track([...(raw as readonly number[])]);
	const state: BarState = {
		source,
		writable: typeof (raw as Partial<Track<number[]>>).set === "function",
		parts: null,
		count: source.peek().length,
		stop: () => {},
	};
	// The number of shares is the one thing that changes the bar's nodes.
	ctx.onDispose(() => state.stop());
	state.stop = source.subscribe(() => {
		const count = source.peek().length;
		if (count !== state.count) {
			state.count = count;
			ctx.invalidate("values");
		}
	});
	states.set(ctx.node, state);
	return state;
}

function build(ctx: CompositeContext<PartitionBarProps>): SceneNode[] {
	const props = ctx.props;
	const state = watch(ctx);
	const g = geometryOf(props);
	state.parts = state.writable
		? partition(state.source as Track<number[]>, {
				total: g.total,
				step: props.step,
				min: props.min,
			})
		: null;
	const parts = state.parts;
	const source = state.source;
	const shares = source.peek().length;
	const indices = Array.from({ length: shares }, (_, i) => i);
	const format = props.format ?? shareText;
	const labelList = Array.isArray(props.labels)
		? (props.labels as readonly (string | SceneNode | undefined)[])
		: undefined;
	const nameOf = (i: number): string => {
		const given = props.names?.[i];
		if (given !== undefined) return given;
		const label = labelList?.[i];
		return typeof label === "string" ? label : `share ${i + 1}`;
	};
	const tint = (i: number): ColorSpec => props.colors?.[i] ?? roles.series(i);

	const segmentProps = (i: number) => ({
		from: derive(source, (values): Point => {
			const at = axisPoint(g, prefix(values, i));
			return g.vertical
				? { x: g.center.x - g.thickness / 2, y: at.y }
				: { x: at.x, y: g.center.y - g.thickness / 2 };
		}),
		to: derive(source, (values): Point => {
			const at = axisPoint(g, prefix(values, i + 1));
			return g.vertical
				? { x: g.center.x + g.thickness / 2, y: at.y }
				: { x: at.x, y: g.center.y + g.thickness / 2 };
		}),
		fill: tint(i),
		stroke: "none",
	});
	const segments = ctx.list("segments", indices, {
		create: (i) => rect.create(segmentProps(i)),
		update: (node, i) => node.update(segmentProps(i)),
	});

	const dividerProps = (i: number, cell: Animatable<number>) => ({
		center: derive(source, (values) => axisPoint(g, prefix(values, i + 1))),
		width: g.vertical ? g.thickness + 2 * HANDLE_OVERHANG : HANDLE_WIDTH,
		height: g.vertical ? HANDLE_WIDTH : g.thickness + 2 * HANDLE_OVERHANG,
		cornerRadius: HANDLE_WIDTH / 3,
		fill: roles.foreground,
		stroke: roles.background,
		label: `Divider between ${nameOf(i)} and ${nameOf(i + 1)}`,
		...draggable(cell, {
			param: scalarParam(axisPoint(g, 0), axisPoint(g, g.total), {
				range: [0, g.total],
				step: parts?.step,
			}),
			disabled: () => Boolean(ctx.props.disabled),
			valueText: () => {
				const values = source.peek();
				return `${nameOf(i)} ${format(values[i] as number)}, ${nameOf(i + 1)} ${format(values[i + 1] as number)}`;
			},
		}),
	});
	const dividers = ctx.list("dividers", parts ? indices.slice(0, -1) : [], {
		create: (i) =>
			rect.create(dividerProps(i, (parts as Partition).divider(i))),
		update: (node, i) =>
			node.update(dividerProps(i, (parts as Partition).divider(i))),
	});

	const labelContent = (
		i: number,
	): DiagramLabel | Readable<string> | undefined => {
		if (typeof props.labels === "function") {
			const make = props.labels;
			return derive(source, (values) => make(values[i] as number, i));
		}
		return props.labels?.[i];
	};
	const labelAt = (i: number) =>
		derive(source, (values): Point => {
			const point = axisPoint(g, prefix(values, i) + (values[i] as number) / 2);
			return g.vertical
				? { x: g.center.x + g.thickness / 2 + LABEL_GAP, y: point.y }
				: { x: point.x, y: g.center.y - g.thickness / 2 - LABEL_GAP };
		});
	const labelOptions = {
		anchor: (g.vertical ? "left" : "top") as TextAnchor,
		fontSize: props.labelFontSize,
	};
	const labelled = indices.filter((i) => labelContent(i) !== undefined);
	const labels = ctx.list("labels", props.labels ? labelled : [], {
		key: (i) => `${i}:${labelKind(labelContent(i) as DiagramLabel)}`,
		create: (i) =>
			placeLabel(labelContent(i) as DiagramLabel, labelAt(i), labelOptions),
		update: (node, i) =>
			placeLabel(labelContent(i) as DiagramLabel, labelAt(i), {
				...labelOptions,
				existing: node,
			}),
	});

	return [...segments, ...dividers, ...labels];
}

/**
 * A split bar for a vector of shares that sum to a total (a probability
 * vector, a budget). Segments are coloured by `roles.series(i)`; between each
 * pair of neighbours is a divider that can be dragged or moved with the arrow
 * keys, handing mass between those two shares only, so the shares always sum to
 * `total`, never fall below `min` and land on `step` exactly (see
 * {@link movePartition}). Each divider is a focusable slider whose value text
 * names the two shares it sits between.
 *
 * `values` is the track the bar reads and writes; give a plain array or a
 * `Readable` for a bar that only shows.
 *
 * @example
 * ```ts
 * import { createScene, partitionBar, track } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const probabilities = track([0.5, 0.3, 0.2]);
 * scene.add(
 * 	partitionBar.create({
 * 		values: probabilities,
 * 		step: 0.05,
 * 		labels: (value, i) => `p_${i + 1} = ${value.toFixed(2)}`,
 * 	}),
 * );
 * ```
 *
 * @see {@link partition}
 * @see {@link movePartition}
 * @category Diagrams
 */
export const partitionBar = defineComposite<PartitionBarProps>({
	name: "PartitionBar",
	props: {
		values: { kind: "event", invalidates: Invalidate.UPDATE },
		total: { default: 1, invalidates: Invalidate.UPDATE },
		step: { invalidates: Invalidate.UPDATE },
		min: { default: 0, invalidates: Invalidate.UPDATE },
		orientation: { default: "horizontal", invalidates: Invalidate.UPDATE },
		center: { invalidates: Invalidate.UPDATE },
		length: { default: DEFAULT_LENGTH, invalidates: Invalidate.UPDATE },
		thickness: { default: DEFAULT_THICKNESS, invalidates: Invalidate.UPDATE },
		colors: { invalidates: Invalidate.UPDATE },
		labels: { invalidates: Invalidate.UPDATE },
		names: { invalidates: Invalidate.UPDATE },
		labelFontSize: { invalidates: Invalidate.UPDATE },
		format: { invalidates: Invalidate.UPDATE },
		disabled: { default: false, invalidates: Invalidate.NONE },
	},
	setup: build,
	update: (_changed, ctx) => build(ctx),
});
