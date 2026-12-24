/**
 * `createScene`: a scene graph plus the canvas it paints into, plus framing
 * (`units`, `center`, `yUp`), theme, background, clock, reduced-motion
 * setting and cameras. Each frame ticks clocks, commits dirty nodes and paints
 * if anything changed. Headless touches no DOM and paints nothing.
 */

import type { Animation } from "../anim/animation.js";
import type { PlayContext, PlayResult, Timeline } from "../anim/timeline.js";
import {
	anySignal,
	timeline as createTimeline,
	play as playAnimations,
	splitPlayArguments,
} from "../anim/timeline.js";
import type { Bounds, Point } from "../geometry/index.js";
import type { Matrix } from "../geometry/transform.js";
import type { ScenePointer } from "../interact/pointer.js";
import type {
	FocusChannel,
	InteractionRegistry,
} from "../interact/registry.js";
import type { Readable } from "../reactive/index.js";
import { track } from "../reactive/index.js";
import type { FocusItem } from "../render/a11y.js";
import type { CameraView } from "../render/camera.js";
import type { Renderer } from "../render/canvas-renderer.js";
import type { PointerDriver } from "../render/pointer.js";
import type { DrawSpec } from "../spec/types.js";
import type { ColorSpec } from "../themes/roles.js";
import type { ThemeSpec } from "../themes/theme.js";
import type { Theme } from "../themes/types.js";
import type { Clock, ReducedMotionTransition } from "../tween/clock.js";
import { defaultClock } from "../tween/clock.js";
import { requestFrame } from "../tween/frame-loop.js";
import type { ReducedMotion } from "../tween/reduced-motion.js";
import type { Camera, CameraOptions } from "./cameras.js";
import { createCameraList } from "./cameras.js";
import {
	clockContext,
	frameContext,
	pixelsPerUnitContext,
	reducedMotionContext,
	stageWidthContext,
} from "./context.js";
import { SceneGraph } from "./graph.js";
import type { Responsive } from "./responsive.js";
import { createSceneDom } from "./scene-dom.js";
import { createSceneInputs } from "./scene-inputs.js";
import { createSceneInteraction } from "./scene-interaction.js";
import { createSceneStage, type SceneStage } from "./scene-stage.js";
import type { ContainerNode, SceneNode } from "./types.js";

/** Design pixels across a scene, when `designWidth` is not given. */
const DEFAULT_DESIGN_WIDTH = 1920;

/** Length of a reduced-motion dissolve, in seconds: the audit's ≤ 150 ms. */
const REDUCED_MOTION_FADE = 0.15;

export { DEFAULT_CLASS } from "./scene-dom.js";

/**
 * What a scene's canvas is filled with before the scene paints: `"theme"`
 * (the palette background), `"transparent"` (so the page shows through and
 * exported PNGs keep alpha), or any colour.
 *
 * @category Stage & cameras
 */
export type SceneBackground = "theme" | "transparent" | ColorSpec;

/**
 * A canvas size, in device pixels.
 *
 * @category Stage & cameras
 */
export interface SceneSize {
	width: number;
	height: number;
}

/**
 * A region of the scene to show, in scene units: `minX` to `maxX` across and `minY` to `maxY` up
 * (whichever way `yUp` points, `minY` is the lower number).
 *
 * @category Stage & cameras
 */
export interface ViewRegion {
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
}

/**
 * The framing `scene.setView(...)` changes. A `Readable` binds, so a
 * `track()` for `units` animates a zoom and one for `center` pans.
 *
 * @category Stage & cameras
 */
export interface SceneView {
	/** Scene units spanning the canvas width. */
	units?: number | Readable<number>;
	/** The scene point at the middle of the canvas. */
	center?: Point | Readable<Point>;
	/** Whether scene `y` runs up the screen. */
	yUp?: boolean;
	/**
	 * Shows this region, as {@link SceneOptions.view} does. Setting it replaces `units` and
	 * `center`, and setting `units` or `center` in a later call replaces it.
	 */
	region?: ViewRegion | Readable<ViewRegion>;
}

