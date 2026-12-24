/**
 * `vectorField` and `streamLines`: one function `(point) => vector` drawn as
 * arrows or flow lines, in data coordinates inside a coordinate system and
 * scene units outside one. Colour comes from `ramp` quantised into `bands`,
 * with one node per band.
 */

import type {
	Bounds,
	CurvePath,
	Point,
	Polyline,
	TipShape,
} from "../geometry/index.js";
import {
	fieldJitter,
	polylineToCurvePath,
	streamline,
	streamlineBothWays,
	tipIsClosed,
	tipPolylines,
} from "../geometry/index.js";
import { isFinitePoint } from "../geometry/num.js";
import type { Readable } from "../reactive/index.js";
import { derive, track } from "../reactive/index.js";
import type {
	Changes,
	CompositeContext,
	CompositeNode,
} from "../scene/composite.js";
import { defineComposite } from "../scene/composite.js";
import { frameContext, Invalidate, themeContext } from "../scene/context.js";
import type { ShapeNode, ShapeProps } from "../scene/shape.js";
import type { Definition, PropsDescriptor, SceneNode } from "../scene/types.js";
import {
	forwardHandlers,
	forwardProps,
	shapeKeysWithout,
} from "../shapes/forward.js";
import type { ShapeGeometry } from "../spec/bake.js";
import type { PaintSpec } from "../spec/gradient.js";
import type { ColorSpec } from "../themes/roles.js";
import type { CoordinateSystem } from "./coords.js";
import { coordsContext } from "./coords.js";
import type { FieldEngine, FieldProps } from "./field-engine.js";
import {
	createFieldEngine,
	DEFAULT_NOISE,
	DEFAULT_STREAM_STEPS,
	fieldOwnProps,
} from "./field-engine.js";
import type { OutlineProps } from "./outline-shape.js";
import { forwardedShapeProps, needsRebuild, outline } from "./outline-shape.js";

export type {
	FieldEngine,
	FieldEnvironment,
	FieldProps,
} from "./field-engine.js";
export { createFieldEngine } from "./field-engine.js";

/** The longest arrow, as a share of the lattice cell — arrows shouldn't collide. */
const DEFAULT_ARROW_FILL = 0.75;
/** Tip extent as a share of the arrow's own length, so short arrows keep a head. */
const TIP_RATIO = 0.34;

/**
 * The imperative half of a field, for reading vectors and flow lines out of
 * it (to ride a dot along it, say). Made by {@link fieldHandle}; its methods
 * read the node's current props and coordinate system on every call.
 *
 * @category Coordinate systems & graphs
 */
export interface VectorFieldHandle {
	/** The sampled region, in **field** coordinates. */
	domain(): Bounds;
	/** Field coordinates → scene units, the field's own `coordsToPoint`. */
	toScene(at: Point): Point;
	/**
	 * The vector at a field-space point, in **scene** units.
	 *
	 * Manim's `VectorField.nudge` is this plus a step: add `vectorAt(p) * dt` to
	 * a dot's position each frame and it drifts along the flow.
	 */
	vectorAt(at: Point): Point;
	/**
	 * The flow line through a field-space point, in **scene** units — ready for
	 * `path.create({ points })` or `moveAlong`, which is how a particle rides the
	 * field without this module owning an animation.
	 */
	streamlineAt(
		at: Point,
		options?: { steps?: number; virtualTime?: number; both?: boolean },
	): Polyline;
}

/** Whether the field's domain falls back to the visible frame on some axis. */
function readsFrame(
	props: Readonly<FieldProps>,
	coords: CoordinateSystem | null,
): boolean {
	return !coords && (props.xRange === undefined || props.yRange === undefined);
}

/** An empty band still holds its node, so the band list's keys stay put. */
function emptyBands(count: number, closed: boolean): ShapeGeometry[] {
	return Array.from({ length: count }, () => ({
		closed,
		curvePaths: [],
		fillFrom: 0,
	}));
}

