/**
 * Placing a label by one point of its box: which point sits on a position
 * (`anchor`), how far it stands off it (`offset`), and how it is kept on the
 * stage (`keepInside`). Pure maths over `Bounds`, shared by `text` and
 * `mathTex`; y is up throughout, so "top" is the larger y.
 */

import type { Bounds, Point } from "../geometry/index.js";
import type { ClipRegion } from "./types.js";

/**
 * Which point of a label's box sits on its position: the middle of an edge
 * (`"left"`, `"right"`, `"top"`, `"bottom"`), a corner (`"top-left"`, ...) or
 * the middle of the box (`"center"`).
 *
 * @category Text & numbers
 */
export type TextAnchor =
	| "center"
	| "left"
	| "right"
	| "top"
	| "bottom"
	| "top-left"
	| "top-right"
	| "bottom-left"
	| "bottom-right";

/**
 * Every {@link TextAnchor}, in a fixed order.
 *
 * @category Text & numbers
 */
export const TEXT_ANCHORS: readonly TextAnchor[] = Object.freeze([
	"center",
	"left",
	"right",
	"top",
	"bottom",
	"top-left",
	"top-right",
	"bottom-left",
	"bottom-right",
]);

/**
 * How far a label stands off its position: a number is a gap in scene units
 * away from the position, in the direction its anchor names; a vector is a
 * plain displacement.
 *
 * @category Text & numbers
 */
export type TextOffset = number | Point;

/**
 * Keeps a label inside the stage, or inside the nearest clip area when it has
 * one.
 *
 * @category Text & numbers
 */
export interface KeepInside {
	/**
	 * Room to leave between the label and the edge, in scene units.
	 * @default 0
	 */
	padding?: number;
}

/**
 * The anchor's point on a box, as fractions of it: `x` 0 at the left edge to 1
 * at the right, `y` 0 at the bottom edge to 1 at the top.
 *
 * @param anchor - The anchor.
 * @returns The fractions.
 *
 * @category Text & numbers
 */
export function anchorFractions(anchor: TextAnchor): Point {
	const left = anchor === "left" || anchor.endsWith("-left");
	const right = anchor === "right" || anchor.endsWith("-right");
	const top = anchor === "top" || anchor.startsWith("top-");
	const bottom = anchor === "bottom" || anchor.startsWith("bottom-");
	return {
		x: left ? 0 : right ? 1 : 0.5,
		y: bottom ? 0 : top ? 1 : 0.5,
	};
}

/**
 * The canvas `textAlign` and `textBaseline` that put a text's anchor point on
 * its position.
 *
 * @param anchor - The anchor.
 * @returns The alignment and baseline.
 *
 * @category Text & numbers
 */
export function anchorAlignment(anchor: TextAnchor): {
	align: CanvasTextAlign;
	baseline: CanvasTextBaseline;
} {
	const { x, y } = anchorFractions(anchor);
	return {
		align: x === 0 ? "left" : x === 1 ? "right" : "center",
		baseline: y === 0 ? "bottom" : y === 1 ? "top" : "middle",
	};
}

/**
 * How far to move a label away from its position: a number is a distance
 * along the direction from the anchor's point into the box (the left anchor
 * pushes the text right, the top-right anchor down and to the left), a vector
 * is used as given. The centre anchor has no direction, so a number moves
 * nothing there.
 *
 * @param anchor - The anchor.
 * @param offset - A gap or a displacement. Omitted, none.
 * @returns The displacement, y up.
 *
 * @category Text & numbers
 */
export function anchorGap(
	anchor: TextAnchor,
	offset: TextOffset | undefined,
): Point {
	if (offset === undefined) return { x: 0, y: 0 };
	if (typeof offset === "object") return { x: offset.x, y: offset.y };
	const { x, y } = anchorFractions(anchor);
	const dx = 1 - 2 * x;
	const dy = 1 - 2 * y;
	const length = Math.hypot(dx, dy);
	if (length === 0) return { x: 0, y: 0 };
	return { x: (dx / length) * offset, y: (dy / length) * offset };
}

