/**
 * Per-item event handlers of an instances node, merged with the shared and
 * node handlers so every pointer event carries the item's key.
 */

import type { InteractionHandlers } from "../interact/types.js";
import type { InstanceEventName, InstancePointerEvent } from "./instances.js";

/** Event name to the `onX` handler key of `InteractionHandlers`. */
const HANDLER_KEYS = {
	pointerdown: "onPointerDown",
	pointermove: "onPointerMove",
	pointerup: "onPointerUp",
	tap: "onTap",
	doubletap: "onDoubleTap",
	longpress: "onLongPress",
	contextmenu: "onContextMenu",
	enter: "onEnter",
	leave: "onLeave",
} as const satisfies Record<InstanceEventName, keyof InteractionHandlers>;

/** Behaviour props passed through from the shared props unchanged. */
const BEHAVIOUR_KEYS = [
	"hover",
	"drag",
	"keyboard",
	"drop",
	"itemLabel",
	"itemSelected",
	"itemDisabled",
] as const satisfies readonly (keyof InteractionHandlers)[];

/** An item event handler set, cached merged handlers and their version. */
interface KeyedHandlers {
	base: InteractionHandlers;
	shared: Record<string, unknown>;
	version: number;
	handlers: InteractionHandlers;
}

/**
 * The item event handlers of an instances node and their merged view with
 * the shared and node handlers.
 *
 * @internal
 */
export class InstanceEventHandlers {
	private itemHandlers: Map<
		InstanceEventName,
		Set<(event: InstancePointerEvent) => void>
	> | null = null;
	private keyedHandlers: KeyedHandlers | null = null;
	private version = 0;
	private readonly onChange: () => void;

	constructor(onChange: () => void) {
		this.onChange = onChange;
	}

	/** Adds an item handler; the returned stop removes it. */
	add(
		event: InstanceEventName,
		handler: (event: InstancePointerEvent) => void,
	): () => void {
		this.itemHandlers ??= new Map();
		let set = this.itemHandlers.get(event);
		if (!set) {
			set = new Set();
			this.itemHandlers.set(event, set);
		}
		set.add(handler);
		this.changed();
		return () => {
			if (this.itemHandlers?.get(event)?.delete(handler)) this.changed();
		};
	}

	private changed(): void {
		this.version++;
		this.onChange();
	}

	/** Whether any item handler is registered. */
	hasHandlers(): boolean {
		if (!this.itemHandlers) return false;
		for (const set of this.itemHandlers.values()) if (set.size > 0) return true;
		return false;
	}

	/**
	 * The shared props' handlers, `on(...)` handlers and `onItem` handlers,
	 * merged; every pointer event they receive carries `key` (the item's key,
	 * null off any item). A leave comes with its key: the item left may be gone,
	 * or another may have its index.
	 */
	merge(
		base: InteractionHandlers,
		shared: Record<string, unknown>,
		keyAt: (item: number) => unknown,
	): InteractionHandlers {
		const cache = this.keyedHandlers;
		if (
			cache &&
			cache.base === base &&
			cache.shared === shared &&
			cache.version === this.version
		)
			return cache.handlers;
		const own = shared as InteractionHandlers;
		const merged: Record<string, unknown> = {};
		for (const key of BEHAVIOUR_KEYS) {
			const value = own[key] ?? base[key];
			if (value !== undefined) merged[key] = value;
		}
		for (const event of Object.keys(HANDLER_KEYS) as InstanceEventName[]) {
			const key = HANDLER_KEYS[event];
			const all: ((event: InstancePointerEvent) => void)[] = [];
			if (own[key]) all.push(own[key] as (event: InstancePointerEvent) => void);
			if (base[key])
				all.push(base[key] as (event: InstancePointerEvent) => void);
			const extra = this.itemHandlers?.get(event);
			if (extra) all.push(...extra);
			if (all.length === 0) continue;
			merged[key] = (input: InstancePointerEvent) => {
				const item = input.item;
				const known = input.key;
				const keyed: InstancePointerEvent = {
					...input,
					key:
						known !== undefined
							? known
							: item === null || item === undefined
								? null
								: (keyAt(item) ?? null),
				};
				for (const handler of all) handler(keyed);
			};
		}
		// The wheel takes no item key: merged the way a plain node merges it.
		const wheels = [own.onWheel, base.onWheel].filter(
			(handler) => handler !== undefined,
		);
		if (wheels.length === 1) merged.onWheel = wheels[0];
		else if (wheels.length === 2) {
			merged.onWheel = (input: never) => {
				let taken = false;
				for (const handler of wheels)
					if (handler?.(input) !== false) taken = true;
				return taken ? undefined : false;
			};
		}
		const handlers = merged as InteractionHandlers;
		this.keyedHandlers = {
			base,
			shared,
			version: this.version,
			handlers,
		};
		return handlers;
	}

	/** Drops the item handlers (the node was disposed). */
	clear(): void {
		this.itemHandlers = null;
	}
}
