/**
 * Shape stroke painting for the Canvas2D renderer: the reveal cache keyed on
 * the geometry array identity, the polyline and curve geometry sources, and
 * plain, revealed and `strokeAlong` strokes.
 */

import type {
	ArcTable,
	CurveArcTable,
	CurvePath,
	Polyline,
} from "../geometry/index.js";
import {
	measure,
	measureCurve,
	revealedPolylines,
	revealLength,
	revealRuns,
	sliceBetween,
	sliceCurveBetween,
} from "../geometry/index.js";
import type { ShapeSpec } from "../spec/types.js";
import type { PathTarget } from "./paint.js";
import {
	curvesPath2D,
	ringsPath2D,
	tracePath,
	tracePolyline,
} from "./paint.js";
import { revealedCurves } from "./paint-items.js";

/**
 * Arc-length tables for one node, kept between frames and keyed on the identity
 * of the node's `polylines` or `curvePaths` (see the module header). Measured in
 * scene units, so camera moves never invalidate them.
 *
 * @category Renderer & paint
 */
export type RevealCache =
	| { kind: "polyline"; source: Polyline[]; tables: ArcTable[]; total: number }
	| {
			kind: "curve";
			source: CurvePath[];
			tables: CurveArcTable[];
			total: number;
	  };

/** The two fields every geometry source's cached entry has in common. */
type RevealEntry<T extends ArcTable | CurveArcTable> = {
	tables: T[];
	total: number;
};

function revealFor(
	cache: Map<number, RevealCache>,
	spec: ShapeSpec,
): RevealCache {
	const existing = cache.get(spec.id);
	if (spec.curvePaths) {
		const curvePaths = spec.curvePaths;
		if (existing?.kind === "curve" && existing.source === curvePaths) {
			return existing;
		}
		const tables = curvePaths.map(measureCurve);
		const entry: RevealCache = {
			kind: "curve",
			source: curvePaths,
			tables,
			total: revealLength(tables),
		};
		cache.set(spec.id, entry);
		return entry;
	}

	if (existing?.kind === "polyline" && existing.source === spec.polylines) {
		return existing;
	}
	const tables = spec.polylines.map(measure);
	const entry: RevealCache = {
		kind: "polyline",
		source: spec.polylines,
		tables,
		total: revealLength(tables),
	};
	cache.set(spec.id, entry);
	return entry;
}

/**
 * One geometry representation's stroke operations (polyline or curve), picked
 * once per `drawShape`. Two concrete builders rather than a union keep `T` and
 * `P` linked for the type checker.
 */
export interface GeometrySource<T extends ArcTable | CurveArcTable, P> {
	/** Every part, in spec order — what a progress>=1 stroke draws directly,
	 * with no arc-length table needed. */
	rings: (spec: ShapeSpec) => P[];
	slice: (table: T, from: number, to: number) => P;
	trace: (ctx: PathTarget, piece: P) => void;
	isEmpty: (piece: P) => boolean;
	/**
	 * The fully-revealed stroke as a cached `Path2D`, or null where there is no
	 * `Path2D` to cache (drawing then traces into the context).
	 */
	path: (spec: ShapeSpec) => Path2D | null;
	/** The cached arc-length tables, measuring (and caching) on first access. */
	entry: (spec: ShapeSpec, cache: Map<number, RevealCache>) => RevealEntry<T>;
	/** The pieces a partial reveal draws, per the budget-in-order rule. */
	revealedOf: (tables: T[], total: number, progress: number) => P[];
}

/**
 * The polyline representation's operations. Static: building a closure
 * object per shape per frame per camera was measurable garbage.
 */
export const POLYLINE_SOURCE: GeometrySource<ArcTable, Polyline> = {
	rings: (spec) => spec.polylines,
	slice: sliceBetween,
	trace: tracePolyline,
	isEmpty: (piece) => piece.length < 2,
	path: (spec) => ringsPath2D(spec.polylines),
	entry: (spec, cache) => revealFor(cache, spec) as RevealEntry<ArcTable>,
	revealedOf: revealedPolylines,
};

/** The curve-native representation's operations; only for specs with `curvePaths`. */
export const CURVE_SOURCE: GeometrySource<CurveArcTable, CurvePath> = {
	rings: (spec) => spec.curvePaths as CurvePath[],
	slice: sliceCurveBetween,
	trace: tracePath,
	isEmpty: (piece) => piece.segments.length === 0,
	path: (spec) => curvesPath2D(spec.curvePaths as CurvePath[]),
	entry: (spec, cache) => revealFor(cache, spec) as RevealEntry<CurveArcTable>,
	revealedOf: revealedCurves,
};

/**
 * The stroke half of `drawShape`, written once against `GeometrySource<T, P>`
 * instead of twice (or three times, counting `strokeAlongBands`'s former
 * private copy of this same `curvePaths ?` check) against the concrete
 * representations. Assumes the caller has already checked the shape actually
 * strokes and has called `applyStrokeStyle` — this only adds path data and
 * calls `stroke()`.
 */
