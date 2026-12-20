import { tryParseColor } from "../color/parse.js";
import type { Matrix } from "../geometry/transform.js";
import type { MarksSpec } from "../spec/types.js";
import type { DeviceRect } from "./paint-items.js";

/** The largest per-item extent, cached on the array. */
const widestExtent = new WeakMap<Float64Array, number>();

function widestExtentOf(extents: Float64Array): number {
	let max = widestExtent.get(extents);
	if (max === undefined) {
		max = 0;
		for (let i = 0; i < extents.length; i++)
			if (extents[i] > max) max = extents[i];
		widestExtent.set(extents, max);
	}
	return max;
}
/* ------------------------------------------------------------------ splat */

/** A marks layer splats when it has at least this many items… */
const SPLAT_MIN_ITEMS = 1000;
/** …none of them wider than this in device pixels (radius, or half-extent). */
const SPLAT_MAX_RADIUS = 4;

/** A fill as 0..255 channels, plus its alpha 0..1. Null for unparsable or `"none"`. */
interface SplatColor {
	r: number;
	g: number;
	b: number;
	a: number;
}

const colors = new Map<string, SplatColor | null>();

function colorOf(fill: string): SplatColor | null {
	let parsed = colors.get(fill);
	if (parsed !== undefined) return parsed;
	parsed = null;
	if (fill && fill !== "none") {
		const color = tryParseColor(fill);
		if (color) parsed = { r: color.r, g: color.g, b: color.b, a: color.a };
	}
	if (colors.size > 4096) colors.clear();
	colors.set(fill, parsed);
	return parsed;
}

/**
 * Packs premultiplied channels as one `ImageData` pixel read through a
 * `Uint32Array`: little-endian, so red is the low byte. Every engine this
 * library supports runs little-endian.
 */
const pack = (r: number, g: number, b: number, a: number): number =>
	((a << 24) | (b << 16) | (g << 8) | r) >>> 0;

/**
 * Source-over, in 8-bit premultiplied RGBA — what a canvas itself stores —
 * of a colour at `a` (coverage times opacity, 0..1) onto pixel `at`.
 */
function blend(
	pixels: Uint32Array,
	at: number,
	color: SplatColor,
	opaque: number,
	a: number,
): void {
	if (a >= 1) {
		// Fully covered by an opaque item: one store, nothing underneath survives.
		pixels[at] = opaque;
		return;
	}
	const under = pixels[at];
	const keep = 1 - a;
	pixels[at] = pack(
		(color.r * a + (under & 255) * keep + 0.5) | 0,
		(color.g * a + ((under >>> 8) & 255) * keep + 0.5) | 0,
		(color.b * a + ((under >>> 16) & 255) * keep + 0.5) | 0,
		(255 * a + (under >>> 24) * keep + 0.5) | 0,
	);
}

/**
 * One disc's antialiased coverage: distance-based, a ramp one pixel wide at
 * the rim. Row by row: the pixels whose centres lie within `radius - 0.5` are
 * fully covered, so each row's interior is one run of plain stores for an
 * opaque item, and only the few rim pixels at its ends are shaded one at a time.
 */
function splatDisc(
	pixels: Uint32Array,
	width: number,
	height: number,
	cx: number,
	cy: number,
	radius: number,
	color: SplatColor,
	opaque: number,
	alpha: number,
): void {
	const inner = radius - 0.5;
	const outer = radius + 0.5;
	const inner2 = inner > 0 ? inner * inner : -1;
	const outer2 = outer * outer;
	const py0 = Math.max(0, Math.floor(cy - outer));
	const py1 = Math.min(height - 1, Math.floor(cy + outer));
	for (let py = py0; py <= py1; py++) {
		const dy = py + 0.5 - cy;
		const dy2 = dy * dy;
		if (dy2 >= outer2) continue;
		const row = py * width;
		// Pixel centres x + 0.5 within `outer` of cx on this row: [first, last].
		const span = Math.sqrt(outer2 - dy2);
		const first = Math.max(0, Math.ceil(cx - span - 0.5));
		const last = Math.min(width - 1, Math.floor(cx + span - 0.5));
		// …and within `inner`: the fully covered run, [solid0, solid1].
		let solid0 = last + 1;
		let solid1 = last;
		if (dy2 < inner2) {
			const core = Math.sqrt(inner2 - dy2);
			solid0 = Math.max(first, Math.ceil(cx - core - 0.5));
			solid1 = Math.min(last, Math.floor(cx + core - 0.5));
		}
		for (let px = first; px <= last; px++) {
			if (px === solid0 && solid0 <= solid1) {
				// A plain loop: runs are a few pixels, where `fill`'s call costs
				// more than the stores.
				if (alpha >= 1)
					for (let x = row + solid0, end = row + solid1; x <= end; x++)
						pixels[x] = opaque;
				else
					for (let x = solid0; x <= solid1; x++)
						blend(pixels, row + x, color, opaque, alpha);
				px = solid1;
				continue;
			}
			const dx = px + 0.5 - cx;
			const cover = outer - Math.sqrt(dx * dx + dy2);
			if (cover > 0)
				blend(pixels, row + px, color, opaque, (cover > 1 ? 1 : cover) * alpha);
		}
	}
}

