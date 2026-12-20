/**
 * Shape geometry and transform baking: authored geometry and its local TRS to
 * scene-unit polylines, curves, paint frames and the final `ShapeSpec`.
 */

import type { CurvePath, Point, Polyline } from "../geometry/index.js";
import { boundsOf, centerOf, curvePathToPolyline } from "../geometry/index.js";
import type { Matrix } from "../geometry/transform.js";
import {
	applyToCurvePath,
	applyToPoint,
	applyToPolyline,
	compose,
	fromTranslationRotationScale,
	scaleFactorOf,
	translate,
} from "../geometry/transform.js";
import { writeLagRatio } from "../geometry/write-phase.js";
import type { PaintFrame } from "./gradient.js";
import type { ClipRegion, ShapeSpec, StrokeStyle } from "./types.js";

/**
 * How a many-piece shape reveals under `progress`, the way Manim writes: pieces
 * in order with a lag, each tracing its outline (in the stroke paint, or the
 * fill paint if there is no stroke) and then filling in as the outline thins.
 * At `progress` 1 the shape draws as it would without this.
 *
 * @category Extending
 */
export interface ShapeWrite {
	/** Index of each piece's first polyline, ascending. A glyph with a counter is one piece of two polylines. */
	pieces: number[];
	/** Manim's `lag_ratio`. Defaults to `writeLagRatio(pieces.length)`, `Write`'s own default. */
	lagRatio?: number;
	/** Width of the outline being traced, in the shape's own units (scaled like `strokeWidth`). */
	outlineWidth: number;
}

/**
 * What a shape definition hands `ShapeNode`: untransformed geometry in the
 * shape's own units.
 *
 * @category Extending
 */
export interface ShapeGeometry {
	/**
	 * Flattened, drawable points. Optional when `curvePaths` is given — the
	 * shape node derives it automatically (`curvePathToPolyline`, default
	 * tolerance) for bounds and hit-testing, which is now this field's only
	 * remaining job wherever native curves exist. A producer supplying neither
	 * field is a bug, not a supported state.
	 */
	polylines?: Polyline[];
	/** Whether each polyline is closed back to its start (and so can be filled). */
	closed: boolean;
	/**
	 * Index of the first polyline that takes part in the fill. Defaults to 0.
	 *
	 * A shape is sometimes part outline and part region: an arrow is a shaft
	 * plus a head, and only the head has area. Filling every polyline turns a
	 * *curved* shaft into a crescent, because closing an arc encloses one. The
	 * straight case hid this — a two-point shaft closes to nothing.
	 */
	fillFrom?: number;
	/**
	 * Indices of the polylines that take part in the fill, when they are not one
	 * suffix. Overrides `fillFrom`. Use this when a shape repeats a shaft-and-head
	 * or stroke-and-area pair in draw order, so the head fills without forcing
	 * every head after every shaft.
	 */
	fillRings?: readonly number[];
	/**
	 * Reveal the shape as Manim's `Write` reveals a group, piece by piece,
	 * instead of tracing one outline. Optional; see {@link ShapeWrite}.
	 */
	write?: ShapeWrite;
	/**
	 * Native curve geometry, parallel to `polylines` — same subpath count and
	 * order — for a shape component that wants the renderer to draw/reveal its
	 * curves natively (`tracePath`) instead of the flattened run. Optional and
	 * unused by every shape component today; see `ShapeSpec.curvePaths`.
	 */
	curvePaths?: CurvePath[];
	/**
	 * Where the outline sits, as a translation applied before the shape's own
	 * transform. Build the outline about the origin and put its position here
	 * (a circle's centre, a rect's), and moving the shape changes a matrix
	 * instead of rebuilding and re-flattening its outline: the arrays keep their
	 * identity, so every cache keyed on them survives the move. Defaults to none.
	 */
	offset?: Point;
}

/** Flattened `curvePaths` arrays, so a curve outline is flattened once however often it is asked for. */
const flattened = new WeakMap<CurvePath[], Polyline[]>();

/**
 * `geometry.polylines` if the producer gave one, else flattened from
 * `curvePaths` at a single sensible default tolerance. `polylines` is purely
 * an internal derived artifact for bounds/hit-testing wherever `curvePaths`
 * exists — rendering reads `curvePaths` natively — so there is no
 * per-producer tolerance to thread through here. A producer that hands over
 * neither field is a bug, not a supported state, hence the throw rather than
 * a quiet `[]`.
 */
