/**
 * `vennDiagram` and `vennRegion`: two or three sets drawn as circles whose
 * areas are the sets' sizes and whose overlaps are the sets' shared sizes, and
 * boolean regions of them filled exactly.
 */

import type { Circle, Point, VennRegionOp } from "../geometry/index.js";
import { vennRegion as computeRegion, vennLayout } from "../geometry/index.js";
import { track } from "../reactive/index.js";
import { type CompositeContext, defineComposite } from "../scene/composite.js";
import { createContextKey, Invalidate } from "../scene/context.js";
import type { SceneNode } from "../scene/types.js";
import { circle } from "../shapes/circle.js";
import { path } from "../shapes/path.js";
import type { TextAnchor } from "../spec/anchor.js";
import { type ColorSpec, roles } from "../themes/roles.js";
import { type DiagramLabel, labelKind, placeLabel } from "./label.js";

/**
 * One set of a {@link vennDiagram}.
 *
 * @category Diagrams
 */
export interface VennSet {
	/** The set's size: the area its circle has, before the whole diagram is scaled to fit. */
	size: number;
	/**
	 * Names the set in `overlaps` and in a region's `of`. Defaults to `"A"`,
	 * `"B"`, `"C"` by position.
	 */
	name?: string;
	/** Drawn beside the circle: text, or a scene node such as a `mathTex`. */
	label?: DiagramLabel;
	/** The circle's colour. Defaults to `roles.series(i)`. */
	color?: ColorSpec;
}

/**
 * Props for {@link vennDiagram}.
 *
 * @category Diagrams
 */
export interface VennDiagramProps {
	/** One to three sets. */
	sets: readonly VennSet[];
	/**
	 * The area two sets share, by the two names joined with `&` in either order
	 * (`{ "A&B": 0.4 }`), in the same units as the sizes. A pair left out shares
	 * nothing. An overlap is held between zero and the smaller set. See
	 * {@link vennLayout} for what three sets can and cannot match.
	 */
	overlaps?: Readonly<Record<string, number>>;
	/** The middle of the diagram. Defaults to the origin. */
	center?: Point;
	/**
	 * The width the circles are scaled to fit, in scene units.
	 * @default 6
	 */
	width?: number;
	/**
	 * The height the circles are scaled to fit, in scene units.
	 * @default 4
	 */
	height?: number;
	/**
	 * How opaque each circle's fill is.
	 * @default 0.25
	 */
	fillOpacity?: number;
	/** Font size of text labels, in scene units. */
	labelFontSize?: number;
	/** `vennRegion`s to fill parts of the diagram, and anything else drawn over it. */
	children?: readonly SceneNode[];
}

/**
 * What a {@link vennDiagram} tells the regions inside it: its sets' names and
 * its circles in scene units.
 *
 * @category Diagrams
 */
export interface VennContext {
	/** The sets' names, by position. */
	names: readonly string[];
	/** The circles in scene units, by position. */
	circles: readonly Circle[];
}

/**
 * The layout a {@link vennDiagram} provides to its children.
 *
 * @category Diagrams
 */
export const vennContext = createContextKey<VennContext | undefined>("venn");

const DEFAULT_WIDTH = 6;
const DEFAULT_HEIGHT = 4;
const DEFAULT_FILL_OPACITY = 0.25;
const LABEL_GAP = 0.2;

function namesOf(sets: readonly VennSet[]): string[] {
	const names = sets.map((set, i) => set.name ?? String.fromCharCode(65 + i));
	if (new Set(names).size !== names.length) {
		throw new Error(
			`VennDiagram: set names must be distinct, got ${names.join(", ")}`,
		);
	}
	return names;
}

