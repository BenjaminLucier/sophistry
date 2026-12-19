/**
 * `draggable`: a gesture turned into a write to the track the shape reads, so a
 * draggable value is always controlled.
 *
 * `DragParam<T>` projects the pointer onto what is dragged (a point, number,
 * angle or path position), and constraints clamp before it. Every value is
 * `origin + (pointer - start)`, never accumulated deltas, so there is no drift
 * and a cancel restores exactly. The arithmetic is in `event.data` when the node sits inside axes
 * (data units), else in `event.local`, the node's own units, so dragging inside
 * a rotated group tracks the pointer exactly.
 */

import type { Point } from "../geometry/index.js";
import type { NumberConstraint, Readable } from "../reactive/index.js";
import { constraintOf, isReadable } from "../reactive/index.js";
import type { Animatable, StepSource } from "../tween/target.js";
import type { ConstraintSpec, DragContext } from "./constrain.js";
import { resolveConstraint } from "./constrain.js";
import { addAmount, pointParam } from "./param.js";
import { DEFAULT_SLOP } from "./slop.js";
import type {
	AccessibleValue,
	DragBehaviour,
	KeyboardBehaviour,
	PointerEvents,
	ScenePointerEvent,
} from "./types.js";

/**
 * The projection a drag is parameterised on: pointer → value, value → point.
 *
 * `toPoint` is not decoration. It is what lets the gesture keep its grab offset:
 * the proposed position is the value's *own* point plus the pointer's
 * displacement, so a handle picked up near its edge does not snap its centre
 * under the cursor.
 *
 * @category Interaction
 */
export interface DragParam<T> {
	/** Where the pointer is → the value. */
	toValue(at: Point, ctx: DragContext<T>): T;
	/** The value → where the thing sits, in the node's local units. */
	toPoint(value: T): Point;
	/**
	 * The arrow-key step this param implies, in **value** units. A `draggable`
	 * given no `step` of its own inherits it, so the step is stated once.
	 * It never affects pointer drags; snapping a drag is `toValue`'s job.
	 */
	step?: StepSource;
	/**
	 * The value after one arrow key, for params that know their own geometry
	 * (an angle turns along its arc, a scalar moves along its segment).
	 * `direction` is the key's unit direction in the node's local units and
	 * `amount` the step in value units. The result then goes through the same
	 * constraints and `toValue` a pointer move does.
	 *
	 * Without it, a number-valued param moves by `amount` towards the direction
	 * `toPoint` runs in, and a point-valued one by `amount` per axis, both in
	 * value units.
	 */
	nudge?(value: T, direction: Point, amount: number): T;
	/**
	 * Called once by `draggable` when the cell it drags is a constrained
	 * number `track`: the param takes the range, step and scale it was not
	 * given itself from there.
	 */
	inherit?(constraint: NumberConstraint): void;
	/**
	 * The numbers the value runs between, announced as `aria-valuemin` and
	 * `aria-valuemax` on a number-valued handle. `scalarParam` states its range,
	 * `pathParam` is `[0, 1]`, and `angleParam` its `clamp`. Without one, a
	 * constrained track's own `range` is used.
	 */
	range?: readonly [number, number];
	/** The axis the value moves along, announced as `aria-orientation`. */
	orientation?: "horizontal" | "vertical";
	/** The value as words, announced as `aria-valuetext` (an angle reads in degrees). */
	valueText?(value: T): string;
}

/**
 * A flag given outright, or one that changes: a `Readable` (a `Track`, a
 * `derive`) or a getter.
 *
 * @category Interaction
 */
export type FlagSource = boolean | Readable<boolean> | (() => boolean);

/**
 * What drove a drag callback: a `"pointer"` gesture, or the `"keyboard"` (an arrow key nudge, a
 * complete one-shot gesture).
 *
 * @category Interaction
 */
export type DragSource = "pointer" | "keyboard";

/**
 * The third argument of `onDragStart`, `onDrag` and `onDragEnd`.
 *
 * @category Interaction
 */
export interface DragCallbackContext {
	/** Whether a pointer or the keyboard produced this callback. */
	source: DragSource;
}