/**
 * Options for {@link createScene}.
 *
 * @category Stage & cameras
 */
export interface SceneOptions {
	/**
	 * The element to mount into. The scene creates a box inside it (as wide
	 * as `host`, its height from `aspect`, `position: relative` for the
	 * accessibility mirror, `overflow: hidden`) holding a canvas pinned to the
	 * box. The box is `scene.element`; disposing the scene removes it.
	 */
	host?: HTMLElement;
	/**
	 * A canvas to paint into instead of creating one. Its parent element is
	 * observed and measured (the canvas itself when it has none); its CSS
	 * width and height are pinned to 100% unless already set inline, since a
	 * canvas laid out at its backing-store size would grow its parent on every
	 * measurement. Wins over `host`.
	 */
	canvas?: HTMLCanvasElement;
	/**
	 * Build the scene without any DOM: no canvas, no renderer, no observers.
	 * Implied when neither `host` nor `canvas` is given.
	 *
	 * @default false
	 */
	headless?: boolean;
	/**
	 * The canvas size of a headless scene, in device pixels; it only decides
	 * the visible `frame`'s height. Ignored with a canvas, which is measured.
	 * Defaults to no size, where the frame's height follows `aspect`.
	 */
	size?: SceneSize;
	/**
	 * How many scene units span the full width. Larger values zoom out. The
	 * visible height follows from the canvas's aspect ratio (9 at the
	 * defaults). A `Readable` binds, so a `track()` zooms.
	 *
	 * @default 16
	 */
	units?: number | Readable<number>;
	/**
	 * How many design pixels span the full width, for lengths given in
	 * pixels (`lengthUnit: "px"`). Fixed against `units` when the scene is
	 * created: at the defaults a scene unit is 120 px, and a scene that later
	 * zooms its `units` zooms its pixel-sized things with everything else.
	 * A design pixel is not a screen pixel: the same layout renders at any
	 * canvas size.
	 *
	 * @default 1920
	 */
	designWidth?: number;
	/**
	 * The region of the scene to show, as `{ minX, maxX, minY, maxY }`: the way to say what the
	 * figure shows, without working out `units` and `center`. It replaces both of them.
	 *
	 * Without `aspect`, the box takes the region's own proportions, so the region fills it
	 * exactly. With `aspect` (or a measured canvas) of another shape, the whole region stays
	 * visible and the shorter dimension shows more than asked, centred on the region: the region
	 * is fitted, never cropped or stretched. A `Readable` binds, so a `track()` pans and zooms.
	 * Later `scene.setView({ units })` or `{ center }` replaces it.
	 */
	view?: ViewRegion | Readable<ViewRegion>;
	/**
	 * The scene point shown at the middle of the canvas, in scene units. A
	 * `Readable` binds, so a moving point pans the view.
	 *
	 * @default { x: 0, y: 0 }
	 */
	center?: Point | Readable<Point>;
	/**
	 * Maths convention: `y` increases upward on screen. Pass `false` for the
	 * canvas convention (`y` increases downward).
	 *
	 * @default true
	 */
	yUp?: boolean;
	/**
	 * Width divided by height of the box the scene creates in `host` (the CSS
	 * `aspect-ratio`), and of a headless scene without a `size`. The scene is
	 * not stretched, because `units` always maps to the width.
	 *
	 * Responsive: `{ base: 3 / 4, 600: 16 / 9 }` is 3:4 until the stage is 600
	 * CSS pixels wide, 16:9 from there, so a stage that stacks its panels on a
	 * phone grows taller there. See `Responsive`.
	 *
	 * @default 16 / 9
	 */
	aspect?: Responsive<number>;
	/**
	 * Whether the scene takes pointer and keyboard input. `false` creates no
	 * pointer driver and no accessibility mirror: the canvas is a picture, and
	 * nothing in it is focusable or reachable by pointer. Read once.
	 *
	 * @default true
	 */
	interactive?: boolean;
	/**
	 * A fully-built theme, used as-is; wins over `palette` and `mode`. See
	 * `resolveTheme`.
	 */
	theme?: Theme;
	/** A built-in palette name or a palette object; defaults to Catppuccin. */
	palette?: ThemeSpec["palette"];
	/**
	 * Which variant of the palette to paint. Defaults to the page's current
	 * mode, followed live (`colorMode`), so the scene tracks light and
	 * dark on its own.
	 */
	mode?: ThemeSpec["mode"];
	/**
	 * What the canvas is filled with before the scene paints. Cameras inherit it.
	 *
	 * @default "theme"
	 */
	background?: SceneBackground;
	/**
	 * The clock scene scripts run on (`scene.play`, `scene.timeline`, and
	 * nodes reading `clockContext`). Defaults to the shared `defaultClock`;
	 * give each scene its own `createClock()` when several need independent
	 * pause and speed. A clock of its own is suspended while the scene is
	 * off-screen (see `pauseWhenHidden`); `defaultClock` never is, being shared.
	 */
	clock?: Clock;
	/**
	 * Reduced-motion mode for runs started through `scene.play` and
	 * `scene.timeline`: `"auto"` follows `prefers-reduced-motion`, `"reduce"`
	 * and `"no-preference"` force it. When omitted the scene defers to its clock.
	 */
	reducedMotion?: ReducedMotion;
	/**
	 * How a reduced-motion jump looks: `"fade"` cross-fades the canvas over
	 * 150 ms, `"cut"` shows the new picture at once. Paint-only; tracks land
	 * immediately either way.
	 *
	 * @default "fade"
	 */
	reducedMotionTransition?: ReducedMotionTransition;
	/**
	 * Skip painting, and suspend the scene's own `clock`, while scrolled out
	 * of view. Needs `IntersectionObserver`.
	 *
	 * @default true
	 */
	pauseWhenHidden?: boolean;
	/**
	 * The accessible name of the whole figure, which screen readers announce
	 * when they reach the scene. The box becomes `role="figure"`; its
	 * focusable nodes stay reachable inside it. Change it later with
	 * {@link Scene.setLabel}.
	 */
	label?: string;
	/**
	 * A longer description of what the figure shows (`aria-describedby`), for
	 * a picture whose answer matters ("the line crosses the x-axis at 2").
	 * Rendered as visually hidden text inside the box. Change it later with
	 * {@link Scene.setDescription}.
	 */
	description?: string;
	/**
	 * CSS classes for the box created in `host`. Replaces the default rather
	 * than adding to it; width, aspect ratio, position and `overflow: hidden`
	 * are applied inline either way.
	 *
	 * @default "w-full overflow-hidden rounded-xl"
	 */
	class?: string;
}