/** One box's exact coverage: its overlap with each pixel, per axis. */
function splatBox(
	pixels: Uint32Array,
	width: number,
	height: number,
	cx: number,
	cy: number,
	rx: number,
	ry: number,
	color: SplatColor,
	opaque: number,
	alpha: number,
): void {
	const px0 = Math.max(0, Math.floor(cx - rx));
	const px1 = Math.min(width - 1, Math.ceil(cx + rx));
	const py0 = Math.max(0, Math.floor(cy - ry));
	const py1 = Math.min(height - 1, Math.ceil(cy + ry));
	for (let py = py0; py <= py1; py++) {
		const coverY = Math.min(py + 1, cy + ry) - Math.max(py, cy - ry);
		if (coverY <= 0) continue;
		const row = py * width;
		for (let px = px0; px <= px1; px++) {
			const coverX = Math.min(px + 1, cx + rx) - Math.max(px, cx - rx);
			if (coverX > 0)
				blend(pixels, row + px, color, opaque, coverX * coverY * alpha);
		}
	}
}

/** One scratch raster, grown as needed and reused by every splat. */
let scratch: {
	surface: OffscreenCanvas | HTMLCanvasElement;
	ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
	image: ImageData;
	pixels: Uint32Array;
} | null = null;

function scratchFor(
	width: number,
	height: number,
	ctx: CanvasRenderingContext2D,
): NonNullable<typeof scratch> | null {
	if (
		scratch &&
		scratch.image.width === width &&
		scratch.image.height === height
	)
		return scratch;
	if (typeof ImageData === "undefined") return null;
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
		| OffscreenCanvasRenderingContext2D
		| CanvasRenderingContext2D
		| null
		| undefined;
	if (!surface || !target) return null;
	const image = new ImageData(width, height);
	scratch = {
		surface,
		ctx: target,
		image,
		pixels: new Uint32Array(image.data.buffer),
	};
	return scratch;
}

/**
 * Paints a dense layer of tiny unstroked discs or boxes by rasterising them
 * here, into one buffer, and drawing that once — rather than one path and one
 * `fill()` per item. At a few device pixels across, a canvas spends far longer
 * per item on path setup than on pixels, on the GPU as much as in software:
 * 100k such items are about 50 ms a frame as paths in GPU Chrome, and a few
 * as a splat.
 *
 * Items blend source-over in index order, in 8-bit premultiplied RGBA as the
 * canvas itself composites, with an antialiased coverage (exact for boxes;
 * distance-based for discs), so the picture is the one the paths draw to
 * within a level of antialiasing. A fully covered pixel of an opaque item is
 * a single store. Returns false, having drawn nothing, whenever the layer does
 * not qualify (rotated or skewed view, strokes, any kind but `circle` and
 * `rect`, per-item strokes, transforms or reveals, large items, no offscreen
 * canvas), and the caller paints paths.
 */