/** @category Interaction */
export interface DragOptions<T> {
	/** How the pointer becomes the value. Defaults to `pointParam()`. */
	param?: DragParam<T>;
	/**
	 * One clamp, or several applied in order, on the proposed position in the
	 * node's local scene units. A name (`"free"`, `"axisX"`, `"axisY"`) or a
	 * function such as `snapToGrid(0.5)` or `onCircle(center, radius)`.
	 */
	constrain?: ConstraintSpec | ConstraintSpec[];
	/**
	 * CSS cursor while the pointer is over the node.
	 * @default `"grab"`
	 */
	cursor?: string | null;
	/**
	 * CSS cursor while a gesture is live.
	 * @default `"grabbing"`
	 */
	activeCursor?: string | null;
	/** Which part of the node answers a hit; the shape's own default (`"painted"`) if omitted. */
	pointerEvents?: PointerEvents;
	/**
	 * Declines the gesture, so it falls through to whatever is beneath
	 * (including the camera) rather than being swallowed by a dead handle.
	 * Also disables the arrow-key nudge and removes the hover cursor. Pass a
	 * `Readable` to toggle it live; a getter is read on every press and nudge
	 * but cannot tell the node to drop its hover cursor.
	 *
	 * @default false
	 */
	disabled?: FlagSource;
	/**
	 * Movement in screen pixels before a press becomes a drag; below it, release is
	 * a tap (`onTap` fires, `onDragStart`/`onDragEnd` don't). `0` starts the drag on
	 * press.
	 * @default 8
	 */
	threshold?: number;
	/**
	 * How far one arrow key moves the value, **in the value's own units**: scene
	 * units for a point, radians for an `angleParam`, the range's units for a
	 * `scalarParam`. Not pixels, so a step means the same in every camera.
	 *
	 * A `{ x, y }` steps each axis separately; a `Readable` or getter is read on
	 * every key press. Defaults to the `param`'s own step, then the target's
	 * ({@link lensTarget}'s `step`), then 0.25.
	 */
	step?: StepSource;
	/**
	 * How far one arrow key moves the value while `Shift` is held, in the same
	 * units as `step`. Defaults to `step / 5`, or to `step` itself when that was
	 * inherited from a param or target (a quantised step is already the finest
	 * one).
	 */
	fineStep?: StepSource;
	/**
	 * The value as words for screen readers (`aria-valuetext`), for example
	 * "40 percent". Without it a number announces its param's text (an angle
	 * reads in degrees), else the number itself, and a point reads `x 2, y 3`.
	 */
	valueText?: (value: T) => string;
	/**
	 * The numbers a number-valued handle runs between (`aria-valuemin` and
	 * `aria-valuemax`). Defaults to the `param`'s own range, else the track's
	 * `range`.
	 */
	range?: readonly [number, number];
	/**
	 * The axis a number-valued handle moves along (`aria-orientation`).
	 * Defaults to the `param`'s own.
	 */
	orientation?: "horizontal" | "vertical";
	/** Called once when the gesture begins (after `threshold`), with the starting value. */
	onDragStart?: (
		value: T,
		event: ScenePointerEvent,
		context: DragCallbackContext,
	) => void;
	/** Called after every move that wrote the cell, with the new value. */
	onDrag?: (
		value: T,
		event: ScenePointerEvent,
		context: DragCallbackContext,
	) => void;
	/** Fires once per started gesture. A cancelled one reports the origin back. */
	onDragEnd?: (
		value: T,
		event: ScenePointerEvent,
		context: DragCallbackContext,
	) => void;
	/**
	 * What the thing in hand is now over, on **transitions only**: the topmost
	 * node under the pointer that isn't this one, or null. See `dropTarget`.
	 */
	onDragOver?: (target: number | null, event: ScenePointerEvent) => void;
}

/**
 * What `draggable` hands back: a prop bag, for `node.update(...)` or spreading
 * into a definition's `create` props.
 *
 * `cursor` is a `Readable`, so the node binds to it: `disabled` going true
 * removes the hover cursor without anyone re-writing the prop.
 *
 * @category Interaction
 */
export interface DraggableProps {
	/** The pointer half: the node's `drag` prop. */
	drag: DragBehaviour;
	/**
	 * The same machine driven by the arrow keys. Handed back beside `drag` rather
	 * than being a separate helper because a handle that can be dragged and a
	 * handle that can be nudged are the same handle: spelling them separately
	 * would let a scene ship one without the other, which is precisely the bug.
	 */
	keyboard: KeyboardBehaviour & Required<Pick<KeyboardBehaviour, "nudge">>;
	/** The hover cursor; `undefined` while disabled or when the option is `null`. */
	readonly cursor: Readable<string | undefined>;
	/**
	 * The `pointerEvents` option, passed through. Absent (not `undefined`) when none was given, so
	 * spreading the bag into a node's props compiles under `exactOptionalPropertyTypes`.
	 */
	readonly pointerEvents?: PointerEvents;
	/**
	 * Whether the handle is disabled: the node's `disabled` prop, which takes
	 * it out of hit testing, the tab order and the cursor and marks it
	 * `aria-disabled`. Follows a `Readable` `disabled` option live.
	 */
	readonly disabled: Readable<boolean>;
}

