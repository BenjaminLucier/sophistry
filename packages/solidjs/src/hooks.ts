/**
 * Hooks over core's reactive values and the enclosing scene.
 */

import type {
	Animation,
	Clock,
	DraggableProps,
	DragOptions,
	MaybeReadable,
	NumberConstraint,
	PlayContext,
	PlayResult,
	Point,
	Readable,
	Theme,
	Timeline,
	Track,
} from "@sophistry/core";
import {
	anySignal,
	colorMode,
	constraintOf,
	defaultClock,
	derive,
	draggable,
	isReadable,
	play,
	readValue,
	resolveResponsive,
	resolveTheme,
	splitPlayArguments,
	timeline,
	track,
	trackPoint,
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
	const [version, setVersion] = createSignal(0);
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
	const constraint = constraintOf(source) as NumberConstraint | undefined;
	const value = useTrackValue(source);
	const range = useTrackValue(constraint?.range ?? NO_RANGE);
	const stepSize = useTrackValue(constraint?.step ?? NO_STEP);
	const stops = useTrackValue(constraint?.stops ?? NO_RANGE);
	const scale = constraint?.scale ?? "linear";
	return {
		value,
		set: (next) => source.set(next),
		min: () => (stops() ? 0 : range()?.[0]),
		max: () => {
			const list = stops();
			return list ? list.length - 1 : range()?.[1];
		},
		step: () => (stops() ? 1 : scale === "log" ? "any" : (stepSize() ?? "any")),
		scale,
		stops,
		index: () => {
			stops();
			return constraint ? constraint.stopIndex(value()) : -1;
		},
		setIndex: (at) => {
			const list = stops();
			if (!list || list.length === 0) return;
			const index = Math.min(list.length - 1, Math.max(0, Math.round(at)));
			source.set(list[index] as number);
		},
		position: () => {
			range();
			return constraint ? constraint.position(value()) : 0;
		},
		setPosition: (at) => source.set(constraint ? constraint.valueAt(at) : at),
	};
}

const NO_RANGE: Readable<undefined> = {
	peek: () => undefined,
	subscribe: () => () => {},
};
const NO_STEP: Readable<undefined> = NO_RANGE;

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
	let seen = false;
	createRenderEffect(source, (value) => {
		const changed = seen && !Object.is(value, current);
		current = value;
		seen = true;
		if (changed) for (const onStale of subscribers) onStale();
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
	return useTrackValue(useThemeReadable());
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
 * `play` and `timeline` bound to the enclosing scene and a cancellation
 * signal. Returned by {@link usePlayer}.
 *
 * @category Animation composition & timelines
 */
export interface Player {
	/** The clock the player runs on (the enclosing stage's, else the provided one, else `defaultClock`). */
	readonly clock: Clock;
	/** Aborts every run started from this player (on cleanup, or `options.signal`). */
	readonly signal: AbortSignal;
	/**
	 * `scene.play` with this player's signal. A trailing {@link PlayContext}
	 * overrides the scene's settings for that call and adds a signal: the run
	 * aborts when either the player's or the call's signal does.
	 */
	play(
		...args: Animation[] | [...Animation[], PlayContext]
	): Promise<PlayResult>;
	/** `scene.timeline` with this player's signal; `context` merges as for `play`. */
	timeline(animation: Animation, context?: PlayContext): Timeline;
}

/**
 * Options for {@link usePlayer}.
 *
 * @category Animation composition & timelines
 */
export interface PlayerOptions {
	/** An additional signal that aborts the player's runs. */
	signal?: AbortSignal;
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
	const merge = (override: PlayContext = {}): PlayContext => ({
		...override,
		signal: anySignal(signal, override.signal),
	});
	return {
		clock,
		signal,
		play: (...args) => {
			const { animations, context } = splitPlayArguments(args);
			return scene
				? scene.play(...animations, merge(context))
				: play(...animations, { clock, ...merge(context) });
		},
		timeline: (animation, context) =>
			scene
				? scene.timeline(animation, merge(context))
				: timeline(animation, { clock, ...merge(context) }),
	};
}

/**
 * A draggable point. Returned by {@link useMovablePoint}.
 *
 * @category Interaction
 */
export interface MovablePoint {
	/** Where the point is; bind it to the handle's `center` and to anything that follows it. */
	readonly position: Track<Point>;
	/** The drag and keyboard props to spread onto the handle (core's `draggable`). */
	readonly props: DraggableProps;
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
	const position = isReadable(initial)
		? initial
		: trackPoint(initial.x, initial.y);
	return { position, props: draggable(position, options) };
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
