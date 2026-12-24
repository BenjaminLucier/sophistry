/**
 * The Canvas2D renderer: holds the last z-sorted frame of specs plus theme,
 * size, cameras and focus, and paints on request under each camera's view
 * matrix. It owns no loop; the scene pushes state in through setters.
 *
 * Invariant: `RevealCache` and the `Path2D` cache key on the **array
 * identity** of a node's `polylines`/`curvePaths`; a stage must return the
 * same arrays while its inputs are unchanged.
 */

import type { Bounds } from "../geometry/index.js";
import type { Matrix } from "../geometry/transform.js";
import { applyToPoint, IDENTITY } from "../geometry/transform.js";
import { isYUp } from "../geometry/view-matrix.js";
import { boundsOfNodes, indexSpecs } from "../interact/hit.js";
import { itemBox } from "../interact/item-order.js";
import type { ClipRegion, DrawSpec } from "../spec/types.js";
import { resolveTheme } from "../themes/theme.js";
import type { Theme } from "../themes/types.js";
import type { CameraView } from "./camera.js";
import { cameraMatrix, viewportBox } from "./camera.js";
import { drawShape } from "./draw-shape.js";
import type { RevealCache } from "./draw-stroke.js";
import { drawText } from "./draw-text.js";
import { createLayerCache } from "./layer-cache.js";
import type { PaintCache } from "./paint.js";
import { createPaintCache } from "./paint.js";
import type { DeviceRect } from "./paint-items.js";
import {
	drawImageSpec,
	drawMarks,
	mayBeVisible,
	splatMarks,
	visibleBox,
} from "./paint-items.js";

export type { RevealCache } from "./draw-stroke.js";

/**
 * Options for {@link createCanvasRenderer}: the canvas and the state the first
 * paint needs. Everything else starts at its default and is set later.
 *
 * @category Renderer & paint
 */
export interface RendererOptions {
	/** The canvas to paint into. Its 2D context is acquired once; sizing its backing store is the caller's job. */
	canvas: HTMLCanvasElement;
	/**
	 * Supplies the background fill, focus-ring colour and default styling.
	 * Defaults to `resolveTheme()`. Change it with `setTheme`.
	 */
	theme?: Theme;
	/**
	 * Backing-store size in device pixels. Defaults to the canvas's own
	 * `width`/`height` at creation. Change it with `setSize`.
	 */
	size?: { width: number; height: number };
	/**
	 * Called whenever the renderer has become dirty and wants `paint()` called
	 * in a paint phase: after any setter that changed something, `invalidate`,
	 * `setVisible(true)`, `dissolve`, and from inside `paint()` itself while a
	 * dissolve is running or the layer cache wants its settle repaint. A
	 * request made from inside `paint()` must be honoured in the **next**
	 * frame, not the one in progress; `requestFrame()` (a bare wake) has
	 * exactly those semantics. Not called while hidden.
	 *
	 * The usual wiring:
	 * `onFrame("paint", () => { if (renderer.needsPaint()) renderer.paint(); }, { awake: false })`
	 * with `onPaintRequest: () => requestFrame()`.
	 */
	onPaintRequest?: () => void;
}

/**
 * Options for {@link Renderer.setFrame}.
 *
 * @category Renderer & paint
 */
export interface SetFrameOptions {
	/**
	 * Whether the frame's *membership* may have changed since the last one
	 * (nodes added or removed), as opposed to specs patched in place. When
	 * true the renderer drops the reveal tables of nodes absent from the frame,
	 * which costs a pass over the frame; a collector that knows a frame only
	 * patched specs passes false to skip it on ordinary animation frames.
	 *
	 * @default true
	 */
	membershipChanged?: boolean;
}

/**
 * What {@link createCanvasRenderer} returns: an imperative object. Setters
 * compare with what they hold (`===`, or by value for `setSize` and `setDpr`)
 * and only a change marks the renderer dirty.
 *
 * @category Renderer & paint
 */