function layoutOf(props: Readonly<VennDiagramProps>): VennContext {
	const sets = props.sets;
	const names = namesOf(sets);
	const overlaps = Object.entries(props.overlaps ?? {}).map(([key, area]) => {
		const [first, second, ...rest] = key.split("&").map((part) => part.trim());
		const a = names.indexOf(first ?? "");
		const b = names.indexOf(second ?? "");
		if (rest.length > 0 || a < 0 || b < 0 || a === b) {
			throw new Error(
				`VennDiagram: overlap "${key}" must name two of ${names.join(", ")} joined by "&"`,
			);
		}
		return { a, b, area };
	});
	const { circles } = vennLayout(
		sets.map((set) => set.size),
		overlaps,
	);
	if (circles.length === 0) return { names, circles };
	let minX = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const { center, radius } of circles) {
		minX = Math.min(minX, center.x - radius);
		maxX = Math.max(maxX, center.x + radius);
		minY = Math.min(minY, center.y - radius);
		maxY = Math.max(maxY, center.y + radius);
	}
	const width = props.width ?? DEFAULT_WIDTH;
	const height = props.height ?? DEFAULT_HEIGHT;
	const spanX = maxX - minX;
	const spanY = maxY - minY;
	const scale = Math.min(
		spanX > 0 ? width / spanX : Number.POSITIVE_INFINITY,
		spanY > 0 ? height / spanY : Number.POSITIVE_INFINITY,
	);
	const fit = Number.isFinite(scale) ? scale : 1;
	const middle = props.center ?? { x: 0, y: 0 };
	return {
		names,
		circles: circles.map(({ center, radius }) => ({
			center: {
				x: middle.x + (center.x - (minX + maxX) / 2) * fit,
				y: middle.y + (center.y - (minY + maxY) / 2) * fit,
			},
			radius: radius * fit,
		})),
	};
}

/** Where a set's label goes: just outside its circle, away from the other circles. */
function labelPlace(
	circles: readonly Circle[],
	i: number,
): { at: Point; anchor: TextAnchor } {
	const own = circles[i] as Circle;
	let cx = 0;
	let cy = 0;
	for (const other of circles) {
		cx += other.center.x / circles.length;
		cy += other.center.y / circles.length;
	}
	let dx = own.center.x - cx;
	let dy = own.center.y - cy;
	if (Math.hypot(dx, dy) < 1e-9) {
		dx = 0;
		dy = 1;
	}
	const length = Math.hypot(dx, dy);
	const ux = dx / length;
	const uy = dy / length;
	const reach = own.radius + LABEL_GAP;
	const anchor: TextAnchor =
		Math.abs(ux) > Math.abs(uy) * 1.5
			? ux > 0
				? "left"
				: "right"
			: uy > 0
				? "bottom"
				: "top";
	return {
		at: { x: own.center.x + ux * reach, y: own.center.y + uy * reach },
		anchor,
	};
}

function buildDiagram(ctx: CompositeContext<VennDiagramProps>): SceneNode[] {
	const props = ctx.props;
	const layout = layoutOf(props);
	ctx.provide(vennContext, layout);
	const indices = layout.circles.map((_, i) => i);
	const discs = ctx.list("circles", indices, {
		create: (i) => circle.create(discProps(i)),
		update: (node, i) => node.update(discProps(i)),
	});
	function discProps(i: number) {
		const { center, radius } = layout.circles[i] as Circle;
		const color = props.sets[i]?.color ?? roles.series(i);
		return {
			center: track(center),
			radius,
			fill: color,
			fillOpacity: props.fillOpacity ?? DEFAULT_FILL_OPACITY,
			stroke: color,
		};
	}
	const labelled = indices.filter((i) => props.sets[i]?.label !== undefined);
	const labels = ctx.list("labels", labelled, {
		key: (i) => `${i}:${labelKind(props.sets[i]?.label as DiagramLabel)}`,
		create: (i) => labelNode(i),
		update: (node, i) => labelNode(i, node),
	});
	function labelNode(i: number, existing?: SceneNode): SceneNode {
		const { at, anchor } = labelPlace(layout.circles, i);
		return placeLabel(props.sets[i]?.label as DiagramLabel, track(at), {
			anchor,
			fontSize: props.labelFontSize,
			existing,
		});
	}
	return [...discs, ...ctx.children, ...labels];
}

/**
 * Two or three sets as circles whose areas are the sets' sizes and whose
 * overlaps are the shared sizes you give (solved by bisection on the lens-area
 * formula; see {@link vennLayout}), scaled to fit `width` by `height`. Put
 * {@link vennRegion}s inside to fill boolean regions exactly.
 *
 * Three sets match all three pairwise overlaps when the distances close into a
 * triangle, and otherwise the best fit; the area all three share is whatever
 * the layout gives.
 *
 * @example
 * ```ts
 * import { createScene, vennDiagram, vennRegion } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.add(
 * 	vennDiagram.create({
 * 		sets: [
 * 			{ size: 10, label: "Rain" },
 * 			{ size: 6, label: "Wind" },
 * 		],
 * 		overlaps: { "A&B": 2 },
 * 		children: [vennRegion.create({ of: ["A", "B"], op: "intersection" })],
 * 	}),
 * );
 * ```
 *
 * @see {@link vennRegion}
 * @category Diagrams
 */