/** How one kind of field turns an engine into band outlines and paints. */
interface FieldKind<P extends FieldProps> {
	name: string;
	props: PropsDescriptor<P>;
	/** Shape props handed to every band as they are. */
	forwarded: readonly (keyof P)[];
	bands: (props: Readonly<P>, engine: FieldEngine) => ShapeGeometry[];
	/** The band's paints (its `stroke`, and `fill` when the field decides it). */
	paints: (
		props: Readonly<P>,
		engine: FieldEngine,
		index: number,
	) => Partial<Pick<ShapeProps, "stroke" | "fill">>;
}

const handlesByDefinition = new WeakSet<object>();

/** The engine for a field node's current props and surroundings. */
function engineOf(props: Readonly<FieldProps>, node: SceneNode): FieldEngine {
	const coords = node.context(coordsContext);
	const frame = node.context(frameContext);
	const theme = node.context(themeContext);
	return createFieldEngine(props, { coords, frame: () => frame.peek(), theme });
}

function defineField<P extends FieldProps>(
	kind: FieldKind<P>,
): Definition<P, CompositeNode<P>> {
	/** Builds (or rebuilds) the band nodes for the current props and context. */
	const build = (ctx: CompositeContext<P>): SceneNode[] => {
		const props = ctx.props;
		const coords = ctx.context(coordsContext);
		const frame = ctx.context(frameContext);
		const theme = ctx.theme;
		const engine = createFieldEngine(props, {
			coords,
			frame: () => frame.peek(),
			theme,
		});
		const count = engine.bandCount();
		// Bound to the frame only when the domain needs it: then a pan is a new
		// frame value, and the bands follow it with no `update`.
		const bands: Readable<ShapeGeometry[]> = readsFrame(props, coords)
			? derive(frame, (box) =>
					kind.bands(
						props,
						createFieldEngine(props, { coords, frame: () => box, theme }),
					),
				)
			: track(kind.bands(props, engine), { equals: false });
		const apply = (node: ShapeNode<OutlineProps>, index: number) => {
			node.update({
				outline: derive(bands, (all) => all[index] as ShapeGeometry),
				zIndex: engine.z(),
				...kind.paints(props, engine, index),
			});
		};
		return ctx.list(
			"bands",
			Array.from({ length: count }, (_, index) => index),
			{
				create: (index) => {
					const node = outline.create({});
					forwardProps(ctx, node, kind.forwarded);
					apply(node, index);
					return node;
				},
				update: apply,
			},
		);
	};

	const definition = defineComposite<P>({
		name: kind.name,
		props: kind.props,
		setup: build,
		update: (changed: Changes<P>, ctx) => {
			if (needsRebuild(changed)) return build(ctx);
			for (const child of ctx.node.children)
				forwardHandlers(changed, ctx, child);
			return undefined;
		},
	});
	handlesByDefinition.add(definition);
	return definition;
}

/**
 * The {@link VectorFieldHandle} of a `vectorField` or `streamLines` node:
 * `vectorAt` and `streamlineAt` for riding the flow.
 *
 * @example
 * ```ts
 * import { axes, createScene, fieldHandle, vectorField } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const axesNode = scene.add(
 * 	axes.create({ xRange: [-3, 3, 1], yRange: [-2, 2, 1], width: 6, height: 4 }),
 * );
 * const field = axesNode.add(vectorField.create({ function: (p) => ({ x: -p.y, y: p.x }) }));
 * const flowLine = fieldHandle(field).streamlineAt({ x: 1, y: 0 });
 * ```
 *
 * @param node - A field node.
 * @returns Its handle.
 * @throws For a node that is not a field.
 * @category Coordinate systems & graphs
 */
export function fieldHandle(node: SceneNode): VectorFieldHandle {
	if (!handlesByDefinition.has(node.definition)) {
		throw new TypeError(`fieldHandle: ${node.type} is not a field.`);
	}
	const props = (node as unknown as { props: FieldProps }).props;
	const engine = () => engineOf(props, node);
	return {
		domain: () => engine().domain(),
		toScene: (at) => engine().toScene(at),
		vectorAt: (at) => engine().toSceneVector(at, props.function(at)),
		streamlineAt: (at, options) => {
			const current = engine();
			const { dt, steps } = current.flow(options?.virtualTime, options?.steps);
			const trace = options?.both ? streamlineBothWays : streamline;
			return trace(props.function, at, {
				dt,
				steps,
				bounds: current.domain(),
			})
				.map(current.toScene)
				.filter(isFinitePoint);
		},
	};
}