/**
 * A scene: a retained tree of nodes painted into one canvas, viewed through
 * zero or more cameras. Made by {@link createScene}.
 *
 * @category Stage & cameras
 */
export interface Scene {
	/** The root container; add the scene's nodes to it (or use {@link Scene.add}). */
	readonly root: ContainerNode;
	/** The clock scene scripts run on. */
	readonly clock: Clock;
	/** The canvas painted into, or null for a headless scene. */
	readonly canvas: HTMLCanvasElement | null;
	/**
	 * The box the canvas sits in: the one created inside `host`, or the given
	 * canvas's parent. What is measured and observed, and where the
	 * accessibility mirror goes. Null for a headless scene.
	 */
	readonly element: HTMLElement | null;
	/** Whether the scene has no DOM (see {@link SceneOptions.headless}). */
	readonly headless: boolean;
	/**
	 * The visible box in scene units: `units` wide, centred on `center`, as
	 * tall as the canvas's aspect ratio makes it. Also provided to every node
	 * as `frameContext` (what `toEdge`/`toCorner` pin against).
	 */
	readonly frame: Readable<Bounds>;
	/**
	 * The stage's rendered width in CSS pixels, following resizes (0 until
	 * the canvas is measured). What responsive values are chosen by; read it
	 * with `resolveResponsive` to size scene nodes by breakpoint.
	 */
	readonly width: Readable<number>;
	/** The canvas backing-store size in device pixels (the host box times {@link dpr}). */
	readonly size: Readable<SceneSize>;
	/**
	 * Device pixels per CSS pixel: the `devicePixelRatio`, or less where a side
	 * would pass the 16384 pixels a canvas can have. 1 for a headless scene.
	 */
	readonly dpr: Readable<number>;
	/**
	 * The active theme, also provided to every node as `themeContext`. Follows
	 * the page's colour mode while the scene uses the default theme (no
	 * `theme` and no `mode`).
	 */
	readonly theme: Readable<Theme>;
	/** The canvas fill as a CSS colour, or null for a transparent scene. */
	readonly background: Readable<string | null>;
	/**
	 * Whether runs on this scene reduce motion: the `reducedMotion` option,
	 * else the clock's setting. Provided to nodes as `reducedMotionContext`.
	 */
	readonly reducedMotion: Readable<boolean>;
	/**
	 * The scene's own view matrix (scene units to device pixels) for its
	 * framing and canvas size: what the canvas is painted under when there are
	 * no cameras, and what defines the "canonical" pixels pointer events
	 * report. No node reads it, so zoom, pan and resize repaint the same specs.
	 */
	readonly canonicalView: Readable<Matrix>;
	/**
	 * The cameras' resolved views, in paint (creation) order; empty for a
	 * scene with no cameras. Keeps its identity while no view changed.
	 */
	readonly cameraViews: Readable<readonly CameraView[]>;
	/**
	 * Where the pointer is over the canvas, in scene units through the camera
	 * it is over (and in the scene's own-framing pixels), with the topmost
	 * interactive node under it; null while no pointer is over the canvas, and
	 * always for a headless scene. Updates on every move, hover included, and
	 * when the view moves under a still pointer. For crosshairs, readouts and
	 * brushes; a node's own gestures arrive as its events instead.
	 */
	readonly pointer: Readable<ScenePointer | null>;
	/**
	 * The focused node: `state` is its id (or null) and what moved it
	 * (`"keyboard"` shows a ring, `"pointer"` does not); `set` moves focus from
	 * script, which also moves the browser's focus to the node's accessibility
	 * element.
	 */
	readonly focus: FocusChannel;
	/** Adds `node` to the root and returns it. */
	add<N extends SceneNode>(node: N): N;
	/**
	 * Changes the framing. A change of `units` or `center` is a new view
	 * matrix: the same specs repaint, nothing in the scene recomputes (except
	 * nodes bound to `frame`). A `Readable` binds; a plain value unbinds.
	 */
	setView(view: SceneView): void;
	/**
	 * Changes the aspect ratio (width over height, or a breakpoint map of
	 * them: see {@link SceneOptions.aspect}). The box the scene created
	 * follows it; a given canvas keeps the size its parent gives it.
	 */
	setAspect(aspect: Responsive<number> | undefined): void;
	/**
	 * Changes the theme, with the same rules as the options: `theme` wins,
	 * else `palette` in `mode`, else in the page's mode, followed live.
	 */
	setTheme(spec: ThemeSpec): void;
	/** Changes what the canvas is filled with before the scene paints. */
	setBackground(background: SceneBackground): void;
	/**
	 * Changes the figure's accessible name (see {@link SceneOptions.label});
	 * `undefined` removes it. Does nothing for a headless scene.
	 */
	setLabel(label: string | undefined): void;
	/**
	 * Changes the figure's description (see {@link SceneOptions.description});
	 * `undefined` removes it. Does nothing for a headless scene.
	 */
	setDescription(description: string | undefined): void;
	/**
	 * Adds a camera, painted after (over) the existing ones. See
	 * `splitScreen`, `pictureInPicture` and `quadView` for common layouts.
	 */
	addCamera(options?: CameraOptions): Camera;
	/**
	 * Runs animations in parallel on the scene's clock and resolves when the
	 * longest finishes, honouring the scene's reduced motion (a reduced run
	 * jumps to its end, shown with the scene's `reducedMotionTransition`).
	 * Disposing the scene aborts the run. A trailing `PlayContext` overrides
	 * any of those.
	 */
	play(
		...args: Animation[] | [...Animation[], PlayContext]
	): Promise<PlayResult>;
	/**
	 * A seekable timeline on the scene's clock, with the scene's reduced
	 * motion and lifetime, as {@link Scene.play}.
	 */
	timeline(animation: Animation, context?: PlayContext): Timeline;
	/**
	 * Brings the scene up to date now (framing, theme, cameras, then the
	 * graph's dirty nodes) instead of waiting for the frame's commit phase.
	 * Returns whether the frame changed. Does not paint.
	 */
	commit(): boolean;
	/**
	 * The z-sorted specs the next paint draws (the renderer's snapshot), or
	 * the graph's last frame for a headless scene.
	 */
	snapshot(): readonly DrawSpec[];
	/**
	 * Aborts the scene's runs, disconnects its observers, leaves the frame
	 * loop, disposes the renderer and every node, and removes the box it
	 * created. Idempotent.
	 */
	dispose(): void;
}

