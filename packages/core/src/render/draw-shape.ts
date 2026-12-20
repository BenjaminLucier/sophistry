/**
 * Shape painting for the Canvas2D renderer: fill selection, the write pass,
 * local-geometry views with scaled styles and writes, and `drawShape`.
 */

import {
	type ArcTable,
	type CurveArcTable,
	revealLength,
} from "../geometry/index.js";
import { type Matrix, scaleFactorOf } from "../geometry/transform.js";
import { writePhase } from "../geometry/write-phase.js";
import type { ShapeSpec, StrokeStyle } from "../spec/types.js";
import type { GeometrySource, RevealCache } from "./draw-stroke.js";
import { CURVE_SOURCE, drawStroke, POLYLINE_SOURCE } from "./draw-stroke.js";
import type { PaintCache } from "./paint.js";
import {
	applyStrokeStyle,
	curvesPath2D,
	fillCurvePaths,
	fillRings,
	paintsFill,
	ringsPath2D,
} from "./paint.js";

/** The rings that take part in the fill, by explicit index or by suffix. */
function fillSelection<T>(
	rings: readonly T[],
	fillFrom: number,
	fillRings: readonly number[] | undefined,
): T[] {
	if (!fillRings) return fillFrom > 0 ? rings.slice(fillFrom) : (rings as T[]);
	const selected: T[] = [];
	for (const index of fillRings) {
		const ring = rings[index];
		if (ring !== undefined) selected.push(ring);
	}
	return selected;
}

/**
 * A shape mid-write (see `ShapeWrite`): Manim's `DrawBorderThenFill` per
 * piece, each piece at its own point of the lagged write. A piece fills and
 * then strokes before the next one paints, as Manim draws a submobject.
 */
function drawWrite<T extends ArcTable | CurveArcTable, P>(
	ctx: CanvasRenderingContext2D,
	spec: ShapeSpec,
	src: GeometrySource<T, P>,
	cache: Map<number, RevealCache>,
	paints: PaintCache,
	fill: (rings: P[], opacity: number, from: number, to: number) => void,
): void {
	const { style } = spec;
	const write = spec.write as NonNullable<ShapeSpec["write"]>;
	const { tables } = src.entry(spec, cache);
	const rings = src.rings(spec);
	const { pieces } = write;
	// Manim's outline colour: the stroke when the shape has one, else its fill.
	const strokes = style.stroke !== "none" && style.strokeWidth > 0;
	const outline = strokes ? style.stroke : (style.fill ?? style.stroke);
	const finalWidth = strokes ? style.strokeWidth : 0;
	const fillAllowed = spec.fillRings ? new Set(spec.fillRings) : null;

	const writeStyle: StrokeStyle = { ...style, stroke: outline };
	for (let i = 0; i < pieces.length; i++) {
		const phase = writePhase(spec.progress, i, pieces.length, write.lagRatio);
		// Pieces start in order, so once one has not started none after it has.
		if (phase.border <= 0) break;
		const start = pieces[i];
		const end = i + 1 < pieces.length ? pieces[i + 1] : tables.length;

		if (phase.fill > 0 && paintsFill(style.fill) && spec.closed) {
			if (fillAllowed) {
				const selected: P[] = [];
				for (let r = start; r < end; r++) {
					if (!fillAllowed.has(r)) continue;
					const ring = rings[r];
					if (ring !== undefined) selected.push(ring);
				}
				if (selected.length > 0)
					fill(selected, style.fillOpacity * phase.fill, 0, selected.length);
			} else {
				const from = Math.max(start, spec.fillFrom);
				if (from < end) fill(rings, style.fillOpacity * phase.fill, from, end);
			}
		}

		const width =
			write.outlineWidth + (finalWidth - write.outlineWidth) * phase.fill;
		if (width <= 0 || outline === "none") continue;
		ctx.save();
		writeStyle.strokeWidth = width;
		applyStrokeStyle(ctx, writeStyle, paints);
		ctx.beginPath();
		if (phase.border >= 1) {
			for (let r = start; r < end; r++) src.trace(ctx, rings[r]);
		} else {
			const run = tables.slice(start, end);
			const total = revealLength(run);
			for (const piece of src.revealedOf(run, total, phase.border)) {
				src.trace(ctx, piece);
			}
		}
		ctx.stroke();
		ctx.restore();
	}
}

/** Each style with its lengths divided by a scale, by scale: see {@link localView}. */
const scaledStyles = new WeakMap<
	StrokeStyle,
	{ scale: number; style: StrokeStyle }
>();

function scaledStyle(style: StrokeStyle, scale: number): StrokeStyle {
	if (scale === 1) return style;
	const cached = scaledStyles.get(style);
	if (cached && cached.scale === scale) return cached.style;
	const scaled: StrokeStyle = {
		...style,
		strokeWidth: style.strokeWidth / scale,
		dash: style.dash ? style.dash.map((d) => d / scale) : null,
		dashOffset: style.dashOffset / scale,
	};
	scaledStyles.set(style, { scale, style: scaled });
	return scaled;
}

/** Each write with its lengths divided by a scale, by scale: see {@link localView}. */
const scaledWrites = new WeakMap<
	NonNullable<ShapeSpec["write"]>,
	{ scale: number; write: NonNullable<ShapeSpec["write"]> }
>();

function scaledWrite(
	write: NonNullable<ShapeSpec["write"]>,
	scale: number,
): NonNullable<ShapeSpec["write"]> {
	if (scale === 1) return write;
	const cached = scaledWrites.get(write);
	if (cached && cached.scale === scale) return cached.write;
	const scaled = { ...write, outlineWidth: write.outlineWidth / scale };
	scaledWrites.set(write, { scale, write: scaled });
	return scaled;
}

