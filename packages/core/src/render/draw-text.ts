/**
 * Text painting for the Canvas2D renderer: upright text in pixels, glyph-wise
 * reveals, and rich text fragments with highlights, halos and decorations.
 */

import type { Point } from "../geometry/index.js";
import type { Matrix } from "../geometry/transform.js";
import { applyToPoint, scaleFactorOf } from "../geometry/transform.js";
import { textRotation } from "../spec/bake.js";
import { fontString } from "../spec/metrics.js";
import type { TextFragment, TextSpec, TextStyle } from "../spec/types.js";

/**
 * Draws text upright, in pixels, at the view-mapped anchor (a y-up view would
 * otherwise mirror glyphs); size and letter spacing are scaled by the view.
 * One run is drawn as is; a block's fragments each in their own style.
 */
export function drawText(
	ctx: CanvasRenderingContext2D,
	spec: TextSpec,
	view: Matrix,
): void {
	const scale = scaleFactorOf(view);
	if (!(scale > 0) || !(spec.progress > 0)) return;
	ctx.save();

	const anchor = applyToPoint(view, spec.at);
	const rotation = textRotation(view, spec.rotation);
	let at = anchor;
	if (rotation || spec.fragments) {
		const cos = Math.cos(rotation);
		const sin = Math.sin(rotation);
		ctx.setTransform(cos, sin, -sin, cos, anchor.x, anchor.y);
		at = { x: 0, y: 0 };
	} else {
		ctx.setTransform(1, 0, 0, 1, 0, 0);
	}

	if (spec.fragments) {
		drawFragments(ctx, spec, scale);
	} else {
		applyTextStyle(ctx, spec.style, scale);
		revealText(ctx, spec.text, at, spec.style, scale, spec.progress, () =>
			paintText(ctx, spec.text, at, spec.style, scale),
		);
	}
	ctx.restore();
}

/** Font, alignment, colour, opacity and letter spacing for a text style. */
function applyTextStyle(
	ctx: CanvasRenderingContext2D,
	style: TextStyle,
	scale: number,
	resetSpacing = false,
): void {
	ctx.font = fontString(style, scale);
	ctx.textAlign = style.align;
	ctx.textBaseline = style.baseline;
	ctx.fillStyle = style.fill;
	ctx.globalAlpha = style.opacity;
	// Left alone when unspaced, unless an earlier fragment spaced it.
	if (style.letterSpacing || resetSpacing) {
		ctx.letterSpacing = `${(style.letterSpacing ?? 0) * scale}px`;
	}
}

/**
 * A halo is stroked first, under the fill, so it widens the glyphs only
 * outward: the text stays its own weight over a knocked-out background.
 */
function paintText(
	ctx: CanvasRenderingContext2D,
	text: string,
	at: Point,
	style: TextStyle,
	scale: number,
	halo = true,
	fill = true,
): void {
	if (halo && style.halo && style.halo.width > 0) {
		ctx.strokeStyle = style.halo.color;
		ctx.lineWidth = style.halo.width * scale;
		ctx.lineJoin = "round";
		ctx.strokeText(text, at.x, at.y);
	}
	if (fill) ctx.fillText(text, at.x, at.y);
}

/**
 * Paints `text` revealed to `progress`. All font state must be set first:
 * `measureText` reports the width under the *current* font, letter spacing
 * and alignment. Canvas2D can't trim a glyph outline, so the text is written
 * on glyph by glyph in the reading direction: those already written whole,
 * the one being written faded in whole, in its own clip. A clip edge cut
 * through a glyph would read as another letter ("h" as "l", "30" as "3").
 */
interface TextPrefixMetrics {
	scale: number;
	text: string;
	glyphs: string[];
	/** `widths[i]` is the advance of the first `i` glyphs; `widths[0]` is 0. */
	widths: number[];
}

/** Prefix layouts by style object, invalidated when the full measured width changes (font load, context). */
const prefixMetrics = new WeakMap<TextStyle, TextPrefixMetrics>();

function textPrefixMetrics(
	ctx: CanvasRenderingContext2D,
	text: string,
	style: TextStyle,
	scale: number,
): TextPrefixMetrics {
	const width = ctx.measureText(text).width;
	const cached = prefixMetrics.get(style);
	if (
		cached &&
		cached.scale === scale &&
		cached.text === text &&
		cached.widths[cached.widths.length - 1] === width
	) {
		return cached;
	}
	const glyphs = Array.from(text);
	const widths = [0];
	let prefix = "";
	for (const glyph of glyphs) {
		prefix += glyph;
		widths.push(ctx.measureText(prefix).width);
	}
	// A full-width measurement is authoritative (the font may round differently).
	widths[widths.length - 1] = width;
	const entry = { scale, text, glyphs, widths };
	prefixMetrics.set(style, entry);
	return entry;
}

