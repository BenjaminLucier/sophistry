/**
 * Capture mode: deterministic gallery examples for the visual-regression suite.
 * With `?capture`, examples run their clock by hand and force reduced-motion to
 * `"no-preference"`; `window.__sophistryCapture[name].settle()` steps the clock.
 * Compiled in only on the dev server and builds with
 * `PUBLIC_SOPHISTRY_CAPTURE=1`; the production site ignores the parameter.
 */

/** What {@link CaptureControl.settle} reports. */
export interface CaptureResult {
	/** Clock time this call advanced, in seconds. */
	time: number;
	/** Whether no run was left ticking on the example's clock when it returned. */
	idle: boolean;
}

/** The handle an island publishes for the capture suite. */
export interface CaptureControl {
	/**
	 * Advances the example's clock by `step` seconds at a time until nothing is
	 * subscribed to it or `limit` seconds have passed, whichever comes first.
	 */
	settle(limit: number, step?: number): Promise<CaptureResult>;
}

declare global {
	interface Window {
		/** Capture handles by example name ("basic/UnitCircle"); see `capture.ts`. */
		__sophistryCapture?: Record<string, CaptureControl>;
	}
}

/**
 * Whether this build carries capture mode: the dev server or a build with
 * `PUBLIC_SOPHISTRY_CAPTURE=1`. Vite replaces both reads at build time, so in
 * production this is the constant `false`.
 */
export const CAPTURE_BUILD: boolean =
	import.meta.env.DEV || import.meta.env.PUBLIC_SOPHISTRY_CAPTURE === "1";

/** Whether this page was opened in capture mode (`?capture`), in a build that has it. */
export function captureMode(): boolean {
	return (
		CAPTURE_BUILD &&
		typeof location !== "undefined" &&
		new URLSearchParams(location.search).has("capture")
	);
}

/** One macrotask: lets every promise chain a step resolved run to its next `await`. */
const macrotask = () =>
	new Promise<void>((resolve) => {
		const channel = new MessageChannel();
		channel.port1.onmessage = () => {
			channel.port1.close();
			resolve();
		};
		channel.port2.postMessage(null);
	});

/** Steps of 1/60 s, a display frame, unless the caller asks otherwise. */
const STEP = 1 / 60;

/**
 * Publishes a capture handle for one example.
 *
 * @param name - The example's name, "category/Name".
 * @param advance - Steps the example's clock by hand.
 * @param active - How many runs are ticking on that clock right now.
 * @returns A function withdrawing the handle.
 */
export function publishCapture(
	name: string,
	advance: (dt: number) => void,
	active: () => number,
): () => void {
	const control: CaptureControl = {
		async settle(limit, step = STEP) {
			// Floating-point steps are counted, not summed, so the same limit
			// always takes the same number of steps.
			const steps = Math.round(limit / step);
			let taken = 0;
			await macrotask();
			while (active() > 0 && taken < steps) {
				advance(step);
				taken++;
				await macrotask();
			}
			return { time: taken * step, idle: active() === 0 };
		},
	};
	window.__sophistryCapture ??= {};
	const registry = window.__sophistryCapture;
	registry[name] = control;
	return () => {
		if (registry[name] === control) delete registry[name];
	};
}