export const vennDiagram = defineComposite<VennDiagramProps>({
	name: "VennDiagram",
	props: {
		sets: { invalidates: Invalidate.UPDATE },
		overlaps: { invalidates: Invalidate.UPDATE },
		center: { invalidates: Invalidate.UPDATE },
		width: { default: DEFAULT_WIDTH, invalidates: Invalidate.UPDATE },
		height: { default: DEFAULT_HEIGHT, invalidates: Invalidate.UPDATE },
		fillOpacity: {
			default: DEFAULT_FILL_OPACITY,
			invalidates: Invalidate.UPDATE,
		},
		labelFontSize: { invalidates: Invalidate.UPDATE },
		children: { kind: "children", invalidates: Invalidate.UPDATE },
	},
	setup: buildDiagram,
	update: (_changed, ctx) => buildDiagram(ctx),
});

/**
 * Props for {@link vennRegion}.
 *
 * @category Diagrams
 */
export interface VennRegionProps {
	/** The names of the sets the operation combines. */
	of: readonly string[];
	/**
	 * How they combine: `"intersection"` (inside all), `"union"` (inside any),
	 * `"difference"` (inside the first and none of the rest) or `"only"` (inside
	 * these and no other set).
	 * @default "intersection"
	 */
	op?: VennRegionOp;
	/**
	 * The fill.
	 * @default roles.highlight
	 */
	fill?: ColorSpec;
	/**
	 * How opaque the fill is.
	 * @default 0.6
	 */
	fillOpacity?: number;
	/**
	 * The outline of the region.
	 * @default "none"
	 */
	stroke?: ColorSpec;
}

const DEFAULT_REGION_OPACITY = 0.6;

function regionOf(
	venn: VennContext | undefined,
	props: Readonly<VennRegionProps>,
) {
	if (!venn) throw new Error("VennRegion must be placed inside a VennDiagram");
	const of = props.of.map((name) => {
		const index = venn.names.indexOf(name);
		if (index < 0) {
			throw new Error(
				`VennRegion: no set named "${name}" (the sets are ${venn.names.join(", ")})`,
			);
		}
		return index;
	});
	return computeRegion(venn.circles, of, props.op ?? "intersection");
}

/**
 * A boolean region of the {@link vennDiagram} it sits in, filled exactly: its
 * outline is the arcs of the circles that bound it, found from where the
 * circles cross, so it is the region and not an approximation, at any zoom and
 * as the diagram's sizes animate.
 *
 * @example
 * ```ts
 * import { vennRegion } from "@sophistry/core";
 *
 * vennRegion.create({ of: ["A", "B"], op: "only", fill: "gold" }); // A and B, but not C
 * ```
 *
 * @see {@link vennDiagram}
 * @category Diagrams
 */
export const vennRegion = defineComposite<VennRegionProps>({
	name: "VennRegion",
	props: {
		of: { invalidates: Invalidate.UPDATE },
		op: { default: "intersection", invalidates: Invalidate.UPDATE },
		fill: { invalidates: Invalidate.UPDATE },
		fillOpacity: {
			default: DEFAULT_REGION_OPACITY,
			invalidates: Invalidate.UPDATE,
		},
		stroke: { default: "none", invalidates: Invalidate.UPDATE },
	},
	setup: (ctx) => [path.create(regionProps(ctx))],
	update: (_changed, ctx) => {
		(ctx.node.children[0] as SceneNode).update(regionProps(ctx) as never);
		return undefined;
	},
});

function regionProps(ctx: CompositeContext<VennRegionProps>) {
	const region = regionOf(ctx.context(vennContext), ctx.props);
	return {
		curvePoints: region.paths,
		closed: true,
		fill: ctx.props.fill ?? roles.highlight,
		fillOpacity: ctx.props.fillOpacity ?? DEFAULT_REGION_OPACITY,
		stroke: ctx.props.stroke ?? "none",
	};
}