/** The local outline {@link localView} is currently presenting. */
let presentedLocal: NonNullable<ShapeSpec["local"]> | null = null;

/**
 * One reused object: {@link drawShape} only reads a spec while drawing it, and
 * keeps nothing of it but the arrays it keys its caches on, so presenting
 * every local spec through the same object costs no allocation per shape per
 * frame.
 */
const scratch = {
	kind: "shape" as const,
	id: 0,
	zIndex: 0,
	get polylines() {
		// A getter: a curve outline is drawn from its curves and flattened only
		// if something here needs points.
		return (presentedLocal as NonNullable<typeof presentedLocal>).polylines;
	},
	closed: false,
	fillFrom: 0,
	fillRings: undefined as readonly number[] | undefined,
	write: undefined as ShapeSpec["write"],
	curvePaths: undefined as ShapeSpec["curvePaths"],
	style: undefined as unknown as StrokeStyle,
	progress: 1,
};

/**
 * A spec with local geometry (`ShapeSpec.local`) as {@link drawShape} draws it
 * under its transform: the outline in its own units, and every length the
 * style gives in scene units divided by the transform's scale, so the stroke
 * comes out the width asked for.
 */
function localView(
	spec: ShapeSpec,
	local: NonNullable<ShapeSpec["local"]>,
): ShapeSpec {
	const scale = scaleFactorOf(local.transform) || 1;
	presentedLocal = local;
	scratch.id = spec.id;
	scratch.zIndex = spec.zIndex;
	scratch.closed = spec.closed;
	scratch.fillFrom = spec.fillFrom;
	scratch.fillRings = spec.fillRings;
	scratch.write =
		spec.progress < 1 && spec.write
			? scaledWrite(spec.write, scale)
			: undefined;
	scratch.curvePaths = local.curvePaths;
	scratch.style = scaledStyle(spec.style, scale);
	scratch.progress = spec.progress;
	return scratch as unknown as ShapeSpec;
}

export function drawShape(
	ctx: CanvasRenderingContext2D,
	spec: ShapeSpec,
	cache: Map<number, RevealCache>,
	paints: PaintCache,
	view: Matrix,
): void {
	const local = spec.local;
	if (local) {
		// The outline in its own units under its own matrix: a node that only
		// moved hands over the same arrays, so its `Path2D` and reveal tables are
		// the cached ones. The view is put back rather than saved and restored,
		// which would copy the whole context state per shape.
		const t = local.transform;
		ctx.transform(t.a, t.b, t.c, t.d, t.e, t.f);
		drawShape(ctx, localView(spec, local), cache, paints, view);
		ctx.setTransform(view.a, view.b, view.c, view.d, view.e, view.f);
		return;
	}
	const { style } = spec;

	if (spec.write && spec.progress < 1) {
		// Mid-write the pieces each stand somewhere different, so the whole
		// pass is per piece; once written the shape draws as any other.
		if (spec.progress <= 0 || style.opacity <= 0) return;
		if (spec.curvePaths) {
			drawWrite(
				ctx,
				spec,
				CURVE_SOURCE,
				cache,
				paints,
				(rings, opacity, from, to) =>
					fillCurvePaths(ctx, rings, style, opacity, paints, null, from, to),
			);
		} else {
			drawWrite(
				ctx,
				spec,
				POLYLINE_SOURCE,
				cache,
				paints,
				(rings, opacity, from, to) =>
					fillRings(ctx, rings, style, opacity, paints, null, from, to),
			);
		}
		return;
	}

	if (paintsFill(style.fill) && spec.closed) {
		// The fill comes up with the reveal so `draw` on a filled shape reads as
		// one gesture. Resolve it here, not through `POLYLINE_SOURCE`/`CURVE_SOURCE`:
		// a fill-only shape needs no arc-length table and must not pay for a
		// `measure` pass. Its `Path2D` is built once per geometry array; cached,
		// the rings are only sliced when there is no path to fill.
		if (spec.curvePaths) {
			const path = curvesPath2D(
				spec.curvePaths,
				spec.fillRings ?? spec.fillFrom,
			);
			fillCurvePaths(
				ctx,
				path
					? spec.curvePaths
					: fillSelection(spec.curvePaths, spec.fillFrom, spec.fillRings),
				style,
				style.fillOpacity * spec.progress,
				paints,
				path,
			);
		} else {
			const path = ringsPath2D(spec.polylines, spec.fillRings ?? spec.fillFrom);
			fillRings(
				ctx,
				path
					? spec.polylines
					: fillSelection(spec.polylines, spec.fillFrom, spec.fillRings),
				style,
				style.fillOpacity * spec.progress,
				paints,
				path,
			);
		}
	}

	if (
		style.stroke === "none" ||
		style.strokeWidth <= 0 ||
		style.opacity * (style.strokeOpacity ?? 1) <= 0
	) {
		return;
	}

	ctx.save();
	applyStrokeStyle(ctx, style, paints);

	// The one remaining representation branch in `drawShape`: which concrete
	// `GeometrySource` `drawStroke` runs against. Along-stroke and plain
	// stroke both run through `drawStroke`, so this is the one call site that
	// has to know the two representations exist at all.
	if (spec.curvePaths) drawStroke(ctx, spec, CURVE_SOURCE, cache);
	else drawStroke(ctx, spec, POLYLINE_SOURCE, cache);

	ctx.restore();
}
