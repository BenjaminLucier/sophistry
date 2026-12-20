/**
 * Helpers the bar family shares: label metrics, and the tooltip props a batched node
 * takes. Internal to the family.
 */

import type { TooltipState } from "../tooltip.js";

/** The metrics style labels are measured in: the label defaults. */
export function labelStyle(fontSize: number, fontFamily: string) {
	return {
		fontSize,
		fontFamily,
		fontWeight: 500,
		italic: false,
		letterSpacing: 0,
	};
}

/**
 * The interaction props a batched node shares for item tooltips: the
 * handlers when the chart has a tooltip and the mark (or the chart) asks for
 * one, else none.
 */
export function tooltipProps(
	tooltip: TooltipState | null,
	own: unknown,
	handlers: {
		readonly label?: string;
		readonly onEnter?: unknown;
		readonly onLeave?: unknown;
		readonly onTap?: unknown;
		readonly itemLabel?: unknown;
	},
): Record<string, unknown> {
	if (!tooltip || (own === undefined && !tooltip.config())) return {};
	return {
		label: handlers.label,
		onEnter: handlers.onEnter,
		onLeave: handlers.onLeave,
		onTap: handlers.onTap,
		itemLabel: handlers.itemLabel,
	};
}
