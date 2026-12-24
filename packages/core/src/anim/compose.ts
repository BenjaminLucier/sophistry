/**
 * Composition: how `parallel`, `sequence` and `lagged` run their children.
 *
 * A composite lays out every animation inside it, through any depth of nested
 * composites, as one flat schedule of leaves. One schedule is what makes a
 * value depend on the time alone: leaves are entered in order of start time
 * wherever they are nested, and written in order of end time, so of several
 * leaves that drive one track the one that ends last is written last.
 */

import type { Animation } from "./animation.js";
import {
	EPSILON,
	entriesOf,
	leadOf,
	restTime,
	sampleTime,
	stampCapture,
	withEntries,
} from "./animation.js";

/** A child placed at an offset inside a composite. */
export interface Placed {
	animation: Animation;
	/** Seconds after the composite's start at which the child begins. */
	start: number;
}

/** What a composite was built from, for the composite it is nested in. */
interface Parts {
	children: readonly Placed[];
	chained: boolean;
}

const partsOf = new WeakMap<Animation, Parts>();

/** One leaf of the schedule, or one of the two stages of a delayed leaf. */
interface Item {
	animation: Animation;
	/** When the leaf's own time is 0, in the schedule's time. */
	origin: number;
	/** Seconds after `origin` at which the item is entered. */
	lead: number;
	/** Seconds after `origin` at which it is over. */
	length: number;
	/** Place among the items entered at one time: a higher one follows a lower. */
	phase: number;
	/** Over as soon as it is entered, and before the next phase is. */
	instant: boolean;
}

const nothing = () => {};

/**
 * The two stages of a leaf whose first `lead` seconds are silent. It captures
 * when the first stage is entered. The second notes what it is about to write
 * over, so a rewind into the delay can put that back.
 */
function delayedItems(
	animation: Animation,
	origin: number,
	phase: number,
): Item[] {
	const lead = leadOf(animation);
	if (!lead || lead.seconds <= EPSILON) return [];
	let putBack = nothing;
	const abort = () => animation.abort?.();
	const waiting: Animation = {
		duration: lead.seconds,
		begin: () => animation.begin?.(),
		seek: nothing,
		restore: nothing,
		abort,
	};
	const moving: Animation = {
		duration: animation.duration,
		begin() {
			putBack = lead.note();
		},
		seek: (t) => animation.seek(Math.max(t, lead.seconds)),
		restore: () => putBack(),
		abort,
	};
	return [
		{
			animation: withEntries(waiting, (at) => entriesOf(animation, at)),
			origin,
			lead: 0,
			length: lead.seconds,
			phase,
			instant: false,
		},
		{
			animation: withEntries(moving, () => []),
			origin,
			lead: lead.seconds,
			length: animation.duration,
			phase: 0,
			instant: false,
		},
	];
}

/**
 * Appends the leaves of `animation`, in source order, to `items`.
 *
 * @returns The phase for an animation that starts when this one ends.
 */
function lay(
	animation: Animation,
	origin: number,
	phase: number,
	items: Item[],
): number {
	const parts = partsOf.get(animation);
	if (parts) return layChildren(parts, origin, phase, items);
	const instant = animation.duration <= EPSILON;
	const delayed = instant ? [] : delayedItems(animation, origin, phase);
	if (delayed.length > 0) items.push(...delayed);
	else {
		items.push({
			animation,
			origin,
			lead: 0,
			length: animation.duration,
			phase,
			instant,
		});
	}
	return instant ? phase + 1 : 0;
}

function layChildren(
	{ children, chained }: Parts,
	origin: number,
	phase: number,
	items: Item[],
): number {
	let after = phase;
	let latest = 0;
	for (const { animation, start } of children) {
		// Chained, a child follows the one before it; else all follow the parent.
		const follows = chained
			? start - latest <= EPSILON
				? after
				: 0
			: start <= EPSILON
				? phase
				: 0;
		const next = lay(animation, origin + start, follows, items);
		const end = start + animation.duration;
		if (chained || end > latest + EPSILON) after = next;
		else if (end >= latest - EPSILON) after = Math.max(after, next);
		latest = chained ? end : Math.max(latest, end);
	}
	return after;
}

/**
 * Groups values that differ only by rounding: the rank of each value, equal for
 * values within {@link EPSILON} of the smallest in their group.
 */
function ranksOf(values: readonly number[]): number[] {
	const ranks = values.map(() => 0);
	let rank = 0;
	let first = Number.NEGATIVE_INFINITY;
	// Two endless ends subtract to NaN, which is falsy and leaves them in place.
	const ascending = values
		.map((_, i) => i)
		.sort((x, y) => (values[x] ?? 0) - (values[y] ?? 0) || x - y);
	for (const i of ascending) {
		const value = values[i] ?? 0;
		if (value - first > EPSILON) {
			rank++;
			first = value;
		}
		ranks[i] = rank;
	}
	return ranks;
}

/** Where an item is in its life. */
const PENDING = 0;
const ACTIVE = 1;
const DONE = 2;

