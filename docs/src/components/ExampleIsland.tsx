import type { JSX } from "@solidjs/web";
import { Dynamic } from "@solidjs/web";
import type { Clock } from "@sophistry/core";
import { createClock } from "@sophistry/core";
import { ClockProvider, useTrackValue } from "@sophistry/solidjs";
import { createSignal, Errored, onSettled, Show, untrack } from "solid-js";
import { captureMode, publishCapture } from "./capture";

type ExampleComponent = () => JSX.Element;
/**
 * A framework-free example's default export (`src/examples/vanilla/*.ts`):
 * builds its scene in `host`, on `clock`, and returns its cleanup.
 */
type MountFunction = (host: HTMLElement, clock?: Clock) => () => void;
type Loader = () => Promise<{ default: ExampleComponent | MountFunction }>;

// Every example module, lazily: each becomes its own chunk, fetched only when
// its island scrolls near the viewport. Solid examples are `.tsx`, plain
// TypeScript ones `.ts`.
const loaders = import.meta.glob<{
	default: ExampleComponent | MountFunction;
}>("../examples/*/*.{ts,tsx}");

/** The loader of an example ("basic/UnitCircle"), and whether it is plain TypeScript. */
function loaderFor(
	name: string,
): { load: Loader; vanilla: boolean } | undefined {
	const solid = loaders[`../examples/${name}.tsx`];
	if (solid) return { load: solid as Loader, vanilla: false };
	const vanilla = loaders[`../examples/${name}.ts`];
	return vanilla ? { load: vanilla as Loader, vanilla: true } : undefined;
}

/**
 * Hosts a framework-free example: a `<div>` its mount function builds the
 * scene in once the island has settled, on the island's clock; the returned
 * cleanup runs when the island unmounts or restarts.
 */
function Vanilla(props: { mount: MountFunction; clock: Clock }) {
	const host = (<div />) as HTMLDivElement;
	const mount = untrack(() => props.mount);
	const clock = untrack(() => props.clock);
	onSettled(() => mount(host, clock));
	return host;
}

const box = {
	"aspect-ratio": "16 / 9",
	width: "100%",
	display: "flex",
	"align-items": "center",
	"justify-content": "center",
	"box-sizing": "border-box",
	"border-radius": "0.5rem",
} as const;

function ErrorBox(props: { message: string }) {
	return (
		<div
			role="alert"
			style={{
				...box,
				padding: "1rem",
				border: "1px solid #e5484d",
				background: "rgba(229, 72, 77, 0.1)",
				color: "inherit",
				"text-align": "center",
			}}
		>
			<span>Example failed to load: {props.message}</span>
		</div>
	);
}

/**
 * Loads and renders one example; throws (caught by the boundary) on failure.
 * Shows `placeholder` until the module has arrived, so the stage's space stays
 * reserved while its chunk loads.
 */
function Loaded(props: {
	load: Loader;
	vanilla: boolean;
	clock: Clock;
	placeholder: () => JSX.Element;
}) {
	const [Comp, setComp] = createSignal<ExampleComponent | undefined>();
	const [failure, setFailure] = createSignal<unknown>();
	onSettled(() => {
		props.load().then(
			(m) => {
				const exported = m.default;
				if (!props.vanilla) setComp(() => exported as ExampleComponent);
				else {
					const mount = exported as MountFunction;
					const clock = props.clock;
					setComp(() => () => <Vanilla mount={mount} clock={clock} />);
				}
			},
			(e) => setFailure(() => e),
		);
	});
	return (
		<Show
			when={failure()}
			fallback={
				<Show when={Comp()} fallback={props.placeholder()}>
					{(C) => <Dynamic component={C()} />}
				</Show>
			}
		>
			{(e) => <ErrorBox message={String((e() as Error)?.message ?? e())} />}
		</Show>
	);
}