/**
 * Props for {@link vectorField}: the {@link FieldProps} plus arrow sizing and tips.
 *
 * @category Coordinate systems & graphs
 */
export interface VectorFieldProps extends FieldProps {
	/**
	 * Scene-unit length of the largest arrow. Defaults to most of one lattice
	 * cell, which is what stops a dense field turning into a hedge.
	 */
	maxLength?: number;
	/**
	 * Arrow length from its magnitude, both in scene units — Manim's
	 * `length_func`. The default is linear against the largest sample, so
	 * relative lengths are honest and the longest arrow is `maxLength`.
	 */
	lengthFunction?: (magnitude: number, largest: number) => number;
	/** Tip outline. `"vee"` — the default — is the original two-stroke head. */
	tipShape?: TipShape;
	/**
	 * Tip extent in scene units. Unlike a lone `arrow`, it defaults to about a
	 * third of each arrow's own length so short arrows keep a proportionate
	 * head; the tip is never longer than its arrow.
	 */
	tipLength?: number;
	/** Colour for a closed tip. Defaults to the band's colour, so it reads solid. */
	tipFill?: ColorSpec;
}

/** Arrows as band outlines, each arrow a shaft followed by its tip. */
function arrowBands(
	props: Readonly<VectorFieldProps>,
	engine: FieldEngine,
): ShapeGeometry[] {
	const shape: TipShape = props.tipShape ?? "vee";
	const arrows: { at: Point; direction: Point; magnitude: number }[] = [];
	let largest = 0;
	for (const point of engine.lattice().points) {
		const vector = props.function(point);
		if (!isFinitePoint(vector)) continue;
		const mapped = engine.toSceneVector(point, vector);
		const magnitude = Math.hypot(mapped.x, mapped.y);
		if (!(magnitude > 0) || !Number.isFinite(magnitude)) continue;
		arrows.push({
			at: engine.toScene(point),
			direction: { x: mapped.x / magnitude, y: mapped.y / magnitude },
			magnitude,
		});
		if (magnitude > largest) largest = magnitude;
	}

	const cell = engine.lattice().cell;
	const longest =
		props.maxLength ?? Math.min(cell.width, cell.height) * DEFAULT_ARROW_FILL;
	const lengthOf =
		props.lengthFunction ??
		((magnitude: number, top: number) =>
			top > 0 ? (longest * magnitude) / top : 0);
	const [low, high] = engine.magnitudeSpan(largest);
	const closed = tipIsClosed(shape);
	const count = engine.bandCount();

	const curves: CurvePath[][] = Array.from({ length: count }, () => []);
	const fillRings: number[][] = Array.from({ length: count }, () => []);

	for (const arrow of arrows) {
		const length = lengthOf(arrow.magnitude, largest);
		if (!(length > 0) || !Number.isFinite(length)) continue;
		// Centred on its sample, so it stays inside its own cell.
		const from = {
			x: arrow.at.x - (arrow.direction.x * length) / 2,
			y: arrow.at.y - (arrow.direction.y * length) / 2,
		};
		const to = {
			x: arrow.at.x + (arrow.direction.x * length) / 2,
			y: arrow.at.y + (arrow.direction.y * length) / 2,
		};
		const index = engine.bandIndex(arrow.magnitude, low, high);
		const band = curves[index];
		if (!band) continue;
		band.push(polylineToCurvePath([from, to], false));
		// The head is a share of *this* arrow, not a fixed extent: a field's
		// arrows differ in length by design, and a constant tip would swallow
		// the short ones whole.
		const tipLength = Math.min(length, props.tipLength ?? length * TIP_RATIO);
		const head = tipPolylines(
			shape,
			to,
			Math.atan2(arrow.direction.y, arrow.direction.x),
			tipLength,
		);
		for (const path of head.curvePaths) {
			if (closed) fillRings[index]?.push(band.length);
			band.push(path);
		}
	}

	return curves.map((band, index) => ({
		closed,
		curvePaths: band,
		// Shafts are structure, heads are area — see `ShapeGeometry.fillRings`.
		...(closed ? { fillRings: fillRings[index] ?? [] } : {}),
	}));
}