export interface Renderer {
	/**
	 * Hands over the frame to paint: the z-sorted scene-unit specs (see
	 * `compileFrame`). Kept by reference; the caller must not mutate it
	 * afterwards (hand over a new array instead). The same array again is a
	 * no-op.
	 */
	setFrame(specs: readonly DrawSpec[], options?: SetFrameOptions): void;
	/** Sets the theme: background fill, focus-ring colour. */
	setTheme(theme: Theme): void;
	/**
	 * The fill painted over the whole canvas before the scene, as a CSS colour;
	 * `null` only clears it, leaving a transparent canvas the page shows
	 * through; `undefined` (the default) uses the theme background.
	 */
	setBackground(background: string | null | undefined): void;
	/** Backing-store size in device pixels. A zero dimension paints nothing. */
	setSize(size: { width: number; height: number }): void;
	/**
	 * The stage's own view matrix (scene units → device pixels, from the
	 * stage's `units`/`center`/`yUp` and the canvas size). Painted under when
	 * there are no cameras; with cameras each camera's own matrix is used and
	 * this is not consulted. Defaults to the identity.
	 */
	setCanonicalView(view: Matrix): void;
	/**
	 * Views to paint the frame through, in paint order. Empty (the default)
	 * means one view filling the canvas under the canonical view, which is
	 * also the only path that reuses bitmaps between frames.
	 */
	setCameras(views: readonly CameraView[]): void;
	/** Device pixels per CSS pixel, for chrome that should not scale with zoom. Defaults to 1. */
	setDpr(dpr: number): void;
	/**
	 * Ids of the nodes to draw a focus ring around, or null. The ring is drawn
	 * after the frame, from the same specs, so it follows its node.
	 */
	setFocus(ids: readonly number[] | null): void;
	/**
	 * The keyboard's current item within a focused batched node, or null. When
	 * it belongs to a focused node, the ring wraps that item rather than the
	 * whole node.
	 */
	setFocusItem(item: { id: number; item: number } | null): void;
	/**
	 * Forces a full repaint (after a font load, say): drops the bitmap layers
	 * and marks the renderer dirty.
	 */
	invalidate(): void;
	/**
	 * Tells the renderer whether its canvas is on screen. While hidden it paints
	 * nothing (state is still taken in) and asks for no paints; becoming visible
	 * asks for one at once. Renderers start visible.
	 */
	setVisible(visible: boolean): void;
	/**
	 * Cross-fades from the current pixels into whatever is painted next, over
	 * `duration` seconds of wall time (`performance.now`). Paint-only (no clock,
	 * invisible to seek and export); used for reduced-motion jumps.
	 */
	dissolve(duration: number): void;
	/**
	 * The z-sorted specs last handed to `setFrame`: what the next paint draws.
	 * Picking uses the same array. Stable across camera, size and dpr changes.
	 */
	snapshot(): readonly DrawSpec[];
	/** Whether a paint is wanted: something changed since the last `paint()` and the canvas is visible. */
	needsPaint(): boolean;
	/**
	 * Paints now: clears, fills the background, draws the frame under each
	 * camera's view (or the canonical one), then borders, the focus ring and
	 * any running dissolve. Clears the dirty flag. Does nothing visible while
	 * hidden or at a zero size.
	 */
	paint(): void;
	/** Drops caches and bitmap layers; the renderer asks for no more paints. */
	dispose(): void;
}

/**
 * Options for {@link paintSpecs}.
 *
 * @category Renderer & paint
 */
export interface PaintSpecsOptions {
	/** The device-pixel rectangle being painted; specs wholly outside it are skipped. */
	viewport?: DeviceRect;
	/** First index of `specs` to paint. @default 0 */
	from?: number;
	/** One past the last index of `specs` to paint. Defaults to `specs.length`. */
	to?: number;
}

