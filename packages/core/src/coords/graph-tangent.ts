/**
 * `tangent`: the tangent to a graph `y = f(x)` or to a parametric curve, in
 * data units, drawn as a segment or as a line that runs to the edge of the
 * area it is clipped to, and the slope it reads off.
 */

import type { Point } from "../geometry/index.js";
import type { Readable, Track } from "../reactive/index.js";
import { track } from "../reactive/index.js";
import type { CompositeContext } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { ShapeProps } from "../scene/shape.js";
import { shapeProps } from "../scene/shape.js";
import type { SceneNode } from "../scene/types.js";
import {
	forwardedProps,
	forwardHandlers,
	forwardProps,
	rawProp,
	shapeKeysWithout,
} from "../shapes/forward.js";
import { line } from "../shapes/line.js";
import { roles } from "../themes/roles.js";
import type { CoordinateSystem } from "./coords.js";
import { requireCoords } from "./coords.js";
import { needsRebuild } from "./function-graph.js";
import type { LabelContent } from "./label-content.js";
import { labelSlot } from "./label-content.js";
import {
	labelDirectionInside,
	reachOfLine,
	visibleAreas,
} from "./line-reach.js";

const DEFAULT_LABEL_FONT_SIZE = 0.3;
const DEFAULT_LABEL_GAP = 0.14;
/** Half-width of the difference, as a fraction of the x extent (or of the parameter's size). */
const DEFAULT_STEP = 1e-4;

/**
 * The slope `f` has at `x`, by a central difference of half-width `h`
 * (`(f(x + h) - f(x - h)) / 2h`), in data units. `NaN` where `f` is not
 * defined on either side, or `h` is not positive.
 *
 * @example
 * ```ts
 * import { derivative } from "@sophistry/core";
 *
 * derivative((x) => x * x, 3, 1e-4); // 6
 * ```
 *
 * @param f - The function, in data units.
 * @param x - Where to read the slope.
 * @param h - Half-width of the difference.
 * @returns The slope.
 *
 * @category Coordinate systems & graphs
 */
export function derivative(
	f: (x: number) => number,
	x: number,
	h: number,
): number {
	if (!(h > 0)) return Number.NaN;
	return (f(x + h) - f(x - h)) / (2 * h);
}

/** A point on a graph and the way it heads, in data units, with the slope that reads off. */
interface Tangency {
	point: Point;
	direction: Point;
	slope: number;
}

/**
 * Props for {@link tangent}. Style props apply to the line.
 *
 * @category Coordinate systems & graphs
 */
export interface TangentProps extends Omit<ShapeProps, "label"> {
	/** The graph `y = f(x)`, in data units. Give this or `curve`. */
	of?: (x: number) => number;
	/**
	 * Or a parametric curve `t => { x, y }`, in data units, which may turn
	 * back or run vertical. Give this or `of`.
	 */
	curve?: (t: number) => Point;
	/** Where it touches: an `x` for `of`, a parameter `t` for `curve`. */
	at: number;
	/**
	 * Length of the segment, centred on the point, in scene units. Omitted, the
	 * tangent is a line that runs to the edge of the area it is clipped to (an
	 * axes' plotting area, a clipping group, else the stage).
	 */
	length?: number;
	/**
	 * Half-width of the central difference, in units of `x` (or `t`). Defaults
	 * to 1e-4 of the x extent (or of the parameter, at least 1e-4).
	 */
	step?: number;
	/**
	 * Drawn beside the end where the tangent leaves its clip area (or the end
	 * of its segment): plain text, or a scene node such as a `mathTex`.
	 */
	label?: LabelContent;
	/**
	 * Which end carries the label.
	 * @default "end"
	 */
	labelAt?: "start" | "end";
	/**
	 * Label font size when it is text.
	 * @default 0.3
	 */
	labelFontSize?: number;
	/**
	 * Gap between the line's end and the label.
	 * @default 0.14
	 */
	labelGap?: number;
}

