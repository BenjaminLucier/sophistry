/**
 * Hooks over core's reactive values and the enclosing scene.
 */

import type {
	DragOptions,
	MaybeReadable,
	MovablePoint,
	NumberConstraint,
	Player,
	PlayerOptions,
	Point,
	Readable,
	Theme,
	Track,
} from "@sophistry/core";
import {
	anySignal,
	colorMode,
	controlStopAt,
	controlValueAt,
	defaultClock,
	derive,
	isReadable,
	movablePoint,
	playerPlay,
	playerTimeline,
	readValue,
	resolveResponsive,
	resolveTheme,
	track,
	trackControlSources,
	trackControlState,
} from "@sophistry/core";
import type { Accessor } from "solid-js";
import {
	createMemo,
	createRenderEffect,
	createSignal,
	getOwner,
	onCleanup,
} from "solid-js";
import { currentClock, currentScene, useScene } from "./context.js";

export type { MovablePoint, Player, PlayerOptions };

/**
 * A `track()`: a value scene nodes can bind to and animations can write. In
 * Solid a component body runs once, so `track(initial)` in the body is the
 * same thing. Pass the track itself as a prop for per-frame animation: core
 * binds it and no Solid code runs per frame.
 *
 * @param initial - The starting value.
 * @param options - `equals`, as for `track`.
 * @returns A new {@link Track}.
 * @category Tracks & clocks
 */
export function useTrack<T>(
	initial: T,
	options?: { equals?: false | ((a: T, b: T) => boolean) },
): Track<T> {
	return track(initial, options);
}

/**
 * A Solid accessor over a core `Readable` (a `Track`, a `derive`, a node's
 * `readable(key)`, `scene.frame`): for showing a value in DOM or for logic
 * that must re-run in Solid. It subscribes once and unsubscribes when the
 * owner is disposed. Do not feed a scene component with it: pass the
 * `Readable` itself as the prop, which binds in core with no Solid work per
 * frame.
 *
 * @param source - Any {@link Readable}, or a plain value (returned as a constant accessor).
 * @returns An accessor of its current value.
 * @category Tracks & clocks
 */
export function useTrackValue<T>(source: MaybeReadable<T>): Accessor<T> {
	if (!isReadable(source)) return () => source as T;
	// A component body or a memo may write the track; that write reaches this signal.
	const [version, setVersion] = createSignal(0, { ownedWrite: true });
	const unsubscribe = source.subscribe(() => {
		setVersion((previous) => previous + 1);
	});
	if (getOwner()) onCleanup(unsubscribe);
	return createMemo(() => {
		version();
		return readValue(source);
	});
}

/**
 * A number track bound to a control. Returned by {@link useTrackControl}.
 *
 * @category Tracks & clocks
 */
export interface TrackControl {
	/** The track's value. */
	readonly value: Accessor<number>;
	/** Writes the track; it clamps and snaps to its own constraint. */
	set(value: number): void;
	/**
	 * The range's low end, or `undefined` for an unbounded track. For a track
	 * with `stops`, `0`: the first index (see {@link index}).
	 */
	readonly min: Accessor<number | undefined>;
	/**
	 * The range's high end, or `undefined` for an unbounded track. For a track
	 * with `stops`, the last index.
	 */
	readonly max: Accessor<number | undefined>;
	/**
	 * The step for an `<input type="range">`: the track's step, or `"any"` for a
	 * continuous track and for a log-scale one (whose step is a factor; bind
	 * `position` instead). `1` for a track with `stops`.
	 */
	readonly step: Accessor<number | "any">;
	/** The track's scale. */
	readonly scale: "linear" | "log";
	/**
	 * The value's place along the range, 0..1 (logarithmic for a log-scale
	 * track). Bind a `min=0 max=1 step=any` slider to it so a log track moves
	 * evenly under the thumb.
	 */
	readonly position: Accessor<number>;
	/** Writes the track from a slider position 0..1, the inverse of `position`. */
	setPosition(at: number): void;
	/** The values of a track made with `stops`, ascending; `undefined` for any other. */
	readonly stops: Accessor<readonly number[] | undefined>;
	/**
	 * The index of the current stop, or `-1` for a track without stops. A native
	 * range over a stops track binds `min`, `max` and `step` (`0`, the last
	 * index, `1`) with `value={control.index()}`: one stop per notch.
	 */
	readonly index: Accessor<number>;
	/** Writes the stop at `index` (clamped to the list); nothing for a track without stops. */
	setIndex(index: number): void;
}