/**
 * What the interaction layer (pointer driver, accessibility mirror,
 * `PanZoom`) needs from a scene beyond its public surface. Kept off the
 * interface; read with {@link sceneInternals}.
 *
 * @internal
 */
export interface SceneInternals {
	/** The commit engine: `interactive`, `onInteractionChange`, `onStructureChange`, `ordered`. */
	readonly graph: SceneGraph;
	/**
	 * The renderer (`snapshot` for picking, `setFocus`/`setFocusItem` for
	 * the ring), or null for a headless scene.
	 */
	readonly renderer: Renderer | null;
	/**
	 * Runs `cleanup` when the scene is disposed, before the renderer and the
	 * graph go (so a driver can still read them while it detaches). Runs at
	 * once if the scene is already disposed.
	 */
	onDispose(cleanup: () => void): void;
	/** The interactive nodes, in tree order (`scene/interaction.ts`). */
	readonly registry: InteractionRegistry;
	/** The focused node (the same channel as `scene.focus`). */
	readonly focus: FocusChannel;
	/** The pointer driver, or null for a headless scene. */
	readonly driver: PointerDriver | null;
	/** The renderer's snapshot as a `Readable`: stale whenever a new frame is handed over. */
	readonly snapshot: Readable<readonly DrawSpec[]>;
	/** Sets the item the focus ring wraps within a focused batched node (`renderer.setFocusItem`). */
	setFocusItem(item: FocusItem | null): void;
}

