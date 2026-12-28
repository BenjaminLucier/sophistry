/**
 * Tooltips for a batched layer: one node, one tooltip per item.
 *
 * `tooltipHandlers` serves a node that is one datum. A batched layer (see
 * `instances()` or a path batch) is one node for every datum, and the pointer driver
 * tells it which item it is on through `event.item` — leaving one item and
 * entering the next as the pointer crosses between them. These handlers turn
 * that into the same show/hide calls, with each item's own text and anchor.
 *
 * A pointer at rest over an item hears nothing when the data change, so a mark
 * calls `refresh` after each redraw to bring its open tooltip up to date.
 */

import type { ScenePointerEvent } from "@sophistry/core";
import type { BandKey, Point } from "@sophistry/core/geometry";
import type { BatchItem } from "./batch.js";
import type { TooltipContent, TooltipState } from "./tooltip.js";
import {
	byTouch,
	hovering,
	leaveTooltip,
	noteOpener,
	openByTouch,
	tooltipLabel,
	updateTooltip,
} from "./tooltip.js";

/** The tooltip each owner last opened, and the item it is for. */
interface OpenTooltip {
	tooltip: TooltipState;
	/** The layer of the owner the item is in: a mark can have more than one. */
	layer: string | undefined;
	/** The item, as its layer last read it. */
	own: unknown;
	/** The item's index when the pointer or the keys reached it. */
	index: number;
}
const openedBy = new WeakMap<object, OpenTooltip>();

/** Closes the tooltip `owner` has open, if any: its items are gone. */
export function closeItemTooltip(owner: object): void {
	openedBy.get(owner)?.tooltip.hide(owner);
}

/** The items of a batched layer, as its latest update drew them. */
export interface TooltipItems<D> {
	/** The item at `event.item`. */
	itemAt(index: number | null | undefined): D | undefined;
	/** The item `own` was read from as it is drawn now, or undefined when it is gone. */
	again(own: D): D | undefined;
	/**
	 * Whether a pointer that entered at `index` is still on `own`, as far as
	 * the layer can tell: it hears when the pointer leaves.
	 */
	stays(index: number, own: D): boolean;
}

/** The {@link TooltipItems} of a batched mark: the same item is the one with the same key. */
export function markItemsOf<D extends BatchItem>(mark: {
	itemAt(index: number | null | undefined): D | undefined;
	item(key: BandKey): D | undefined;
}): TooltipItems<D> {
	return {
		itemAt: (index) => mark.itemAt(index),
		again: (own) => mark.item(own.key),
		// Enter and leave follow the key, whatever the item's index.
		stays: () => true,
	};
}

/** The {@link TooltipItems} of a list in item order. */
export function listItemsOf<D>(
	list: () => readonly D[],
	same: (a: D, b: D) => boolean,
): TooltipItems<D> {
	return {
		itemAt: (index) => list()[index ?? -1],
		again: (own) => list().find((other) => same(own, other)),
		// Items without keys: the pointer stays with the index.
		stays: (index, own) => {
			const here = list()[index];
			return here !== undefined && same(here, own);
		},
	};
}

/** A batched layer's tooltip handlers. See {@link itemTooltipHandlers}. */
export interface ItemTooltipHandlers {
	readonly label?: string;
	readonly onEnter?: (event: ScenePointerEvent) => void;
	readonly onLeave?: (event: ScenePointerEvent) => void;
	readonly onTap?: (event: ScenePointerEvent) => void;
	readonly itemLabel?: (item: number) => string | undefined;
	/**
	 * Brings the open tooltip up to date after the layer was drawn again: the
	 * same item's text and place now, or closed when the item is gone. Does
	 * nothing while the layer has no tooltip open.
	 */
	readonly refresh: () => void;
}

/**
 * Hover and tap handlers showing item `event.item`'s tooltip.
 *
 * @param tooltip - The chart's tooltip, or undefined for none.
 * @param items - The layer's items.
 * @param textOf - An item's tooltip, or undefined for none.
 * @param atOf - Where an item's tooltip points, in scene units.
 * Spread the result into the batched node's `shared` props (instances) or
 * props (path batch); handlers receive `event.item`. Call `refresh` after
 * each update of the node.
 *
 * @param label - The layer's accessible name: a batched layer is one tab stop,
 *   whose items the arrow keys walk (see `InteractionHandlers.itemLabel`).
 * @param owner - Whose tooltip it is. A mark that makes its handlers in every
 *   update passes the same object each time, so the handlers of a later update
 *   close what those of an earlier one opened; its {@link ChartLayer}, if it
 *   has one, also closes it on disposal.
 * @param layer - Names the layer, when `owner` has more than one.
 *
 * @internal
 */
export function itemTooltipHandlers<D>(
	tooltip: TooltipState | null | undefined,
	items: TooltipItems<D>,
	textOf: (own: D) => TooltipContent | undefined,
	atOf: (own: D) => Point | undefined,
	label: () => string | undefined,
	owner: object = {},
	layer?: string,
): ItemTooltipHandlers {
	const open = (event: ScenePointerEvent, follow: boolean): boolean => {
		const index = event.item;
		if (!tooltip || index === null || index === undefined) return false;
		const own = items.itemAt(index);
		if (own === undefined) return false;
		const text = textOf(own);
		const at = atOf(own);
		if (text === undefined || !at) return false;
		openedBy.set(owner, { tooltip, layer, own, index });
		tooltip.show(owner, text, at, follow);
		noteOpener(tooltip, owner, event);
		return true;
	};
	/** Whether the owner's last tooltip was for the item at `index`. */
	const isLast = (index: number | null | undefined): boolean => {
		const last = openedBy.get(owner);
		const own = items.itemAt(index);
		return (
			own !== undefined &&
			last?.layer === layer &&
			items.again(last?.own as D) === own
		);
	};
	return {
		get label() {
			return tooltip ? label() : undefined;
		},
		get onEnter() {
			return tooltip
				? (event: ScenePointerEvent) => {
						if (!byTouch(event)) open(event, hovering(event));
					}
				: undefined;
		},
		// Each item's tooltip, read out as the keys walk the layer.
		get itemLabel() {
			return tooltip
				? (index: number) => {
						const own = items.itemAt(index);
						const text = own === undefined ? undefined : textOf(own);
						return text === undefined ? undefined : tooltipLabel(text);
					}
				: undefined;
		},
		get onLeave() {
			return tooltip ? () => leaveTooltip(tooltip, owner) : undefined;
		},
		get onTap() {
			return tooltip
				? (event: ScenePointerEvent) => {
						const active = tooltip.active.peek();
						const closes =
							event.item === undefined
								? active?.owner === owner
								: byTouch(event) &&
									openByTouch(tooltip, owner) &&
									isLast(event.item);
						if (closes || !open(event, false)) tooltip.hide(owner);
					}
				: undefined;
		},
		refresh() {
			const active = tooltip?.active.peek();
			if (!tooltip || active?.owner !== owner) return;
			const last = openedBy.get(owner);
			if (!last || last.layer !== layer) return;
			const own = items.again(last.own as D);
			const text = own === undefined ? undefined : textOf(own);
			const at = own === undefined ? undefined : atOf(own);
			if (own === undefined || text === undefined || !at) {
				tooltip.hide(owner);
				return;
			}
			// By the pointer only while the item is still the one it is on.
			const follow = active.follow && items.stays(last.index, own);
			last.own = own;
			updateTooltip(tooltip, owner, text, at, follow);
		},
	};
}