export function derivePolylines(geometry: ShapeGeometry): Polyline[] {
	if (geometry.polylines) return geometry.polylines;
	if (!geometry.curvePaths) {
		throw new Error("Geometry needs polylines or curvePaths.");
	}
	return flattenCurves(geometry.curvePaths);
}

/** `curvePaths` flattened at the default tolerance, cached on the array's identity. */
export function flattenCurves(curvePaths: CurvePath[]): Polyline[] {
	let lines = flattened.get(curvePaths);
	if (!lines) {
		lines = curvePaths.map((c) => curvePathToPolyline(c));
		flattened.set(curvePaths, lines);
	}
	return lines;
}

/**
 * The transform-affecting subset of `ShapeProps` — everything `bakeLocalTransform` reads.
 *
 * @category Baking
 */
export interface LocalTransformInput {
	/**
	 * Translation.
	 * @default 0
	 */
	x?: number;
	/**
	 * Translation.
	 * @default 0
	 */
	y?: number;
	/** Radians, anticlockwise (y up). */
	rotation?: number;
	/**
	 * Uniform scale factor.
	 * @default 1
	 */
	scale?: number;
	/** Pivot for rotation and scale. Defaults to the centre of the shape's box. */
	origin?: Point;
}

/**
 * A shape's own translate/rotate/scale, or `null` for the identity (the common,
 * cheap case). `flatPolylines` is a thunk so the default pivot is only measured
 * under rotation or scale.
 *
 * @param input - The shape's `x`/`y`/`rotation`/`scale`/`origin`.
 * @param placeDelta - The resolved `place` offset, added to `x`/`y`.
 * @param flatPolylines - Thunk returning the shape's polylines, called only to find the default pivot.
 * @param offset - The geometry's own `offset` (see `ShapeGeometry`), applied first.
 * @returns The local matrix, or null when it would be the identity.
 *
 * @category Baking
 */
export function bakeLocalTransform(
	input: LocalTransformInput,
	placeDelta: Point,
	flatPolylines: () => Polyline[],
	offset?: Point,
): Matrix | null {
	const { rotation, scale } = input;
	const ox = offset?.x ?? 0;
	const oy = offset?.y ?? 0;
	const x = (input.x ?? 0) + placeDelta.x;
	const y = (input.y ?? 0) + placeDelta.y;
	const scaled = scale !== undefined && scale !== 1;
	if (!rotation && !scaled) {
		// Pure translation: the pivot cancels out of `fromTranslationRotationScale`, so skip the
		// bounds pass that finds it. Exact `x`/`y`, where the pivoted form
		// would round through `(x + o) - o`.
		const tx = x + ox;
		const ty = y + oy;
		return tx || ty ? translate(tx, ty) : null;
	}
	const lines = flatPolylines();
	// The default pivot is the centre of the shape as placed by its offset.
	const center = lines.some((line) => line.length > 0)
		? centerOf(boundsOf(lines))
		: { x: 0, y: 0 };
	const origin = input.origin ?? { x: center.x + ox, y: center.y + oy };
	const trs = fromTranslationRotationScale({
		x,
		y,
		rotation,
		scaleX: scale,
		origin,
	});
	return ox || oy ? compose(trs, translate(ox, oy)) : trs;
}

/**
 * The local-to-scene matrix for a shape's geometry: the space's accumulated
 * `<Group>` matrix with the shape's own transform on top.
 *
 * @param spaceMatrix - The ambient space's accumulated local-to-scene matrix.
 * @param local - The shape's own matrix from {@link bakeLocalTransform}, or null.
 * @returns The combined matrix.
 *
 * @category Baking
 */
export function bakeMatrix(spaceMatrix: Matrix, local: Matrix | null): Matrix {
	return local ? compose(spaceMatrix, local) : spaceMatrix;
}

/** Whether `m` leaves every point where it is. */
function isIdentity(m: Matrix): boolean {
	return (
		m.a === 1 && m.b === 0 && m.c === 0 && m.d === 1 && m.e === 0 && m.f === 0
	);
}

