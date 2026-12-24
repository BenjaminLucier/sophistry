/**
 * Painting the batched spec kinds ({@link MarksSpec}, {@link ImageSpec}) and
 * the scene-unit culling test every kind uses. Boxes cache on geometry
 * identity.
 */

import { boundsOf } from "../geometry/bounds.js";
import type { Bounds, CurvePath, Polyline } from "../geometry/index.js";
import {
	revealedCurves,
	revealMeasures,
} from "../geometry/path/outline-reveal.js";
import type { Matrix } from "../geometry/transform.js";
import { invert } from "../geometry/transform.js";
import { clipBounds } from "../spec/clip.js";
import type {
	DrawSpec,
	ImagePixels,
	ImageSpec,
	ShapeSpec,
} from "../spec/types.js";
import { imageSpecBox } from "../spec/types.js";

/** A rectangle in device pixels. */
export interface DeviceRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * The scene-unit box `view` shows of `viewport`, or null when the view cannot
 * be inverted (a zero-unit stage) — in which case nothing is culled.
 */
export function visibleBox(view: Matrix, viewport: DeviceRect): Bounds | null {
	const inverse = invert(view);
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (let corner = 0; corner < 4; corner++) {
		const x = viewport.x + (corner & 1 ? viewport.width : 0);
		const y = viewport.y + (corner & 2 ? viewport.height : 0);
		const px = inverse.a * x + inverse.c * y + inverse.e;
		const py = inverse.b * x + inverse.d * y + inverse.f;
		if (px < minX) minX = px;
		if (px > maxX) maxX = px;
		if (py < minY) minY = py;
		if (py > maxY) maxY = py;
	}
	return Number.isFinite(minX + maxX + minY + maxY)
		? { minX, minY, maxX, maxY }
		: null;
}

const polylineBoxes = new WeakMap<Polyline[], Bounds>();

function polylinesBox(polylines: Polyline[]): Bounds {
	let box = polylineBoxes.get(polylines);
	if (!box) {
		box = boundsOf(polylines);
		polylineBoxes.set(polylines, box);
	}
	return box;
}

const curveBoxes = new WeakMap<CurvePath[], Bounds>();

/**
 * The box of a local outline, without flattening a curve one: the control
 * points of a cubic enclose it, so their box encloses the curve.
 */
function localBox(local: NonNullable<ShapeSpec["local"]>): Bounds {
	const curves = local.curvePaths;
	if (!curves) return polylinesBox(local.polylines);
	let box = curveBoxes.get(curves);
	if (!box) {
		let minX = Number.POSITIVE_INFINITY;
		let minY = Number.POSITIVE_INFINITY;
		let maxX = Number.NEGATIVE_INFINITY;
		let maxY = Number.NEGATIVE_INFINITY;
		const take = (p: { x: number; y: number }) => {
			if (p.x < minX) minX = p.x;
			if (p.x > maxX) maxX = p.x;
			if (p.y < minY) minY = p.y;
			if (p.y > maxY) maxY = p.y;
		};
		for (const path of curves) {
			take(path.start);
			for (const segment of path.segments) {
				take(segment.c1);
				take(segment.c2);
				take(segment.to);
			}
		}
		box = { minX, minY, maxX, maxY };
		curveBoxes.set(curves, box);
	}
	return box;
}

/** Whether a local box mapped through `m`, padded, overlaps `visible` — scalar, no box allocation. */
function transformedOverlaps(
	box: Bounds,
	m: Matrix,
	visible: Bounds,
	pad: number,
): boolean {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (let corner = 0; corner < 4; corner++) {
		const x = corner & 1 ? box.maxX : box.minX;
		const y = corner & 2 ? box.maxY : box.minY;
		const px = m.a * x + m.c * y + m.e;
		const py = m.b * x + m.d * y + m.f;
		if (px < minX) minX = px;
		if (px > maxX) maxX = px;
		if (py < minY) minY = py;
		if (py > maxY) maxY = py;
	}
	return (
		maxX + pad >= visible.minX &&
		minX - pad <= visible.maxX &&
		maxY + pad >= visible.minY &&
		minY - pad <= visible.maxY
	);
}

function overlaps(box: Bounds, visible: Bounds, pad: number): boolean {
	return (
		box.maxX + pad >= visible.minX &&
		box.minX - pad <= visible.maxX &&
		box.maxY + pad >= visible.minY &&
		box.minY - pad <= visible.maxY
	);
}

/**
 * Whether any of `spec` can land inside `visible` (scene units). Conservative:
 * a stroke is padded generously for miter joins, and text by a box guessed
 * from its length rather than measured, so this only ever skips what is
 * certainly off screen.
 */
