/**
 * `labeledLine`: a `line` (a segment, or a line through a point that runs to
 * the edge of its clip area) with a label where it leaves that area.
 */

import type { Point } from "../geometry/index.js";
import type { CompositeContext } from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import { shapeProps } from "../scene/shape.js";
import type { PropsDescriptor, SceneNode } from "../scene/types.js";
import {
	forwardedProps,
	forwardHandlers,
	forwardProps,
	rawProp,
	shapeKeysWithout,
} from "../shapes/forward.js";
import type { LineProps } from "../shapes/line.js";
import { line, mapLineProps } from "../shapes/line.js";
import { definesLine, resolveLine } from "../shapes/line-extent.js";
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

/**
 * Props for {@link labeledLine}: everything a `line` takes, and the label.
 *
 * @category Shapes
 */
export interface LabeledLineProps extends Omit<LineProps, "label"> {
	/**
	 * Drawn beside the end where the line leaves its clip area: plain text, or
	 * a scene node such as `mathTex.create({ tex: "y = 2x" })`.
	 */
	label?: LabelContent;
	/**
	 * Which end carries the label: `"end"` (where the line heads along its
	 * direction, or at `to`) or `"start"`.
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

/** The line's own props, passed to the line it draws. */
const LINE_KEYS = [
	"from",
	"to",
	"through",
	"direction",
	"slope",
	"intercept",
	"equation",
] as const;

const FORWARDED = shapeKeysWithout(["label"]);

function unit(from: Point, to: Point): Point | null {
	const length = Math.hypot(to.x - from.x, to.y - from.y);
	return length > 0
		? { x: (to.x - from.x) / length, y: (to.y - from.y) / length }
		: null;
}

function build(ctx: CompositeContext<LabeledLineProps>): SceneNode[] {
	const props = ctx.props;
	const areas = visibleAreas(ctx, "label");
	const named = definesLine(props) ? resolveLine(props) : null;
	const ends = named
		? reachOfLine(named, areas)
		: props.from && props.to
			? { from: props.from, to: props.to }
			: null;

	const drawn = ctx.list("line", ["line"], {
		create: () => {
			const node = line.create({});
			forwardProps(ctx, node, FORWARDED);
			return node;
		},
	});
	for (const node of drawn) {
		const target = node as SceneNode<Record<string, unknown>>;
		for (const key of LINE_KEYS) target.set(key, props[key]);
	}

	const atStart = props.labelAt === "start";
	const heading = ends ? unit(ends.from, ends.to) : null;
	const label = labelSlot(ctx, ends && heading ? props.label : undefined, {
		slot: "label",
		reason: "label",
		anchor: {
			at: (atStart ? ends?.from : ends?.to) ?? { x: 0, y: 0 },
			// Inside the area: a label beyond its edge would be clipped away.
			direction: ends
				? (labelDirectionInside(ends, atStart, areas) ?? undefined)
				: undefined,
			gap: props.labelGap ?? DEFAULT_LABEL_GAP,
		},
		style: {
			fontSize: props.labelFontSize ?? DEFAULT_LABEL_FONT_SIZE,
			color: ctx.theme.palette.foreground,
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
 * A line with a label where it leaves its clip area. It takes everything a
 * {@link line} does: `from`/`to`, or a line `through` a point (with
 * `direction`, or two points), `slope` and `intercept`, or an `equation`; a
 * line that is not a segment runs to the edge of the area it is clipped to
 * and the label sits just past that end.
 *
 * `label` is plain text, or a scene node (a `mathTex`) that is placed once
 * its size is known.
 *
 * @example
 * ```ts
 * import { axes, createScene, labeledLine } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.add(
 * 	axes.create({
 * 		xRange: [-3, 3, 1],
 * 		yRange: [-3, 3, 1],
 * 		width: 6,
 * 		height: 6,
 * 		children: [labeledLine.create({ slope: 0.5, intercept: 1, label: "y = x/2 + 1" })],
 * 	}),
 * );
 * ```
 *
 * @see {@link line}
 * @category Shapes
 */
export const labeledLine = defineComposite<LabeledLineProps>({
	name: "LabeledLine",
	props: {
		...forwardedProps(shapeProps, ["label"]),
		from: { invalidates: Invalidate.UPDATE },
		to: { invalidates: Invalidate.UPDATE },
		through: { invalidates: Invalidate.UPDATE, elements: true },
		direction: { invalidates: Invalidate.UPDATE },
		slope: { invalidates: Invalidate.UPDATE },
		intercept: { invalidates: Invalidate.UPDATE },
		equation: { invalidates: Invalidate.UPDATE },
		label: { invalidates: Invalidate.UPDATE },
		labelAt: { default: "end", invalidates: Invalidate.UPDATE },
		labelFontSize: {
			default: DEFAULT_LABEL_FONT_SIZE,
			invalidates: Invalidate.UPDATE,
		},
		labelGap: { default: DEFAULT_LABEL_GAP, invalidates: Invalidate.UPDATE },
	} as PropsDescriptor<LabeledLineProps>,
	positions: mapLineProps,
	setup: build,
	update: (changed, ctx) => {
		for (const node of ctx.node.children) forwardHandlers(changed, ctx, node);
		return needsRebuild(changed) ? build(ctx) : undefined;
	},
});