/**
 * Whether `m` is a similarity — rotation, uniform scale, reflection and
 * translation, nothing that stretches one direction more than another — so a
 * stroke drawn under it keeps an even width. Within a relative tolerance, so
 * a rotation's rounding does not count as a shear.
 *
 * @category Baking
 */
export function isSimilarity(m: Matrix): boolean {
	const xx = m.a * m.a + m.b * m.b;
	const yy = m.c * m.c + m.d * m.d;
	const xy = m.a * m.c + m.b * m.d;
	const scale = Math.max(xx, yy);
	if (!(scale > 0) || !Number.isFinite(scale)) return false;
	return Math.abs(xx - yy) <= 1e-9 * scale && Math.abs(xy) <= 1e-9 * scale;
}

/**
 * Every polyline vertex mapped through `matrix`. With the identity the input
 * array is returned as is, keeping its identity; treat the result as immutable.
 *
 * @param flatPolylines - Polylines in the shape's local units.
 * @param matrix - The matrix from {@link bakeMatrix}.
 * @returns Polylines in scene units.
 *
 * @category Baking
 */
export function bakePolylines(
	flatPolylines: Polyline[],
	matrix: Matrix,
): Polyline[] {
	if (isIdentity(matrix)) return flatPolylines;
	return flatPolylines.map((line) => applyToPolyline(matrix, line));
}

/**
 * The curve form of {@link bakePolylines}; `undefined` when the shape has no
 * `curvePaths`.
 *
 * @param sourceCurvePaths - Curve paths in the shape's local units, if it has any.
 * @param matrix - The matrix from {@link bakeMatrix}.
 * @returns The curve paths in scene units, or undefined.
 *
 * @category Baking
 */
export function bakeCurvePaths(
	sourceCurvePaths: CurvePath[] | undefined,
	matrix: Matrix,
): CurvePath[] | undefined {
	if (!sourceCurvePaths || isIdentity(matrix)) return sourceCurvePaths;
	return sourceCurvePaths.map((path) => applyToCurvePath(matrix, path));
}

/**
 * The frame a `units: "bbox"` gradient resolves against: the shape's own box
 * plus its full matrix. Build it lazily; measuring is a pass over every point.
 *
 * @param flatPolylines - The shape's polylines in local units; their bounds become the gradient box.
 * @param matrix - The shape's full matrix from {@link bakeMatrix}.
 * @returns A {@link PaintFrame} for `resolvePaint`.
 *
 * @category Baking
 */
export function bakePaintFrame(
	flatPolylines: Polyline[],
	matrix: Matrix,
): PaintFrame {
	return {
		box: boundsOf(flatPolylines),
		toScene: (at) => applyToPoint(matrix, at),
		sceneUnitsPerUnit: scaleFactorOf(matrix),
	};
}

/**
 * A shape's {@link ShapeWrite} as the renderer takes it: the lag resolved to
 * its default and the outline width in scene units.
 *
 * @param write - The authored write, if any.
 * @param penScale - What `strokeWidth` is scaled by, so the outline scales with it.
 * @returns The resolved write, or undefined.
 *
 * @category Baking
 */
export function resolveWrite(
	write: ShapeWrite | undefined,
	penScale: number,
): ShapeSpec["write"] {
	if (!write || write.pieces.length === 0) return undefined;
	return {
		pieces: write.pieces,
		lagRatio: write.lagRatio ?? writeLagRatio(write.pieces.length),
		outlineWidth: write.outlineWidth * penScale,
	};
}

/**
 * Pure assembly of the final `ShapeSpec` from already-baked pieces — nothing left to convert.
 *
 * @param options - Id, optional `zIndex` (default 0), baked polylines and style, `closed`, `progress`, and optional `fillFrom`/`write`/`curvePaths`/`clip`.
 * @returns The `ShapeSpec` the renderer paints.
 *
 * @category Baking
 */