export function mayBeVisible(spec: DrawSpec, visible: Bounds): boolean {
	const clip = clipBounds(spec.clip);
	if (
		clip &&
		(clip.maxX < visible.minX ||
			clip.minX > visible.maxX ||
			clip.maxY < visible.minY ||
			clip.minY > visible.maxY)
	) {
		return false;
	}
	switch (spec.kind) {
		case "shape": {
			const { style } = spec;
			const width = Math.max(0, style.strokeWidth);
			// A miter can reach `miterLimit / 2` widths past the path (10 by
			// default); round and bevel joins stay within half a width, and a
			// square cap's corners within half its diagonal.
			const cap = style.lineCap === "square" ? Math.SQRT1_2 : 0.5;
			const pad = width * (style.lineJoin === "miter" ? 5 : cap);
			// A local outline's box is measured once, in its own units, and only
			// its corners go through the matrix: a moving node costs four points.
			if (spec.local) {
				return transformedOverlaps(
					localBox(spec.local),
					spec.local.transform,
					visible,
					pad,
				);
			}
			return overlaps(polylinesBox(spec.polylines), visible, pad);
		}
		case "text": {
			const { fontSize, halo, letterSpacing = 0 } = spec.style;
			// Generous: the widest glyphs run about one em and its spacing, plus
			// room for the anchor's alignment, rotation and a halo.
			const box = spec.box;
			const reach =
				(box
					? Math.max(
							Math.abs(box.minX),
							Math.abs(box.maxX),
							Math.abs(box.minY),
							Math.abs(box.maxY),
						) * Math.SQRT2
					: fontSize * (spec.text.length + 2) +
						Math.max(0, letterSpacing) * spec.text.length) +
				(halo ? halo.width : 0);
			return (
				spec.at.x + reach >= visible.minX &&
				spec.at.x - reach <= visible.maxX &&
				spec.at.y + reach >= visible.minY &&
				spec.at.y - reach <= visible.maxY
			);
		}
		case "marks": {
			if (!spec.bounds) return false;
			const width = Math.max(
				0,
				spec.style.strokeWidth,
				widestOf(spec.strokeWidths),
			);
			// Same miter allowance as a shape: a miter can reach 5 widths out.
			const join = spec.style.lineJoin === "miter" ? 5 : 1;
			return overlaps(spec.bounds, visible, width * join);
		}
		case "image":
			return overlaps(imageSpecBox(spec), visible, 0);
	}
}

/** The largest per-item stroke width, cached on the array (0 for none). */
const widest = new WeakMap<Float32Array, number>();

function widestOf(widths: Float32Array | null | undefined): number {
	if (!widths) return 0;
	let max = widest.get(widths);
	if (max === undefined) {
		max = 0;
		for (let i = 0; i < widths.length; i++)
			if (widths[i] > max) max = widths[i];
		widest.set(widths, max);
	}
	return max;
}
/**
 * Uploaded bitmaps, one per `ImagePixels` object. Any canvas can draw any
 * other canvas, so unlike gradients these are shared between renderers.
 */
const bitmaps = new WeakMap<ImagePixels, CanvasImageSource>();

function bitmapFor(
	pixels: ImagePixels,
	ctx: CanvasRenderingContext2D,
): CanvasImageSource | null {
	const cached = bitmaps.get(pixels);
	if (cached) return cached;
	if (typeof ImageData === "undefined") return null;
	const { width, height } = pixels;
	let surface: OffscreenCanvas | HTMLCanvasElement | null = null;
	if (typeof OffscreenCanvas !== "undefined") {
		surface = new OffscreenCanvas(width, height);
	} else {
		const doc = (ctx.canvas as HTMLCanvasElement | undefined)?.ownerDocument;
		if (doc) {
			surface = doc.createElement("canvas");
			surface.width = width;
			surface.height = height;
		}
	}
	const target = surface?.getContext("2d") as
		| CanvasRenderingContext2D
		| OffscreenCanvasRenderingContext2D
		| null
		| undefined;
	if (!surface || !target) return null;
	target.putImageData(
		new ImageData(pixels.data as Uint8ClampedArray<ArrayBuffer>, width, height),
		0,
		0,
	);
	bitmaps.set(pixels, surface);
	return surface;
}

/**
 * Paints an image node: its bitmap drawn under the view, through the spec's
 * affine frame, so pan and zoom move it without re-uploading a pixel.
 */
export function drawImageSpec(
	ctx: CanvasRenderingContext2D,
	spec: ImageSpec,
): void {
	const alpha = spec.opacity * spec.progress;
	const { width, height } = spec.pixels;
	if (!(alpha > 0) || width === 0 || height === 0) return;
	const bitmap = bitmapFor(spec.pixels, ctx);
	if (!bitmap) return;
	const { origin: o, xAxis: a, yAxis: b } = spec;
	ctx.save();
	ctx.globalAlpha = alpha;
	ctx.imageSmoothingEnabled = spec.smoothing;
	ctx.transform(a.x / width, a.y / width, b.x / height, b.y / height, o.x, o.y);
	ctx.drawImage(bitmap, 0, 0);
	ctx.restore();
}

export { drawMarks } from "./marks-paint.js";
export { splatMarks } from "./splat.js";

// The tables are shared with picking (`interact/pick-items.ts`), so they live
// in `geometry/path/outline-reveal.ts`; re-exported for the renderer's tests.
export { revealedCurves, revealMeasures };
