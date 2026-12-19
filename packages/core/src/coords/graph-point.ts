/**
 * `graphPoint`: a dot that rides the graph `y = f(x)`, placed by `x` and,
 * when `x` is a writable track, dragged along the graph (and stepped by the
 * arrow keys) in data units.
 */

import type { Point } from "../geometry/index.js";
import type { DraggableProps, DragParam } from "../interact/drag.js";
import { draggable } from "../interact/drag.js";
import { graphParam } from "../interact/param.js";
import type { Readable } from "../reactive/index.js";
import type { CompositeContext } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import type { PropsDescriptor, SceneNode } from "../scene/types.js";
import type { DotProps } from "../shapes/dot.js";
import { dot } from "../shapes/dot.js";
import {
	forwardedProps,
	forwardHandlers,
	forwardProps,
	rawProp,
} from "../shapes/forward.js";
import type { Vec2 } from "../spec/layout.js";
import { UP } from "../spec/layout.js";
import { roles } from "../themes/roles.js";
import type { StepSource } from "../tween/target.js";
import { isTrack } from "../tween/track.js";
import type { CoordinateSystem } from "./coords.js";
import { requireCoords } from "./coords.js";
import { needsRebuild } from "./function-graph.js";
import type { LabelContent } from "./label-content.js";
import { labelSlot } from "./label-content.js";

const DEFAULT_LABEL_FONT_SIZE = 0.3;
const DEFAULT_LABEL_GAP = 0.12;
/** The arrow-key step of a graph point with a range and no step: this fraction of the range. */
const KEY_STEPS_PER_RANGE = 20;

/**
 * Props for {@link graphPoint}. Style props apply to the dot.
 *
 * @category Coordinate systems & graphs
 */
export interface GraphPointProps
	extends Omit<DotProps, "center" | "x" | "y" | "label"> {
	/** The graph `y = f(x)`, in data units. */
	of: (x: number) => number;
	/**
	 * Where the point sits along the graph, an `x` in data units. Give a
	 * writable track and the point can be dragged: dragging writes `x`.
	 */
	x: number;
	/**
	 * Keep `x` within `[min, max]` while dragging or stepping by key, in data
	 * units. Without it the point takes the `range` of its track.
	 */
	range?: [number, number];
	/**
	 * Snap `x` to `range[0] + k * step` (to `k * step` without a range) while
	 * dragging, and move it by this much per arrow key, in data units. Without
	 * it the point takes the `step` of its track.
	 */
	step?: number;
	/**
	 * Whether the point can be dragged and stepped by key. It never can when
	 * `x` is not a writable track.
	 * @default true
	 */
	draggable?: boolean;
	/**
	 * A caption beside the point: plain text, or a scene node such as a
	 * `mathTex`. Text also names the point for keyboard and screen readers.
	 */
	label?: LabelContent;
	/**
	 * Which side of the point the caption sits on.
	 * @default UP
	 */
	labelDirection?: Vec2;
	/**
	 * Caption font size when it is text.
	 * @default 0.3
	 */
	labelFontSize?: number;
	/**
	 * Gap between the point and the caption.
	 * @default 0.12
	 */
	labelGap?: number;
}

/** What a graph point keeps between updates. */
interface GraphPointState {
	coords: CoordinateSystem;
	/** The track dragging writes, and the behaviour made for it. */
	cell: Readable<number> | undefined;
	bag: DraggableProps | null;
}

const states = new WeakMap<object, GraphPointState>();

/** Forwarded to the dot as they are: everything it takes but what the point places itself. */
const OWN = [
	"center",
	"x",
	"y",
	"label",
	"drag",
	"keyboard",
	"cursor",
] as const;

/**
 * The drag projection of a graph point: the pointer is read in the units the
 * dot is placed in (scene units), `x` is a data value, and the point is
 * `(x, f(x))` carried through the system.
 */
function sceneParam(
	ctx: CompositeContext<GraphPointProps>,
	state: GraphPointState,
): DragParam<number> {
	const current = () => {
		const { of, range, step } = ctx.props;
		return graphParam(of, { range, step });
	};
	return {
		toValue: (at, drag) =>
			current().toValue({ x: state.coords.pointToCoords(at).x, y: 0 }, drag),
		toPoint: (value) => {
			const point = current().toPoint(value);
			return state.coords.coordsToPoint(point.x, point.y);
		},
		get step(): StepSource | undefined {
			const { range, step } = ctx.props;
			if (step !== undefined && step > 0) return step;
			return range
				? Math.abs(range[1] - range[0]) / KEY_STEPS_PER_RANGE
				: undefined;
		},
		nudge: (value, direction, amount) => {
			// The key points in scene units: which way is that along x? (An axis
			// can run backwards.) Keys across x fall back to up and down.
			const { coords } = state;
			const here = current().toPoint(value);
			const at = coords.coordsToPoint(here.x, here.y);
			const ahead = coords.pointToCoords({
				x: at.x + direction.x,
				y: at.y + direction.y,
			});
			const along = ahead.x - value;
			const inData =
				Math.abs(along) > 1e-9 * (Math.abs(value) + 1)
					? { x: Math.sign(along), y: 0 }
					: { x: 0, y: direction.y };
			return current().nudge?.(value, inData, amount) ?? value;
		},
	};
}