/**
 * Slack, in seconds, when looking items up by start or end time. The lookups
 * only narrow the candidates; the exact tests below decide, so the slack only
 * has to exceed the rounding in `start + duration`.
 */
const INDEX_SLACK = 1e-6;

/** How many of the first items of `count` satisfy `test`, which none does after one fails. */
function prefix(count: number, test: (k: number) => boolean): number {
	let low = 0;
	let high = count;
	while (low < high) {
		const middle = (low + high) >>> 1;
		if (test(middle)) low = middle + 1;
		else high = middle;
	}
	return low;
}

/** What a composite runs on once it is first used. */
interface Schedule {
	/** Forgets what was entered and captured, and captures for time 0. */
	arm(): void;
	/** Rewinds everything entered, keeping its captures. */
	rewind(): void;
	seek(now: number): void;
	abort(): void;
	entries(): ReturnType<typeof entriesOf>;
}

/**
 * Builds the schedule of a composite.
 *
 * Items are numbered in write order: by end time, then in source order. A
 * steady-state seek costs O(active items + log n), not O(n): items are indexed
 * by start and by end time, the active ones are kept in a list, and only a seek
 * that moves *backwards* visits the items it crosses. The bookkeeping rests on
 * two invariants that hold after every seek to `last`: an item that has been
 * entered started at or before `last`, and a finished (DONE) one ended at or
 * before `last`. So a forward seek can only enter items starting in
 * `(last, now]`, and a backward one can only rewind items starting in
 * `(now, last]` or reopen ones ending there.
 *
 * That a finished item is never written again is enough for the item that ends
 * last to win: while any item is active, the last to end of those entered is.
 */
function createSchedule(parts: Parts): Schedule {
	const laid: Item[] = [];
	layChildren(parts, 0, 0, laid);
	const endRanks = ranksOf(laid.map((item) => item.origin + item.length));
	const items = laid
		.map((_, i) => i)
		.sort((x, y) => (endRanks[x] ?? 0) - (endRanks[y] ?? 0) || x - y)
		.map((i) => laid[i] as Item);
	const count = items.length;
	const ends = items.map((item) => item.origin + item.length);
	// Items that start together, to within rounding, are entered together.
	const starts = items.map((item) => item.origin + item.lead);
	const startRanks = ranksOf(starts);
	const order = items
		.map((_, i) => i)
		.sort(
			(x, y) =>
				(startRanks[x] ?? 0) - (startRanks[y] ?? 0) ||
				(items[x]?.phase ?? 0) - (items[y]?.phase ?? 0) ||
				x - y,
		);
	// When each item of `order` is entered: one time for all that start together.
	const entry: number[] = [];
	for (const [k, i] of order.entries()) {
		const together = k > 0 && startRanks[order[k - 1] ?? 0] === startRanks[i];
		entry.push(together ? (entry[k - 1] ?? 0) : (starts[i] ?? 0));
	}

	const status = items.map(() => PENDING);
	// Whether each item holds a capture from `begin()` that is still valid, so
	// re-entering it after a restore must not call `begin()` again.
	const captured = items.map(() => false);
	const capturedAt = items.map(() => 0);

	/** How many items (a prefix of `order`) have started by `now`. */
	const startedBy = (now: number) =>
		prefix(count, (k) => now - (entry[k] ?? 0) >= -EPSILON);

	// The time of the last seek, or -Infinity when nothing has been entered.
	let last = Number.NEGATIVE_INFINITY;
	// The ACTIVE items, in write order (kept between seeks).
	let live: number[] = [];
	// Reused by every seek, so stepping does not allocate per frame.
	let merged: number[] = [];
	const joining: number[] = [];

	/** Rewinds item `i` to its start, keeping its capture if it supports that. */
	const rewindItem = (i: number) => {
		const child = items[i]?.animation;
		if (!child || status[i] === PENDING) return;
		if (child.restore) child.restore();
		else {
			child.seek(0);
			captured[i] = false;
		}
		status[i] = PENDING;
	};

	const capture = (i: number) => {
		items[i]?.animation.begin?.();
		captured[i] = true;
		capturedAt[i] = stampCapture();
	};

	/** Moves `joining` into `live`, keeping write order. */
	const join = () => {
		if (joining.length === 0) return;
		joining.sort((x, y) => x - y);
		merged.length = 0;
		let a = 0;
		let b = 0;
		while (a < live.length || b < joining.length) {
			const fromLive =
				b >= joining.length ||
				(a < live.length && (live[a] ?? 0) < (joining[b] ?? 0));
			merged.push((fromLive ? live[a++] : joining[b++]) ?? 0);
		}
		[live, merged] = [merged, live];
		joining.length = 0;
	};

	/**
	 * Writes the active items at time `now`, in write order, and drops those that
	 * are over. With `entering`, a start rank, items that start there and last
	 * are left alone: what starts together captures before any of it writes.
	 */
	const advance = (now: number, entering?: number) => {
		let kept = 0;
		for (const i of live) {
			const item = items[i];
			if (!item) continue;
			if (
				entering !== undefined &&
				startRanks[i] === entering &&
				!item.instant
			) {
				live[kept++] = i;
				continue;
			}
			const local = now - item.origin;
			if (local >= item.length - EPSILON) {
				item.animation.seek(item.length);
				status[i] = DONE;
			} else {
				item.animation.seek(Math.max(0, local));
				live[kept++] = i;
			}
		}
		live.length = kept;
	};

	/**
	 * Enters the items `order[from..to)`. One without a capture needs the world as
	 * of its own start, so everything entered earlier is first advanced to then.
	 */
	const enter = (from: number, to: number) => {
		let next = from;
		while (next < to) {
			const first = order[next] ?? 0;
			const rank = startRanks[first] ?? 0;
			const phase = items[first]?.phase;
			const batch = next;
			let advanced = false;
			while (
				next < to &&
				startRanks[order[next] ?? 0] === rank &&
				items[order[next] ?? 0]?.phase === phase
			) {
				const i = order[next++] ?? 0;
				if (captured[i]) continue;
				if (!advanced) {
					advanced = true;
					join();
					advance(entry[batch] ?? 0, rank);
				}
				capture(i);
			}
			for (let k = batch; k < next; k++) {
				const i = order[k] ?? 0;
				status[i] = ACTIVE;
				joining.push(i);
			}
		}
	};

	/** Reopens finished items that are not over at `now`, earlier than `last`. */
	const reopen = (now: number) => {
		const from = prefix(count, (i) => (ends[i] ?? 0) <= now - INDEX_SLACK);
		const to = prefix(count, (i) => (ends[i] ?? 0) <= last + INDEX_SLACK);
		for (let i = from; i < to; i++) {
			const item = items[i];
			if (!item || status[i] !== DONE) continue;
			if (now - item.origin < item.length - EPSILON) {
				status[i] = ACTIVE;
				joining.push(i);
			}
		}
	};

	return {
		arm() {
			// Armed afresh by the parent: forget what we entered and captured.
			status.fill(PENDING);
			captured.fill(false);
			live.length = 0;
			last = Number.NEGATIVE_INFINITY;
			// What starts at once captures now, as a leaf does, not at the first
			// seek: by then something this composite overlaps may have written.
			for (let k = 0; k < count && (entry[k] ?? 0) <= EPSILON; k++) {
				const i = order[k] ?? 0;
				if (items[i]?.phase === 0) capture(i);
			}
		},
		rewind() {
			for (let k = startedBy(last) - 1; k >= 0; k--) {
				rewindItem(order[k] ?? 0);
			}
			live.length = 0;
			last = Number.NEGATIVE_INFINITY;
		},
		seek(now) {
			const before = startedBy(last);
			const started = startedBy(now);
			if (started < before) {
				// Latest first: each item puts back what the ones before it left.
				for (let k = before - 1; k >= started; k--) rewindItem(order[k] ?? 0);
				let kept = 0;
				for (const i of live) if (status[i] === ACTIVE) live[kept++] = i;
				live.length = kept;
			}
			if (now < last) reopen(now);
			if (started > before) enter(before, started);
			join();
			advance(now);
			last = now;
		},
		abort() {
			for (const i of live) items[i]?.animation.abort?.();
		},
		entries: () =>
			items.flatMap((item, i) =>
				captured[i] ? entriesOf(item.animation, capturedAt[i] ?? 0) : [],
			),
	};
}

