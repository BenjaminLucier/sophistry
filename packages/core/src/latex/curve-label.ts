/**
 * `curveLabel`: a formula beside a function graph at one input, pushed off the
 * curve along its normal so it sits next to the line instead of on it.
 */

import { requireCoords } from "../coords/coords.js";
import type { FunctionGraphHandle } from "../coords/function-graph.js";
import { graphHandle } from "../coords/function-graph.js";
import type { Point } from "../geometry/path/types.js";
import type { CompositeContext } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { SceneNode } from "../scene/types.js";
import { SpaceChange } from "../scene/types.js";
import {
	forwardedProps,
	forwardHandlers,
	forwardProps,
} from "../shapes/forward.js";
import { anchorFacing } from "../spec/anchor.js";
import type { TextHalo } from "../spec/bake.js";
import type { MathTexProps } from "./math-tex.js";
import { mathTex } from "./math-tex.js";

/** Half-width of the central difference, as a fraction of the x extent. */
const DEFAULT_STEP = 1e-4;
/** Gap between the curve and the formula, in scene units. */
const DEFAULT_OFFSET = 0.15;
/** The formula's size, in scene units, as for the other labels beside a graph. */
const DEFAULT_FONT_SIZE = 0.3;

/**
 * Props for {@link curveLabel}. Everything {@link mathTex} takes for styling
 * (`color`, `opacity`, ...) applies to the formula; its own
 * placement (`at`, `x`, `y`, `anchor`) is worked out from the graph.
 *
 * @category Coordinate systems & graphs
 */
export interface CurveLabelProps
	extends Omit<MathTexProps, "at" | "x" | "y" | "anchor" | "offset" | "halo"> {
	/**
	 * The graph to label: a `functionGraph`, `parametricGraph` or `polarGraph`
	 * node, or its {@link graphHandle}. Given the node, the label follows it
	 * when its function changes. `undefined` draws nothing, so a `track` that a
	 * `ref` fills in works as the prop.
	 */
	graph: SceneNode | FunctionGraphHandle | undefined;
	/**
	 * Where on the graph: the input in data units (`x` of a function graph,
	 * `t` of a parametric one, `θ` of a polar one).
	 */
	x: number;
	/**
	 * Which side of the curve the formula sits on: `"above"` is towards the
	 * top of the plot, `"below"` towards the bottom, whichever way the curve
	 * runs.
	 * @default "above"
	 */
	side?: "above" | "below";
	/**
	 * The formula's size, in scene units.
	 * @default 0.3
	 */
	fontSize?: number;
	/**
	 * Gap between the curve and the formula's nearest edge, in scene units,
	 * along the curve's normal.
	 * @default 0.15
	 */
	offset?: number;
	/**
	 * Half-width of the central difference that finds the curve's direction,
	 * in units of the input. Defaults to 1e-4 of the plot's x extent.
	 */
	step?: number;
	/**
	 * A soft outline in the background colour behind the glyphs, so the
	 * formula reads over the curve and grid lines; `false` for none, or
	 * `{ color, width }`.
	 * @default true
	 */
	halo?: boolean | TextHalo;
}

/** What the label places itself, so it is not forwarded as it is. */
const OWN = ["at", "x", "y", "anchor", "offset", "halo", "fontSize"] as const;

const forwarded = forwardedProps(mathTex.descriptor, OWN);

function isNode(graph: CurveLabelProps["graph"]): graph is SceneNode {
	return (
		graph !== undefined && typeof (graph as SceneNode).readable === "function"
	);
}

/** The curve point at `x` and the unit normal on the chosen side, in scene units; null where it is undefined. */
function placement(
	ctx: CompositeContext<CurveLabelProps>,
): { at: Point; normal: Point } | null {
	const props = ctx.props;
	const coords = requireCoords(ctx, "CurveLabel");
	if (!props.graph) return null;
	const handle = isNode(props.graph) ? graphHandle(props.graph) : props.graph;
	const x = props.x;
	if (!Number.isFinite(x)) return null;
	const at = handle.pointAt(x);
	if (!Number.isFinite(at.x) || !Number.isFinite(at.y)) return null;
	const span = Math.abs(coords.xRange()[1] - coords.xRange()[0]) || 1;
	const h = props.step ?? span * DEFAULT_STEP;
	const before = handle.pointAt(x - h);
	const after = handle.pointAt(x + h);
	const usable = (p: Point) => Number.isFinite(p.x) && Number.isFinite(p.y);
	const from = usable(before) ? before : at;
	const to = usable(after) ? after : at;
	let dx = to.x - from.x;
	let dy = to.y - from.y;
	const length = Math.hypot(dx, dy);
	if (!(length > 0)) return null;
	dx /= length;
	dy /= length;
	// The tangent runs rightwards, so its left-hand normal points along +y.
	if (dx < 0) {
		dx = -dx;
		dy = -dy;
	}
	const up = ctx.space(SpaceChange.Y_UP).yUp;
	const sign = (props.side === "below") === up ? -1 : 1;
	return { at, normal: { x: -dy * sign, y: dx * sign } };
}

