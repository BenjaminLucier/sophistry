import { arcCurvePath } from "../geometry/arc.js";
import type { Bounds, CurvePath, Polyline } from "../geometry/index.js";
import { revealedPolylines } from "../geometry/path/arclength.js";
import {
	curveRevealOf,
	polylineRevealOf,
	revealedCurves,
} from "../geometry/path/outline-reveal.js";
import type { MarkOutline, MarksSpec } from "../spec/types.js";
import type { PaintCache } from "./paint.js";
import { applyStrokeStyle } from "./paint.js";

/** Adds item `i`'s outline to the current path. */
function traceItem(
	ctx: CanvasRenderingContext2D,
	spec: MarksSpec,
	i: number,
	x: number,
	y: number,
	unit: Polyline | null,
): void {
	const { shape, extents } = spec;
	if (shape.kind === "rect") {
		const hw = extents[2 * i];
		const hh = extents[2 * i + 1];
		ctx.rect(x - hw, y - hh, hw * 2, hh * 2);
		return;
	}
	const r = extents[i];
	if (unit) {
		ctx.moveTo(x + unit[0].x * r, y + unit[0].y * r);
		for (let k = 1; k < unit.length; k++) {
			ctx.lineTo(x + unit[k].x * r, y + unit[k].y * r);
		}
		ctx.closePath();
		return;
	}
	// The circle shape's own outline (four cubics), not `arc`: the canvas
	// rasterises the two differently, and an item must paint the pixels its
	// shape would.
	const start = UNIT_CIRCLE.start;
	ctx.moveTo(x + start.x * r, y + start.y * r);
	for (const { c1, c2, to } of UNIT_CIRCLE.segments) {
		ctx.bezierCurveTo(
			x + c1.x * r,
			y + c1.y * r,
			x + c2.x * r,
			y + c2.y * r,
			x + to.x * r,
			y + to.y * r,
		);
	}
	ctx.closePath();
}

/** The unit circle as the `circle` shape traces it, scaled per item by `traceItem`. */
const UNIT_CIRCLE: CurvePath = arcCurvePath(0, 0, 1, 0, Math.PI * 2);

/**
 * Paints a marks node: every item in index order, filled then stroked, the way
 * the same items as separate shapes would paint. Items outside `visible` are
 * skipped. Each item is its own path and `fill()`: tracing a run of items into
 * one path looks cheaper but is not (the canvas fills a lone circle or rect on
 * a fast analytic path, and a long path slower than the sum of its parts) and
 * it rasterises edges differently from the single shapes these stand in for,
 * which shows as a faint difference in every dot's outline.
 */
export function drawMarks(
	ctx: CanvasRenderingContext2D,
	spec: MarksSpec,
	paints: PaintCache,
	visible: Bounds | null,
): void {
	const { style, count, centers, extents, fills, alphas, shape } = spec;
	const base = style.opacity * spec.progress;
	if (!(base > 0) || count === 0) return;
	if (
		shape.kind === "outline" ||
		shape.kind === "paths" ||
		spec.strokes ||
		spec.strokeWidths ||
		spec.dashes ||
		spec.progresses ||
		spec.dashOffsets
	) {
		drawItemMarks(ctx, spec, paints, visible);
		return;
	}
	const strokeAlpha = base * (style.strokeOpacity ?? 1);
	const strokes =
		style.stroke !== "none" && style.strokeWidth > 0 && strokeAlpha > 0;
	const constant = typeof fills === "string" ? fills : null;
	if (!strokes && (constant === "none" || constant === "")) return;
	const fillAlpha = base * style.fillOpacity;
	const rect = shape.kind === "rect";
	const unit =
		shape.kind === "polygon" && shape.points.length > 1 ? shape.points : null;
	const pad = strokes ? style.strokeWidth : 0;

	ctx.save();
	if (strokes) applyStrokeStyle(ctx, style, paints);
	let lastFill: string | null = null;
	let lastAlpha = -1;

	for (let i = 0; i < count; i++) {
		const x = centers[2 * i];
		const y = centers[2 * i + 1];
		const ex = rect ? extents[2 * i] : extents[i];
		const ey = rect ? extents[2 * i + 1] : ex;
		if (!(ex >= 0 && ey >= 0) || !Number.isFinite(x) || !Number.isFinite(y))
			continue;
		if (
			visible &&
			(x + ex + pad < visible.minX ||
				x - ex - pad > visible.maxX ||
				y + ey + pad < visible.minY ||
				y - ey - pad > visible.maxY)
		)
			continue;
		const own = alphas ? alphas[i] : 1;
		if (!(own > 0)) continue;

		const fill = constant ?? (fills as readonly string[])[i];
		const paintsItem = !!fill && fill !== "none" && fillAlpha * own > 0;
		if (!paintsItem && !strokes) continue;

		ctx.beginPath();
		traceItem(ctx, spec, i, x, y, unit);
		if (paintsItem) {
			if (fill !== lastFill) {
				ctx.fillStyle = fill;
				lastFill = fill;
			}
			const alpha = fillAlpha * own;
			if (alpha !== lastAlpha) {
				ctx.globalAlpha = alpha;
				lastAlpha = alpha;
			}
			ctx.fill();
		}
		if (strokes) {
			const alpha = strokeAlpha * own;
			if (alpha !== lastAlpha) {
				ctx.globalAlpha = alpha;
				lastAlpha = alpha;
			}
			ctx.stroke();
		}
	}
	ctx.restore();
}