export function splatMarks(
	ctx: CanvasRenderingContext2D,
	spec: MarksSpec,
	view: Matrix,
	viewport: DeviceRect,
): boolean {
	const { style, count, centers, extents, fills, alphas, shape } = spec;
	const base = style.opacity * style.fillOpacity * spec.progress;
	const constant = typeof fills === "string" ? colorOf(fills) : null;
	const noFill = !(base > 0) || (typeof fills === "string" && !constant);
	if (noFill) {
		const strokesPaint =
			(style.stroke !== "none" && style.strokeWidth > 0) ||
			!!spec.strokes ||
			!!spec.strokeWidths;
		return !strokesPaint;
	}
	if (
		count < SPLAT_MIN_ITEMS ||
		(shape.kind !== "circle" && shape.kind !== "rect")
	)
		return false;
	if (style.stroke !== "none" && style.strokeWidth > 0) return false;
	// Per-item strokes, placement or reveals are paths' business.
	if (
		spec.strokes ||
		spec.strokeWidths ||
		spec.dashes ||
		spec.dashOffsets ||
		spec.progresses ||
		spec.transforms
	)
		return false;
	if (view.b !== 0 || view.c !== 0) return false;
	if (!spec.bounds) return false;
	const sx = view.a;
	const sy = view.d;
	const rect = shape.kind === "rect";
	if (!rect && Math.abs(Math.abs(sx) - Math.abs(sy)) > 1e-9 * Math.abs(sx))
		return false;
	if (
		widestExtentOf(extents) * Math.max(Math.abs(sx), Math.abs(sy)) >
		SPLAT_MAX_RADIUS
	)
		return false;

	// The device box the layer can touch, clipped to what is being painted.
	const bx0 = view.a * spec.bounds.minX + view.e;
	const bx1 = view.a * spec.bounds.maxX + view.e;
	const by0 = view.d * spec.bounds.minY + view.f;
	const by1 = view.d * spec.bounds.maxY + view.f;
	const left = Math.max(viewport.x, Math.floor(Math.min(bx0, bx1)) - 1);
	const top = Math.max(viewport.y, Math.floor(Math.min(by0, by1)) - 1);
	const right = Math.min(
		viewport.x + viewport.width,
		Math.ceil(Math.max(bx0, bx1)) + 1,
	);
	const bottom = Math.min(
		viewport.y + viewport.height,
		Math.ceil(Math.max(by0, by1)) + 1,
	);
	const width = right - left;
	const height = bottom - top;
	if (width <= 0 || height <= 0) return true;
	const target = scratchFor(width, height, ctx);
	if (!target) return false;

	const { pixels, image } = target;
	pixels.fill(0);
	const ax = Math.abs(sx);
	const ay = Math.abs(sy);
	let lastColor: SplatColor | null = null;
	let lastFill: string | null = null;
	let lastFillColor: SplatColor | null = null;
	let opaque = 0;

	for (let i = 0; i < count; i++) {
		let color = constant;
		if (typeof fills !== "string") {
			// Neighbouring items mostly share a fill: skip the lookup for them.
			const fill = fills[i];
			if (fill !== lastFill) {
				lastFill = fill;
				lastFillColor = colorOf(fill);
			}
			color = lastFillColor;
		}
		if (!color) continue;
		const alpha = base * color.a * (alphas ? alphas[i] : 1);
		if (!(alpha > 0)) continue;
		if (color !== lastColor) {
			lastColor = color;
			opaque = pack(color.r, color.g, color.b, 255);
		}
		const cx = sx * centers[2 * i] + view.e - left;
		const cy = sy * centers[2 * i + 1] + view.f - top;
		if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;
		if (rect) {
			const rx = extents[2 * i] * ax;
			const ry = extents[2 * i + 1] * ay;
			if (rx >= 0 && ry >= 0)
				splatBox(pixels, width, height, cx, cy, rx, ry, color, opaque, alpha);
		} else {
			const radius = extents[i] * ax;
			if (radius >= 0)
				splatDisc(pixels, width, height, cx, cy, radius, color, opaque, alpha);
		}
	}

	// `ImageData` is straight alpha: only partly transparent pixels need their
	// colour divided back out; empty and opaque ones are already right.
	for (let at = 0; at < pixels.length; at++) {
		const value = pixels[at];
		const a = value >>> 24;
		if (a === 0 || a === 255) continue;
		const scale = 255 / a;
		pixels[at] = pack(
			Math.min(255, ((value & 255) * scale + 0.5) | 0),
			Math.min(255, (((value >>> 8) & 255) * scale + 0.5) | 0),
			Math.min(255, (((value >>> 16) & 255) * scale + 0.5) | 0),
			a,
		);
	}
	target.ctx.putImageData(image, 0, 0);
	ctx.save();
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.globalAlpha = 1;
	ctx.drawImage(target.surface, left, top);
	ctx.restore();
	return true;
}