/**
 * The anchor of a label that sits beside a position towards `direction`: the
 * point of its box that faces the position (a label above the position is
 * anchored by its `"bottom"`). A component under a quarter of the larger one
 * counts as zero, so a nearly horizontal direction is horizontal; a zero
 * direction gives `"center"`.
 *
 * @param direction - Which way the label lies from the position.
 * @returns The anchor to give the label.
 *
 * @category Text & numbers
 */
export function anchorFacing(direction: Point): TextAnchor {
	const reach = Math.max(Math.abs(direction.x), Math.abs(direction.y));
	const side = (value: number) =>
		Math.abs(value) < reach * 0.25 || reach === 0 ? 0 : Math.sign(value);
	const horizontal = side(direction.x);
	const vertical = side(direction.y);
	const across = horizontal > 0 ? "left" : horizontal < 0 ? "right" : "";
	const along = vertical > 0 ? "bottom" : vertical < 0 ? "top" : "";
	if (across === "" && along === "") return "center";
	if (across === "" || along === "") return (across || along) as TextAnchor;
	return `${along}-${across}` as TextAnchor;
}

/**
 * The translation that puts a box's anchor point `offset` away from `at`.
 *
 * @param box - The box to place, wherever it is now.
 * @param anchor - Which point of it lands on `at`.
 * @param at - The position.
 * @param offset - A gap or a displacement; see {@link anchorGap}.
 * @returns What to add to the box's coordinates.
 *
 * @category Text & numbers
 */
export function anchorShift(
	box: Bounds,
	anchor: TextAnchor,
	at: Point,
	offset?: TextOffset,
): Point {
	const fraction = anchorFractions(anchor);
	const gap = anchorGap(anchor, offset);
	return {
		x: at.x + gap.x - (box.minX + (box.maxX - box.minX) * fraction.x),
		y: at.y + gap.y - (box.minY + (box.maxY - box.minY) * fraction.y),
	};
}

/**
 * The area a label is kept inside: the frame, narrowed to the nearest clip
 * (the last of the enclosing clip regions) when there is one.
 *
 * @param frame - The visible box in scene units.
 * @param clip - The clip regions enclosing the label, outermost first.
 * @returns The area, which may be empty (a clip outside the frame).
 *
 * @category Text & numbers
 */
export function keepInsideRegion(
	frame: Bounds,
	clip: readonly ClipRegion[] | undefined,
): Bounds {
	const nearest = clip?.at(-1);
	if (!nearest) return frame;
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const ring of nearest.rings) {
		for (const point of ring) {
			minX = Math.min(minX, point.x);
			minY = Math.min(minY, point.y);
			maxX = Math.max(maxX, point.x);
			maxY = Math.max(maxY, point.y);
		}
	}
	if (minX > maxX) return frame;
	return { minX, minY, maxX, maxY };
}

/** The shift on one axis that brings `[low, high]` inside `[min, max]`; centres what does not fit. */
function fitAxis(low: number, high: number, min: number, max: number): number {
	if (high - low > max - min) return (min + max) / 2 - (low + high) / 2;
	if (low < min) return min - low;
	if (high > max) return max - high;
	return 0;
}

/**
 * The translation that brings a box back inside a region. A box wider (or
 * taller) than the region is centred on it along that axis, since it cannot
 * be inside. Zero when it already is.
 *
 * @param box - The label's box in scene units.
 * @param region - The area it must stay in; see {@link keepInsideRegion}.
 * @param padding - Room to leave at the edge. Defaults to 0.
 * @returns The shift, in scene units.
 *
 * @category Text & numbers
 */
export function keepInsideShift(
	box: Bounds,
	region: Bounds,
	padding = 0,
): Point {
	return {
		x: fitAxis(
			box.minX,
			box.maxX,
			region.minX + padding,
			region.maxX - padding,
		),
		y: fitAxis(
			box.minY,
			box.maxY,
			region.minY + padding,
			region.maxY - padding,
		),
	};
}

/** The state a label's `keepInside` prop asks for: padding, or null when it is off. */
export function keepInsidePadding(
	keepInside: boolean | KeepInside | undefined,
): number | null {
	if (!keepInside) return null;
	return keepInside === true ? 0 : (keepInside.padding ?? 0);
}