/**
 * Paints a z-sorted frame of specs: the execution half of the pipeline, usable
 * without a renderer (tests, other backends). The caller must already have set
 * `view` as the context transform; it is passed again for text, which is drawn
 * upright in pixels. Honours each spec's `clip`. Doesn't clear or fill a
 * background; restores context state on return.
 *
 * @param ctx - The canvas context to draw on, with `view` already set.
 * @param specs - The frame's specs, already z-sorted (see `compileFrame`).
 * @param cache - Per-node arc-length tables for partial reveals; keep it between calls.
 * @param paints - Gradient cache; keep it between calls.
 * @param view - The scene to device-pixel matrix in force. Defaults to the identity.
 * @param options - `viewport`: the device-pixel rectangle being painted; specs
 *   entirely outside it are skipped (omitted: nothing is culled). `from`/`to`:
 *   the slice of `specs` to paint, for layering one frame over a cached prefix.
 *
 * @category Renderer & paint
 */
export function paintSpecs(
	ctx: CanvasRenderingContext2D,
	specs: readonly DrawSpec[],
	cache: Map<number, RevealCache>,
	paints: PaintCache,
	view: Matrix = IDENTITY,
	options: PaintSpecsOptions = {},
): void {
	const visible = options.viewport ? visibleBox(view, options.viewport) : null;
	const end = Math.min(specs.length, options.to ?? specs.length);
	// The clip in force, installed once for a run of consecutive specs that
	// carry the same list: every node under one `<Group clip>` shares its
	// array by identity, so a clipped chart of a thousand marks is one
	// save/clip/restore, not a thousand.
	let active: readonly ClipRegion[] | undefined;
	for (let index = options.from ?? 0; index < end; index++) {
		const spec = specs[index];
		if (visible && !mayBeVisible(spec, visible)) continue;
		const clip = spec.clip && spec.clip.length > 0 ? spec.clip : undefined;
		if (clip !== active) {
			if (active) ctx.restore();
			active = clip;
			if (clip) {
				ctx.save();
				applyClip(ctx, clip);
			}
		}
		switch (spec.kind) {
			case "shape":
				drawShape(ctx, spec, cache, paints, view);
				break;
			case "text":
				drawText(ctx, spec, view);
				break;
			case "marks":
				if (!options.viewport || !splatMarks(ctx, spec, view, options.viewport))
					drawMarks(ctx, spec, paints, visible);
				break;
			case "image":
				drawImageSpec(ctx, spec);
				break;
		}
	}
	if (active) ctx.restore();
}

/**
 * Narrows the context's clip to every region in `clip`, one `clip()` per
 * region — Canvas2D intersects successive clips, which is exactly the
 * nesting rule. Traced in scene units under the view transform already in
 * force, so the clip lands in the same place as the geometry it cuts; the
 * canvas keeps it in device space, so `drawText`'s own `setTransform` does
 * not move it. Non-zero winding, like fills and picking.
 */
function applyClip(
	ctx: CanvasRenderingContext2D,
	clip: readonly ClipRegion[],
): void {
	for (const region of clip) {
		ctx.beginPath();
		for (const ring of region.rings) {
			if (ring.length === 0) continue;
			ctx.moveTo(ring[0].x, ring[0].y);
			for (let i = 1; i < ring.length; i++) ctx.lineTo(ring[i].x, ring[i].y);
			ctx.closePath();
		}
		ctx.clip();
	}
}

/**
 * Creates the Canvas2D renderer for a scene; it paints when `paint()` is
 * called (see {@link Renderer}) and throws if the canvas has no 2D context.
 *
 * @param options - See {@link RendererOptions}.
 * @returns A {@link Renderer}.
 *
 * @example
 * ```ts
 * import { createCanvasRenderer } from "@sophistry/core/renderer";
 * import { resolveTheme } from "@sophistry/core";
 *
 * const canvas = document.createElement("canvas");
 * canvas.width = 800;
 * canvas.height = 450;
 * const renderer = createCanvasRenderer({ canvas, theme: resolveTheme() });
 * renderer.setFrame([]);
 * renderer.paint();
 * ```
 *
 * @category Renderer & paint
 */
