import type { Bounds, Point, Range, VectorFn } from "../geometry/index.js";
import { tickValues } from "../geometry/index.js";
import { isFinitePoint } from "../geometry/num.js";
import { Invalidate } from "../scene/context.js";
import type { ShapeProps } from "../scene/shape.js";
import type { ColorRampSpec } from "../spec/colorRampProp.js";
import { isStopList } from "../spec/colorRampProp.js";
import { isGradientSpec } from "../spec/gradient.js";
import { colorRamp, resolveColormap } from "../themes/index.js";
import { resolveColor } from "../themes/roles.js";
import type { Theme } from "../themes/types.js";
import type { CoordinateSystem } from "./coords.js";
import { UNDER_AXES_Z_INDEX } from "./coords.js";

/** Target samples across x when no step is named. */
const DEFAULT_COLUMNS = 12;
/** Per-axis sample cap, as `numberPlane` caps its grid lines. */
const MAX_PER_AXIS = 48;
/**
 * Total sample cap. A range and a step are two independent numbers, and
 * `[0, 100]` with a step of 0.01 is a typo that would otherwise ask for a
 * hundred million arrows. Past this the lattice is thinned by stride: coarser
 * than asked for, still a field.
 */
const MAX_SAMPLES = 900;
const DEFAULT_BANDS = 10;

export const DEFAULT_STREAM_STEPS = 60;
/** Seed jitter, as a share of the lattice spacing. */
export const DEFAULT_NOISE = 0.4;
/**
 * How far a typical particle should travel in the default `virtualTime`, as a
 * share of the plot's shorter side. Long enough to read as flow, short enough
 * that the lines don't all pile into the same attractor.
 */
const DEFAULT_CROSSING = 0.55;

function everyNth<T>(values: T[], stride: number): T[] {
	return stride <= 1
		? values
		: values.filter((_, index) => index % stride === 0);
}

/**
 * The props every field takes: what it samples, where, and in what colours.
 *
 * @category Coordinate systems & graphs
 */
export interface FieldProps extends ShapeProps {
	/** The field. Point in, vector out, both in field coordinates. */
	function: VectorFn;
	/**
	 * Sampled x region in field units; pass the range to make the field view-independent. On a log
	 * axis, a range that starts at or below zero is sampled from the axis's low end. Defaults
	 * to the coordinate system's x range, or the visible frame outside one — the frame is live, so
	 * without a coordinate system or an explicit range the lattice is re-sampled on every pan and
	 * zoom.
	 */
	xRange?: Range;
	/**
	 * Sampled y region in field units. Defaults to the coordinate system's y range, or the visible
	 * frame outside one (live, as for `xRange`).
	 */
	yRange?: Range;
	/** Lattice spacing in field units: samples sit midway between multiples of it. `step` sets both axes. */
	step?: number;
	/** Lattice spacing along x in field units; overrides `step`. */
	xStep?: number;
	/** Lattice spacing along y in field units; overrides `step`. */
	yStep?: number;
	/**
	 * Target samples across x when no step is given.
	 * @default 12
	 */
	columns?: number;
	/**
	 * Colour ramp, low magnitude first: an explicit stop list, a published
	 * colormap's name, or a caller's own `(t: number) => string`. Defaults to
	 * two theme series colours. A plain `stroke` instead, with `ramp`
	 * omitted, means one colour and no ramp — a single-entry stop list
	 * (`ramp: [c]`) does too, but a colormap name or function is always a
	 * full ramp, since there's no single "the" colour to read off one.
	 */
	ramp?: ColorRampSpec;
	/** Magnitudes (in scene units) the ramp spans. Defaults to `[0, largest]`. */
	magnitudeRange?: [number, number];
	/**
	 * Colour steps, and so the node count.
	 * @default 10
	 */
	bands?: number;
}