export function drawStroke<T extends ArcTable | CurveArcTable, P>(
	ctx: CanvasRenderingContext2D,
	spec: ShapeSpec,
	src: GeometrySource<T, P>,
	cache: Map<number, RevealCache>,
): void {
	if (spec.style.along && spec.style.along.colors.length > 0) {
		strokeAlongBands(
			ctx,
			spec,
			src.entry(spec, cache),
			src.slice,
			src.trace,
			src.isEmpty,
		);
		return;
	}

	if (spec.progress >= 1) {
		// Fully revealed: the stroke is the whole geometry, which is the same
		// path every frame — and every camera — until the shape changes, so it
		// is built once as a `Path2D` and handed to the canvas.
		const path = src.path(spec);
		if (path) {
			ctx.stroke(path);
			return;
		}
		ctx.beginPath();
		for (const piece of src.rings(spec)) src.trace(ctx, piece);
		ctx.stroke();
		return;
	}

	// One budget across the whole shape, spent in order: a multi-part shape
	// draws part by part the way you'd draw it — an arrow's shaft, then its
	// head — rather than every part growing at once. For the polyline
	// representation this is `revealedPolylines`, also shared with
	// `interact/hit.ts`'s "how much of this outline is actually on screen"
	// — see that function's doc comment for why the two must never compute
	// a different answer. The curve representation has no such second
	// caller (yet); see `revealedCurves`'s doc comment for why it is not
	// pulled up to sit beside `revealedPolylines` on that basis alone.
	const entry = src.entry(spec, cache);
	ctx.beginPath();
	for (const piece of src.revealedOf(entry.tables, entry.total, spec.progress))
		src.trace(ctx, piece);
	// Shorter than it is wide, a stroke is all cap: a round-capped one would
	// paint a dot a stroke-width across before it has any length. It fades up
	// over its first stroke-width of length instead.
	const drawn = entry.total * spec.progress;
	const width = spec.style.strokeWidth;
	if (drawn > 0 && drawn < width) {
		const alpha = ctx.globalAlpha;
		ctx.globalAlpha = alpha * (drawn / width);
		ctx.stroke();
		ctx.globalAlpha = alpha;
		return;
	}
	ctx.stroke();
}

/**
 * Strokes a shape one arc-length band per colour (`strokeAlong`): N `stroke()`
 * calls, since `strokeStyle` is one value per call. Adjacent pieces share their
 * boundary point so round caps hide the seams (butt caps on sharp bends may
 * show a hairline), dashes restart per piece, and the reveal budget is spent
 * before the bands are clipped to it.
 */
function strokeAlongBands<T extends ArcTable | CurveArcTable, P>(
	ctx: CanvasRenderingContext2D,
	spec: ShapeSpec,
	entry: { tables: T[]; total: number },
	slice: (table: T, from: number, to: number) => P,
	trace: (ctx: PathTarget, piece: P) => void,
	isEmpty: (piece: P) => boolean,
): void {
	const { colors, scope } = spec.style.along as NonNullable<
		ShapeSpec["style"]["along"]
	>;
	const perPolyline = scope === "polyline";
	if (entry.total <= 0) return;

	let budget = entry.total * spec.progress;
	let travelled = 0;

	// Spend the reveal run by run, as `spendReveal` does: subpaths sharing a
	// start (both sides of an arrowhead) grow out together and cost their
	// longest member once.
	for (const [from, to] of revealRuns(entry.tables)) {
		if (budget <= 0) break;
		let longest = 0;
		for (let t = from; t < to; t++) {
			longest = Math.max(longest, (entry.tables[t] as T).total);
		}
		if (longest <= 0) continue;
		const revealed = Math.min(1, budget / longest);
		const offset = travelled;
		budget -= longest;
		travelled += longest;

		// Where this run sits in the colour list's own 0..1 — its whole
		// span when the list restarts per polyline, its share of the shape's
		// total arc length when the list is spent across the node.
		const spanFrom = perPolyline ? 0 : offset / entry.total;
		const spanTo = perPolyline ? 1 : travelled / entry.total;
		const span = spanTo - spanFrom;
		if (span <= 0) continue;

		for (let t = from; t < to; t++) {
			const table = entry.tables[t] as T;
			if (table.total <= 0) continue;
			for (let i = 0; i < colors.length; i++) {
				const bandFrom = (i / colors.length - spanFrom) / span;
				const bandTo = ((i + 1) / colors.length - spanFrom) / span;
				if (bandFrom >= revealed) break;
				if (bandTo <= 0) continue;
				const piece = slice(table, bandFrom, Math.min(bandTo, revealed));
				if (isEmpty(piece)) continue;
				ctx.strokeStyle = colors[i];
				ctx.beginPath();
				trace(ctx, piece);
				ctx.stroke();
			}
		}
	}
}
