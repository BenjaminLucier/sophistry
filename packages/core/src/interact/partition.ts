/**
 * Partitions: a list of shares that always sums to a total (a probability
 * vector, a budget split). `movePartition` is the pure move of one divider;
 * `partition` wires it to a `Track` so a drag or an arrow key moves mass
 * between two neighbouring shares and nothing else.
 */

import type { Readable, Track } from "../reactive/index.js";
import { decimalPlaces, roundTo, snapToStep } from "../reactive/snap.js";
import type { Animatable } from "../tween/target.js";

/**
 * What every move of a partition keeps true.
 *
 * @category Interaction
 */
export interface PartitionOptions {
	/**
	 * What the shares sum to.
	 * @default 1
	 */
	total?: number;
	/**
	 * Snap each divider to a multiple of this (counted from zero, float-exact:
	 * a step of `0.05` gives `0.15`, not `0.15000000000000002`). Also the
	 * arrow-key step of a divider. Without it dividers move freely and a key
	 * press moves a twentieth of the total.
	 */
	step?: number;
	/**
	 * The least any share may hold.
	 * @default 0
	 */
	min?: number;
}

/** The sum of `values`, left to right. */
function sumOf(values: readonly number[]): number {
	let sum = 0;
	for (const value of values) sum += value;
	return sum;
}

/** The largest grid point at or below `value`, and the smallest at or above it. */
function gridAround(value: number, step: number): [number, number] {
	const snapped = snapToStep(value, step);
	if (snapped === value) return [snapped, snapped];
	if (snapped < value) return [snapped, snapToStep(snapped + step, step)];
	return [snapToStep(snapped - step, step), snapped];
}

/**
 * Moves the divider between `values[dividerIndex]` and `values[dividerIndex + 1]`
 * by `delta`, handing mass from one of those two shares to the other. Every
 * other share is untouched, so the sum is kept and no share crosses `min`.
 *
 * With a `step` the divider (the running total up to and including the left
 * share) lands on a multiple of it, float-exact; the left share takes the
 * rounding remainder against the shares before it and the right share what is
 * left of the pair, so the pair's sum is exactly what it was. Without a `step`
 * the right share also absorbs any float error, so the whole list sums to
 * `total` to the last bit it can.
 *
 * A move past what `min` allows stops at the limit; a pair with no room (its
 * sum below `2 * min`) and an index out of range leave the values as they are.
 *
 * @example
 * ```ts
 * import { movePartition } from "@sophistry/core";
 *
 * movePartition([0.5, 0.3, 0.2], 0, 0.1, { step: 0.05 }); // [0.6, 0.2, 0.2]
 * movePartition([0.5, 0.3, 0.2], 1, 0.9, { step: 0.05 }); // [0.5, 0.5, 0]
 * ```
 *
 * @param values - The shares.
 * @param dividerIndex - Which divider: `i` sits between share `i` and share `i + 1`.
 * @param delta - How far to move it, in the shares' units; positive grows the left share.
 * @param options - Total, step and minimum share; see {@link PartitionOptions}.
 * @returns A new list; the input is not changed.
 *
 * @category Interaction
 */
export function movePartition(
	values: readonly number[],
	dividerIndex: number,
	delta: number,
	options: PartitionOptions = {},
): number[] {
	const out = [...values];
	const i = dividerIndex;
	if (!Number.isInteger(i) || i < 0 || i + 1 >= values.length) return out;
	if (!Number.isFinite(delta)) return out;
	const { step } = options;
	const min = options.min ?? 0;
	const total = options.total ?? 1;
	const gridded = step !== undefined && step > 0;
	const places = gridded
		? Math.min(
				12,
				Math.max(
					decimalPlaces(step),
					decimalPlaces(min),
					decimalPlaces(total),
					...values.map((value) => Math.min(decimalPlaces(value), 12)),
				),
			)
		: 12;
	const left = values[i] as number;
	const right = values[i + 1] as number;
	const before = gridded
		? roundTo(sumOf(values.slice(0, i)), places)
		: sumOf(values.slice(0, i));
	const pair = gridded ? roundTo(left + right, places) : left + right;
	if (pair < 2 * min) return out;

	// The divider's own coordinate: the running total up to the left share.
	const low = before + min;
	const high = before + pair - min;
	let divider = before + left + delta;
	if (gridded) {
		divider = snapToStep(divider, step);
		if (divider < low) divider = Math.min(gridAround(low, step)[1], high);
		if (divider > high) divider = Math.max(gridAround(high, step)[0], low);
	}
	divider = Math.min(high, Math.max(low, divider));

	let nextLeft = divider - before;
	if (gridded) nextLeft = roundTo(nextLeft, places);
	let nextRight = pair - nextLeft;
	if (gridded) nextRight = roundTo(nextRight, places);
	out[i] = nextLeft;
	out[i + 1] = nextRight;

	if (!gridded) {
		// Float error left in the sum goes to the right share, which may nudge it
		// by an ulp but never by enough to matter to `min`.
		for (let attempt = 0; attempt < 3; attempt++) {
			const drift = total - sumOf(out);
			if (drift === 0 || Math.abs(drift) > 1e-9 * Math.max(1, Math.abs(total)))
				break;
			out[i + 1] = (out[i + 1] as number) + drift;
		}
	}
	return out;
}