/** A field's own props: everything in {@link FieldProps} but the shape props. */
export const fieldOwnProps = {
	function: { invalidates: Invalidate.UPDATE },
	xRange: { invalidates: Invalidate.UPDATE },
	yRange: { invalidates: Invalidate.UPDATE },
	step: { invalidates: Invalidate.UPDATE },
	xStep: { invalidates: Invalidate.UPDATE },
	yStep: { invalidates: Invalidate.UPDATE },
	columns: { default: DEFAULT_COLUMNS, invalidates: Invalidate.UPDATE },
	ramp: { invalidates: Invalidate.UPDATE },
	magnitudeRange: { invalidates: Invalidate.UPDATE },
	bands: { default: DEFAULT_BANDS, invalidates: Invalidate.UPDATE },
	// Read by the engine (one colour, the default z), so not forwarded.
	stroke: { invalidates: Invalidate.UPDATE },
	zIndex: { invalidates: Invalidate.UPDATE },
} as const;

interface Lattice {
	points: Point[];
	/** Lattice spacing in field units. */
	spacing: { x: number; y: number };
	/** The same cell, in scene units — what arrow lengths are measured against. */
	cell: { width: number; height: number };
}

/**
 * What a field engine reads besides the props.
 *
 * @category Coordinate systems & graphs
 */
export interface FieldEnvironment {
	/** The enclosing coordinate system, or null for scene units. */
	coords: CoordinateSystem | null;
	/**
	 * The visible frame in scene units. Called only for an axis nothing else
	 * defines (no range, no coordinate system).
	 */
	frame: () => Bounds;
	/** The active theme (the default ramp's colours). */
	theme: Theme;
}

/**
 * The shared machine of {@link vectorField} and {@link streamLines}: domain,
 * mapping, lattice, colour bands, and the timing a flow line needs.
 *
 * @category Coordinate systems & graphs
 */
export interface FieldEngine {
	/** The sampled region, in field coordinates: on a log axis, only the part above zero. */
	domain(): Bounds;
	/** The paint order the field's nodes take. */
	z(): number | undefined;
	/** Field coordinates → scene units. */
	toScene(at: Point): Point;
	/** A field vector at `at`, mapped to scene units. */
	toSceneVector(at: Point, vector: Point): Point;
	/** The domain's extent in scene units. */
	sceneSize(): { width: number; height: number };
	/** The sample lattice. */
	lattice(): Lattice;
	/** How many colour bands (and so nodes). */
	bandCount(): number;
	/** One colour per band, low magnitude first. */
	bandColors(): string[];
	/** The band a scene-unit magnitude falls in, for a ramp spanning `[low, high]`. */
	bandIndex(magnitude: number, low: number, high: number): number;
	/** `[low, high]` for the ramp: the caller's window, or `[0, max]`. */
	magnitudeSpan(max: number): [number, number];
	/** The field's on-screen speed at a field-space point (`NaN` where it is not finite). */
	sceneSpeedAt(at: Point): number;
	/** Step size and count for a flow line. */
	flow(virtualTime?: number, steps?: number): { dt: number; steps: number };
}

/**
 * The part of the interval `[low, high]` of `axis` that the coordinate system
 * can show: a low end without a place (zero or below on a log axis) moves to
 * the axis's low end.
 */
function placedInterval(
	coords: CoordinateSystem | null,
	axis: "x" | "y",
	low: number,
	high: number,
): [number, number] {
	if (!coords) return [low, high];
	const crossing = coords.crossing();
	const hasPlace = (value: number) =>
		isFinitePoint(
			axis === "x"
				? coords.coordsToPoint(value, crossing.y)
				: coords.coordsToPoint(crossing.x, value),
		);
	if (hasPlace(low) || !hasPlace(high)) return [low, high];
	return [Math.min(high, crossing[axis]), high];
}

/** `compute` run once, on first call. */
function lazy<T>(compute: () => T): () => T {
	let done = false;
	let value: T;
	return () => {
		if (!done) {
			value = compute();
			done = true;
		}
		return value;
	};
}

/**
 * Makes the engine for one snapshot of a field's props and surroundings.
 * Everything is computed on first use and kept: make a new engine when the
 * props, the coordinate system, the frame or the theme change.
 *
 * @param props - The field's props.
 * @param environment - See {@link FieldEnvironment}.
 * @returns The engine.
 * @category Coordinate systems & graphs
 */