export function createCanvasRenderer(options: RendererOptions): Renderer {
	const ctx = options.canvas.getContext("2d");
	if (!ctx) throw new Error("Canvas 2D context unavailable.");

	const cache = new Map<number, RevealCache>();
	const paints = createPaintCache();
	let currentSpecs: readonly DrawSpec[] = [];
	let currentIndex: ReadonlyMap<number, DrawSpec> | null = null;
	let currentTheme = options.theme ?? resolveTheme();
	let currentBackground: string | null | undefined;
	let currentSize = options.size ?? {
		width: options.canvas.width ?? 0,
		height: options.canvas.height ?? 0,
	};
	let currentCameras: readonly CameraView[] = [];
	let currentView: Matrix = IDENTITY;
	let currentDpr = 1;
	let currentFocus: readonly number[] | null = null;
	let currentItem: { id: number; item: number } | null = null;
	let hidden = false;
	let disposed = false;
	/** Something changed since the last paint (starts true: nothing is painted yet). */
	let dirty = true;

	/**
	 * A running dissolve: the frame being faded out, and when it started.
	 * `surface` is kept between dissolves so a burst of jumps reuses it.
	 */
	let fading: {
		start: number;
		duration: number;
		width: number;
		height: number;
	} | null = null;
	let surface: HTMLCanvasElement | null = null;
	const clockNow = () =>
		typeof performance !== "undefined" ? performance.now() : Date.now();

	/**
	 * The focus ring, in **CSS pixels**.
	 *
	 * Its width and its gap are chrome, so they do not scale with the camera's
	 * zoom — the same argument the camera border makes, and the same reason a
	 * ring drawn in scene units would be a hairline in a zoomed-out pane and a
	 * slab in a magnified inset. The box comes in scene units, so the *position*
	 * goes through the view matrix and only the weight is held back.
	 */
	/**
	 * The focused nodes' union box in scene units, measured once per paint per
	 * view from the frame about to be painted — so a ring can never lag the
	 * geometry it wraps. `yUp` is the view's, which only a text run's box
	 * depends on.
	 */
	const focusBox = (yUp: boolean): Bounds | null => {
		if (!currentFocus) return null;
		currentIndex ??= indexSpecs(currentSpecs);
		const item = currentItem;
		if (item && currentFocus.includes(item.id)) {
			const spec = currentIndex.get(item.id);
			const box = spec ? itemBox(spec, item.item) : null;
			if (box) return box;
		}
		return boundsOfNodes(currentFocus, currentIndex, yUp);
	};

	const paintFocusRing = (m: Matrix, box: Bounds | null) => {
		if (!box) return;
		const a = applyToPoint(m, { x: box.minX, y: box.minY });
		const b = applyToPoint(m, { x: box.maxX, y: box.maxY });
		const width = 2 * currentDpr;
		const gap = 3 * currentDpr;
		const left = Math.min(a.x, b.x) - gap;
		const top = Math.min(a.y, b.y) - gap;
		const w = Math.abs(b.x - a.x) + gap * 2;
		const h = Math.abs(b.y - a.y) + gap * 2;

		ctx.save();
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.setLineDash([]);
		ctx.globalAlpha = 1;
		ctx.lineWidth = width;
		ctx.strokeStyle = currentTheme.palette.accent;
		ctx.strokeRect(left, top, w, h);
		ctx.restore();
	};

	/**
	 * The frame, under `view`: the matrix is installed here (scene units →
	 * device pixels) and the same specs are drawn through it.
	 */
	const drawSnapshot = (view: Matrix, viewport: DeviceRect) => {
		ctx.setTransform(view.a, view.b, view.c, view.d, view.e, view.f);
		paintSpecs(ctx, currentSpecs, cache, paints, view, { viewport });
	};

	/**
	 * One camera's pass over the shared frame.
	 *
	 * Specs are in scene units, so painting them into this camera's viewport is
	 * just installing the camera's own view matrix and drawing. Stroke widths
	 * and font sizes ride along inside that transform, which is the point: a
	 * camera at twice the zoom draws twice as thick a line, the way a magnifying
	 * glass does, rather than a hairline over enormous geometry.
	 */
	const paintCamera = (view: CameraView, width: number, height: number) => {
		const size = { width, height };
		const box = viewportBox(view.viewport, size);
		if (box.width <= 0 || box.height <= 0) return;

		const m = cameraMatrix(view, size);

		ctx.save();
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.beginPath();
		ctx.rect(box.x, box.y, box.width, box.height);
		ctx.clip();
		if (view.background) {
			ctx.fillStyle = view.background;
			ctx.fillRect(box.x, box.y, box.width, box.height);
		}
		drawSnapshot(m, box);
		// Inside the clip: a focused node half outside this pane gets half a ring
		// rather than one drawn across its neighbour. It is painted in *every*
		// camera that shows the node, because it is focused in each of them — the
		// mirror element has to choose one pane, but the ring is only a picture.
		paintFocusRing(m, focusBox(view.yUp));
		ctx.restore();

		// The border is drawn after the clip is released and inset by half its
		// own width, so it reads as the full weight asked for rather than the
		// half of it that would fall inside the viewport.
		if (view.border && view.borderWidth > 0) {
			const w = view.borderWidth * currentDpr;
			ctx.save();
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.lineWidth = w;
			ctx.strokeStyle = view.border;
			ctx.strokeRect(
				box.x + w / 2,
				box.y + w / 2,
				Math.max(0, box.width - w),
				Math.max(0, box.height - w),
			);
			ctx.restore();
		}
	};

	const paint = () => {
		dirty = false;
		if (hidden || disposed) return;
		const { width, height } = currentSize;
		if (width === 0 || height === 0) return;
		try {
			paintFrame(width, height);
		} catch (error) {
			// A draw that threw (a colour the canvas rejects) left its saves and
			// clips on the context, and every later frame would paint inside them.
			ctx.reset();
			layers.reset();
			throw error;
		}
	};

	const paintFrame = (width: number, height: number) => {
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = 1;
		ctx.setLineDash([]);
		const fill =
			currentBackground === undefined
				? currentTheme.palette.background
				: currentBackground;
		const background = (target: CanvasRenderingContext2D) => {
			target.setTransform(1, 0, 0, 1, 0, 0);
			target.clearRect(0, 0, width, height);
			if (fill) {
				target.fillStyle = fill;
				target.fillRect(0, 0, width, height);
			}
		};

		if (currentCameras.length === 0) {
			// The single-view path reuses bitmaps between frames where the
			// picture allows (see `layer-cache.ts`); several cameras paint the
			// one frame several ways, so they always paint in full.
			const viewport = { x: 0, y: 0, width, height };
			const specs = currentSpecs;
			layers.paint(ctx, {
				specs,
				view: currentView,
				width,
				height,
				key: [currentTheme, fill],
				background,
				draw: (target, from, to) =>
					paintSpecs(target, specs, cache, paints, currentView, {
						viewport,
						from,
						to,
					}),
			});
			paintFocusRing(currentView, focusBox(isYUp(currentView)));
		} else {
			background(ctx);
			for (const view of currentCameras) paintCamera(view, width, height);
		}
		paintDissolve(width, height);
	};

	/** Lays the frame being dissolved over the one just painted, and keeps frames coming until it is gone. */
	const paintDissolve = (width: number, height: number) => {
		if (!fading || !surface) return;
		const elapsed = (clockNow() - fading.start) / 1000;
		const left = 1 - elapsed / fading.duration;
		if (left <= 0 || fading.width !== width || fading.height !== height) {
			fading = null;
			return;
		}
		ctx.save();
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = left;
		ctx.drawImage(surface, 0, 0);
		ctx.restore();
		// Another paint next frame, at a lower opacity (see `onPaintRequest`:
		// a request from inside `paint()` lands in the next frame).
		schedule();
	};

	const dissolve = (duration: number) => {
		if (hidden || disposed || !(duration > 0)) return;
		const { width, height } = currentSize;
		if (width === 0 || height === 0) return;
		if (fading && clockNow() - fading.start < fading.duration * 1000) return;
		if (!surface) {
			const doc = options.canvas.ownerDocument;
			surface = doc ? doc.createElement("canvas") : null;
		}
		const copy = surface?.getContext("2d");
		if (!surface || !copy) return;
		if (surface.width !== width) surface.width = width;
		if (surface.height !== height) surface.height = height;
		copy.setTransform(1, 0, 0, 1, 0, 0);
		copy.clearRect(0, 0, width, height);
		copy.drawImage(options.canvas, 0, 0);
		fading = { start: clockNow(), duration, width, height };
		schedule();
	};

	/** Marks the renderer dirty and asks the host for a paint. */
	const schedule = () => {
		if (disposed) return;
		dirty = true;
		if (hidden) return;
		options.onPaintRequest?.();
	};

	const layers = createLayerCache({
		surface: (width, height) => {
			const doc = options.canvas.ownerDocument;
			const canvas = doc?.createElement?.("canvas");
			const target = canvas?.getContext("2d");
			if (!canvas || !target) return null;
			canvas.width = width;
			canvas.height = height;
			return { canvas, ctx: target };
		},
		repaint: schedule,
	});

	return {
		setFrame(specs, frameOptions = {}) {
			if (specs === currentSpecs) return;
			currentSpecs = specs;
			currentIndex = null;
			// Drop reveal tables of nodes that left the scene. Only a membership
			// change can strand one (a patch swaps specs of nodes already present),
			// so the scene-sized set is not built on ordinary animation frames.
			if (frameOptions.membershipChanged ?? true) {
				const live = new Set(specs.map((spec) => spec.id));
				for (const id of cache.keys()) if (!live.has(id)) cache.delete(id);
			}
			schedule();
		},
		setTheme(theme) {
			if (theme === currentTheme) return;
			currentTheme = theme;
			schedule();
		},
		setBackground(background) {
			if (background === currentBackground) return;
			currentBackground = background;
			schedule();
		},
		setSize(size) {
			if (
				size.width === currentSize.width &&
				size.height === currentSize.height
			)
				return;
			currentSize = { width: size.width, height: size.height };
			schedule();
		},
		setCanonicalView(view) {
			if (view === currentView) return;
			currentView = view;
			schedule();
		},
		setCameras(views) {
			if (views === currentCameras) return;
			currentCameras = views;
			schedule();
		},
		setDpr(dpr) {
			if (dpr === currentDpr) return;
			currentDpr = dpr;
			schedule();
		},
		setFocus(ids) {
			if (ids === currentFocus) return;
			currentFocus = ids;
			schedule();
		},
		setFocusItem(item) {
			if (
				item === currentItem ||
				(item &&
					currentItem &&
					item.id === currentItem.id &&
					item.item === currentItem.item)
			)
				return;
			currentItem = item;
			schedule();
		},
		// A forced repaint (a web font arriving, say) can change pixels no spec
		// changed for, so it starts from nothing.
		invalidate() {
			layers.reset();
			schedule();
		},
		setVisible(visible) {
			if (hidden === !visible) return;
			hidden = !visible;
			// Whatever changed while hidden was never drawn, so showing is a repaint.
			if (visible) schedule();
			else fading = null;
		},
		dissolve,
		snapshot: () => currentSpecs,
		needsPaint: () => dirty && !hidden && !disposed,
		paint,
		dispose() {
			disposed = true;
			dirty = false;
			fading = null;
			surface = null;
			cache.clear();
			layers.reset();
		},
	};
}