function build(ctx: CompositeContext<GraphPointProps>): SceneNode[] {
	const props = ctx.props;
	const coords = requireCoords(ctx, "GraphPoint");
	const x = props.x;
	const y = Number.isFinite(x) ? props.of(x) : Number.NaN;
	const shown = Number.isFinite(x) && Number.isFinite(y);
	const center: Point | null = shown ? coords.coordsToPoint(x, y) : null;

	let state = states.get(ctx.node);
	const marker = ctx.list("dot", center ? ["dot"] : [], {
		create: () => {
			const node = dot.create({});
			forwardProps(
				ctx,
				node,
				(Object.keys(forwarded) as (keyof GraphPointProps)[]).filter(
					(key) => !(OWN as readonly string[]).includes(key as string),
				),
			);
			return node;
		},
	});
	if (!state) {
		state = { coords, cell: undefined, bag: null };
		states.set(ctx.node, state);
	}
	state.coords = coords;

	const target = marker[0] as SceneNode<Record<string, unknown>> | undefined;
	if (target && center) {
		target.set("center", center);
		target.set(
			"label",
			typeof props.label === "string" ? props.label : "Point on the graph",
		);
		const source = ctx.node.boundSource("x");
		const writable = props.draggable !== false && isTrack(source);
		const cell = writable ? (source as Readable<number>) : undefined;
		if (cell !== state.cell || (cell && !state.bag)) {
			state.cell = cell;
			state.bag = cell
				? draggable(cell as never, { param: sceneParam(ctx, state) })
				: null;
			target.update({
				drag: state.bag?.drag,
				keyboard: state.bag?.keyboard,
				cursor: state.bag?.cursor,
			});
		}
	} else if (state) {
		// A new dot is made after a gap in the graph: it gets its behaviour again.
		state.bag = null;
		state.cell = undefined;
	}

	const caption = labelSlot(ctx, center ? props.label : undefined, {
		slot: "label",
		reason: "label",
		anchor: {
			at: center ?? { x: 0, y: 0 },
			direction: props.labelDirection ?? UP,
			gap: (props.labelGap ?? DEFAULT_LABEL_GAP) + (props.radius ?? 0.09),
		},
		style: {
			fontSize: props.labelFontSize ?? DEFAULT_LABEL_FONT_SIZE,
			color: roles.foreground,
		},
		bindings: {
			zIndex: rawProp(ctx, "zIndex"),
			opacity: rawProp(ctx, "opacity"),
		},
	});
	return [...marker, ...caption];
}

const forwarded = forwardedProps(dot.descriptor, [...OWN] as never) as object;

/**
 * A dot riding the graph `y = f(x)`, at `x`. Give `x` a writable track and
 * dragging the dot writes `x` (the point follows the graph however the
 * pointer wanders), and the arrow keys step it, in data units: `range` keeps
 * it within limits and `step` snaps it. Hidden where `f(x)` is not a number.
 * `label` is a caption beside it, as text or a scene node.
 *
 * @example
 * ```ts
 * import { axes, createScene, functionGraph, graphPoint, track } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const x = track(1);
 * const f = (t: number) => t * t;
 * scene.add(
 * 	axes.create({
 * 		xRange: [-3, 3, 1],
 * 		yRange: [0, 9, 3],
 * 		width: 6,
 * 		height: 4,
 * 		children: [
 * 			functionGraph.create({ function: f }),
 * 			graphPoint.create({ of: f, x, range: [-3, 3], step: 0.1, label: "P" }),
 * 		],
 * 	}),
 * );
 * ```
 *
 * @see {@link graphParam}
 * @see {@link tangent}
 * @category Coordinate systems & graphs
 */
export const graphPoint = defineComposite<GraphPointProps>({
	name: "GraphPoint",
	props: {
		...(forwarded as PropsDescriptor<Omit<GraphPointProps, "of">>),
		of: { invalidates: Invalidate.UPDATE },
		x: { invalidates: Invalidate.UPDATE },
		range: { invalidates: Invalidate.UPDATE },
		step: { invalidates: Invalidate.UPDATE },
		draggable: { default: true, invalidates: Invalidate.UPDATE },
		label: { invalidates: Invalidate.UPDATE },
		labelDirection: { invalidates: Invalidate.UPDATE },
		labelFontSize: {
			default: DEFAULT_LABEL_FONT_SIZE,
			invalidates: Invalidate.UPDATE,
		},
		labelGap: { default: DEFAULT_LABEL_GAP, invalidates: Invalidate.UPDATE },
	} as PropsDescriptor<GraphPointProps>,
	setup: build,
	update: (changed, ctx) => {
		for (const node of ctx.node.children) forwardHandlers(changed, ctx, node);
		return needsRebuild(changed) ? build(ctx) : undefined;
	},
});