/**
 * The listed point a key press moves to: the nearest one in the half-plane the
 * key points into, preferring those straight ahead. Stays put when none lies
 * that way.
 */
function nextListed(
	from: Point,
	direction: Point,
	listed: readonly Point[],
): Point {
	let best = from;
	let bestScore = Number.POSITIVE_INFINITY;
	for (const point of listed) {
		const dx = point.x - from.x;
		const dy = point.y - from.y;
		const along = dx * direction.x + dy * direction.y;
		if (along <= 1e-9) continue;
		const across = Math.abs(dx * direction.y - dy * direction.x);
		const score = along + 2 * across;
		if (score < bestScore) {
			best = point;
			bestScore = score;
		}
	}
	return best;
}

const POINTER: DragCallbackContext = { source: "pointer" };
const KEYBOARD: DragCallbackContext = { source: "keyboard" };

/** The key step when nothing states one, in the value's units. */
const DEFAULT_STEP = 0.25;

/** A {@link StepSource} read now, as one step per axis. */
function readStep(
	source: StepSource | undefined,
): { x: number; y: number } | undefined {
	if (source === undefined) return undefined;
	let value: number | Point;
	if (typeof source === "function") value = source();
	else if (isReadable(source))
		value = (source as Readable<number | Point>).peek();
	else value = source;
	return typeof value === "number" ? { x: value, y: value } : value;
}

function isPointValue(value: unknown): value is Point {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as Point).x === "number" &&
		typeof (value as Point).y === "number"
	);
}

/** `x 2, y 3`: the point as a screen reader says it, without float noise. */
function pointText(point: Point): string {
	return `x ${Number(point.x.toPrecision(6))}, y ${Number(point.y.toPrecision(6))}`;
}

function readFlag(value: FlagSource | undefined): boolean {
	if (typeof value === "function") return value();
	if (isReadable(value)) return (value as Readable<boolean>).peek();
	return value ?? false;
}

/**
 * The cursor during a gesture, written onto the element the event came from.
 *
 * The driver applies a node's cursor on *hover transitions*, and a drag holds
 * pointer capture, so no transition happens for the whole gesture and the
 * record's cursor would never be re-read. Rather than reach for the DOM, this
 * asks the event target structurally for somewhere to put a cursor string; a
 * fake event in a unit test simply has nowhere, and nothing here needs a
 * canvas to run.
 */
interface CursorHost {
	style?: { cursor?: string };
}

function cursorHost(event: ScenePointerEvent): CursorHost | null {
	const target = (event.native as { target?: unknown }).target as
		| CursorHost
		| null
		| undefined;
	return target && typeof target.style?.cursor === "string" ? target : null;
}

/**
 * Makes a node draggable by writing `cell`, the track it reads. Returns a prop
 * bag for `node.update(...)` (or spread into `create`). The value is
 * `origin + (pointer - start)` through `constrain` and `param`, in the node's
 * own units. The bag includes keyboard control (arrows nudge by `step`, Shift
 * by `fineStep`, Escape cancels), so add a `label`. A press under `threshold`
 * is a tap; a `disabled` drag falls through to what is beneath.
 *
 * @param cell - The value to read and write: normally a `trackPoint(...)` or
 * `track(...)`, or any `Animatable`. Read once at gesture start, never
 * subscribed to.
 * @param options - Projection, constraints, cursor, key steps and callbacks;
 * see {@link DragOptions}.
 * @returns A {@link DraggableProps} bag for a node.
 *
 * @example
 * ```ts
 * import { circle, createScene, draggable, trackPoint } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.querySelector("#figure")!, units: 8 });
 * const position = trackPoint(1, 1);
 * scene.add(
 * 	circle.create({ center: position, radius: 0.3, label: "handle", ...draggable(position) }),
 * );
 * ```
 *
 * @see {@link https://sophistry.dev/guides/interaction/#dragging}
 * @see {@link dropTarget}
 *
 * @category Interaction
 */