export function bakeShapeSpec(options: {
	id: number;
	zIndex?: number;
	polylines: Polyline[];
	closed: boolean;
	fillFrom?: number;
	fillRings?: readonly number[];
	write?: ShapeSpec["write"];
	curvePaths?: CurvePath[];
	style: StrokeStyle;
	progress: number;
	clip?: readonly ClipRegion[];
	/**
	 * Local geometry and its matrix (see `ShapeSpec.local`). When given,
	 * `polylines` and `curvePaths` are ignored and derived from it on first
	 * read instead.
	 */
	local?: NonNullable<ShapeSpec["local"]>;
}): ShapeSpec {
	if (options.local) return localShapeSpec(options, options.local);
	return {
		kind: "shape",
		id: options.id,
		zIndex: options.zIndex ?? 0,
		polylines: options.polylines,
		closed: options.closed,
		fillFrom: options.fillFrom ?? 0,
		...(options.fillRings ? { fillRings: options.fillRings } : {}),
		...(options.write ? { write: options.write } : {}),
		...(options.curvePaths ? { curvePaths: options.curvePaths } : {}),
		style: options.style,
		progress: options.progress,
		...(options.clip ? { clip: options.clip } : {}),
	};
}

/**
 * A spec drawn from local geometry: `polylines` and `curvePaths` are getters
 * that bake the outline into scene units the first time something reads them
 * (a hover, a focus ring), once per spec. Most frames read neither, since the
 * renderer draws `local` under its transform.
 */
/**
 * A plain copy of a shape spec with its lazily baked `polylines` and
 * `curvePaths` resolved into own properties, for comparing, logging or
 * serialising specs. (A spec carrying local geometry keeps those two on its
 * prototype, so a spread or `JSON.stringify` would miss them.)
 *
 * @param spec - Any shape spec.
 * @returns An own-property copy; `curvePaths` only when the spec has curves.
 * @category Baking
 */
export function plainShapeSpec(spec: ShapeSpec): ShapeSpec {
	const copy: ShapeSpec = { ...spec, polylines: spec.polylines };
	const curvePaths = spec.curvePaths;
	if (curvePaths) copy.curvePaths = curvePaths;
	return copy;
}

function localShapeSpec(
	options: Parameters<typeof bakeShapeSpec>[0],
	local: NonNullable<ShapeSpec["local"]>,
): ShapeSpec {
	return new LocalShapeSpec(options, local);
}

/**
 * A spec carrying local geometry, with its scene-unit `polylines` and
 * `curvePaths` baked on first read.
 *
 * A class rather than an object literal with getters (plus a
 * `defineProperty` for `curvePaths`): the literal cost a few hundred
 * nanoseconds per spec and left every spec a dictionary-mode object, which
 * then slowed every read the collector and renderer make. Here the getters
 * live on the prototype, so a spec is a plain fast object built once per
 * changed shape per frame. The getters are inherited rather than own
 * properties: read them directly, don't spread or serialise a spec to get
 * them.
 */
class LocalShapeSpec implements ShapeSpec {
	readonly kind = "shape";
	readonly id: number;
	readonly zIndex: number;
	readonly closed: boolean;
	readonly fillFrom: number;
	// `declare`d: an optional class field would otherwise be defined as an
	// own `undefined`, and `"clip" in spec` means "this node is clipped".
	declare readonly fillRings?: readonly number[];
	declare readonly write?: ShapeSpec["write"];
	readonly local: NonNullable<ShapeSpec["local"]>;
	readonly style: StrokeStyle;
	readonly progress: number;
	declare readonly clip?: readonly ClipRegion[];
	#polylines: Polyline[] | undefined;
	#curvePaths: CurvePath[] | undefined;

	constructor(
		options: Parameters<typeof bakeShapeSpec>[0],
		local: NonNullable<ShapeSpec["local"]>,
	) {
		this.id = options.id;
		this.zIndex = options.zIndex ?? 0;
		this.closed = options.closed;
		this.fillFrom = options.fillFrom ?? 0;
		if (options.fillRings) this.fillRings = options.fillRings;
		this.local = local;
		this.style = options.style;
		this.progress = options.progress;
		// Present only when given, so equality checks see the same keys.
		if (options.write) this.write = options.write;
		if (options.clip) this.clip = options.clip;
	}

	get polylines(): Polyline[] {
		this.#polylines ??= bakePolylines(
			this.local.polylines,
			this.local.transform,
		);
		return this.#polylines;
	}

	get curvePaths(): CurvePath[] | undefined {
		const source = this.local.curvePaths;
		if (!source) return undefined;
		this.#curvePaths ??= bakeCurvePaths(source, this.local.transform);
		return this.#curvePaths;
	}
}
