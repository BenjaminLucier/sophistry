/**
 * What a `chart` draws around its layers: the grid, zero lines, axes
 * (number lines and band axes, with a kind swap's ghost), titles, the colour
 * bar, the legend and the size keys.
 *
 * {@link createChartGuides} is made once per chart; its function runs in
 * every chart update, keeps each guide's node by role (writing props into
 * it rather than rebuilding it) and returns the nodes in paint order.
 */

import type { CompositeContext, SceneNode, Theme } from "@sophistry/core";
import { measuresText } from "@sophistry/core";
import type { Range, WeightedTick } from "@sophistry/core/geometry";
import type { JoinStages, StageWindow } from "../math/join.js";
import { keyedMemo } from "../util.js";
import type { ChartCoords } from "./coords.js";
import type {
	AxisEnds,
	AxisSwapView,
	FittedTransition,
	GivenRange,
	MergedAxisOptions,
	ResolvedAxis,
} from "./fit.js";
import {
	drawPrimaryAxes,
	drawSecondaryXAxis,
	drawSecondaryYAxis,
	resolveGuideAxes,
} from "./guide-axes.js";
import { drawGrid, drawZeroLines } from "./guide-grid.js";
import { drawKeys } from "./guide-keys.js";
import {
	drawAxisLabels,
	drawChartTitles,
	drawSecondaryXLabel,
	drawSecondaryYLabel,
} from "./guide-titles.js";
import type { GuideWriter } from "./guide-writer.js";
import type { ChartKeys } from "./keys.js";
import type { ChartLayout } from "./layout.js";
import type { ChartLayerExtent, ChartProps } from "./types.js";

/** One primary axis as the guides draw it. */
export interface GuideAxis {
	options: MergedAxisOptions;
	axis: ResolvedAxis;
	range: Range;
	given: GivenRange;
	fitted: FittedTransition | undefined;
	ends: AxisEnds | undefined;
	/** A kind swap's cross-fade (see `createAxisSwap`). */
	swap: AxisSwapView;
}

/** One secondary axis as the guides draw it. */
export interface GuideSecondaryAxis {
	has: boolean;
	options: MergedAxisOptions;
	given: GivenRange;
	range: Range;
}

/** The frame state the guides draw from on one update. */
export interface GuideFrame {
	props: Readonly<ChartProps>;
	theme: Theme;
	reports: readonly ChartLayerExtent[];
	x: GuideAxis;
	y: GuideAxis;
	x2: GuideSecondaryAxis;
	y2: GuideSecondaryAxis;
	axisZeros: {
		xSpans: boolean;
		ySpans: boolean;
		xFrom: boolean;
		yFrom: boolean;
	};
	axisBands: { x: boolean; y: boolean };
	stage(pick: (stages: JoinStages) => StageWindow): number;
	layout: ChartLayout;
	keys: ChartKeys;
	coords: ChartCoords;
	frameProgress: number;
	legendProgress: number;
}

/**
 * The frame's guides. Make one per chart in `setup`; call the result in
 * every update with the chart's context and frame state.
 */
export function createChartGuides(): (
	ctx: CompositeContext<ChartProps>,
	frame: GuideFrame,
) => SceneNode[] {
	/** Kept guide nodes by role, with the definition that made each. */
	const slots = new Map<string, { definition: unknown; node: SceneNode }>();
	const gridX = keyedMemo<WeightedTick[]>();
	const gridY = keyedMemo<WeightedTick[]>();

	return (ctx, frame) => {
		measuresText(ctx);
		const nodes: SceneNode[] = [];
		const used = new Set<string>();

		/** Creates or updates the node in `slot`, made by `definition`. */
		const keep = (
			slot: string,
			definition: { create(props: never): SceneNode },
			props: object,
		): SceneNode => {
			used.add(slot);
			let kept = slots.get(slot);
			if (kept && kept.definition !== definition) kept = undefined;
			if (kept) kept.node.update(props as never);
			else {
				kept = { definition, node: definition.create(props as never) };
				slots.set(slot, kept);
			}
			nodes.push(kept.node);
			return kept.node;
		};
		/**
		 * A prop of the node last kept in `slot`, or undefined when there is
		 * none or it has no such prop (an axis that changed kind, e.g. a band
		 * axis in the slot a number line now takes, as a scrub swaps them).
		 */
		const previous = (slot: string, key: string) => {
			const kept = slots.get(slot);
			const descriptor = (
				kept?.definition as { descriptor?: Record<string, unknown> } | undefined
			)?.descriptor;
			return (
				descriptor && key in descriptor
					? kept?.node.get(key as never)
					: undefined
			) as never;
		};
		const writer: GuideWriter = { keep, previous };

		const axes = resolveGuideAxes(frame);
		nodes.push(...drawGrid(ctx, frame, gridX, gridY));
		drawZeroLines(frame, writer);
		drawPrimaryAxes(frame, axes, writer);
		drawAxisLabels(frame, axes, writer);
		drawSecondaryYAxis(frame, axes, writer);
		drawSecondaryYLabel(frame, axes, writer);
		drawSecondaryXAxis(frame, axes, writer);
		drawSecondaryXLabel(frame, axes, writer);
		drawChartTitles(frame, writer);
		drawKeys(frame, writer);

		// Guides no longer drawn leave with the returned children.
		for (const slot of [...slots.keys()])
			if (!used.has(slot)) slots.delete(slot);
		return nodes;
	};
}