/**
 * Binds a number track to a page control: the value, a setter that obeys the
 * track's constraint, and `min`, `max` and `step` ready for an
 * `<input type="range">` or a UI kit's slider. All of it follows the track,
 * including a `Readable` range; unsubscribes when the owner is disposed. The
 * track enforces its constraint; a native input only mirrors `min`, `max` and
 * `step`.
 *
 * @param source - A number track, normally made with `range` and `step`, or with `stops`.
 * @returns A {@link TrackControl}.
 * @category Tracks & clocks
 */
export function useTrackControl(
	source: Track<number> & { readonly constraint?: NumberConstraint },
): TrackControl {
	const {
		constraint,
		range: rangeSource,
		step: stepSource,
		stops: stopsSource,
	} = trackControlSources(source);
	const value = useTrackValue(source);
	const range = useTrackValue(rangeSource);
	const stepSize = useTrackValue(stepSource);
	const stops = useTrackValue(stopsSource);
	const state = () =>
		trackControlState(constraint, value(), range(), stepSize(), stops());
	return {
		value,
		set: (next) => source.set(next),
		min: () => state().min,
		max: () => state().max,
		step: () => state().step,
		scale: constraint?.scale ?? "linear",
		stops,
		index: () => state().index,
		setIndex: (at) => {
			const stop = controlStopAt(stops(), at);
			if (stop !== undefined) source.set(stop);
		},
		position: () => state().position,
		setPosition: (at) => source.set(controlValueAt(constraint, at)),
	};
}

/**
 * A core `Readable` over a Solid accessor (a signal, a memo, a prop read, a
 * `<Show>` callback's accessor): the other direction of
 * {@link useTrackValue}. Use it to feed a Solid value into a `derive`, which
 * computes outside Solid's tracking scope; reading the accessor through a
 * render effect keeps it tracked. Call it in a component body; the accessor is
 * read once per change.
 *
 * @example
 * ```tsx
 * import { derive, track } from "@sophistry/core";
 * import { Circle, useReadable } from "@sophistry/solidjs";
 * import type { Accessor } from "solid-js";
 *
 * function Scaled(props: { scale: Accessor<number> }) {
 * 	const progress = track(0);
 * 	const scale = useReadable(props.scale);
 * 	const radius = derive([progress, scale], (t, k) => t * k);
 * 	return <Circle radius={radius} />;
 * }
 * ```
 *
 * @param source - A Solid accessor.
 * @returns A {@link Readable} of its current value.
 * @category Tracks & clocks
 */
export function useReadable<T>(source: Accessor<T>): Readable<T> {
	const subscribers = new Set<() => void>();
	let current: T;
	createRenderEffect(source, (value) => {
		if (Object.is(value, current)) return;
		current = value;
		for (const onStale of [...subscribers]) onStale();
	});
	return {
		peek: () => current,
		subscribe(onStale) {
			subscribers.add(onStale);
			return () => {
				subscribers.delete(onStale);
			};
		},
	};
}

/**
 * The default theme in the page's colour mode, following it: what
 * {@link useTheme} reads outside a stage.
 */
const pageTheme: Readable<Theme> = derive(colorMode, () => resolveTheme());

/**
 * The active theme: the enclosing `<Stage>`'s (`scene.theme`, which follows its
 * `theme`, `palette` and `mode` props), or outside a stage the default palette
 * in the page's colour mode, following it. Call it in a component body. For a
 * scene prop that should follow the theme without Solid work, bind a `derive`
 * of `useScene().theme`.
 *
 * @returns An accessor of the resolved theme.
 * @category Theming
 */
export function useTheme(): Accessor<Theme> {
	const theme = useThemeReadable();
	const value = useTrackValue(theme);
	if (theme !== pageTheme) return value;
	// A server has no page mode to read and renders the dark theme. Hydration
	// renders the same, then the page's own theme takes over.
	return createMemo(() => value(), {
		ssrSource: "client",
		loadingValue: resolveTheme({ mode: "dark" }),
	});
}