const internals = new WeakMap<Scene, SceneInternals>();

/**
 * The {@link SceneInternals} of a scene made by {@link createScene}.
 *
 * @internal
 */
export function sceneInternals(scene: Scene): SceneInternals | undefined {
	return internals.get(scene);
}

/**
 * The pointer driver of a scene made by {@link createScene}: the handle
 * camera controllers (`panZoom`, `orbitControls3D`) subscribe their gestures
 * through (`onBackground`, `onWheel`, `claimTouch`, `pointers`, `toScene`).
 * Most scene code never needs it; use node props (`onTap`, `drag`) or
 * `node.on(...)` instead. Wire your own camera controller to it with
 * `subscribeCameraGesture` from `@sophistry/core/renderer`.
 *
 * @example
 * ```ts
 * import { createScene, pointerDriver } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const stop = pointerDriver(scene)?.onWheel((event) => event.native.preventDefault());
 * ```
 *
 * @param scene - A scene made by `createScene`.
 * @returns Its {@link PointerDriver}, or null for a headless scene.
 * @category Interaction plumbing
 */
export function pointerDriver(scene: Scene): PointerDriver | null {
	return internals.get(scene)?.driver ?? null;
}

/**
 * Creates a scene: a canvas (or none, headless) and the retained tree that
 * paints into it. The scene fills its host's width and takes its height from
 * `aspect`; scene code works in scene units (defaults: 16 units at 16:9, y up).
 * Add nodes to `scene.root` (or with `scene.add`); writes commit and paint on
 * the next frame.
 *
 * @example
 * ```ts
 * import { circle, createScene, moveTo, trackPoint } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.querySelector("#figure")!, units: 8 });
 * const center = trackPoint(-2, 0);
 * scene.add(circle.create({ center, radius: 1.5 }));
 * await scene.play(moveTo(center, { x: 2, y: 0 }));
 * ```
 *
 * @param options - Where to paint (`host`, `canvas`, or neither for a
 * headless scene), framing (`units`, `center`, `yUp`, `aspect`), colours
 * (`theme`, `palette`, `mode`, `background`), time (`clock`,
 * `reducedMotion`, `reducedMotionTransition`) and `pauseWhenHidden`.
 * @returns The {@link Scene}.
 * @see {@link https://sophistry.dev/tours/animated-explainer/shapes-on-a-stage/}
 *
 * @category Stage & cameras
 */
