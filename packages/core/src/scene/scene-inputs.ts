/**
 * The scene's reactive inputs: options turned into framing, theme, background,
 * reduced-motion flag, stage metrics and camera defaults.
 */

import type { Bounds, Point } from "../geometry/index.js";
import type { Matrix } from "../geometry/transform.js";
import { viewMatrix } from "../geometry/view-matrix.js";
import type { Readable, Track } from "../reactive/index.js";
import { constant, derive, isReadable, track } from "../reactive/index.js";
import type { CameraDefaults } from "../render/camera.js";
import { colorMode } from "../themes/mode.js";
import { resolveColor } from "../themes/roles.js";
import type { ThemeSpec } from "../themes/theme.js";
import { resolveTheme } from "../themes/theme.js";
import type { Theme } from "../themes/types.js";
import type { Clock } from "../tween/clock.js";
import { prefersReducedMotion } from "../tween/reduced-motion.js";
import { type Responsive, resolveResponsive } from "./responsive.js";
import type {
	SceneBackground,
	SceneOptions,
	SceneSize,
	SceneView,
	ViewRegion,
} from "./scene.js";

/**
 * A value that may be bound to a `Readable` and rebound later: a `Readable`
 * itself whose subscribers hear the bound source go stale and every rebind.
 */
interface Bindable<T> extends Readable<T> {
	/** Sets a plain value (unbinding) or binds to a `Readable`. */
	set(value: T | Readable<T>): void;
	/** Unbinds and drops every subscriber. */
	dispose(): void;
}

/** Makes a {@link Bindable} starting at `initial`. */
function bindable<T>(initial: T | Readable<T>): Bindable<T> {
	const subscribers = new Set<() => void>();
	let source: Readable<T> | null = null;
	let value = undefined as T;
	let unbind: (() => void) | null = null;
	const notify = () => {
		for (const onStale of [...subscribers]) onStale();
	};
	const assign = (next: T | Readable<T>) => {
		unbind?.();
		unbind = null;
		if (isReadable(next)) {
			source = next as Readable<T>;
			unbind = source.subscribe(notify);
		} else {
			source = null;
			value = next as T;
		}
	};
	assign(initial);
	return {
		peek: () => (source ? source.peek() : value),
		subscribe(onStale) {
			subscribers.add(onStale);
			return () => {
				subscribers.delete(onStale);
			};
		},
		set(next) {
			if (!source && !isReadable(next) && Object.is(value, next)) return;
			assign(next);
			notify();
		},
		dispose() {
			unbind?.();
			unbind = null;
			subscribers.clear();
		},
	};
}

/** The theme for `spec`: fixed when it names a theme or a mode, else following the page's mode. */
function themeSource(spec: ThemeSpec): Theme | Readable<Theme> {
	if (spec.theme || spec.mode) return resolveTheme(spec);
	const palette = spec.palette;
	return derive(colorMode, (mode) => resolveTheme({ palette, mode }));
}

/**
 * The visible box in scene units. `units` fixes the width and the canvas
 * aspect decides the height; without a size, `aspect` does. `yUp` does not
 * enter into it: the box is symmetric about `center`, and flipping y only
 * changes which pixel row the top maps to.
 */
function frameBox(
	units: number,
	center: Point,
	size: SceneSize,
	aspect: number,
): Bounds {
	// `units` spans the canvas width, so a scene unit is `width / units`
	// pixels in both axes and the height in units follows the aspect ratio.
	const heightUnits =
		size.width > 0 && size.height > 0
			? (size.height * units) / size.width
			: units / aspect;
	return {
		minX: center.x - units / 2,
		minY: center.y - heightUnits / 2,
		maxX: center.x + units / 2,
		maxY: center.y + heightUnits / 2,
	};
}

const sameSize = (a: SceneSize, b: SceneSize) =>
	a.width === b.width && a.height === b.height;

/** The reactive scene inputs derived from {@link SceneOptions}. */
export interface SceneInputs {
	readonly yUp: Track<boolean>;
	readonly size: Track<SceneSize>;
	readonly dpr: Track<number>;
	readonly theme: Readable<Theme>;
	/** The canvas fill as a CSS colour; `null` when the scene is transparent. */
	readonly background: Readable<string | null>;
	/** The scene's reduced-motion flag: its own option, else its clock's setting. */
	readonly reducedMotion: Readable<boolean>;
	/** The rendered width in CSS pixels: what responsive values are chosen by. */
	readonly stageWidth: Readable<number>;
	readonly aspect: Readable<number>;
	readonly frame: Readable<Bounds>;
	/** The width in scene units: `units`, or what fits the region in the canvas. */
	readonly shownUnits: Readable<number>;
	readonly canonicalView: Readable<Matrix>;
	/** What a camera that omits `units`, `center`, `yUp` or `background` falls back to. */
	readonly cameraDefaults: Readable<CameraDefaults>;
	setView(view: SceneView): void;
	setAspect(choice: Responsive<number> | undefined): void;
	setTheme(spec: ThemeSpec): void;
	setBackground(choice: SceneBackground): void;
}

