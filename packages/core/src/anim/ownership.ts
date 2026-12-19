/**
 * Who may write a track while animations of several runs target it.
 *
 * Every {@link timeline} is a run. When a leaf (`valueTo`, `moveTo`, ...) of a
 * newer run writes a track an older, still-playing run is also writing, the
 * newer one replaces it: the older leaf stops writing for good (until it is
 * armed again by a replay), instead of the two fighting over the value frame
 * by frame. Leaves of one run share its token, so `parallel(...)` inside a run
 * keeps its own meaning.
 *
 * A leaf outside any run (sampled directly, as in a unit test) is never gated.
 *
 * @internal
 */

/** One run's identity, and whether it is currently playing. */
export interface RunToken {
	live: boolean;
	/** Counts the starts of the run, so a replay is told from the play it follows. */
	epoch: number;
}

let current: RunToken | undefined;

/** The token of the run whose animation is being sampled, if any. */
export function currentRun(): RunToken | undefined {
	return current;
}

/** Runs `fn` with `token` as the run being sampled. */
export function inRun<R>(token: RunToken, fn: () => R): R {
	const outer = current;
	current = token;
	try {
		return fn();
	} finally {
		current = outer;
	}
}

const owners = new WeakMap<object, RunToken>();

/** A leaf's claim on one target, reset each time the leaf is armed. */
export interface Claim {
	/** Called when the leaf is armed (first entered, or replayed). */
	arm(): void;
	/**
	 * Whether the leaf may write the target now. The first write of a leaf takes
	 * the target over from any other live run; a leaf that has since been taken
	 * over stays cancelled.
	 */
	mayWrite(): boolean;
}

/**
 * The claim of one leaf on `target`.
 *
 * @param target - The animated track (or any object identifying the thing written).
 * @returns The claim.
 */
export function claimTarget(target: object): Claim {
	let written = false;
	/** The play of the run this leaf was taken over in, if it was. */
	let cancelledIn: number | null = null;
	return {
		arm() {
			written = false;
			cancelledIn = null;
		},
		mayWrite() {
			const run = current;
			if (!run) return true;
			// A takeover holds for the rest of that play; scrubbing or replaying
			// the timeline afterwards is the author's own doing.
			if (run.live && cancelledIn === run.epoch) return false;
			const owner = owners.get(target);
			if (owner && owner !== run && owner.live && written && run.live) {
				cancelledIn = run.epoch;
				return false;
			}
			owners.set(target, run);
			written = true;
			return true;
		},
	};
}