/**
 * The active theme as a `Readable`: the enclosing `<Stage>`'s `scene.theme`,
 * or outside a stage the default palette in the page's colour mode. Put it
 * among a `derive`'s sources so a colour follows the theme (a `palette()`
 * accessor read inside a `derive` is untracked and does not).
 *
 * @example
 * ```tsx
 * import { derive, track } from "@sophistry/core";
 * import { Circle, useThemeReadable } from "@sophistry/solidjs";
 *
 * function Pulse() {
 * 	const progress = track(0);
 * 	const theme = useThemeReadable();
 * 	const stroke = derive([progress, theme], (t, { palette }) =>
 * 		t < 0.5 ? palette.accent : palette.foreground,
 * 	);
 * 	return <Circle radius={1} stroke={stroke} />;
 * }
 * ```
 *
 * @returns A {@link Readable} of the resolved theme.
 * @category Theming
 */
export function useThemeReadable(): Readable<Theme> {
	return currentScene()?.theme ?? pageTheme;
}

/**
 * Binds `play` and `timeline` to the enclosing `<Stage>` (its clock, reduced
 * motion and lifetime), and aborts the runs when the component is disposed.
 * Outside a stage the runs use the nearest `<ClockProvider>`'s clock, else
 * `defaultClock`. Call it in a component body; the returned functions work
 * from anywhere (an async script, a handler).
 *
 * @param options - See {@link PlayerOptions}.
 * @returns A {@link Player}.
 * @category Animation composition & timelines
 */
export function usePlayer(options: PlayerOptions = {}): Player {
	const scene = currentScene();
	const clock = scene?.clock ?? currentClock() ?? defaultClock;
	const controller = new AbortController();
	const signal = anySignal(options.signal, controller.signal) as AbortSignal;
	if (getOwner()) onCleanup(() => controller.abort());
	return {
		clock,
		signal,
		play: (...args) => playerPlay(scene, clock, signal, args),
		timeline: (animation, context) =>
			playerTimeline(scene, clock, signal, animation, context),
	};
}

/**
 * A point the user can drag (and nudge with the arrow keys): a `trackPoint`
 * plus core's `draggable` props for it. Spread `props` onto the handle and bind
 * `position` wherever the point is used; dragging writes the track, so
 * everything bound to it follows with no Solid work.
 *
 * @example
 * ```tsx
 * import { onCircle } from "@sophistry/core";
 * import { Circle, Stage, useMovablePoint } from "@sophistry/solidjs";
 *
 * function Handle() {
 * 	const point = useMovablePoint({ x: 2, y: 0 }, { constrain: onCircle({ x: 0, y: 0 }, 2) });
 * 	return <Circle center={point.position} radius={0.15} fill="tomato" label="handle" {...point.props} />;
 * }
 * ```
 *
 * @param initial - The starting point, or a point track to drive.
 * @param options - Core's `DragOptions` for a point (`constrain`, `cursor`,
 * `step`, `onDragStart`, ...).
 * @returns A {@link MovablePoint}.
 * @category Interaction
 */
export function useMovablePoint(
	initial: Point | Track<Point>,
	options: DragOptions<Point> = {},
): MovablePoint {
	return movablePoint(initial, options);
}

/**
 * A value chosen by the enclosing `<Stage>`'s rendered width, following its
 * resizes: for what a box's `style` cannot say, such as the size of a scene
 * node inside a panel. A plain value is itself; `{ base: 6, 600: 7 }` is 6
 * until the stage is 600 CSS pixels wide, 7 from there. Call it in a component
 * below the stage. A map needs a `base`.
 *
 * @param value - A plain value or a breakpoint map.
 * @returns An accessor of the value at the stage's width.
 * @throws When called outside a `<Stage>`.
 * @category Stage & cameras
 */
export function useResponsive<T>(
	value: T | ({ base: T } & { readonly [minWidth: number]: T }),
): Accessor<T> {
	const width = useTrackValue(useScene().width);
	return createMemo(() => resolveResponsive(value, width()) as T);
}