/** Builds the scene's reactive inputs and their update methods. */
export function createSceneInputs(
	options: SceneOptions,
	clock: Clock,
	headless: boolean,
	onCleanup: (cleanup: () => void) => void,
): SceneInputs {
	const units = bindable<number>(options.units ?? 16);
	const center = bindable<Point>(options.center ?? { x: 0, y: 0 });
	const region = bindable<ViewRegion | undefined>(options.view);
	const yUp = track(options.yUp !== false);
	const size = track<SceneSize>(
		headless && options.size
			? { width: options.size.width, height: options.size.height }
			: { width: 0, height: 0 },
		{ equals: sameSize },
	);
	const dpr = track(1);
	const theme = bindable<Theme>(
		themeSource({
			theme: options.theme,
			palette: options.palette,
			mode: options.mode,
		}),
	);
	const backgroundChoice = track<SceneBackground>(
		options.background ?? "theme",
	);
	onCleanup(() => {
		units.dispose();
		center.dispose();
		region.dispose();
		theme.dispose();
	});

	/** The canvas fill as a CSS colour; `null` when the scene is transparent. */
	const background = derive(
		[theme, backgroundChoice],
		(current, choice): string | null => {
			if (choice === "theme") return current.palette.background;
			if (choice === "transparent") return null;
			return resolveColor(choice, current);
		},
	);

	/** The scene's reduced-motion flag: its own option, else its clock's setting. */
	const reducedMotion: Readable<boolean> =
		options.reducedMotion === undefined
			? clock.reducedMotion
			: options.reducedMotion === "auto"
				? prefersReducedMotion
				: constant(options.reducedMotion === "reduce");

	/** The rendered width in CSS pixels: what responsive values are chosen by. */
	const stageWidth = derive(
		[size, dpr] as const,
		(canvasSize, ratio) => canvasSize.width / ratio,
	);
	const aspectChoice = track<Responsive<number> | undefined>(options.aspect);
	/** The region's own width over height, the box's shape when no `aspect` says otherwise. */
	const regionAspect = (shown: ViewRegion | undefined): number | undefined => {
		if (!shown) return undefined;
		const ratio = (shown.maxX - shown.minX) / (shown.maxY - shown.minY);
		return Number.isFinite(ratio) && ratio > 0 ? ratio : undefined;
	};
	const aspect = derive(
		[stageWidth, aspectChoice, region] as const,
		(width, choice, shown) =>
			resolveResponsive(choice, width) ?? regionAspect(shown) ?? 16 / 9,
	);

	/** The width in scene units: `units`, or what fits the region in the canvas. */
	const shownUnits = derive(
		[units, region, size, aspect] as const,
		(widthUnits, shown, canvasSize, ratio) => {
			if (!shown) return widthUnits;
			const canvasRatio =
				canvasSize.width > 0 && canvasSize.height > 0
					? canvasSize.width / canvasSize.height
					: ratio;
			const fitted = Math.max(
				shown.maxX - shown.minX,
				(shown.maxY - shown.minY) * canvasRatio,
			);
			return Number.isFinite(fitted) && fitted > 0 ? fitted : widthUnits;
		},
	);
	/** The scene point at the middle: `center`, or the region's. */
	const shownCenter = derive(
		[center, region] as const,
		(middle, shown): Point =>
			shown
				? { x: (shown.minX + shown.maxX) / 2, y: (shown.minY + shown.maxY) / 2 }
				: middle,
	);

	const frame = derive(
		[shownUnits, shownCenter, size, aspect] as const,
		(widthUnits, middle, canvasSize, ratio) =>
			frameBox(widthUnits, middle, canvasSize, ratio),
	);

	const canonicalView = derive(
		[size, shownUnits, shownCenter, yUp] as const,
		(canvasSize, widthUnits, middle, up): Matrix =>
			viewMatrix(
				{ x: 0, y: 0, width: canvasSize.width, height: canvasSize.height },
				widthUnits,
				middle,
				up,
			),
	);

	/** What a camera that omits `units`, `center`, `yUp` or `background` falls back to. */
	const cameraDefaults = derive(
		[shownUnits, shownCenter, yUp, background, theme] as const,
		(widthUnits, middle, up, fill, current): CameraDefaults => ({
			units: widthUnits,
			center: middle,
			yUp: up,
			background: fill,
			theme: current,
		}),
	);
	return {
		yUp,
		size,
		dpr,
		theme,
		background,
		reducedMotion,
		stageWidth,
		aspect,
		frame,
		shownUnits,
		canonicalView,
		cameraDefaults,
		setView(view) {
			if (view.region !== undefined) region.set(view.region);
			if (view.units !== undefined) {
				region.set(undefined);
				units.set(view.units);
			}
			if (view.center !== undefined) {
				region.set(undefined);
				center.set(view.center);
			}
			if (view.yUp !== undefined) yUp.set(view.yUp);
		},
		setAspect(choice) {
			aspectChoice.set(choice);
		},
		setTheme(spec) {
			theme.set(themeSource(spec));
		},
		setBackground(choice) {
			backgroundChoice.set(choice);
		},
	};
}
