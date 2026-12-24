/**
 * `instances()`: one node for N items of one shape definition. Items come from
 * `data`, reconcile by `key`, take `shared` props overlaid with per-item
 * `channels`, and transition with a tween or spring when `transition` is set.
 * Picking resolves items (`event.item`, `event.key`).
 */

import type { ScenePointerEvent } from "../interact/types.js";
import type { Readable } from "../reactive/index.js";
import type { Easing } from "../tween/easing.js";
import type { SpringOptions, SpringSpec } from "../tween/spring.js";
import type { InstancesNodeProps } from "./instance-node.js";
import { checkInstances, instancesDefinition } from "./instance-node.js";
import type { ShapeProps } from "./shape.js";
import type { Bindable, Definition, SceneNode } from "./types.js";

/**
 * Per-item channels: for each instanceable prop, a function of the item.
 *
 * @typeParam T - The item type.
 * @typeParam P - The definition's props.
 * @typeParam I - Its instanceable keys.
 *
 * @category Instancing
 */
export type InstanceChannels<T, P, I extends keyof P> = {
	readonly [K in I]?: (item: T, index: number) => P[K];
};

/**
 * Values for some instanceable props, each constant or a function of the
 * item: an enter state, an exit state, an `animateItem` target.
 *
 * @category Instancing
 */
export type InstanceValues<T, P, I extends keyof P> = {
	readonly [K in I]?: P[K] | ((item: T, index: number) => P[K]);
};

/**
 * How channel values move to new targets. Either a tween (`duration`,
 * `easing`) or a spring (`spring`); `delay` and `stagger` apply to both.
 * Omitted fields fall back to the enclosing {@link InstanceTransition}'s.
 *
 * @category Instancing
 */
export interface InstanceTiming {
	/** Seconds. @default 0.4 (when a transition is given at all) */
	duration?: number;
	/** @default "smooth" (cubic in-out) */
	easing?: Easing;
	/** A spring instead of a tween: its settle time is the duration, and an item retargeted mid-flight keeps its velocity. */
	spring?: SpringOptions | SpringSpec;
	/** Seconds before the move starts. @default 0 */
	delay?: number;
	/**
	 * Extra delay per item, in seconds, by position among the items moving in
	 * this change (or a function of the item and its index). @default 0
	 */
	stagger?: number | ((index: number, count: number) => number);
}

/**
 * Transitions of an instances node: the update timing, plus optional enter
 * and exit states.
 *
 * @category Instancing
 */
export interface InstanceTransition<T, P, I extends keyof P>
	extends InstanceTiming {
	/** Entering items start from these values and move to their channels. Omitted: they appear in place. */
	enter?: InstanceTiming & { from: InstanceValues<T, P, I> };
	/** Exiting items move to these values, then are removed. Omitted: they vanish at once. */
	exit?: InstanceTiming & { to: InstanceValues<T, P, I> };
}

/**
 * Options of {@link instances}.
 *
 * @category Instancing
 */
export interface InstancesOptions<T, P, I extends keyof P, K = unknown> {
	/** The items, or a `Readable` of them (the node follows it). */
	data: readonly T[] | Readable<readonly T[]>;
	/** Identity across data changes. @default the item itself */
	key?: (item: T, index: number) => K;
	/** Per-item props: only the definition's instanceable ones. */
	channels?: InstanceChannels<T, P, I>;
	/** Props every item shares (any prop; a `Readable` binds). Interaction handlers go here. */
	shared?: Bindable<P>;
	/** How items move, enter and exit. Omitted: changes are instant. */
	transition?: InstanceTransition<T, P, I>;
}

/**
 * A pointer event on an instances node: `item` is the item's current index
 * and `key` its key (both null when the event is not on an item). Enter and
 * leave follow the key: an item that changes its index under the pointer stays
 * entered, and one whose index another key takes is left. A leave carries the
 * key of the item left.
 *
 * @category Instancing
 */
export interface InstancePointerEvent<K = unknown> extends ScenePointerEvent {
	key: K | null;
}

/**
 * The node {@link instances} returns. It is a scene node (add it to a
 * container, `dispose()` it) whose props are its options.
 *
 * @category Instancing
 */
export interface InstancesNode<
	T,
	P extends object,
	N extends SceneNode<P>,
	I extends keyof P,
	K = unknown,
> extends SceneNode<InstancesOptions<T, P, I, K>> {
	/** How many items are drawn now (exiting ones included). */
	readonly count: number;
	/** The key of the item at `index` in the current spec, or undefined. */
	keyAt(index: number): K | undefined;
	/** The current spec index of `key`, or -1. */
	indexOf(key: K): number;
	/** An item's current (possibly mid-transition) value of a channel or shared prop. */
	itemValue<C extends keyof P>(key: K, prop: C): P[C] | undefined;
	/**
	 * Moves one item's channels to `to` (overriding its data-driven values
	 * until the next data change), with `timing` or the node's transition.
	 */
	animateItem(
		key: K,
		to: InstanceValues<T, P, I>,
		timing?: InstanceTiming,
	): void;
	/**
	 * Hides the item and returns a real node of the definition with its
	 * current values, placed next to this node (same parent): for an item
	 * that needs its own handlers, animation or children.
	 */
	promote(key: K): N;
	/** Writes the promoted node's instanceable values back, disposes it and shows the item again. */
	demote(key: K): void;
	/** Adds a handler; item events carry `item` and `key`. */
	onItem(
		event: InstanceEventName,
		handler: (event: InstancePointerEvent<K>) => void,
	): () => void;
}

/**
 * The pointer events {@link InstancesNode.onItem} accepts.
 *
 * @category Instancing
 */
export type InstanceEventName =
	| "tap"
	| "doubletap"
	| "longpress"
	| "contextmenu"
	| "pointerdown"
	| "pointermove"
	| "pointerup"
	| "enter"
	| "leave";

/**
 * Draws one item per element of `data` with one node: the shape `definition`
 * with per-item `channels`, keyed enter/update/exit and per-item tweens or
 * springs. Spec index `i` (`event.item`, `keyAt(i)`) is the item's position in
 * `data` order, and `key` must be unique. Gradient fills are rejected.
 *
 * @example
 * ```ts
 * import { circle, createScene, instances } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const dots = instances(circle, {
 * 	data: [{ id: 1, point: { x: 0, y: 0 }, color: "tomato" }],
 * 	key: (item) => item.id,
 * 	channels: { center: (item) => item.point, fill: (item) => item.color },
 * 	shared: { radius: 0.05 },
 * 	transition: { duration: 0.5, enter: { from: { opacity: 0 } } },
 * });
 * scene.root.add(dots);
 * ```
 *
 * @param definition - A shape definition (made by `defineShape`).
 * @param options - See {@link InstancesOptions}.
 * @returns The node; add it to a container.
 * @throws `TypeError` when `definition` is not a shape, or a channel is not
 *   an instanceable prop of it.
 * @category Instancing
 */
export function instances<
	P extends object,
	N extends SceneNode<P>,
	I extends keyof P,
	T,
	K = T,
>(
	definition: Definition<P, N, I>,
	options: InstancesOptions<T, P, I, K>,
): InstancesNode<T, P, N, I, K> {
	const itemDefinition = definition as unknown as Definition<ShapeProps>;
	const props = options as unknown as Omit<
		InstancesNodeProps,
		"itemDefinition"
	>;
	checkInstances(itemDefinition, props);
	const node = instancesDefinition.create({ itemDefinition, ...props });
	return node as unknown as InstancesNode<T, P, N, I, K>;
}