/** The tangency at `props.at`, or `null` where there is none (undefined point, undefined slope). */
function tangencyOf(
	props: Readonly<TangentProps>,
	coords: CoordinateSystem,
): Tangency | null {
	const at = props.at;
	if (!Number.isFinite(at)) return null;
	const xSpan = Math.abs(coords.xRange()[1] - coords.xRange()[0]);
	if (props.of) {
		const f = props.of;
		const h = props.step ?? xSpan * DEFAULT_STEP;
		const y = f(at);
		const slope = derivative(f, at, h);
		if (!Number.isFinite(y) || !Number.isFinite(slope)) return null;
		return { point: { x: at, y }, direction: { x: 1, y: slope }, slope };
	}
	if (props.curve) {
		const curve = props.curve;
		const h = props.step ?? DEFAULT_STEP * Math.max(1, Math.abs(at));
		const point = curve(at);
		const before = curve(at - h);
		const after = curve(at + h);
		const dx = (after.x - before.x) / (2 * h);
		const dy = (after.y - before.y) / (2 * h);
		if (![point.x, point.y, dx, dy].every(Number.isFinite)) return null;
		if (dx === 0 && dy === 0) return null;
		// A vertical tangent has no finite slope but still a direction; a
		// difference of equal values (a turning point of x) is as good as zero.
		const vertical = Math.abs(dx) <= 1e-9 * Math.hypot(dx, dy);
		const slope = vertical ? (dy > 0 ? Infinity : -Infinity) : dy / dx;
		return { point, direction: { x: dx, y: dy }, slope };
	}
	return null;
}

/**
 * The tangency's way in scene units: the data direction carried through the
 * system a small step from the point, so it is exact on a log axis too.
 */
function sceneDirection(
	coords: CoordinateSystem,
	found: Tangency,
): Point | null {
	const xSpan = Math.abs(coords.xRange()[1] - coords.xRange()[0]) || 1;
	const ySpan = Math.abs(coords.yRange()[1] - coords.yRange()[0]) || 1;
	const along = Math.max(
		Math.abs(found.direction.x) / xSpan,
		Math.abs(found.direction.y) / ySpan,
	);
	const scale = 1e-4 / along;
	const { point, direction } = found;
	const from = coords.coordsToPoint(point.x, point.y);
	const to = coords.coordsToPoint(
		point.x + direction.x * scale,
		point.y + direction.y * scale,
	);
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const length = Math.hypot(dx, dy);
	return length > 0 && Number.isFinite(length)
		? { x: dx / length, y: dy / length }
		: null;
}

/** The slope track of each tangent node. */
const slopes = new WeakMap<object, Track<number>>();

/**
 * The slope a {@link tangent} reads off, in data units, as a `Readable` that
 * follows the node: `NaN` where it draws nothing, `Infinity` or `-Infinity`
 * for a vertical tangent of a parametric curve. Brings the node up to date
 * first, so it works as soon as the node exists.
 *
 * @example
 * ```ts
 * import { axes, createScene, tangent, tangentSlope, track } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const x = track(1);
 * const touch = tangent.create({ of: (t) => t * t, at: x });
 * scene.add(
 * 	axes.create({ xRange: [-3, 3], yRange: [-1, 9], width: 6, height: 5, children: [touch] }),
 * );
 * tangentSlope(touch).peek(); // 2
 * x.set(2);
 * ```
 *
 * @param node - A node made by {@link tangent}.
 * @returns Its slope.
 *
 * @category Coordinate systems & graphs
 */
export function tangentSlope(node: SceneNode): Readable<number> {
	(node as { refresh?(): void }).refresh?.();
	const found = slopes.get(node);
	if (!found) throw new TypeError("tangentSlope needs a node made by tangent.");
	return found;
}

const FORWARDED = shapeKeysWithout(["label"]);

function unitOf(from: Point, to: Point): Point | null {
	const length = Math.hypot(to.x - from.x, to.y - from.y);
	return length > 0
		? { x: (to.x - from.x) / length, y: (to.y - from.y) / length }
		: null;
}