/** Shape props a field hands to its bands as they are. */
const FIELD_FORWARDED = shapeKeysWithout;

/**
 * A lattice of arrows (Manim's `ArrowVectorField`). `function` maps a point to
 * a vector, in data units inside an `axes` or scene units outside one. Arrows
 * are scaled against the largest and coloured by on-screen magnitude through
 * `ramp`; a zero vector draws nothing. Samples sit at the lattice cells'
 * centres, each arrow centred on its sample. Without a coordinate system or
 * `xRange`/`yRange` the lattice covers the visible frame. One node per band.
 *
 * @example
 * ```ts
 * import { axes, createScene, vectorField } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const axesNode = scene.add(
 * 	axes.create({ xRange: [-3, 3, 1], yRange: [-2, 2, 1], width: 6, height: 4 }),
 * );
 * axesNode.add(vectorField.create({ function: (p) => ({ x: -p.y, y: p.x }), ramp: "viridis" }));
 * ```
 *
 * @see {@link streamLines}
 * @see {@link https://sophistry.dev/reference/coordinates-and-plots/}
 * @category Coordinates and plots
 */
export const vectorField = defineField<VectorFieldProps>({
	name: "VectorField",
	props: {
		...forwardedShapeProps,
		...fieldOwnProps,
		fill: { invalidates: Invalidate.UPDATE },
		maxLength: { invalidates: Invalidate.UPDATE },
		lengthFunction: { invalidates: Invalidate.UPDATE },
		tipShape: { default: "vee", invalidates: Invalidate.UPDATE },
		tipLength: { invalidates: Invalidate.UPDATE },
		tipFill: { invalidates: Invalidate.UPDATE },
	},
	forwarded: FIELD_FORWARDED(["stroke", "fill", "zIndex"]),
	bands: arrowBands,
	paints: (props, engine, index) => {
		const color = engine.bandColors()[index] as string;
		const filled = tipIsClosed(props.tipShape ?? "vee");
		return {
			stroke: color,
			fill: filled
				? ((props.tipFill as PaintSpec | undefined) ?? color)
				: props.fill,
		};
	},
});

/**
 * Props for {@link streamLines}: the {@link FieldProps} plus integration controls.
 *
 * @category Coordinate systems & graphs
 */
export interface StreamLinesProps extends FieldProps {
	/**
	 * How long each particle flows for, in field time units. Defaults to roughly what lets a
	 * typical particle cross about half the plot.
	 */
	virtualTime?: number;
	/**
	 * Integration steps per line, and so its anchor count.
	 * @default 60
	 */
	steps?: number;
	/**
	 * Seed scatter, as a share of the lattice spacing. Deterministic; 0 is exact.
	 * @default 0.4
	 */
	noise?: number;
	/** Explicit seeds in field coordinates, instead of the jittered lattice. */
	seeds?: Point[];
	/**
	 * Which way to integrate. `"both"` hides the seeds.
	 * @default `"forward"`
	 */
	direction?: "forward" | "backward" | "both";
	/** Speed (field units) at which a particle counts as stopped, ending its line. */
	minSpeed?: number;
	/**
	 * Colour each line by the magnitude along it, rather than one colour per line
	 * from its seed. A `progress` reveal then draws colour by colour.
	 * @default false
	 */
	colorAlong?: boolean;
}

/** The seeds: the caller's, or the lattice jittered by `noise`. */
function seedsOf(
	props: Readonly<StreamLinesProps>,
	engine: FieldEngine,
): Point[] {
	if (props.seeds) return props.seeds;
	const { points, spacing } = engine.lattice();
	const noise = props.noise ?? DEFAULT_NOISE;
	if (noise === 0) return points;
	return points.map((point, index) => ({
		x: point.x + fieldJitter(index, 1) * noise * spacing.x,
		y: point.y + fieldJitter(index, 2) * noise * spacing.y,
	}));
}

