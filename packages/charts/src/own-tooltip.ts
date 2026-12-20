/**
 * The tooltip a standalone chart shows through: the enclosing chart's, else
 * its own state plus a panel overlay bound to the scene's pointer and view.
 * Charts inside a chart frame use the frame's tooltip and add nothing.
 */

import type { CompositeContext, SceneNode } from "@sophistry/core";
import { frameContext, pointerContext } from "@sophistry/core";
import { tooltipOverlay } from "./frame/tooltip-overlay.js";
import type { TooltipState } from "./tooltip.js";
import { createTooltipState, tooltipContext } from "./tooltip.js";

/** What {@link createOwnTooltip} returns: the state, and its standalone panel. */
export interface OwnTooltip {
	<P>(ctx: CompositeContext<P>): TooltipState;
	/** The panel to append to the children outside a chart; empty inside one. */
	overlay<P>(ctx: CompositeContext<P>): SceneNode[];
}

/**
 * The tooltip a standalone chart shows through: the enclosing chart's, else
 * its own. Call once, in `setup`, and read the result in each `update`.
 *
 * Outside a chart the state is kept (handlers, accessible names, the item
 * walked by the keys) and `overlay(ctx)` returns the panel drawing it, a
 * {@link tooltipOverlay} bound to the scene's pointer and view: append it to
 * the composite's children. Inside a chart it returns nothing, the frame's
 * overlay draws the tooltip.
 */
export function createOwnTooltip(): OwnTooltip {
	let own: TooltipState | undefined;
	let panel: SceneNode | undefined;
	const of = <P>(ctx: CompositeContext<P>): TooltipState => {
		const chart = ctx.context(tooltipContext);
		if (chart) return chart;
		own ??= createTooltipState();
		return own;
	};
	return Object.assign(of, {
		overlay<P>(ctx: CompositeContext<P>): SceneNode[] {
			if (ctx.context(tooltipContext)) return [];
			const state = of(ctx);
			const pointer = ctx.context(pointerContext);
			panel ??= tooltipOverlay.create({
				state,
				active: state.active,
				...(pointer ? { pointer } : {}),
				view: ctx.context(frameContext),
			} as never);
			return [panel];
		},
	});
}