/** The graph node the label currently follows, and how it stops following. */
const followed = new WeakMap<object, { graph: SceneNode; stop: () => void }>();

/** Reruns the label when the followed graph's function changes. */
function follow(ctx: CompositeContext<CurveLabelProps>): void {
	const graph = isNode(ctx.props.graph) ? ctx.props.graph : null;
	const current = followed.get(ctx.node);
	if (current?.graph === graph) return;
	current?.stop();
	followed.delete(ctx.node);
	if (!graph) return;
	const stops = ["function", "step", "domain"].map((key) =>
		(graph as SceneNode<Record<string, unknown>>)
			.readable(key)
			.subscribe(() => ctx.invalidate("graph")),
	);
	const stop = () => {
		for (const end of stops) end();
	};
	followed.set(ctx.node, { graph, stop });
	ctx.onDispose(stop);
}

function build(ctx: CompositeContext<CurveLabelProps>): SceneNode[] {
	follow(ctx);
	const props = ctx.props;
	const found = placement(ctx);
	const [label] = ctx.list("label", found ? ["label"] : [], {
		create: () => {
			const node = mathTex.create({ tex: "" });
			forwardProps(
				ctx,
				node,
				Object.keys(forwarded) as (keyof CurveLabelProps)[],
			);
			return node;
		},
	});
	if (label && found) {
		const gap = props.offset ?? DEFAULT_OFFSET;
		// An anchor and an offset are y up on screen.
		const up = ctx.space(SpaceChange.Y_UP).yUp ? 1 : -1;
		const normal = { x: found.normal.x, y: up * found.normal.y };
		(label as SceneNode<MathTexProps>).update({
			at: found.at,
			anchor: anchorFacing(normal),
			offset: { x: normal.x * gap, y: normal.y * gap },
			halo: props.halo ?? true,
			fontSize: props.fontSize ?? DEFAULT_FONT_SIZE,
		});
	}
	return label ? [label] : [];
}

/**
 * A formula beside a graph at one input, placed on the curve and pushed off
 * along the normal by `offset`, on `side` of it. The formula carries a
 * background halo by default so it stays readable over grid lines. It follows
 * `x` and the graph: a new `x`, function or axis range moves it; nothing is
 * drawn where the graph is undefined at `x`. Put it inside the same coordinate
 * system as the graph.
 *
 * @example
 * ```ts
 * import { axes, createScene, functionGraph, track } from "@sophistry/core";
 * import { curveLabel } from "@sophistry/core/latex";
 *
 * const scene = createScene({ host: document.body });
 * const x = track(1);
 * const parabola = functionGraph.create({ function: (t) => t * t });
 * scene.add(
 * 	axes.create({
 * 		xRange: [-3, 3, 1],
 * 		yRange: [-1, 9, 1],
 * 		width: 6,
 * 		height: 5,
 * 		children: [
 * 			parabola,
 * 			curveLabel.create({ graph: parabola, x, tex: "f(x) = x^2", side: "below" }),
 * 		],
 * 	}),
 * );
 * ```
 *
 * @see {@link graphHandle}
 * @category Text and formulas
 */
export const curveLabel = defineComposite<CurveLabelProps>({
	name: "CurveLabel",
	props: {
		...forwarded,
		graph: { invalidates: Invalidate.UPDATE },
		x: { invalidates: Invalidate.UPDATE },
		side: { default: "above", invalidates: Invalidate.UPDATE },
		offset: { default: DEFAULT_OFFSET, invalidates: Invalidate.UPDATE },
		step: { invalidates: Invalidate.UPDATE },
		halo: { default: true, invalidates: Invalidate.UPDATE },
		fontSize: { default: DEFAULT_FONT_SIZE, invalidates: Invalidate.UPDATE },
	},
	setup: build,
	update: (changed, ctx) => {
		for (const node of ctx.node.children) forwardHandlers(changed, ctx, node);
		return build(ctx);
	},
});
