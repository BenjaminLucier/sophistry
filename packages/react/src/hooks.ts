/**
 * Hooks: the enclosing scene and clock, tracks owned by a component, a
 * track's value as React state, a player bound to the scene, and a movable
 * point.
 */

import type {
	Animation,
	AxesHandle,
	Clock,
	DraggableProps,
	DragOptions,
	MaybeReadable,
	NumberConstraint,
	PlayContext,
	PlayResult,
	Point,
	Readable,
	Scene,
	SceneNode,
	Theme,
	Timeline,
	Track,
} from "@sophistry/core";
import {
	anySignal,
	axesHandle,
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
import type { RefObject } from "react";
import {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { ClockContext, SceneContext } from "./context.js";

/**
 * A live {@link AxesHandle} for an `<Axes>` (or `<NumberPlane>`,
 * `<ComplexPlane>`) given by `ref`: `toScene(point)` and `toData(point)`
 * convert between its data units and scene units, with its ranges, scales
 * and plot area. The handle follows the axes as their ranges change, so keep
 * it and call it from handlers and effects (the node exists once the axes
 * have mounted, not during the first render).
 *
 * React elements under a stage are host elements with no context of their
 * own, so the axes are named by a ref.
 *
 * @example
 * ```tsx
 * import { Axes, Dot, Stage, useAxes } from "@sophistry/react";
 * import type { ComponentRef } from "react";
 * import { useRef } from "react";
 *
 * export function Figure() {
 * 	const plot = useRef<ComponentRef<typeof Axes>>(null);
 * 	const axes = useAxes(plot);
 * 	const onClick = () => console.log(axes.toScene({ x: 2, y: 2 }));
 * 	return (
 * 		<Stage units={8}>
 * 			<Axes ref={plot} xRange={[0, 4]} yRange={[0, 4]} width={6} height={4}>
 * 				<Dot center={{ x: 2, y: 2 }} onTap={onClick} />
 * 			</Axes>
 * 		</Stage>
 * 	);
 * }
 * ```
 *
 * @param ref - A ref to the axes node (`<Axes ref={plot}>`).
 * @returns A live handle on the node's coordinate system.
 * @category Coordinate systems & graphs
 */
export function useAxes(ref: RefObject<SceneNode | null>): AxesHandle {
	return useMemo(() => axesHandle(() => ref.current), [ref]);
}

/**
 * The scene of the enclosing `<Stage>`. Call it in a component rendered
 * inside the stage.
 *
 * @returns The {@link Scene}.
 * @throws Outside a `<Stage>` (a component beside the stage can take the
 * scene from the stage's `ref` instead).
 * @category Stage & cameras
 */
export function useScene(): Scene {
	const scene = useContext(SceneContext);
	if (!scene) {
		throw new Error(
			"Sophistry: useScene() must be called inside a <Stage>. Beside the stage, read the scene from <Stage ref>.",
		);
	}
	return scene;
}

/**
 * The clock of the enclosing `<Stage>` (its `clock` prop, else the nearest
 * `<ClockProvider>`'s, else `defaultClock`); outside a stage, the provider's
 * or `defaultClock`.
 *
 * Read `clock.time`/`clock.paused` with {@link useTrackValue} for a playback
 * UI, or pass `{ clock }` to `play()`/`tween()`.
 *
 * @returns The {@link Clock}.
 * @category Tracks & clocks
 */
export function useClock(): Clock {
	const provided = useContext(ClockContext);
	return useContext(SceneContext)?.clock ?? provided ?? defaultClock;
}

/**
 * A `Track` owned by the component: made once, on the first render, and the
 * same object on every later render (`initial` and `options` are read once).
 *
 * Pass the track itself as a prop (`<Circle radius={radius} />`): the node
 * binds to it, so animating it repaints without re-rendering React. Read it
 * as React state with {@link useTrackValue} only where React must see the
 * value (DOM text, logic).
 *
 * @example
 * ```tsx
 * import { valueTo } from "@sophistry/core";
 * import { Circle, usePlayer, useTrack } from "@sophistry/react";
 * import { useEffect } from "react";
 *
 * function Grow() {
 * 	const radius = useTrack(1);
 * 	const player = usePlayer();
 * 	useEffect(() => void player.play(valueTo(radius, 2)), [player, radius]);
 * 	return <Circle radius={radius} />;
 * }
 * ```
 *
 * @param initial - The starting value.
 * @param options - `equals`, as for `track()`.
 * @returns The track.
 * @category Tracks & clocks
 */
export function useTrack<T>(
	initial: T,
	options?: Parameters<typeof track<T>>[1],
): Track<T> {
	return useState(() => track(initial, options))[0];
}

/**
 * The current value of a `Readable` (a `Track`, a `derive`, `clock.time`, a
 * node's `readable(key)`) as React state: the component re-renders when it
 * changes.
 *
 * For DOM text and logic. To animate a scene node, pass the `Readable` as
 * the prop instead, which costs no render at all.
 *
 * @example
 * ```tsx
 * import { useClock, useTrackValue } from "@sophistry/react";
 *
 * function Elapsed() {
 * 	const time = useTrackValue(useClock().time);
 * 	return <span>{time.toFixed(1)} s</span>;
 * }
 * ```
 *
 * @param source - What to read: a `Readable`, or a plain value, which is returned as it is.
 * @returns Its current value.
 * @category Tracks & clocks
 */
export function useTrackValue<T>(source: MaybeReadable<T>): T {
	const subscribe = useCallback(
		(onChange: () => void) =>
			isReadable(source) ? source.subscribe(onChange) : () => {},
		[source],
	);
	const read = useCallback(() => readValue(source), [source]);
	return useSyncExternalStore(subscribe, read, read);
}

/**
 * A number track bound to a control. Returned by {@link useTrackControl}.
 *
 * @category Tracks & clocks
 */
export interface TrackControl {
	/** The track's value. */
	readonly value: number;
	/** Writes the track; it clamps and snaps to its own constraint. */
	readonly set: (value: number) => void;
	/**
	 * The range's low end, or `undefined` for an unbounded track. For a track
	 * with `stops`, `0`: the first index (see {@link index}).
	 */
	readonly min: number | undefined;
	/**
	 * The range's high end, or `undefined` for an unbounded track. For a track
	 * with `stops`, the last index.
	 */
	readonly max: number | undefined;
	/**
	 * The step for an `<input type="range">`: the track's step, or `"any"` for a
	 * continuous track and for a log-scale one (whose step is a factor; bind
	 * `position` instead). `1` for a track with `stops`.
	 */
	readonly step: number | "any";
	/** The track's scale. */
	readonly scale: "linear" | "log";
	/**
	 * The value's place along the range, 0..1 (logarithmic for a log-scale
	 * track). Bind a `min={0} max={1} step="any"` slider to it so a log track
	 * moves evenly under the thumb.
	 */
	readonly position: number;
	/** Writes the track from a slider position 0..1, the inverse of `position`. */
	readonly setPosition: (at: number) => void;
	/** The values of a track made with `stops`, ascending; `undefined` for any other. */
	readonly stops: readonly number[] | undefined;
	/**
	 * The index of the current stop, or `-1` for a track without stops. A native
	 * range over a stops track binds `min`, `max` and `step` (`0`, the last
	 * index, `1`) with `value={index}`: one stop per notch.
	 */
	readonly index: number;
	/** Writes the stop at `index` (clamped to the list); nothing for a track without stops. */
	readonly setIndex: (index: number) => void;
}

const NO_CONSTRAINT: Readable<undefined> = {
	peek: () => undefined,
	subscribe: () => () => {},
};

/**
 * Binds a number track to a page control in one line: the value, a setter
 * that obeys the track's constraint, and the constraint itself (`min`, `max`,
 * `step`) ready for an `<input type="range">` or a UI kit's slider. The
 * component re-renders when the value or the constraint changes, including a
 * range that is a `Readable`.
 *
 * The track enforces its own constraint, so the control cannot put it out of
 * range; a native input only mirrors `min`, `max` and `step` for its UI.
 *
 * @example
 * ```tsx
 * import { track } from "@sophistry/core";
 * import { useTrackControl } from "@sophistry/react";
 *
 * const radius = track(1, { range: [0.5, 4], step: 0.25 });
 *
 * function RadiusSlider() {
 * 	const { value, set, min, max, step } = useTrackControl(radius);
 * 	return (
 * 		<input
 * 			type="range"
 * 			min={min}
 * 			max={max}
 * 			step={step}
 * 			value={value}
 * 			onChange={(event) => set(event.currentTarget.valueAsNumber)}
 * 		/>
 * 	);
 * }
 * ```
 *
 * A track with `stops` gives a native range one notch per stop: `min` is `0`,
 * `max` the last index, `step` `1`, and `index` / `setIndex` read and write by
 * index (`position` / `setPosition` also move one stop per notch).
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
	const range = useTrackValue(constraint?.range ?? NO_CONSTRAINT);
	const stepSize = useTrackValue(constraint?.step ?? NO_CONSTRAINT);
	const set = useCallback((next: number) => source.set(next), [source]);
	const setPosition = useCallback(
		(at: number) => source.set(constraint ? constraint.valueAt(at) : at),
		[source, constraint],
	);
	const stops = useTrackValue(constraint?.stops ?? NO_CONSTRAINT);
	const setIndex = useCallback(
		(at: number) => {
			const list = constraint?.stops.peek();
			if (!list || list.length === 0) return;
			const index = Math.min(list.length - 1, Math.max(0, Math.round(at)));
			source.set(list[index] as number);
		},
		[source, constraint],
	);
	const scale = constraint?.scale ?? "linear";
	return {
		value,
		set,
		min: stops ? 0 : range?.[0],
		max: stops ? stops.length - 1 : range?.[1],
		step: stops ? 1 : scale === "log" ? "any" : (stepSize ?? "any"),
		scale,
		stops,
		index: constraint ? constraint.stopIndex(value) : -1,
		setIndex,
		position: constraint ? constraint.position(value) : 0,
		setPosition,
	};
}

/**
 * The default theme in the page's colour mode, following it: what
 * {@link useTheme} reads outside a stage.
 */
const pageTheme: Readable<Theme> = derive(colorMode, () => resolveTheme());

/**
 * The active theme as React state: the enclosing `<Stage>`'s
 * (`scene.theme`, which follows its `theme`, `palette` and `mode` props), or
 * outside a stage the default palette in the page's colour mode, following
 * it. The component re-renders when it changes.
 *
 * @example
 * ```tsx
 * import { Circle, useTheme } from "@sophistry/react";
 *
 * function Accent() {
 * 	const theme = useTheme();
 * 	return <Circle radius={1} stroke={theme.palette.accent} />;
 * }
 * ```
 *
 * @returns The resolved {@link Theme}.
 * @category Theming
 */
export function useTheme(): Theme {
	return useTrackValue(useThemeReadable());
}

/**
 * The active theme as a `Readable`: the enclosing `<Stage>`'s `scene.theme`,
 * or outside a stage the default palette in the page's colour mode. Put it
 * among a `derive`'s sources so a colour follows the theme with no React
 * render:
 *
 * @example
 * ```tsx
 * import { derive } from "@sophistry/core";
 * import { Circle, useThemeReadable, useTrack } from "@sophistry/react";
 * import { useMemo } from "react";
 *
 * function Pulse() {
 * 	const progress = useTrack(0);
 * 	const theme = useThemeReadable();
 * 	const stroke = useMemo(
 * 		() =>
 * 			derive([progress, theme], (t, { palette }) =>
 * 				t < 0.5 ? palette.accent : palette.foreground,
 * 			),
 * 		[progress, theme],
 * 	);
 * 	return <Circle radius={1} stroke={stroke} />;
 * }
 * ```
 *
 * @returns A {@link Readable} of the resolved theme.
 * @category Theming
 */
export function useThemeReadable(): Readable<Theme> {
	return useContext(SceneContext)?.theme ?? pageTheme;
}

/**
 * A React value as a {@link Readable}, so it can join a `derive` or bind a
 * scene prop: the same `Readable` on every render, updated when the value
 * changes (compared with `Object.is`).
 *
 * @example
 * ```tsx
 * import { derive } from "@sophistry/core";
 * import { Circle, useReadable, useTrack } from "@sophistry/react";
 * import { useMemo } from "react";
 *
 * function Scaled({ scale }: { scale: number }) {
 * 	const progress = useTrack(0);
 * 	const factor = useReadable(scale);
 * 	const radius = useMemo(
 * 		() => derive([progress, factor], (t, k) => t * k),
 * 		[progress, factor],
 * 	);
 * 	return <Circle radius={radius} />;
 * }
 * ```
 *
 * @param value - A value from props or state.
 * @returns A {@link Readable} of its current value.
 * @category Tracks & clocks
 */
export function useReadable<T>(value: T): Readable<T> {
	const [source] = useState(() => track(value));
	useLayoutEffect(() => {
		if (!Object.is(source.peek(), value)) source.set(value);
	}, [source, value]);
	return source;
}

/**
 * `play` and `timeline` bound to a scene and a cancellation signal.
 * Returned by {@link usePlayer}.
 *
 * @category Animation composition & timelines
 */
export interface Player {
	/** The clock runs start on: the scene's, else `defaultClock`. */
	readonly clock: Clock;
	/** Aborts every run started from this player (on unmount, or the `signal` option). */
	readonly signal: AbortSignal;
	/**
	 * Runs animations in parallel and resolves when the longest finishes:
	 * `scene.play(...)` (the scene's clock, reduced motion and lifetime) with
	 * the player's signal. A trailing `PlayContext` overrides the clock and
	 * adds a signal.
	 */
	play(
		...args: Animation[] | [...Animation[], PlayContext]
	): Promise<PlayResult>;
	/** A seekable timeline, as `scene.timeline(...)` with the player's signal. */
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
	/**
	 * The scene to play on, for a component beside the stage (from `<Stage
	 * ref>`; read at each call, so a ref filled later works). Defaults to the
	 * enclosing stage's scene.
	 */
	scene?: Scene | null | { readonly current: Scene | null };
}

/** The scene an option names, if any. */
function sceneOf(option: PlayerOptions["scene"]): Scene | null {
	if (!option) return null;
	return "current" in option ? option.current : option;
}

/**
 * Binds `play` and `timeline` to the enclosing `<Stage>`'s scene (its clock,
 * reduced motion and lifetime) and aborts the runs when the component
 * unmounts. The player is the same object on every render, so it is safe in
 * effect dependencies.
 *
 * Outside a stage, without a `scene` option, runs use the provided clock (`<ClockProvider>`) or `defaultClock`. A component beside the
 * stage can pass the stage's ref: `usePlayer({ scene: stageRef })`.
 *
 * @example
 * ```tsx
 * import { valueTo } from "@sophistry/core";
 * import { Circle, usePlayer, useTrack } from "@sophistry/react";
 * import { useEffect } from "react";
 *
 * function Pulse() {
 * 	const radius = useTrack(1);
 * 	const player = usePlayer();
 * 	useEffect(() => {
 * 		void player.play(valueTo(radius, 2, { duration: 1 }));
 * 	}, [player, radius]);
 * 	return <Circle radius={radius} />;
 * }
 * ```
 *
 * @param options - `signal` and `scene`; see {@link PlayerOptions}.
 * @returns A {@link Player}.
 * @category Animation composition & timelines
 */
export function usePlayer(options: PlayerOptions = {}): Player {
	const enclosing = useContext(SceneContext);
	const provided = useContext(ClockContext) ?? defaultClock;
	const latest = useRef({ enclosing, options, provided });
	latest.current = { enclosing, options, provided };
	const controller = useRef<AbortController | null>(null);

	// Aborted on unmount; a remount (StrictMode, Activity) gets a fresh one.
	useEffect(() => {
		if (controller.current?.signal.aborted) controller.current = null;
		return () => controller.current?.abort();
	}, []);

	const [player] = useState<Player>(() => {
		const signal = (): AbortSignal => {
			controller.current ??= new AbortController();
			return anySignal(
				controller.current.signal,
				latest.current.options.signal,
			) as AbortSignal;
		};
		const scene = () =>
			sceneOf(latest.current.options.scene) ?? latest.current.enclosing;
		const merge = (context: PlayContext = {}): PlayContext => ({
			...context,
			signal: anySignal(signal(), context.signal),
		});
		return {
			get clock() {
				return scene()?.clock ?? latest.current.provided;
			},
			get signal() {
				return signal();
			},
			play(...args) {
				const { animations, context } = splitPlayArguments(args);
				const target = scene();
				if (target) return target.play(...animations, merge(context));
				return play(...animations, {
					clock: latest.current.provided,
					...merge(context),
				});
			},
			timeline(animation, context) {
				const target = scene();
				if (target) return target.timeline(animation, merge(context));
				return timeline(animation, {
					clock: latest.current.provided,
					...merge(context),
				});
			},
		};
	});
	return player;
}

/**
 * A point the user can drag: what {@link useMovablePoint} returns.
 *
 * @category Interaction
 */
export interface MovablePoint {
	/** Where the point is; pass it as the shape's position prop (`center`). */
	readonly position: Track<Point>;
	/**
	 * The drag and keyboard behaviour (`drag`, `keyboard`, `cursor`,
	 * `pointerEvents`) to spread onto the shape: `draggable(position, ...)`.
	 */
	readonly props: DraggableProps;
}

/**
 * A draggable point owned by the component: a `trackPoint` and
 * `draggable(...)` props for it, both made once. Spread `props` onto the
 * shape and pass `position` as its position; dragging writes the track, so
 * the shape follows without re-rendering.
 *
 * `options` are read on the first render, except the callbacks
 * (`onDragStart`, `onDrag`, `onDragEnd`, `onDragOver`), which always call
 * the latest ones.
 *
 * @example
 * ```tsx
 * import { snapToGrid } from "@sophistry/core";
 * import { Circle, useMovablePoint } from "@sophistry/react";
 *
 * function Handle() {
 * 	const { position, props } = useMovablePoint({ x: 1, y: 1 }, { constrain: snapToGrid(0.5) });
 * 	return <Circle center={position} radius={0.2} label="handle" {...props} />;
 * }
 * ```
 *
 * @param initial - Where the point starts.
 * @param options - Projection, constraints, cursor, key steps and callbacks,
 * as for `draggable`.
 * @returns The {@link MovablePoint}.
 * @category Interaction
 */
export function useMovablePoint(
	initial: Point,
	options: DragOptions<Point> = {},
): MovablePoint {
	const latest = useRef(options);
	latest.current = options;
	const [movable] = useState<MovablePoint>(() => {
		const position = trackPoint(initial.x, initial.y);
		const props = draggable(position, {
			...options,
			onDragStart: (value, event, context) =>
				latest.current.onDragStart?.(value, event, context),
			onDrag: (value, event, context) =>
				latest.current.onDrag?.(value, event, context),
			onDragEnd: (value, event, context) =>
				latest.current.onDragEnd?.(value, event, context),
			onDragOver: (target, event) => latest.current.onDragOver?.(target, event),
		});
		return { position, props };
	});
	return movable;
}

/**
 * A value chosen by the enclosing `<Stage>`'s rendered width, following its
 * resizes: for what a box's `style` cannot say, such as the size of a scene
 * node inside a panel. A plain value is itself; `{ base: 6, 600: 7 }` is 6
 * until the stage is 600 CSS pixels wide, 7 from there. Call it in a
 * component below the stage. A map needs a `base`, so there is always a value.
 *
 * @example
 * ```tsx
 * import { Axes, Box, Stage, useResponsive } from "@sophistry/react";
 *
 * function Panel() {
 * 	const width = useResponsive({ base: 14, 600: 6.5 });
 * 	return (
 * 		<Box style={{ flex: 1 }}>
 * 			<Axes width={width} height={4} xRange={[-2, 2, 1]} yRange={[0, 4, 1]} />
 * 		</Box>
 * 	);
 * }
 *
 * export const Figure = () => (
 * 	<Stage aspect={{ base: 3 / 4, 600: 16 / 9 }}>
 * 		<Box style={{ width: "100%", flexDirection: { base: "column", 600: "row" } }}>
 * 			<Panel />
 * 			<Panel />
 * 		</Box>
 * 	</Stage>
 * );
 * ```
 *
 * @param value - A plain value or a breakpoint map.
 * @returns The value at the stage's width; the component re-renders when it changes.
 * @throws When called outside a `<Stage>`.
 * @category Stage & cameras
 */
export function useResponsive<T>(
	value: T | ({ base: T } & { readonly [minWidth: number]: T }),
): T {
	const width = useTrackValue(useScene().width);
	return resolveResponsive(value, width) as T;
}