/**
 * Adds one polyline to the current path, each point placed by an item's linear
 * part (`a b c d`, column-major as in a `Matrix`) and centre (`x`, `y`).
 */
function tracePlacedPolyline(
	ctx: CanvasRenderingContext2D,
	line: Polyline,
	closed: boolean,
	a: number,
	b: number,
	c: number,
	d: number,
	x: number,
	y: number,
): void {
	if (line.length < 2) return;
	ctx.moveTo(
		x + a * line[0].x + c * line[0].y,
		y + b * line[0].x + d * line[0].y,
	);
	for (let k = 1; k < line.length; k++) {
		const p = line[k];
		ctx.lineTo(x + a * p.x + c * p.y, y + b * p.x + d * p.y);
	}
	if (closed) ctx.closePath();
}

/**
 * Adds one curve path to the current path, placed as
 * {@link tracePlacedPolyline} places a polyline: an affine map carries a
 * cubic's control points exactly.
 */
function tracePlacedCurve(
	ctx: CanvasRenderingContext2D,
	path: CurvePath,
	a: number,
	b: number,
	c: number,
	d: number,
	x: number,
	y: number,
): void {
	if (path.segments.length === 0) return;
	const s = path.start;
	ctx.moveTo(x + a * s.x + c * s.y, y + b * s.x + d * s.y);
	for (const segment of path.segments) {
		const { c1, c2, to } = segment;
		ctx.bezierCurveTo(
			x + a * c1.x + c * c1.y,
			y + b * c1.x + d * c1.y,
			x + a * c2.x + c * c2.y,
			y + b * c2.x + d * c2.y,
			x + a * to.x + c * to.y,
			y + b * to.x + d * to.y,
		);
	}
	if (path.closed) ctx.closePath();
}

/**
 * Adds an `outline`/`paths` item's outline to the current path: each point
 * (or curve control point, which an affine map carries exactly) placed by
 * the item's linear part and centre. Starts at subpath `from`.
 */
function traceOutline(
	ctx: CanvasRenderingContext2D,
	outline: MarkOutline,
	transforms: Float64Array | null | undefined,
	i: number,
	x: number,
	y: number,
	from = 0,
): void {
	const a = transforms ? transforms[4 * i] : 1;
	const b = transforms ? transforms[4 * i + 1] : 0;
	const c = transforms ? transforms[4 * i + 2] : 0;
	const d = transforms ? transforms[4 * i + 3] : 1;
	const curves = outline.curvePaths;
	if (curves && curves.length > 0) {
		for (let k = from; k < curves.length; k++)
			tracePlacedCurve(ctx, curves[k], a, b, c, d, x, y);
		return;
	}
	const { polylines, closed, fillFrom = 0 } = outline;
	for (let k = from; k < polylines.length; k++) {
		const ring = closed && k >= fillFrom;
		tracePlacedPolyline(ctx, polylines[k], ring, a, b, c, d, x, y);
	}
}

