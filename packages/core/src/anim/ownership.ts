/**
 * Who may write a track while animations of several runs target it.
 *
 * When a leaf of a newer run writes a track an older live run also writes, the
 * newer leaf replaces it and the older leaf stops writing until re-armed.
 * Leaves of one run share its token. A leaf outside any run is never gated.
 *
 * @internal
 */

/** One run's identity, and whether it is currently playing. */
export interface RunToken {
	live: boolean;
	/** Whether its last play ended by itself: what it took over then stays taken. */
	finished: boolean;
	/** Counts the starts of the run, so a replay is told from the play it follows. */
	epoch: number;
	/** Global activation order; a higher order wins a contested target. */
	order: number;
}

let sequence = 0;

/** Marks a run as active, giving it a fresh epoch and the newest order. */
export function activateRun(token: RunToken): void {
	token.live = true;
	token.finished = false;
	token.epoch++;
	token.order = ++sequence;
}

let current: RunToken | undefined;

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

/** Whether a run newer than the one being sampled has taken `target` over. */
export function takenOver(target: object): boolean {
	const owner = owners.get(target);
	return (
		current !== undefined &&
		owner !== undefined &&
		owner !== current &&
		owner.order > current.order
	);
}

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
			if (
				owner &&
				(owner.live || owner.finished) &&
				written &&
				run.live &&
				takenOver(target)
			) {
				cancelledIn = run.epoch;
				return false;
			}
			owners.set(target, run);
			written = true;
			return true;
		},
	};
}