export function createScene(options: SceneOptions = {}): Scene {
	const clock = options.clock ?? defaultClock;
	const transition = options.reducedMotionTransition ?? "fade";
	const pauseWhenHidden = options.pauseWhenHidden !== false;
	const headless =
		options.headless === true || (!options.canvas && !options.host);
	/** Cleanups run on dispose, in reverse order of registration. */
	const cleanups: (() => void)[] = [];
	/** The interaction layer's cleanups, run first on dispose. */
	const extensionCleanups: (() => void)[] = [];
	const lifetime = new AbortController();
	let disposed = false;

	/* ----------------------------------------------------------- inputs */

	const inputs = createSceneInputs(options, clock, headless, (cleanup) =>
		cleanups.push(cleanup),
	);
	// `graph` is declared below; the list subscribes lazily, once a camera
	// with an anchor arrives.
	const cameras = createCameraList(inputs.cameraDefaults, (listener) =>
		graph.onStructureChange(listener),
	);
	cleanups.push(() => cameras.dispose());

	/* ------------------------------------------------------------ graph */

	let stage: SceneStage | null = null;
	/** Every frame handed to the renderer: what picking and the mirror read. */
	const snapshot = track<readonly DrawSpec[]>([]);
	let withdrawCommit: (() => void) | null = null;
	const runCommit = () => {
		withdrawCommit = null;
		graph.commit();
	};
	const graph = new SceneGraph({
		yUp: inputs.yUp.peek(),
		// The default (the frame loop's commit phase), kept here so dispose can
		// withdraw a pending request.
		schedule: () => {
			withdrawCommit = requestFrame("commit", runCommit);
		},
		onFrame: (specs, frameOptions) => {
			stage?.renderer?.setFrame(specs, frameOptions);
			snapshot.set(specs);
		},
		// Glyphs painted in the fallback font change pixels no spec changed for.
		onFontLoad: () => stage?.renderer?.invalidate(),
	});
	const root = graph.root;
	root.provide(clockContext, clock);
	root.provide(reducedMotionContext, inputs.reducedMotion);
	root.provide(frameContext, inputs.frame);
	root.provide(stageWidthContext, inputs.stageWidth);
	root.provide(
		pixelsPerUnitContext,
		(options.designWidth ?? DEFAULT_DESIGN_WIDTH) / inputs.shownUnits.peek(),
	);

	/* ------------------------------------------------------------- DOM */

	const dom = createSceneDom(options, headless, inputs.aspect, (cleanup) =>
		cleanups.push(cleanup),
	);
	const { canvas, element, created } = dom;

	/* ------------------------------------------------------------- sync */

	const sceneStage = createSceneStage({
		inputs,
		graph,
		canvas,
		element,
		cameraViews: cameras.views,
		clock: options.clock,
		pauseWhenHidden,
		isDisposed: () => disposed,
		onCleanup: (cleanup) => cleanups.push(cleanup),
	});
	stage = sceneStage;

	// The initial state lands at once, so the first commit sees the theme and
	// the renderer its size; then the first frame: the graph's first commit
	// (an empty scene still publishes its empty frame) and, since the renderer
	// starts dirty, the first paint.
	sceneStage.sync();
	withdrawCommit = requestFrame("commit", runCommit);

	/* ------------------------------------------------------------- runs */

	/** Shows a reduced-motion run's jump: a short dissolve unless the scene asks for a cut. */
	const onReducedJump = () => {
		if (transition === "cut") return;
		sceneStage.renderer?.dissolve(REDUCED_MOTION_FADE);
	};

	/** The scene's clock, reduced motion and lifetime, under a run's own overrides. */
	const runContext = (override: PlayContext = {}): PlayContext => ({
		clock: override.clock ?? clock,
		signal: anySignal(lifetime.signal, override.signal),
		reducedMotion: override.reducedMotion ?? inputs.reducedMotion,
		motion: override.motion,
		onReducedJump: override.onReducedJump ?? onReducedJump,
	});

	/* ------------------------------------------------------ interaction */

	const interaction = createSceneInteraction({
		graph,
		canvas,
		element,
		interactive: options.interactive !== false,
		snapshot,
		size: inputs.size,
		canonicalView: inputs.canonicalView,
		cameraViews: cameras.views,
		dpr: inputs.dpr,
		isDisposed: () => disposed,
		getRenderer: () => sceneStage.renderer,
		onCleanup: (cleanup) => cleanups.push(cleanup),
		onExtensionCleanup: (cleanup) => extensionCleanups.push(cleanup),
	});

	/* ------------------------------------------------------------ scene */

	const scene: Scene = {
		root,
		clock,
		canvas,
		element,
		headless,
		frame: inputs.frame,
		width: inputs.stageWidth,
		size: { peek: inputs.size.peek, subscribe: inputs.size.subscribe },
		dpr: { peek: inputs.dpr.peek, subscribe: inputs.dpr.subscribe },
		theme: { peek: inputs.theme.peek, subscribe: inputs.theme.subscribe },
		background: inputs.background,
		reducedMotion: inputs.reducedMotion,
		canonicalView: inputs.canonicalView,
		cameraViews: cameras.views,
		pointer: interaction.pointer,
		focus: interaction.focus,
		add: (node) => root.add(node),
		setView(view) {
			if (disposed) return;
			inputs.setView(view);
		},
		setAspect(choice) {
			if (disposed) return;
			inputs.setAspect(choice);
		},
		setTheme(spec) {
			if (disposed) return;
			inputs.setTheme(spec);
		},
		setBackground(choice) {
			if (disposed) return;
			inputs.setBackground(choice);
		},
		setLabel(label) {
			if (disposed) return;
			dom.setLabel(label);
		},
		setDescription(description) {
			if (disposed) return;
			dom.setDescription(description);
		},
		addCamera: (cameraOptions) => cameras.add(cameraOptions),
		play(...args) {
			const { animations, context } = splitPlayArguments(args);
			return playAnimations(...animations, runContext(context));
		},
		timeline: (animation, context) =>
			createTimeline(animation, runContext(context)),
		commit() {
			if (disposed) return false;
			sceneStage.flushSync();
			return graph.commit();
		},
		snapshot: () =>
			sceneStage.renderer ? sceneStage.renderer.snapshot() : graph.frame,
		dispose() {
			if (disposed) return;
			disposed = true;
			lifetime.abort();
			for (const cleanup of extensionCleanups.splice(0).reverse()) cleanup();
			sceneStage.cancelSync();
			withdrawCommit?.();
			withdrawCommit = null;
			for (const cleanup of cleanups.splice(0).reverse()) cleanup();
			graph.dispose();
			created?.remove();
			sceneStage.clearRenderer();
		},
	};

	internals.set(scene, {
		graph,
		get renderer() {
			return sceneStage.renderer;
		},
		onDispose(cleanup) {
			if (disposed) cleanup();
			else extensionCleanups.push(cleanup);
		},
		registry: interaction.registry,
		focus: interaction.focus,
		driver: interaction.driver,
		snapshot: { peek: snapshot.peek, subscribe: snapshot.subscribe },
		setFocusItem: interaction.setFocusItem,
	});

	return scene;
}