function revealText(
	ctx: CanvasRenderingContext2D,
	text: string,
	at: Point,
	style: TextStyle,
	scale: number,
	progress: number,
	paint: () => void,
): void {
	if (progress >= 1) {
		paint();
		return;
	}
	if (!(progress > 0)) return;
	const metrics = textPrefixMetrics(ctx, text, style, scale);
	const { widths } = metrics;
	const width = widths[widths.length - 1] as number;
	const height = style.fontSize * scale * 2;
	const align = ctx.textAlign;
	const left =
		align === "center"
			? at.x - width / 2
			: align === "right" || align === "end"
				? at.x - width
				: at.x;
	const reached = width * progress;
	let done = 0;
	let edge = 0;
	for (let i = 1; i < widths.length; i++) {
		const next = widths[i] as number;
		if (next > reached) {
			edge = next;
			break;
		}
		done = next;
		edge = next;
	}
	const alpha = ctx.globalAlpha;
	const clipped = (from: number, to: number, fade: number) => {
		if (!(to > from) || !(fade > 0)) return;
		ctx.save();
		ctx.globalAlpha = alpha * fade;
		ctx.beginPath();
		ctx.rect(left + from, at.y - height, to - from, height * 2);
		ctx.clip();
		paint();
		ctx.restore();
	};
	clipped(0, done, 1);
	clipped(done, edge, (reached - done) / (edge - done));
}

/**
 * A block's fragments, in the frame `drawText` set up (origin at the anchor,
 * x along the baseline, y down). Highlights go under everything, every halo
 * under every fill (so one fragment's halo can't cover its neighbour), and
 * decorations on top. `progress` runs through the fragments in order, by
 * width: those before the edge whole, the one at the edge glyph by glyph.
 */
function drawFragments(
	ctx: CanvasRenderingContext2D,
	spec: TextSpec,
	scale: number,
): void {
	const fragments = spec.fragments ?? [];
	const total = fragments.reduce((sum, f) => sum + f.width, 0);
	let budget = total * Math.min(1, spec.progress);
	const shown: { index: number; progress: number }[] = [];
	for (let index = 0; index < fragments.length; index++) {
		const width = (fragments[index] as TextFragment).width;
		if (spec.progress >= 1 || budget >= width) {
			shown.push({ index, progress: 1 });
			budget -= width;
		} else {
			if (budget > 0) shown.push({ index, progress: budget / width });
			break;
		}
	}
	const place = (fragment: TextFragment): Point => ({
		x: fragment.offset.x * scale,
		y: -fragment.offset.y * scale,
	});
	const fits: number[] = [];

	for (const { index, progress } of shown) {
		const fragment = fragments[index] as TextFragment;
		if (!fragment.highlight) continue;
		const at = place(fragment);
		const size = fragment.style.fontSize * scale;
		ctx.globalAlpha = fragment.style.opacity;
		ctx.fillStyle = fragment.highlight;
		ctx.fillRect(
			at.x,
			at.y - size * 0.9,
			fragment.width * scale * progress,
			size * 1.15,
		);
	}
	for (const pass of ["halo", "fill"] as const) {
		for (const { index, progress } of shown) {
			const fragment = fragments[index] as TextFragment;
			if (pass === "halo" && !fragment.style.halo) continue;
			let at = place(fragment);
			applyTextStyle(ctx, fragment.style, scale, true);
			// Drawn at another size than it was measured at, a font can run
			// wider or narrower (optical sizes); fit it to its place in the line.
			// Measured once per fragment per update, shared by the halo and fill passes.
			let fit = fits[index];
			if (fit === undefined) {
				const drawn = ctx.measureText(fragment.text).width;
				fit = drawn > 0 ? (fragment.width * scale) / drawn : 1;
				fits[index] = fit;
			}
			const fitted = Number.isFinite(fit) && Math.abs(fit - 1) > 1e-3;
			if (fitted) {
				ctx.save();
				ctx.translate(at.x, at.y);
				ctx.scale(fit, 1);
				at = { x: 0, y: 0 };
			}
			revealText(ctx, fragment.text, at, fragment.style, scale, progress, () =>
				paintText(
					ctx,
					fragment.text,
					at,
					fragment.style,
					scale,
					pass === "halo",
					pass === "fill",
				),
			);
			if (fitted) ctx.restore();
		}
	}
	for (const { index, progress } of shown) {
		const fragment = fragments[index] as TextFragment;
		if (!fragment.underline && !fragment.strikethrough) continue;
		const at = place(fragment);
		const size = fragment.style.fontSize * scale;
		const thickness = Math.max(1, size * 0.07);
		const width = fragment.width * scale * progress;
		ctx.globalAlpha = fragment.style.opacity;
		ctx.fillStyle = fragment.style.fill;
		if (fragment.underline) {
			ctx.fillRect(at.x, at.y + size * 0.12, width, thickness);
		}
		if (fragment.strikethrough) {
			ctx.fillRect(at.x, at.y - size * 0.3 - thickness / 2, width, thickness);
		}
	}
}
