/**
 * `dots`: any number of points drawn as one batched node, for running averages, orbit trails and
 * scatter plots of thousands of points. Positions are data units inside an `axes`; sizes stay in
 * scene units. Optionally tappable and readable by a screen reader, one point at a time.
 */

import type { ColorInput } from "../color/index.js";
import { cssColor } from "../color/parse.js";
import type { Point } from "../geometry/index.js";
import type { CompositeContext } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { InstancePointerEvent } from "../scene/instances.js";
import { instances } from "../scene/instances.js";
import type {
	PositionMap,
	PropsDescriptor,
	SceneNode,
} from "../scene/types.js";
import { dot } from "./dot.js";

/** A value for every point, or a function of the point (in data units) and its index. */
type PerPoint<T> = T | ((point: Point, index: number) => T);

/**
 * Props of {@link dots}.
 *
 * @category Shapes
 */
export interface DotsProps {
	/**
	 * The points, in data units inside an `axes`. Grow, shrink or replace the array by writing a
	 * new one (a `Track<Point[]>` binds); a point is identified by its index.
	 */
	points: readonly Point[];
	/**
	 * Radius of each dot in scene units, or one for all.
	 * @default 0.09
	 */
	radius?: PerPoint<number>;
	/** Fill colour of each dot, or one for all. Defaults to the theme accent. */
	fill?: PerPoint<ColorInput>;
	/** Outline colour of each dot, or one for all. Defaults to none. */
	stroke?: PerPoint<ColorInput>;
	/**
	 * Outline width in scene units.
	 * @default 0
	 */
	strokeWidth?: number;
	/**
	 * Opacity of each dot from 0 to 1, or one for all. It multiplies `fade`.
	 * @default 1
	 */
	opacity?: PerPoint<number>;
	/**
	 * Draw only the newest `trail` points, so an orbit leaves a trail of fixed length. Points
	 * keep their index in `points`.
	 */
	trail?: number;
	/**
	 * Fade older points by index: the oldest drawn point gets this opacity (`true` is 0) and the
	 * newest 1, linearly between.
	 * @default false
	 */
	fade?: boolean | number;
	/**
	 * A point was tapped, or chosen with Enter or Space. Given it, the dots are interactive: a
	 * pointer cursor and one tab stop whose arrow keys walk the points in order.
	 */
	onPoint?: (point: Point, index: number) => void;
	/** Which points are picked, for a screen reader and `onPoint` pickers. */
	selected?: (point: Point, index: number) => boolean;
	/** The accessible name of the dots: "Samples of the running average". */
	label?: string;
	/** Each point's accessible name. Defaults to "point 1". */
	pointLabel?: (point: Point, index: number) => string;
	/** While true, taps and keys change nothing. */
	disabled?: boolean;
	/** Paint order; higher draws later. */
	zIndex?: number;
	/**
	 * Hides every dot when false.
	 * @default true
	 */
	visible?: boolean;
}

const DEFAULT_RADIUS = 0.09;

/** What the batch's channels read: the latest props and the points in both spaces. */
interface DotsState {
	props: Readonly<DotsProps>;
	theme: CompositeContext<DotsProps>["theme"];
	/** The points as authored (data units). */
	data: readonly Point[];
	/** The points in scene units. */
	scene: readonly Point[];
	/** Index of the oldest drawn point. */
	first: number;
	/** Opacity of the oldest drawn point, 1 when nothing fades. */
	floor: number;
}

const states = new WeakMap<object, DotsState>();

function resolve<T>(value: PerPoint<T>, state: DotsState, index: number): T {
	return typeof value === "function"
		? (value as (point: Point, index: number) => T)(
				state.data[index] as Point,
				index,
			)
		: value;
}

function opacityOf(state: DotsState, index: number): number {
	const { props } = state;
	const own =
		props.opacity === undefined ? 1 : resolve(props.opacity, state, index);
	let fade = 1;
	if (state.floor < 1) {
		const last = state.data.length - 1;
		const span = last - state.first;
		fade =
			span <= 0
				? 1
				: state.floor + (1 - state.floor) * ((index - state.first) / span);
	}
	return Math.min(1, Math.max(0, own * fade));
}

/** The props every dot shares: size of the outline and the dots' interaction. */
function sharedOf(state: DotsState) {
	const { props } = state;
	const interactive = props.onPoint !== undefined;
	const named = interactive || props.pointLabel !== undefined;
	const pointAt = (item: number | null) =>
		item === null ? undefined : state.data[state.first + item];
	const selected = props.selected;
	return {
		strokeWidth: props.strokeWidth ?? 0,
		zIndex: props.zIndex ?? 0,
		visible: props.visible !== false,
		...(named
			? {
					label: props.label ?? `Points, ${state.data.length - state.first}`,
					itemLabel: (item: number) =>
						props.pointLabel?.(
							state.data[state.first + item] as Point,
							state.first + item,
						) ?? `point ${state.first + item + 1}`,
					focusable: true,
				}
			: {}),
		...(selected
			? {
					itemSelected: (item: number) =>
						pointAt(item) !== undefined &&
						selected(pointAt(item) as Point, state.first + item),
				}
			: {}),
		...(interactive
			? {
					cursor: props.disabled ? null : "pointer",
					onTap: (event: InstancePointerEvent) => {
						if (
							props.disabled ||
							event.item === null ||
							event.item === undefined
						)
							return;
						const point = pointAt(event.item);
						if (point) props.onPoint?.(point, state.first + event.item);
					},
				}
			: {}),
	};
}