/**
 * Builds a composite from children placed at known offsets. `sequence`,
 * `parallel` and `lagged` are all this with different offsets.
 *
 * Duration is `max(start + child.duration)`. See {@link Animation} for the
 * seek semantics it implements, and {@link parallel} for children that drive
 * the same track.
 */
export function compose(children: Placed[]): Animation {
	return composeChildren(children, false);
}

/**
 * {@link compose}, or with `chained` the form for steps that follow each other:
 * a zero-length child is then over before a later child that starts at the same
 * time, which captures the value it left. Unchained, children that start
 * together all capture before any of them writes.
 */
export function composeChildren(
	children: Placed[],
	chained: boolean,
): Animation {
	const duration = children.reduce(
		(longest, child) =>
			Math.max(longest, child.start + child.animation.duration),
		0,
	);
	// A child that starts at `Infinity` (after an endless one) is never reached,
	// so it cannot define where a reduced run comes to rest.
	const restAt = children.reduce((latest, child) => {
		const rest = child.start + restTime(child.animation);
		return Number.isFinite(rest) ? Math.max(latest, rest) : latest;
	}, 0);
	const parts: Parts = { children, chained };
	// Built on first use: a composite nested in another never needs its own.
	let schedule: Schedule | undefined;
	const composite: Animation = {
		duration,
		restAt,
		begin() {
			schedule ??= createSchedule(parts);
			schedule.arm();
		},
		restore: () => schedule?.rewind(),
		seek(t) {
			schedule ??= createSchedule(parts);
			schedule.seek(sampleTime(t, duration, restAt));
		},
		abort: () => schedule?.abort(),
	};
	partsOf.set(composite, parts);
	return withEntries(composite, () => schedule?.entries() ?? []);
}