/**
 * A partition made of a track: the shares, the dividers between them, and the
 * moves that keep them summing to the total.
 *
 * @category Interaction
 */
export interface Partition {
	/** The shares, as written to by every move. */
	readonly values: Track<number[]>;
	/** What the shares sum to. */
	readonly total: number;
	/** The divider snap and arrow-key step, if any. */
	readonly step: number | undefined;
	/** The least any share may hold. */
	readonly min: number;
	/** The number of dividers: one fewer than the shares. */
	readonly dividerCount: number;
	/**
	 * Divider `index` as a value: the running total up to the share on its left,
	 * between `0` and `total`. Writing it moves mass between that share and the
	 * next (the position is snapped and held to `min`); dragging it with a
	 * `scalarParam` over `[0, total]` is a divider handle.
	 */
	divider(index: number): Animatable<number>;
	/** Moves divider `index` by `delta`; see {@link movePartition}. */
	move(index: number, delta: number): void;
}

/**
 * Makes `values` a partition: a track of shares kept at a fixed sum. If the
 * track does not sum to `total` it is scaled to, so the invariant holds from
 * the first read. Moves go through {@link movePartition}, so the sum, `min`
 * and `step` hold however the shares are written by a divider.
 *
 * @example
 * ```ts
 * import { partition, track } from "@sophistry/core";
 *
 * const shares = track([0.5, 0.3, 0.2]);
 * const parts = partition(shares, { step: 0.05 });
 * parts.move(0, 0.1);
 * shares.peek(); // [0.6, 0.2, 0.2]
 * parts.divider(1).peek(); // 0.8
 * ```
 *
 * @param values - The shares. Writes to the track by anything else are the caller's to keep valid.
 * @param options - Total, step and minimum share; see {@link PartitionOptions}.
 * @returns The {@link Partition}.
 *
 * @category Interaction
 */
export function partition(
	values: Track<number[]> & Readable<number[]>,
	options: PartitionOptions = {},
): Partition {
	const total = options.total ?? 1;
	const min = options.min ?? 0;
	const step =
		options.step !== undefined && options.step > 0 ? options.step : undefined;
	const settings: PartitionOptions = { total, min, step };

	const current = values.peek();
	const sum = sumOf(current);
	if (
		current.length > 0 &&
		Math.abs(sum - total) > 1e-9 * Math.max(1, Math.abs(total))
	) {
		const scaled = current.map((value) =>
			sum > 0 ? (value * total) / sum : total / current.length,
		);
		const last = scaled.length - 1;
		scaled[last] = (scaled[last] as number) + (total - sumOf(scaled));
		values.set(scaled);
	}

	const move = (index: number, delta: number): void => {
		const now = values.peek();
		const next = movePartition(now, index, delta, settings);
		if (next[index] !== now[index] || next[index + 1] !== now[index + 1])
			values.set(next);
	};
	const position = (index: number): number => {
		const now = values.peek();
		const places = step ? Math.min(12, decimalPlaces(step)) : 12;
		return roundTo(sumOf(now.slice(0, index + 1)), places);
	};

	return {
		values,
		total,
		step,
		min,
		get dividerCount() {
			return Math.max(0, values.peek().length - 1);
		},
		divider: (index) => ({
			peek: () => position(index),
			set: (value) => move(index, value - position(index)),
			step,
		}),
		move,
	};
}