/** Flow lines grouped into bands, cut where `colorAlong` changes band. */
function streamBands(
	props: Readonly<StreamLinesProps>,
	engine: FieldEngine,
): ShapeGeometry[] {
	const count = engine.bandCount();
	const { dt, steps } = engine.flow(props.virtualTime, props.steps);
	if (dt === 0 || !Number.isFinite(dt)) return emptyBands(count, false);

	const bounds = engine.domain();
	const backward = props.direction === "backward";
	const trace = props.direction === "both" ? streamlineBothWays : streamline;

	const along = props.colorAlong === true;
	// One magnitude per line, or one per anchor when the line is graded.
	const lines: { points: Polyline; magnitudes: number[] }[] = [];
	let largest = 0;
	for (const seed of seedsOf(props, engine)) {
		const vector = props.function(seed);
		if (!isFinitePoint(vector)) continue;
		const mapped = engine.toSceneVector(seed, vector);
		const magnitude = Math.hypot(mapped.x, mapped.y);
		if (!Number.isFinite(magnitude)) continue;

		const path = trace(props.function, seed, {
			dt,
			steps,
			bounds,
			backward,
			minSpeed: props.minSpeed,
		});
		if (path.length < 2) continue;
		// A non-finite speed mid-line is a singularity the integrator walked
		// close to; it reads as zero rather than poisoning the band index.
		const magnitudes = along
			? path.map((at) => {
					const speed = engine.sceneSpeedAt(at);
					return Number.isFinite(speed) ? speed : 0;
				})
			: [magnitude];
		for (const value of magnitudes) if (value > largest) largest = value;
		lines.push({ points: path.map(engine.toScene), magnitudes });
	}

	const [low, high] = engine.magnitudeSpan(largest);
	const grouped: Polyline[][] = Array.from({ length: count }, () => []);
	for (const { points, magnitudes } of lines) {
		if (magnitudes.length < 2) {
			grouped[engine.bandIndex(magnitudes[0] as number, low, high)]?.push(
				points,
			);
			continue;
		}
		// Cut where the band changes. The vertex at the cut goes into *both*
		// pieces, so the two abut instead of leaving a gap the width of one
		// integration step.
		let start = 0;
		let band = engine.bandIndex(magnitudes[0] as number, low, high);
		for (let i = 1; i < points.length; i++) {
			const next = engine.bandIndex(magnitudes[i] as number, low, high);
			if (next === band) continue;
			grouped[band]?.push(points.slice(start, i + 1));
			start = i;
			band = next;
		}
		grouped[band]?.push(points.slice(start));
	}
	return grouped.map((polylines) => ({ polylines, closed: false }));
}

/**
 * Flow lines through a field (Manim's `StreamLines`), integrated with RK4 from
 * a deterministically jittered lattice of seeds. Each line takes the colour at
 * its seed unless `colorAlong`; animate `dashOffset` against a `dash` for flow
 * that moves. Lines stop at the sampled region's edge. One node per colour
 * band.
 *
 * @example
 * ```ts
 * import { axes, createScene, streamLines } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const axesNode = scene.add(
 * 	axes.create({ xRange: [-3, 3, 1], yRange: [-2, 2, 1], width: 6, height: 4 }),
 * );
 * axesNode.add(streamLines.create({ function: (p) => ({ x: p.y, y: -p.x }), colorAlong: true }));
 * ```
 *
 * @see {@link vectorField}
 * @see {@link https://sophistry.dev/reference/coordinates-and-plots/}
 * @category Coordinates and plots
 */
export const streamLines = defineField<StreamLinesProps>({
	name: "StreamLines",
	props: {
		...forwardedShapeProps,
		...fieldOwnProps,
		virtualTime: { invalidates: Invalidate.UPDATE },
		steps: { default: DEFAULT_STREAM_STEPS, invalidates: Invalidate.UPDATE },
		noise: { default: DEFAULT_NOISE, invalidates: Invalidate.UPDATE },
		seeds: { invalidates: Invalidate.UPDATE },
		direction: { default: "forward", invalidates: Invalidate.UPDATE },
		minSpeed: { invalidates: Invalidate.UPDATE },
		colorAlong: { default: false, invalidates: Invalidate.UPDATE },
	},
	forwarded: FIELD_FORWARDED(["stroke", "zIndex"]),
	bands: streamBands,
	paints: (_props, engine, index) => ({
		stroke: engine.bandColors()[index] as string,
	}),
});