/* ---------------------------------------------------------------- reveals */

/**
 * Adds the revealed part of a partly revealed item's outline to the current
 * path — one arc-length budget across its subpaths, spent in order, as
 * `drawStroke` reveals a shape — placed as {@link traceOutline} places the
 * whole. Returns the length drawn in scene units: the outline-unit length
 * times the item's scale (exact under a similarity).
 */
function traceRevealed(
	ctx: CanvasRenderingContext2D,
	outline: MarkOutline,
	progress: number,
	transforms: Float64Array | null | undefined,
	i: number,
	x: number,
	y: number,
): number {
	const a = transforms ? transforms[4 * i] : 1;
	const b = transforms ? transforms[4 * i + 1] : 0;
	const c = transforms ? transforms[4 * i + 2] : 0;
	const d = transforms ? transforms[4 * i + 3] : 1;
	const curves = outline.curvePaths;
	let total: number;
	if (curves && curves.length > 0) {
		const entry = curveRevealOf(curves);
		total = entry.total;
		for (const piece of revealedCurves(entry.tables, total, progress))
			tracePlacedCurve(ctx, piece, a, b, c, d, x, y);
	} else {
		const entry = polylineRevealOf(outline.polylines);
		total = entry.total;
		// Revealed pieces are open, as a shape's are: a fully spent closed
		// polyline already ends on its first point.
		for (const piece of revealedPolylines(entry.tables, total, progress))
			tracePlacedPolyline(ctx, piece, false, a, b, c, d, x, y);
	}
	return total * progress * Math.sqrt(Math.abs(a * d - b * c));
}

/**
 * `drawMarks` for layers whose items each have their own outline or stroke:
 * the `outline` and `paths` kinds (an outline placed per item by
 * `transforms` and `centers`; only closed outlines are filled), and any kind
 * with per-item `strokes`, `strokeWidths`, `dashes`, `dashOffsets` or
 * `progresses`. Same order and culling as the plain path.
 *
 * A partly revealed item paints as `drawShape` paints a shape at that
 * progress: a closed outline fills whole at its fill opacity times its
 * progress, the stroke traces only the revealed length (fading up over its
 * first stroke width).
 */