function build(ctx: CompositeContext<TangentProps>): SceneNode[] {
	const props = ctx.props;
	const coords = requireCoords(ctx, "Tangent");
	const found = tangencyOf(props, coords);
	let slope = slopes.get(ctx.node);
	if (!slope) {
		slope = track(Number.NaN);
		slopes.set(ctx.node, slope);
	}
	slope.set(found ? found.slope : Number.NaN);

	const heading = found ? sceneDirection(coords, found) : null;
	const touch =
		found && heading
			? coords.coordsToPoint(found.point.x, found.point.y)
			: null;
	let ends: { from: Point; to: Point } | null = null;
	const areas =
		touch && props.length === undefined ? visibleAreas(ctx, "label") : [];
	if (touch && heading) {
		ends =
			props.length === undefined
				? reachOfLine({ through: touch, direction: heading }, areas)
				: {
						from: {
							x: touch.x - (heading.x * props.length) / 2,
							y: touch.y - (heading.y * props.length) / 2,
						},
						to: {
							x: touch.x + (heading.x * props.length) / 2,
							y: touch.y + (heading.y * props.length) / 2,
						},
					};
	}

	const drawn = ctx.list("line", ends ? ["line"] : [], {
		create: () => {
			const node = line.create({});
			forwardProps(ctx, node, FORWARDED);
			return node;
		},
	});
	for (const node of drawn) {
		const target = node as SceneNode<Record<string, unknown>>;
		// Both ends are known: the line is exactly as long as the clip lets it be.
		target.update({ from: ends?.from, to: ends?.to });
	}

	const atStart = props.labelAt === "start";
	const outward = ends ? unitOf(ends.from, ends.to) : null;
	const label = labelSlot(ctx, ends && outward ? props.label : undefined, {
		slot: "label",
		reason: "label",
		anchor: {
			at: (atStart ? ends?.from : ends?.to) ?? { x: 0, y: 0 },
			// To the clip edge the label sits inside it (beyond, it would be cut
			// off); a segment's label sits past its end.
			direction:
				ends && props.length === undefined
					? (labelDirectionInside(ends, atStart, areas) ?? undefined)
					: outward
						? atStart
							? { x: -outward.x, y: -outward.y }
							: outward
						: undefined,
			gap: props.labelGap ?? DEFAULT_LABEL_GAP,
		},
		style: {
			fontSize: props.labelFontSize ?? DEFAULT_LABEL_FONT_SIZE,
			color: roles.foreground,
		},
		bindings: {
			zIndex: rawProp(ctx, "zIndex"),
			opacity: rawProp(ctx, "opacity"),
			progress: rawProp(ctx, "progress"),
		},
	});
	return [...drawn, ...label];
}

/**
 * The tangent to a graph at a point, in data units. `of` is `y = f(x)` and
 * `at` the `x`; or `curve` is a parametric curve and `at` its parameter `t`,
 * which also draws vertical tangents. With no `length` the tangent is a line
 * that runs to the edge of the area it is clipped to (the plotting area of
 * the axes it is in), so it never overruns a neighbouring panel; with one
 * it is a segment of that many scene units centred on the point. `label` is
 * placed at the end where it leaves.
 *
 * It draws nothing where the point or the slope is not a finite number
 * (`NaN`, a cusp, a vertical tangent of `of`). {@link tangentSlope} reads
 * the slope off the node.
 *
 * @example
 * ```ts
 * import { axes, createScene, functionGraph, tangent, track } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const x = track(0.5);
 * scene.add(
 * 	axes.create({
 * 		xRange: [-3, 3, 1],
 * 		yRange: [-2, 2, 1],
 * 		width: 6,
 * 		height: 4,
 * 		children: [
 * 			functionGraph.create({ function: Math.sin }),
 * 			tangent.create({ of: Math.sin, at: x, label: "tangent" }),
 * 		],
 * 	}),
 * );
 * ```
 *
 * @see {@link secantSlopeGroup}
 * @see {@link tangentSlope}
 * @category Coordinate systems & graphs
 */
export const tangent = defineComposite<TangentProps>({
	name: "Tangent",
	props: {
		...forwardedProps(shapeProps, ["label"]),
		of: { invalidates: Invalidate.UPDATE },
		curve: { invalidates: Invalidate.UPDATE },
		at: { invalidates: Invalidate.UPDATE },
		length: { invalidates: Invalidate.UPDATE },
		step: { invalidates: Invalidate.UPDATE },
		label: { invalidates: Invalidate.UPDATE },
		labelAt: { default: "end", invalidates: Invalidate.UPDATE },
		labelFontSize: {
			default: DEFAULT_LABEL_FONT_SIZE,
			invalidates: Invalidate.UPDATE,
		},
		labelGap: { default: DEFAULT_LABEL_GAP, invalidates: Invalidate.UPDATE },
	},
	setup: build,
	update: (changed, ctx) => {
		for (const node of ctx.node.children) forwardHandlers(changed, ctx, node);
		return needsRebuild(changed) ? build(ctx) : undefined;
	},
});