export function createFieldEngine(
	props: Readonly<FieldProps>,
	environment: FieldEnvironment,
): FieldEngine {
	const { coords, frame, theme } = environment;

	// The visible frame is read only for an axis nothing else defines, and
	// inside the branch that needs it: reading it unconditionally would make a
	// field with explicit ranges (or inside axes) recompute on every pan and
	// zoom for nothing.
	const domain = lazy<Bounds>(() => {
		const x: Range =
			props.xRange ?? (coords ? coords.xRange() : [frame().minX, frame().maxX]);
		const y: Range =
			props.yRange ?? (coords ? coords.yRange() : [frame().minY, frame().maxY]);
		const [minX, maxX] = placedInterval(
			coords,
			"x",
			Math.min(x[0], x[1]),
			Math.max(x[0], x[1]),
		);
		const [minY, maxY] = placedInterval(
			coords,
			"y",
			Math.min(y[0], y[1]),
			Math.max(y[0], y[1]),
		);
		return { minX, maxX, minY, maxY };
	});

	const toScene = (at: Point): Point =>
		coords ? coords.coordsToPoint(at.x, at.y) : { x: at.x, y: at.y };

	/**
	 * A vector's image in scene units. Taken as a difference of mapped points
	 * rather than by scaling, so a non-linear axis (a log one, say) bends the
	 * vector exactly as it bends the curve drawn through the same place.
	 */
	const toSceneVector = (at: Point, vector: Point): Point => {
		const tail = toScene(at);
		const head = toScene({ x: at.x + vector.x, y: at.y + vector.y });
		return { x: head.x - tail.x, y: head.y - tail.y };
	};

	/** The domain's own extent in scene units — measured, never assumed. */
	const sceneSize = lazy(() => {
		const box = domain();
		const origin = toScene({ x: box.minX, y: box.minY });
		const across = toScene({ x: box.maxX, y: box.minY });
		const up = toScene({ x: box.minX, y: box.maxY });
		return {
			width: Math.hypot(across.x - origin.x, across.y - origin.y),
			height: Math.hypot(up.x - origin.x, up.y - origin.y),
		};
	});

	const lattice = lazy<Lattice>(() => {
		const box = domain();
		const size = sceneSize();
		const columns = Math.max(2, Math.round(props.columns ?? DEFAULT_COLUMNS));
		// Rows follow the *scene* aspect, so the cells come out square-ish however
		// lopsided the two data ranges are.
		const rows =
			size.width > 0 && size.height > 0
				? Math.max(
						2,
						Math.min(
							MAX_PER_AXIS,
							Math.round((columns * size.height) / size.width),
						),
					)
				: columns;

		let xs = tickValues([box.minX, box.maxX], {
			step: props.xStep ?? props.step,
			count: columns,
			limit: MAX_PER_AXIS,
		});
		let ys = tickValues([box.minY, box.maxY], {
			step: props.yStep ?? props.step,
			count: rows,
			limit: MAX_PER_AXIS,
		});

		const stride = Math.ceil(
			Math.sqrt((xs.length * ys.length) / MAX_SAMPLES) || 1,
		);
		xs = everyNth(xs, stride);
		ys = everyNth(ys, stride);

		const spacing = {
			x:
				xs.length > 1
					? (xs[1] as number) - (xs[0] as number)
					: box.maxX - box.minX,
			y:
				ys.length > 1
					? (ys[1] as number) - (ys[0] as number)
					: box.maxY - box.minY,
		};
		// Samples at the cells' centres, between the ticks: off the axis lines
		// (which stand on ticks) and inside the range, so no arrow sits on an
		// axis or reaches past its end.
		const centres = (values: number[]) =>
			values.length > 1
				? values.slice(1).map((value, i) => ((values[i] as number) + value) / 2)
				: values;
		xs = centres(xs);
		ys = centres(ys);

		const points: Point[] = [];
		for (const y of ys) for (const x of xs) points.push({ x, y });

		const spanX = box.maxX - box.minX;
		const spanY = box.maxY - box.minY;
		return {
			points,
			spacing,
			cell: {
				width: spanX > 0 ? (size.width * spacing.x) / spanX : size.width,
				height: spanY > 0 ? (size.height * spacing.y) / spanY : size.height,
			},
		};
	});

	/**
	 * The ramp itself, plus whether it is degenerately a single colour: a
	 * one-entry stop list or a bare `stroke` with no `ramp` at all. A named
	 * colormap or caller function is never single — there is no one "the"
	 * colour to read off a `(t) => string` without sampling it, and sampling
	 * it at an arbitrary `t` would be a silent, surprising choice, so those
	 * always quantise into `DEFAULT_BANDS` (or `props.bands`) nodes.
	 */
	const colormap = lazy<{ ramp: (t: number) => string; single: boolean }>(
		() => {
			const spec = props.ramp;
			if (isStopList(spec) && spec.length > 0) {
				return { ramp: colorRamp(spec), single: spec.length < 2 };
			}
			if (spec !== undefined && !isStopList(spec)) {
				return { ramp: resolveColormap(spec), single: false };
			}
			if (props.stroke !== undefined && !isGradientSpec(props.stroke)) {
				return {
					ramp: colorRamp([resolveColor(props.stroke, theme)]),
					single: true,
				};
			}
			const palette = theme.palette;
			return {
				ramp: colorRamp([
					palette.series[1] ?? palette.muted,
					palette.series[0] ?? palette.accent,
				]),
				single: false,
			};
		},
	);

	/** One colour means one node; no point quantising a constant. */
	const bandCount = lazy(() =>
		colormap().single
			? 1
			: Math.max(1, Math.round(props.bands ?? DEFAULT_BANDS)),
	);

	const bandColors = lazy(() => {
		const ramp = colormap().ramp;
		const count = bandCount();
		return Array.from({ length: count }, (_, index) =>
			ramp(count === 1 ? 1 : index / (count - 1)),
		);
	});

	const bandIndex = (magnitude: number, low: number, high: number): number => {
		const count = bandCount();
		if (count === 1) return 0;
		if (!(high > low)) return count - 1;
		const t = (magnitude - low) / (high - low);
		return Math.max(0, Math.min(count - 1, Math.floor(t * count)));
	};

	const magnitudeSpan = (max: number): [number, number] =>
		props.magnitudeRange ?? [0, max];

	const sceneSpeedAt = (at: Point): number => {
		const vector = props.function(at);
		if (!isFinitePoint(vector)) return Number.NaN;
		const mapped = toSceneVector(at, vector);
		return Math.hypot(mapped.x, mapped.y);
	};

	/**
	 * Step size and count for a flow line. Without `virtualTime`, the time is
	 * derived from the median sampled speed so lines cross a fair fraction of the
	 * plot at any scale.
	 */
	const flow = (
		virtualTime?: number,
		steps?: number,
	): { dt: number; steps: number } => {
		const count = Math.max(1, Math.round(steps ?? DEFAULT_STREAM_STEPS));
		if (virtualTime !== undefined)
			return { dt: virtualTime / count, steps: count };

		const speeds = lattice()
			.points.map(sceneSpeedAt)
			.filter((speed) => Number.isFinite(speed) && speed > 0)
			.sort((a, b) => a - b);
		if (speeds.length === 0) return { dt: 0, steps: count };

		const median = speeds[speeds.length >> 1] as number;
		const size = sceneSize();
		const distance = DEFAULT_CROSSING * Math.min(size.width, size.height);
		return { dt: distance / median / count, steps: count };
	};

	/**
	 * Inside a coordinate system a field covers the plane, so by default it
	 * paints under the axes and their numbers rather than over them.
	 */
	const z = () => props.zIndex ?? (coords ? UNDER_AXES_Z_INDEX : undefined);

	return {
		domain,
		z,
		toScene,
		toSceneVector,
		sceneSize,
		lattice,
		bandCount,
		bandColors,
		bandIndex,
		magnitudeSpan,
		sceneSpeedAt,
		flow,
	};
}