function drawItemMarks(
	ctx: CanvasRenderingContext2D,
	spec: MarksSpec,
	paints: PaintCache,
	visible: Bounds | null,
): void {
	const { style, count, centers, extents, fills, alphas, shape } = spec;
	const { transforms, strokes, strokeWidths, dashes } = spec;
	const { progresses, dashOffsets } = spec;
	const base = style.opacity * spec.progress;
	const constant = typeof fills === "string" ? fills : null;
	const fillAlpha = base * style.fillOpacity;
	const rect = shape.kind === "rect";
	const unit =
		shape.kind === "polygon" && shape.points.length > 1 ? shape.points : null;
	const single: MarkOutline | null = shape.kind === "outline" ? shape : null;
	const outlines = shape.kind === "paths" ? shape.outlines : null;
	const strokeAlpha = base * (style.strokeOpacity ?? 1);
	const sharedStrokes = style.stroke !== "none";

	ctx.save();
	applyStrokeStyle(ctx, style, paints);
	let lastStroke: string | null = null;
	let lastWidth = style.strokeWidth;
	let lastDash: readonly number[] | null | undefined = style.dash;
	// What `applyStrokeStyle` left: the shared offset where there is a shared
	// dash, else unknown (NaN, so the first item with a dash sets it).
	let lastDashOffset =
		style.dash && style.dash.length > 0 ? style.dashOffset : Number.NaN;
	let lastFill: string | null = null;
	let lastAlpha = -1;

	for (let i = 0; i < count; i++) {
		const x = centers[2 * i];
		const y = centers[2 * i + 1];
		const ex = rect ? extents[2 * i] : extents[i];
		const ey = rect ? extents[2 * i + 1] : ex;
		if (!(ex >= 0 && ey >= 0) || !Number.isFinite(x) || !Number.isFinite(y))
			continue;
		const stroke = strokes ? strokes[i] : null;
		const width = strokeWidths ? strokeWidths[i] : style.strokeWidth;
		const strokesItem =
			strokeAlpha > 0 &&
			(strokes ? !!stroke && stroke !== "none" : sharedStrokes) &&
			width > 0;
		const pad = strokesItem ? width * (style.lineJoin === "miter" ? 5 : 1) : 0;
		if (
			visible &&
			(x + ex + pad < visible.minX ||
				x - ex - pad > visible.maxX ||
				y + ey + pad < visible.minY ||
				y - ey - pad > visible.maxY)
		)
			continue;
		const own = alphas ? alphas[i] : 1;
		if (!(own > 0)) continue;
		const outline = outlines ? outlines[i] : single;
		if ((outlines || single) && !outline) continue;
		// Only an outline reveals; at 0 the item paints nothing.
		const reveal = progresses && outline ? Math.min(1, progresses[i]) : 1;
		if (!(reveal > 0)) continue;
		const partial = reveal < 1;

		const fill = constant ?? (fills as readonly string[])[i];
		// The fill comes up with the reveal, as a shape's does.
		const itemFillAlpha = fillAlpha * own * reveal;
		const paintsItem =
			(!outline || outline.closed) &&
			!!fill &&
			fill !== "none" &&
			itemFillAlpha > 0;
		if (!paintsItem && !strokesItem) continue;

		// Subpaths before `fillFrom` are stroked only, so the fill has a path of
		// its own when there are any.
		const fillFrom = (paintsItem && outline?.fillFrom) || 0;
		// A partly revealed stroke traces its own path below, so the whole
		// outline is only traced when something fills or strokes all of it.
		if (paintsItem || !partial) {
			ctx.beginPath();
			if (outline) traceOutline(ctx, outline, transforms, i, x, y, fillFrom);
			else traceItem(ctx, spec, i, x, y, unit);
		}
		if (paintsItem) {
			if (fill !== lastFill) {
				ctx.fillStyle = fill;
				lastFill = fill;
			}
			const alpha = itemFillAlpha;
			if (alpha !== lastAlpha) {
				ctx.globalAlpha = alpha;
				lastAlpha = alpha;
			}
			ctx.fill();
		}
		if (strokesItem) {
			if (stroke !== null && stroke !== lastStroke) {
				ctx.strokeStyle = stroke;
				lastStroke = stroke;
			}
			if (width !== lastWidth) {
				ctx.lineWidth = Math.max(1e-6, width);
				lastWidth = width;
			}
			if (dashes) {
				const dash = dashes[i] ?? null;
				if (dash !== lastDash) {
					ctx.setLineDash(dash && dash.length > 0 ? (dash as number[]) : []);
					lastDash = dash;
				}
			}
			if (dashOffsets) {
				const dash = dashes ? (dashes[i] ?? null) : style.dash;
				const offset = dashOffsets[i];
				if (dash && dash.length > 0 && offset !== lastDashOffset) {
					ctx.lineDashOffset = offset;
					lastDashOffset = offset;
				}
			}
			let alpha = strokeAlpha * own;
			if (partial && outline) {
				ctx.beginPath();
				const drawn = traceRevealed(ctx, outline, reveal, transforms, i, x, y);
				// Shorter than it is wide, a stroke is all cap: it fades up over
				// its first stroke width of length, as a shape's does.
				if (drawn > 0 && drawn < width) alpha *= drawn / width;
			} else if (fillFrom > 0 && outline) {
				ctx.beginPath();
				traceOutline(ctx, outline, transforms, i, x, y);
			}
			if (alpha !== lastAlpha) {
				ctx.globalAlpha = alpha;
				lastAlpha = alpha;
			}
			ctx.stroke();
		}
	}
	ctx.restore();
}
