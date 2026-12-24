/**
 * The scene's paint stage: measures the canvas box and device pixel ratio,
 * owns the CanvasRenderer and its observers, and pushes framing, theme and
 * camera state into the graph and renderer.
 */

import type { Readable } from "../reactive/index.js";
import type { CameraView } from "../render/camera.js";
import type { Renderer } from "../render/canvas-renderer.js";
import { createCanvasRenderer } from "../render/canvas-renderer.js";
import type { Clock, VisibilityHandle } from "../tween/clock.js";
import { watchClockVisibility } from "../tween/clock.js";
import {
	currentFramePhase,
	onFrame,
	requestFrame,
} from "../tween/frame-loop.js";
import { themeContext } from "./context.js";
import type { SceneGraph } from "./graph.js";
import type { SceneInputs } from "./scene-inputs.js";

/** Browsers refuse canvases past 16384 px per side (and 268M px² in area). */
const MAX_CANVAS_SIDE = 16384;
const wholeSide = (px: number) => Math.max(1, Math.round(px));

/** What {@link createSceneStage} needs from the scene. */
export interface SceneStageOptions {
	readonly inputs: SceneInputs;
	readonly graph: SceneGraph;
	readonly canvas: HTMLCanvasElement | null;
	readonly element: HTMLElement | null;
	readonly cameraViews: Readable<readonly CameraView[]>;
	readonly clock: Clock | undefined;
	readonly pauseWhenHidden: boolean;
	isDisposed(): boolean;
	onCleanup(cleanup: () => void): void;
}

/** The scene's renderer and sync machinery. */
export interface SceneStage {
	readonly renderer: Renderer | null;
	sync(): void;
	flushSync(): void;
	cancelSync(): void;
	clearRenderer(): void;
}