/** The positions hook: points in data units, mapped to scene units. */
function mapDots(
	props: Readonly<DotsProps>,
	map: PositionMap,
): Readonly<DotsProps> {
	return { ...props, points: props.points.map((point) => map.toScene(point)) };
}

function draw(ctx: CompositeContext<DotsProps>): SceneNode[] {
	const scene = ctx.props.points;
	const props = ctx.props;
	// The points as written: `ctx.props` has them mapped when inside a data space.
	const data = ctx.prop("points").peek();
	const trail =
		props.trail === undefined
			? undefined
			: Math.max(0, Math.floor(props.trail));
	const first = trail === undefined ? 0 : Math.max(0, data.length - trail);
	const floor =
		props.fade === undefined || props.fade === false
			? 1
			: props.fade === true
				? 0
				: Math.min(1, Math.max(0, props.fade));
	const state: DotsState = {
		props,
		theme: ctx.theme,
		data,
		scene,
		first,
		floor,
	};
	states.set(ctx.node, state);
	const indices = (): number[] => {
		const out = new Array<number>(Math.max(0, data.length - first));
		for (let i = 0; i < out.length; i++) out[i] = first + i;
		return out;
	};
	return ctx.list("dots", [state], {
		key: () => "dots",
		create: () =>
			instances(dot, {
				data: indices(),
				channels: {
					center: (index: number) =>
						(states.get(ctx.node) as DotsState).scene[index] as Point,
					radius: (index: number) => {
						const current = states.get(ctx.node) as DotsState;
						return current.props.radius === undefined
							? DEFAULT_RADIUS
							: resolve(current.props.radius, current, index);
					},
					color: (index: number) => {
						const current = states.get(ctx.node) as DotsState;
						return cssColor(
							current.props.fill === undefined
								? current.theme.palette.accent
								: resolve(current.props.fill, current, index),
						);
					},
					stroke: (index: number) => {
						const current = states.get(ctx.node) as DotsState;
						return current.props.stroke === undefined
							? "none"
							: cssColor(resolve(current.props.stroke, current, index));
					},
					opacity: (index: number) =>
						opacityOf(states.get(ctx.node) as DotsState, index),
				},
				shared: sharedOf(state) as never,
			}),
		update: (node) => {
			// A new array: the batch re-reads its channels from the latest state.
			node.update({ data: indices(), shared: sharedOf(state) as never });
		},
	});
}

const props: PropsDescriptor<DotsProps> = {
	points: { invalidates: Invalidate.UPDATE },
	radius: { invalidates: Invalidate.UPDATE },
	fill: { invalidates: Invalidate.UPDATE },
	stroke: { invalidates: Invalidate.UPDATE },
	strokeWidth: { invalidates: Invalidate.UPDATE },
	opacity: { invalidates: Invalidate.UPDATE },
	trail: { invalidates: Invalidate.UPDATE },
	fade: { invalidates: Invalidate.UPDATE },
	onPoint: { invalidates: Invalidate.UPDATE },
	selected: { invalidates: Invalidate.UPDATE },
	label: { invalidates: Invalidate.UPDATE },
	pointLabel: { invalidates: Invalidate.UPDATE },
	disabled: { invalidates: Invalidate.UPDATE },
	zIndex: { invalidates: Invalidate.UPDATE },
	visible: { invalidates: Invalidate.UPDATE },
};

/**
 * Any number of dots drawn as one node: a running average that adds a dot per sample, an orbit's
 * trail, a scatter plot of thousands of points. Pass `points` as a `Track` (or a `Readable`) and
 * write a new array when it changes; the node stays one draw call up to about ten thousand
 * points. Inside an `axes`, `points` are data units (through log scales too) while `radius` and
 * `strokeWidth` stay in scene units.
 *
 * `radius`, `fill`, `stroke` and `opacity` take a value or `(point, index) => value`, called with
 * the point as written. `trail` keeps only the newest points and `fade` dims the older ones.
 * Give `onPoint` to make the dots tappable and keyboard reachable.
 *
 * @example
 * ```ts
 * import { createScene, dots, track } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const samples = track<{ x: number; y: number }[]>([]);
 * scene.add(dots.create({ points: samples, radius: 0.06, trail: 40, fade: 0.1 }));
 * samples.set([...samples.peek(), { x: samples.peek().length, y: Math.random() }]);
 * ```
 *
 * @see {@link dot}
 *
 * @category Shapes
 */
export const dots = defineComposite<DotsProps>({
	name: "Dots",
	props,
	positions: mapDots,
	setup: draw,
	update: (_changed, ctx) => draw(ctx),
});