/**
 * How close to the viewport an example's stage mounts, and how far from it
 * the stage unmounts again. The gap between the two keeps a stage from
 * remounting on every small scroll back and forth; a long gallery page keeps
 * only the few stages around the viewport alive.
 */
const MOUNT_MARGIN = "800px 0px";
const UNMOUNT_MARGIN = "2400px 0px";

/** The playback speeds the speed button steps through, in order. */
const SPEEDS = [1, 2, 0.5];

/** How long the clock must sit idle before a run counts as finished, in ms. */
const IDLE_MS = 900;

/** How far ahead of the viewport an example's module loads, before its stage mounts. */
const WARM_MARGIN = "2000px 0px";

/** Runs `work` when the browser is idle, or soon where it cannot say. */
function whenIdle(work: () => void) {
	if ("requestIdleCallback" in window)
		requestIdleCallback(work, { timeout: 2000 });
	else setTimeout(work, 200);
}

/**
 * Mounts waiting to run, one per frame. Scrolling a grid brings several stages into range at
 * once; mounting them all in the same frame drops frames, one at a time spreads the cost.
 */
const mountQueue: (() => Promise<unknown>)[] = [];
let mountRunning = false;
/** Resolves after the browser has painted a frame. */
const nextFrame = () =>
	new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));
function queueMount(mount: () => Promise<unknown>) {
	mountQueue.push(mount);
	if (mountRunning) return;
	mountRunning = true;
	void (async () => {
		for (let next = mountQueue.shift(); next; next = mountQueue.shift()) {
			await nextFrame();
			// Each mount waits for its module, then renders in a frame of its own.
			await next().catch(() => {});
		}
		mountRunning = false;
	})();
}

/**
 * A clock of the example's own, plus a live count of the runs ticking on it,
 * so the controls can tell a finished animation from one in flight.
 *
 * In capture mode (see `capture.ts`) the clock starts paused and ignores the
 * reduced-motion preference: the capture suite advances it by hand.
 */
function createExampleClock(
	onBusy: (busy: boolean) => void,
	capture: boolean,
): Clock & { active(): number } {
	const clock = createClock(
		capture ? { reducedMotion: "no-preference" } : undefined,
	);
	if (capture) clock.pause();
	let active = 0;
	const report = () => queueMicrotask(() => onBusy(active > 0));
	return {
		...clock,
		active: () => active,
		onTick(listener) {
			const unsubscribe = clock.onTick(listener);
			active++;
			report();
			let live = true;
			return () => {
				if (!live) return;
				live = false;
				unsubscribe();
				active--;
				report();
			};
		},
	};
}

function Icon(props: { d: string }) {
	return (
		<svg viewBox="0 0 16 16" aria-hidden="true">
			<path d={props.d} />
		</svg>
	);
}

const ICONS = {
	play: "M4.5 2.8v10.4L13 8z",
	pause: "M4 2.5h3v11H4zM9 2.5h3v11H9z",
	restart: "M8 2.5a5.5 5.5 0 1 1-5.2 3.7l1.4.5A4 4 0 1 0 8 4v2L4.8 3.2 8 .5z",
	loop: "M4 5h6.5V3L14 6l-3.5 3V7H4v2.5H2.5V6.5A1.5 1.5 0 0 1 4 5zm8 6H5.5v2L2 10l3.5-3v2H12V6.5h1.5v3A1.5 1.5 0 0 1 12 11z",
};

/**
 * Mounts a gallery example (`name` like "basic/UnitCircle") once it is near the
 * viewport, and unmounts it again once it is far off screen, so a page of
 * eighty examples runs only the handful in view. Until it mounts, and while
 * its module loads, a placeholder holds its space: the stage's own aspect ratio
 * (`aspect`, read from the source at build time) at first, then the height it
 * last had. In capture mode every example mounts at once and stays mounted.
 *
 * Each example runs on a clock of its own, driven by the controls above it:
 * pause and resume, restart (which remounts it), and loop (which restarts it
 * once its animation has settled).
 */
