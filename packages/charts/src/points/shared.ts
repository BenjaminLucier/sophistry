/**
 * Plumbing the point marks share: stable tooltip handlers for a batched
 * layer, and a last-value cache for the shared props handed to it. Internal.
 */

import type { Point } from "@sophistry/core/geometry";
import type { TooltipItems } from "../item-tooltip.js";
import { itemTooltipHandlers } from "../item-tooltip.js";
import type { TooltipContent, TooltipState } from "../tooltip.js";
import { shallowEqual } from "../util.js";

/** The interaction props of a batched layer with tooltips. */
export interface ItemHandlerProps {
	label?: string;
	onEnter?: (event: never) => void;
	onLeave?: (event: never) => void;
	onTap?: (event: never) => void;
	itemLabel?: (item: number) => string | undefined;
}

/** A point mark's tooltip handlers. See {@link createItemHandlers}. */
export interface PointHandlers {
	/** The props to spread into the layer's shared props, empty when `enabled` is false or there is no tooltip. */
	props(enabled: boolean, label: string): ItemHandlerProps;
	/** Brings the open tooltip up to date; call after each update of the layer. */
	refresh(): void;
}

/** Handlers of a mark that shows no tooltip. */
export const NO_HANDLERS: PointHandlers = {
	props: () => ({}),
	refresh: () => {},
};

/**
 * A batched layer's tooltip handlers, made once so their identities hold
 * across updates (the layer's shared props then compare equal and the node
 * restyles nothing). Call once, in `setup`.
 *
 * @param owner - The mark's {@link ChartLayer}, whose disposal closes the tooltip.
 * @param tooltip - The chart's tooltip state, or null outside a chart.
 * @param items - The layer's items.
 * @param textOf - An item's tooltip, or undefined for none.
 * @param atOf - Where an item's tooltip points, in scene units.
 */
export function createItemHandlers<D>(
	owner: object,
	tooltip: TooltipState | null,
	items: TooltipItems<D>,
	textOf: (own: D) => TooltipContent | undefined,
	atOf: (own: D) => Point | undefined,
): PointHandlers {
	if (!tooltip) return NO_HANDLERS;
	const handlers = itemTooltipHandlers(
		tooltip,
		items,
		textOf,
		atOf,
		() => undefined,
		owner,
	);
	const fixed = {
		onEnter: handlers.onEnter,
		onLeave: handlers.onLeave,
		onTap: handlers.onTap,
		itemLabel: handlers.itemLabel,
	} as ItemHandlerProps;
	return {
		props: (enabled, label) => (enabled ? { ...fixed, label } : {}),
		refresh: handlers.refresh,
	};
}

/** Whether a mark with this `tooltip` prop shows tooltips in this chart. */
export function tooltipsOn(
	tooltip: TooltipState | null,
	own: unknown,
): boolean {
	if (!tooltip) return false;
	const config = tooltip.config();
	if (config === false) return false;
	return own !== undefined || config !== undefined;
}

/**
 * A last-value cache for a batched layer's shared props: hands back the
 * previous object while the next one is shallowly equal, so the node sees
 * no change.
 */
export function stableShared<P extends object>(): (next: P) => P {
	let last: P | undefined;
	return (next) => {
		if (last && shallowEqual(last, next)) return last;
		last = next;
		return next;
	};
}