export function draggable<T = Point>(
	cell: Animatable<T>,
	options: DragOptions<T> = {},
): DraggableProps {
	// The default is the identity projection, which is genuinely `T = Point`;
	// the cast is the price of letting the common case skip the type argument.
	const param = options.param ?? (pointParam() as unknown as DragParam<T>);
	const constraint = resolveConstraint(options.constrain);
	// A track that constrains itself settles every write (a drag move, a key),
	// so the drag only has to propose; the param borrows what it was not given.
	const own = constraintOf(cell);
	if (own && "scale" in own) param.inherit?.(own);
	const threshold = options.threshold ?? DEFAULT_SLOP;

	interface Gesture {
		pointerId: number;
		/** Read once, at `start`. Everything else is derived from it. */
		origin: T;
		start: Point;
		startClient: Point;
		/** Past the threshold: `onDragStart` has fired and writes are happening. */
		live: boolean;
		host: CursorHost | null;
		restoreCursor: string;
		value: T;
	}

	/** Non-null exactly while one gesture owns this behaviour. */
	let gesture: Gesture | null = null;

	function apply(live: Gesture, event: ScenePointerEvent, direct?: T): T {
		if (direct !== undefined) {
			// A key's own value is written as it is: sending it through `toPoint` and
			// `toValue` would round-trip it and lose digits a snapping param just kept.
			cell.set(direct);
			const settled = own ? (cell.peek() as T) : direct;
			live.value = settled;
			return settled;
		}
		const pointer = event.data ?? event.local;
		// Re-projected rather than cached, cheaply and on purpose: `origin` is
		// fixed for the gesture, so a pure param answers the same thing every
		// time, and a param that keeps per-gesture state (`angleParam`'s radius)
		// gets to correct itself instead of being pinned to what it knew before
		// the gesture existed.
		const originPoint = param.toPoint(live.origin);
		// origin + (pointer − start). Never `value + delta`: the second form is
		// the one that drifts, and the one a cancel cannot undo exactly.
		const proposed = {
			x: originPoint.x + (pointer.x - live.start.x),
			y: originPoint.y + (pointer.y - live.start.y),
		};
		const at = constraint
			? constraint(proposed, {
					origin: originPoint,
					start: live.start,
					pointer,
					event,
				})
			: proposed;
		const value = param.toValue(at, {
			origin: live.origin,
			start: live.start,
			pointer,
			event,
		});
		cell.set(value);
		// The track may have settled the value (clamped, snapped); report that.
		const settled = own ? (cell.peek() as T) : value;
		live.value = settled;
		return settled;
	}

	function begin(live: Gesture, event: ScenePointerEvent): void {
		live.live = true;
		const active = options.activeCursor ?? "grabbing";
		const host = active ? cursorHost(event) : null;
		if (host?.style) {
			live.host = host;
			live.restoreCursor = host.style.cursor ?? "";
			host.style.cursor = active;
		}
		options.onDragStart?.(live.origin, event, POINTER);
	}

	function release(): void {
		if (gesture?.host?.style) gesture.host.style.cursor = gesture.restoreCursor;
		gesture = null;
	}

	const drag: DragBehaviour = {
		start(event) {
			// Declining rather than swallowing is the whole point of the veto: a
			// disabled handle should pan the camera, not eat the gesture. A second
			// finger landing on a handle already in hand declines for the same
			// reason: one behaviour, one gesture.
			if (readFlag(options.disabled) || gesture !== null) return false;

			// Read once: everything after is `origin + (pointer − start)`.
			const origin = cell.peek();
			const live: Gesture = {
				pointerId: event.pointerId,
				origin,
				start: event.data ?? event.local,
				startClient: { x: event.native.clientX, y: event.native.clientY },
				live: false,
				host: null,
				restoreCursor: "",
				value: origin,
			};
			gesture = live;
			if (threshold <= 0) {
				begin(live, event);
				// Applied at once, so a constraint that disagrees with where the
				// thing already sits (a snap, a clamp) takes effect on grab rather
				// than waiting for the first move.
				apply(live, event);
			}
			return true;
		},

		move(event) {
			const live = gesture;
			if (!live || event.pointerId !== live.pointerId) return;
			if (!live.live) {
				// Screen pixels, so the dead zone is the same size on the display at
				// any zoom: the same reasoning the driver applies to its own slop.
				const dx = event.native.clientX - live.startClient.x;
				const dy = event.native.clientY - live.startClient.y;
				if (Math.hypot(dx, dy) <= threshold) return;
				begin(live, event);
			}
			// `apply` first, unconditionally, *then* the optional callback, not
			// `options.onDrag?.(apply(live, event), event)`: optional-call syntax
			// short-circuits its arguments too, so with no `onDrag` (the common
			// case) `apply` would silently never run past the first frame.
			const value = apply(live, event);
			options.onDrag?.(value, event, POINTER);
		},

		end(event, cancelled) {
			const live = gesture;
			if (!live || event.pointerId !== live.pointerId) return;
			const started = live.live;
			// A cancelled gesture is an interruption, never a decision, so the cell
			// goes back to where it was. Exact, because the origin was kept rather
			// than reconstructed from the deltas applied to it.
			const value = cancelled ? live.origin : live.value;
			if (cancelled && started) cell.set(live.origin);
			release();
			if (started) options.onDragEnd?.(value, event, POINTER);
			return started;
		},
	};

	// Attached only when somebody asked. The driver skips its per-move re-pick
	// unless a drag wants the answer or the scene holds a target, and an `over`
	// that were always present would quietly switch that work back on for every
	// draggable in every scene.
	const onDragOver = options.onDragOver;
	if (onDragOver) drag.over = (event, target) => onDragOver(target, event);

	/**
	 * The synthetic event a key press stands in for: `local` is the proposed point,
	 * `canonical` and `scene` repeat it, `native` carries only Shift, and `pick`
	 * returns null.
	 */
	function keyEvent(at: Point, fine: boolean): ScenePointerEvent {
		const native = {
			shiftKey: fine,
			ctrlKey: false,
			altKey: false,
			metaKey: false,
			preventDefault: () => {},
		} as unknown as PointerEvent;
		return {
			native,
			pointerId: -1,
			canonical: at,
			scene: at,
			local: at,
			camera: -1,
			id: null,
			pick: () => null,
			stopPropagation: () => {},
		};
	}

	/** The step the dragged track's constraint states, per axis, if it states one. */
	function trackStep(): { x: number; y: number } | undefined {
		if (!own) return undefined;
		if ("scale" in own) {
			// A log track's step is a factor, not a distance; only the param
			// that knows the scale can use it.
			const step = own.scale === "log" ? undefined : own.step.peek();
			return step === undefined ? undefined : { x: step, y: step };
		}
		const x = own.step.x.peek();
		const y = own.step.y.peek();
		if (x === undefined && y === undefined) return undefined;
		return { x: x ?? DEFAULT_STEP, y: y ?? DEFAULT_STEP };
	}

	/** The step that applies to this key press, per axis, in value units. */
	function keyStep(fine: boolean): { x: number; y: number } {
		const explicit = readStep(options.step);
		const inherited =
			readStep(param.step) ?? trackStep() ?? readStep(cell.step);
		const coarse = explicit ??
			inherited ?? { x: DEFAULT_STEP, y: DEFAULT_STEP };
		const fineGiven = readStep(options.fineStep);
		if (!fine) return coarse;
		if (fineGiven) return fineGiven;
		if (explicit === undefined && inherited !== undefined) return coarse;
		return { x: coarse.x / 5, y: coarse.y / 5 };
	}

	/** The value one arrow key sends `origin` to, or null for no move. */
	function nudgeValue(
		origin: T,
		from: Point,
		rawDirection: Point,
		step: { x: number; y: number },
	): T | null {
		// Matrix inverses leave 1e-17 where an axis is zero; that is not a move.
		const clean = (n: number) => (Math.abs(n) < 1e-9 ? 0 : n);
		const direction = { x: clean(rawDirection.x), y: clean(rawDirection.y) };
		// The step along the key's own axis: horizontal keys use `x`.
		const amount =
			Math.abs(direction.x) >= Math.abs(direction.y) ? step.x : step.y;
		if (param.nudge) return param.nudge(origin, direction, amount);
		if (typeof origin === "number") {
			// Which way the value grows is read off the param: the point it
			// sits at just above and just below, against the key's direction.
			const along = (point: Point) =>
				(point.x - from.x) * direction.x + (point.y - from.y) * direction.y;
			const probe = origin as number;
			const above = along(param.toPoint((probe + amount) as T));
			const below = -along(param.toPoint((probe - amount) as T));
			const slope = above !== 0 ? above : below;
			if (Math.abs(slope) < 1e-12) return null;
			return addAmount(probe, slope > 0 ? 1 : -1, amount) as T;
		}
		if (isPointValue(origin)) {
			const listed = own && !("scale" in own) ? own.snapTo.peek() : undefined;
			if (listed && listed.length > 0) {
				return nextListed(origin, direction, listed) as T;
			}
			return {
				x: addAmount(origin.x, 1, direction.x * step.x),
				y: addAmount(origin.y, 1, direction.y * step.y),
			} as T;
		}
		return null;
	}

	/**
	 * One arrow key as a complete one-shot gesture. The value the key names is
	 * written as it is; only when a `constrain` is set does it go through the
	 * constraint and the param, as a pointer move does. `onDragStart`, `onDrag`
	 * and `onDragEnd` fire with `source: "keyboard"`.
	 */
	function nudge(delta: Point, fine: boolean): void {
		if (readFlag(options.disabled) || gesture !== null) return;
		const origin = cell.peek();
		const from = param.toPoint(origin);
		const target = nudgeValue(origin, from, delta, keyStep(fine));
		if (target === null) {
			if (!param.nudge && typeof origin !== "number" && !isPointValue(origin)) {
				// A value with no key semantics of its own moves its point along the key.
				const step = keyStep(fine);
				const amount = Math.abs(delta.x) >= Math.abs(delta.y) ? step.x : step.y;
				return nudgeThrough(
					origin,
					from,
					{
						x: from.x + delta.x * amount,
						y: from.y + delta.y * amount,
					},
					fine,
				);
			}
			return;
		}
		if (constraint) {
			nudgeThrough(origin, from, param.toPoint(target), fine);
			return;
		}
		finishNudge(origin, from, from, fine, target);
	}

	/** A key's proposed point, through the constraint and the param like a pointer move. */
	function nudgeThrough(
		origin: T,
		from: Point,
		to: Point,
		fine: boolean,
	): void {
		finishNudge(origin, from, to, fine, undefined);
	}

	function finishNudge(
		origin: T,
		from: Point,
		to: Point,
		fine: boolean,
		direct: T | undefined,
	): void {
		const live: Gesture = {
			pointerId: -1,
			origin,
			// `start` is the value's own point, so `origin + (pointer − start)` is
			// exactly the requested offset: a nudge has no grab offset to keep.
			start: from,
			startClient: { x: 0, y: 0 },
			live: true,
			host: null,
			restoreCursor: "",
			value: origin,
		};
		const event = keyEvent(to, fine);
		options.onDragStart?.(origin, event, KEYBOARD);
		const value = apply(live, event, direct);
		options.onDrag?.(value, event, KEYBOARD);
		options.onDragEnd?.(value, event, KEYBOARD);
	}

	const hoverCursor = (): string | undefined => {
		if (readFlag(options.disabled)) return undefined;
		return options.cursor === null ? undefined : (options.cursor ?? "grab");
	};
	const disabled = options.disabled;
	const cursor: Readable<string | undefined> = {
		peek: hoverCursor,
		// Only a `Readable` flag can announce a change; a plain flag never
		// changes, and a getter has no way to say that it did.
		subscribe: (onStale) =>
			isReadable(disabled) ? disabled.subscribe(onStale) : () => {},
	};

	const isDisabled: Readable<boolean> = {
		peek: () => readFlag(disabled),
		subscribe: cursor.subscribe,
	};

	/** What the mirror announces: a slider for a number, a point handle for a point. */
	function accessibleValue(): AccessibleValue | null {
		const current = cell.peek();
		const text = options.valueText ?? param.valueText;
		if (typeof current === "number") {
			// A constrained track states its own range; the param or the option wins.
			const range =
				options.range ??
				param.range ??
				(own && "scale" in own ? own.range.peek() : undefined);
			return {
				role: "slider",
				now: current,
				min: range?.[0],
				max: range?.[1],
				text: text?.(current),
				orientation: options.orientation ?? param.orientation,
			};
		}
		if (isPointValue(current)) {
			return {
				role: "slider",
				roleDescription: "point handle",
				text: text?.(current) ?? pointText(current),
			};
		}
		return null;
	}

	return {
		drag,
		keyboard: { nudge, value: accessibleValue },
		cursor,
		...(options.pointerEvents === undefined
			? {}
			: { pointerEvents: options.pointerEvents }),
		disabled: isDisabled,
	};
}