export function ExampleIsland(props: {
	name: string;
	aspect?: number;
	/**
	 * How far from the viewport the example mounts and unmounts, as IntersectionObserver
	 * margins. A grid of small cards passes tighter ones, so it runs only the rows on screen.
	 */
	margins?: { mount: string; unmount: string };
	/**
	 * Loop while the pointer is over (or focus is in) the nearest link around the stage, and
	 * start over if the piece has finished. A card's preview uses it in place of the controls.
	 */
	loopOnHover?: boolean;
}) {
	// The example name is fixed for an island's lifetime, so read it once.
	const name = untrack(() => props.name);
	const aspect = untrack(() => props.aspect) ?? 16 / 9;
	const margins = untrack(() => props.margins) ?? {
		mount: MOUNT_MARGIN,
		unmount: UNMOUNT_MARGIN,
	};
	const loader = loaderFor(name);
	const capture = captureMode();
	const [visible, setVisible] = createSignal(capture);
	/** The stage area's height when it last unmounted, in CSS pixels. */
	const [reserved, setReserved] = createSignal<number | undefined>();
	const [run, setRun] = createSignal(0);
	const [busy, setBusy] = createSignal(false);
	const [animated, setAnimated] = createSignal(false);
	const [finished, setFinished] = createSignal(false);
	const [loop, setLoop] = createSignal(false);
	const [speed, setSpeed] = createSignal(1);
	let host: HTMLDivElement | undefined;
	let slot: HTMLDivElement | undefined;
	let idleTimer: ReturnType<typeof setTimeout> | undefined;

	/** Remembers the stage's height, for the placeholder that replaces it. */
	const measure = () => {
		const height = slot?.offsetHeight;
		if (height) setReserved(height);
	};

	const restart = () => {
		clearTimeout(idleTimer);
		measure();
		setFinished(false);
		if (!capture) clock.resume();
		setRun((n) => n + 1);
	};

	const clock = createExampleClock((now) => {
		clearTimeout(idleTimer);
		setBusy(now);
		if (now) {
			setAnimated(true);
			setFinished(false);
			return;
		}
		idleTimer = setTimeout(() => {
			setFinished(true);
			if (loop() && !clock.paused.peek()) restart();
		}, IDLE_MS);
	}, capture);

	const toggle = () => {
		if (finished() && !busy()) restart();
		else clock.toggle();
	};
	onSettled(() => {
		if (capture || !host || !untrack(() => props.loopOnHover)) return;
		if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const card = host.closest("a") ?? host;
		const start = () => {
			setLoop(true);
			if (finished() && !busy()) restart();
		};
		// Leaving lets the current run finish, then the piece stays on its last frame.
		const stop = () => setLoop(false);
		card.addEventListener("pointerenter", start);
		card.addEventListener("pointerleave", stop);
		card.addEventListener("focusin", start);
		card.addEventListener("focusout", stop);
		return () => {
			card.removeEventListener("pointerenter", start);
			card.removeEventListener("pointerleave", stop);
			card.removeEventListener("focusin", start);
			card.removeEventListener("focusout", stop);
		};
	});

	const paused = useTrackValue(clock.paused);
	const playing = () => busy() && !paused();

	onSettled(() =>
		capture ? publishCapture(name, clock.advance, clock.active) : undefined,
	);

	onSettled(() => {
		if (capture || !host) return;
		let pending = false;
		let heldOffScreen = false;
		if (typeof IntersectionObserver === "undefined") {
			setVisible(true);
			return;
		}
		const near = new IntersectionObserver(
			(entries) => {
				if (!entries.some((e) => e.isIntersecting) || pending) return;
				pending = true;
				queueMount(async () => {
					await loader?.load();
					pending = false;
					setVisible(true);
					await nextFrame();
				});
			},
			{ rootMargin: margins.mount },
		);
		const far = new IntersectionObserver(
			(entries) => {
				if (entries.at(-1)?.isIntersecting !== false || !visible()) return;
				measure();
				setVisible(false);
			},
			{ rootMargin: margins.unmount },
		);
		// A mounted stage off screen holds its clock still, so it draws nothing; a reader's own
		// pause is left alone.
		const onScreen = new IntersectionObserver((entries) => {
			const shown = entries.at(-1)?.isIntersecting ?? true;
			if (!shown && !clock.paused.peek()) {
				clock.pause();
				heldOffScreen = true;
			} else if (shown && heldOffScreen) {
				heldOffScreen = false;
				clock.resume();
			}
		});
		// Loading the module early moves its cost (and that of the shared chunks it pulls in)
		// out of the scroll that brings the stage on screen.
		const warm = new IntersectionObserver(
			(entries) => {
				if (!entries.some((e) => e.isIntersecting)) return;
				warm.disconnect();
				whenIdle(() => void loader?.load().catch(() => {}));
			},
			{ rootMargin: WARM_MARGIN },
		);
		warm.observe(host);
		near.observe(host);
		far.observe(host);
		onScreen.observe(host);
		// Solid 2 forbids `onCleanup` here: return the cleanup instead.
		return () => {
			near.disconnect();
			far.disconnect();
			onScreen.disconnect();
			warm.disconnect();
			clearTimeout(idleTimer);
		};
	});

	const Placeholder = () => (
		<div
			class="sophistry-placeholder"
			style={
				reserved()
					? { ...box, "aspect-ratio": "auto", height: `${reserved()}px` }
					: { ...box, "aspect-ratio": String(aspect) }
			}
		>
			Loading example…
		</div>
	);

	return (
		<div ref={host} class="sophistry-island">
			{loader ? (
				<>
					<div class="sophistry-controls" role="toolbar" aria-label="Playback">
						{/* Static examples, and ones driving a clock of their own, get Restart only. */}
						<Show when={animated()}>
							<button
								type="button"
								onClick={toggle}
								aria-label={playing() ? "Pause" : "Play"}
							>
								<Icon d={playing() ? ICONS.pause : ICONS.play} />
								<span>{playing() ? "Pause" : "Play"}</span>
							</button>
							<button
								type="button"
								aria-pressed={loop() ? "true" : "false"}
								onClick={() => {
									const next = !loop();
									setLoop(next);
									if (next && finished() && !busy()) restart();
								}}
							>
								<Icon d={ICONS.loop} />
								<span>Loop</span>
							</button>
							<button
								type="button"
								class="speed"
								aria-label={`Playback speed: ${speed()} times. Change speed`}
								onClick={() => {
									const next =
										SPEEDS[(SPEEDS.indexOf(speed()) + 1) % SPEEDS.length] ?? 1;
									clock.setSpeed(next);
									setSpeed(next);
								}}
							>
								<span>{speed()}×</span>
							</button>
						</Show>
						<button type="button" onClick={restart} aria-label="Restart">
							<Icon d={ICONS.restart} />
							<span>Restart</span>
						</button>
					</div>
					<div ref={slot}>
						<Show when={visible()} fallback={<Placeholder />}>
							<Errored
								fallback={(e) => (
									<ErrorBox message={String((e() as Error)?.message ?? e())} />
								)}
							>
								<ClockProvider clock={clock}>
									{/* A fresh object per restart remounts the example. */}
									<Show when={{ run: run() }} keyed>
										{(_) => (
											<Loaded
												load={loader.load}
												vanilla={loader.vanilla}
												clock={clock}
												placeholder={Placeholder}
											/>
										)}
									</Show>
								</ClockProvider>
							</Errored>
						</Show>
					</div>
				</>
			) : (
				<ErrorBox message={`unknown example "${name}"`} />
			)}
		</div>
	);
}