/** Creates the paint stage of one scene. */
export function createSceneStage(options: SceneStageOptions): SceneStage {
	const { inputs, graph, canvas, element } = options;
	const { yUp, theme, background, size, dpr, canonicalView } = inputs;
	let renderer: Renderer | null = null;

	/**
	 * Pushes the framing, theme, background, size and cameras into the graph
	 * and the renderer. Runs in the commit phase after any of them went stale
	 * (before or beside the graph's own commit: a theme change marks nodes,
	 * which then commit in the same phase), and at creation.
	 */
	let withdrawSync: (() => void) | null = null;
	const sync = () => {
		withdrawSync = null;
		if (options.isDisposed()) return;
		graph.setYUp(yUp.peek());
		const currentTheme = theme.peek();
		graph.root.provide(themeContext, currentTheme);
		if (!renderer || !canvas) return;
		const currentSize = size.peek();
		// Resizing the backing store clears it; the renderer repaints because
		// its size changed too, later in this same frame.
		if (canvas.width !== currentSize.width) canvas.width = currentSize.width;
		if (canvas.height !== currentSize.height)
			canvas.height = currentSize.height;
		renderer.setSize(currentSize);
		renderer.setDpr(dpr.peek());
		renderer.setTheme(currentTheme);
		renderer.setBackground(background.peek());
		renderer.setCanonicalView(canonicalView.peek());
		renderer.setCameras(options.cameraViews.peek());
	};
	const requestSync = () => {
		if (options.isDisposed() || withdrawSync) return;
		withdrawSync = requestFrame("commit", sync);
	};
	for (const source of [
		yUp,
		theme,
		background,
		size,
		dpr,
		canonicalView,
		options.cameraViews,
	] as Readable<unknown>[]) {
		options.onCleanup(source.subscribe(requestSync));
	}

	/**
	 * Asks for a frame for the renderer's paint. A request made in the tick or
	 * commit phase (a new frame from the graph, a resize) is already answered
	 * by this frame's paint phase, so it wakes nothing: a bare wake there would
	 * outlive the frame and cost an empty one after it. From inside `paint()`
	 * (a running dissolve, the layer cache) it wakes the next frame.
	 */
	const requestPaint = () => {
		const phase = currentFramePhase();
		if (phase === "tick" || phase === "commit") return;
		requestFrame();
	};

	if (canvas && element) {
		const observed = element;
		const target = canvas;
		/**
		 * The window the box is shown in, looked up on every measure: a host
		 * the bindings create detached (Solid clones it from template content,
		 * whose document has no window) only gets one once it is inserted.
		 * Until then, the global window is the best guess.
		 */
		const windowOf = (): Window | null =>
			observed.ownerDocument.defaultView ??
			(typeof window === "undefined" ? null : window);

		// A change of devicePixelRatio (dragging to another monitor, browser
		// zoom) does not resize the box, so the observer alone would miss it. A
		// `resolution` query matches one ratio only, so it is re-armed for the
		// new ratio each time it fires, and for the new window when the box
		// moves to another one.
		let watched: Window | null = null;
		let unwatchDpr: (() => void) | null = null;
		const watchDpr = (view: Window | null) => {
			unwatchDpr?.();
			unwatchDpr = null;
			watched = view;
			if (!view || typeof view.matchMedia !== "function") return;
			const query = view.matchMedia(
				`(resolution: ${view.devicePixelRatio || 1}dppx)`,
			);
			const onChange = () => {
				measure();
				watchDpr(windowOf());
			};
			query.addEventListener?.("change", onChange);
			unwatchDpr = () => query.removeEventListener?.("change", onChange);
		};
		options.onCleanup(() => unwatchDpr?.());

		const measure = () => {
			const view = windowOf();
			if (view !== watched) watchDpr(view);
			const rect = observed.getBoundingClientRect();
			const screenRatio = view?.devicePixelRatio || 1;
			// A box past the browser's canvas limit is drawn at a lower density, the
			// same on both sides, so its shape holds. The limit also stops a layout
			// that feeds the backing store back into the box from growing for ever.
			const ratio = Math.min(
				screenRatio,
				MAX_CANVAS_SIDE / Math.max(rect.width, rect.height),
			);
			dpr.set(ratio);
			// A box not laid out yet (a host the bindings attach after creating
			// the scene, a `display: none` ancestor) measures 0×0. Keep the
			// unknown size, so the frame takes its height from `aspect` rather
			// than from a 1×1 square, until the observer sees the real box.
			if (rect.width === 0 || rect.height === 0) return;
			size.set({
				width: wholeSide(rect.width * ratio),
				height: wholeSide(rect.height * ratio),
			});
		};
		measure();

		const paintRenderer = createCanvasRenderer({
			canvas: target,
			theme: theme.peek(),
			size: size.peek(),
			onPaintRequest: requestPaint,
		});
		renderer = paintRenderer;
		options.onCleanup(() => paintRenderer.dispose());
		// Passive: it paints in frames something else caused (a commit, a clock,
		// the renderer's own request), and costs a boolean check otherwise.
		options.onCleanup(
			onFrame(
				"paint",
				() => {
					if (paintRenderer.needsPaint()) paintRenderer.paint();
				},
				{ awake: false },
			),
		);

		if (typeof ResizeObserver === "function") {
			const observer = new ResizeObserver(measure);
			observer.observe(observed);
			options.onCleanup(() => observer.disconnect());
		}

		// Off-screen scenes neither paint nor tick their own clock.
		if (typeof IntersectionObserver === "function") {
			const gate: VisibilityHandle | null =
				options.clock && options.pauseWhenHidden
					? watchClockVisibility(options.clock)
					: null;
			const watcher = new IntersectionObserver(
				(entries) => {
					const entry = entries[entries.length - 1];
					if (!entry || options.isDisposed()) return;
					const visible = entry.isIntersecting || !options.pauseWhenHidden;
					paintRenderer.setVisible(visible);
					gate?.setVisible(visible);
				},
				{ rootMargin: "100px" },
			);
			watcher.observe(observed);
			options.onCleanup(() => {
				watcher.disconnect();
				gate?.dispose();
			});
		}
	}

	return {
		get renderer() {
			return renderer;
		},
		sync,
		flushSync() {
			if (!withdrawSync) return;
			withdrawSync();
			sync();
		},
		cancelSync() {
			withdrawSync?.();
			withdrawSync = null;
		},
		clearRenderer() {
			renderer = null;
		},
	};
}
