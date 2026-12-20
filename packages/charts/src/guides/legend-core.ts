/**
 * Shared plumbing for the legend and size legend guides: label measurement
 * style, optional-list equality, transition placement and presence, and node
 * upserts. Internal to the guides.
 */

import type { SceneNode } from "@sophistry/core";
import { DEFAULT_FONT_WEIGHT, measureLabel } from "@sophistry/core";
import { shallowEqual } from "../util.js";
import { write } from "./nodes.js";

/** Default font size of the legend labels. */
export const DEFAULT_LEGEND_FONT_SIZE = 0.28;

/** Progress of a keyed transition's exit, update and enter stages. */
export interface LegendStages {
	exit: number;
	update: number;
	enter: number;
}

/** The font style a legend measures its labels and title with. */
export function legendLabelStyle(fontSize: number, fontFamily: string) {
	return {
		fontSize,
		fontFamily,
		fontWeight: DEFAULT_FONT_WEIGHT,
		italic: false,
		letterSpacing: 0,
	};
}

/** Widths of the labels measured in the legend's font style. */
export function measureLegendLabels(
	labels: readonly string[],
	style: ReturnType<typeof legendLabelStyle>,
): number[] {
	return labels.map((label) => measureLabel(label, style).width);
}

/** A title's measured width, or undefined without one. */
export function measureLegendTitle(
	title: string | undefined,
	style: ReturnType<typeof legendLabelStyle>,
): number | undefined {
	return title === undefined ? undefined : measureLabel(title, style).width;
}

/** Two optional lists compared by value. */
export function sameOptionalList<T>(
	a: readonly T[] | undefined,
	b: readonly T[] | undefined,
): boolean {
	return a === b || (!!a && !!b && shallowEqual(a, b));
}

/** One item's blended value and presence between the two ends of a transition. */
export interface TransitionPlacement<T> {
	value: T;
	presence: number;
}

/**
 * Places an item that either end lists: the start's or end's own while one
 * end omits it, and blended by the update stage while both list it.
 */
export function blendTransition<T>(
	start: T | undefined,
	end: T | undefined,
	stages: LegendStages | undefined,
	blend: (a: T, b: T, t: number) => T,
): TransitionPlacement<T> | undefined {
	if (start && end) {
		if (!stages) return { value: start, presence: 1 };
		const t = stages.update;
		if (t <= 0) return { value: start, presence: 1 };
		if (t >= 1) return { value: end, presence: 1 };
		return { value: blend(start, end, t), presence: 1 };
	}
	if (start) {
		return { value: start, presence: stages ? 1 - stages.exit : 1 };
	}
	if (end) return { value: end, presence: stages ? stages.enter : 1 };
	return undefined;
}

/** How present a title is between two ends, fading with a key's exit or enter. */
export function titlePresence(
	startShown: boolean,
	endShown: boolean,
	stages: LegendStages | undefined,
): number {
	if (startShown === endShown) return startShown ? 1 : 0;
	if (!stages) return startShown ? 1 : 0;
	return startShown ? 1 - stages.exit : stages.enter;
}

/** Updates a guide node in place, or creates it when it does not exist yet. */
export function writeOrCreate<P extends object>(
	node: SceneNode<P> | undefined,
	next: Partial<P>,
	create: (props: P) => SceneNode<P>,
): SceneNode<P> {
	if (node) {
		write(node, next);
		return node;
	}
	return create(next as P);
}
