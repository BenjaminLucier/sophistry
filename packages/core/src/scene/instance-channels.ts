/**
 * Channel columns and value helpers of the instance bank: channel kinds and
 * layouts, colour and point parsing, and per-column target, current and
 * motion operations.
 */

import { toCss, tryParseColor } from "../color/parse.js";
import type { Color } from "../color/types.js";
import { isColorRole } from "../themes/roles.js";

/**
 * How a channel's values are stored: `number` (one float), `point` (two),
 * `color` (four: RGBA, alpha 0..1), or `discrete` (kept as is, switched at
 * the start of a move).
 *
 * @internal
 */
export type ChannelKind = "number" | "point" | "color" | "discrete";

/** A colour component's channel layout: red, green, blue, alpha. */
export const COLOR_WIDTH = 4;

/** Each channel kind's float count per slot. */
const WIDTHS: Record<ChannelKind, number> = {
	number: 1,
	point: 2,
	color: COLOR_WIDTH,
	discrete: 0,
};

/** Marker for "this channel has no value for the item" in value callbacks. */
export const NO_VALUE: unique symbol = Symbol("no value");

/** Parsed colours by string, shared by every bank (bounded). */
const parsedColors = new Map<string, Color | null>();

/** A colour value parsed once per distinct string; null for `"none"`, unparsable or absent. */
export function parseColorValue(value: unknown): Color | null {
	if (value === undefined || value === null) return null;
	if (typeof value !== "string") {
		const color = value as Color;
		return typeof color.r === "number" ? color : null;
	}
	if (value === "none" || value === "") return null;
	let parsed = parsedColors.get(value);
	if (parsed === undefined) {
		parsed = tryParseColor(value);
		if (parsedColors.size > 4096) parsedColors.clear();
		parsedColors.set(value, parsed);
	}
	return parsed;
}

/** Whether `value` reads as a colour: a parsable string, a `Color` object or a role. */
function isColorValue(value: unknown): boolean {
	if (typeof value === "string") return parseColorValue(value) !== null;
	return (
		isColorRole(value) ||
		(typeof value === "object" &&
			value !== null &&
			typeof (value as Color).r === "number" &&
			typeof (value as Color).g === "number" &&
			typeof (value as Color).b === "number")
	);
}

/** Whether `value` is an `{x, y}` point. */
export function isPointValue(
	value: unknown,
): value is { x: number; y: number } {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as { x?: unknown }).x === "number" &&
		typeof (value as { y?: unknown }).y === "number"
	);
}

/**
 * The kind a channel's first defined value implies. A string that is a
 * colour is a colour; other strings (and objects that are neither points nor
 * colours) are discrete.
 *
 * @internal
 */
export function channelKindOf(value: unknown): ChannelKind {
	if (typeof value === "number") return "number";
	if (isPointValue(value)) return "point";
	if (isColorValue(value)) return "color";
	return "discrete";
}

/**
 * One channel's columns. `from` and `velocity` are made the first time
 * anything moves: a bank whose changes are all instant never allocates them.
 *
 * @internal
 */
export class ChannelColumn {
	readonly key: string;
	/** Bit of this channel in the masks `advance` reports (0 past 31 channels: all bits). */
	readonly bit: number;
	kind: ChannelKind | null = null;
	width = 0;
	/** Drawn values, `width` per slot. */
	current: Float64Array = new Float64Array(0);
	/** Resolved targets, `width` per slot. */
	to: Float64Array = new Float64Array(0);
	/** Segment start values; null until something moves. */
	from: Float64Array | null = null;
	/** Segment start velocities; null until something moves. */
	velocity: Float64Array | null = null;
	/** Raw target per slot, exactly as the channel returned it. */
	targets: unknown[] = [];
	/** Discrete channels: the value drawn now. */
	values: unknown[] = [];

	constructor(key: string, index: number) {
		this.key = key;
		this.bit = index < 31 ? 1 << index : -1;
	}

	/** Fixes the kind on the first defined value (later values must agree). */
	settleKind(value: unknown): void {
		if (this.kind !== null || value === undefined) return;
		this.kind = channelKindOf(value);
		this.width = WIDTHS[this.kind];
	}
}

/**
 * One channel's value for an item (`NO_VALUE` when the channel does not
 * cover it, which keeps the item's previous value).
 *
 * @internal
 */
export type ChannelTarget = (item: unknown, index: number) => unknown;

/** Whether a slot's drawn values differ from its targets. */
export function differs(channel: ChannelColumn, slot: number): boolean {
	const at = slot * channel.width;
	// Two invisible colours are the same whatever their RGB.
	if (
		channel.kind === "color" &&
		channel.current[at + 3] === 0 &&
		channel.to[at + 3] === 0
	)
		return false;
	for (let k = 0; k < channel.width; k++) {
		const a = channel.current[at + k];
		const b = channel.to[at + k];
		if (a !== b && !(Number.isNaN(a) && Number.isNaN(b))) return true;
	}
	return false;
}

/** Whether two raw channel values are the same (points and colours by content). */
export function sameValue(a: unknown, b: unknown): boolean {
	if (Object.is(a, b)) return true;
	if (isPointValue(a) && isPointValue(b)) return a.x === b.x && a.y === b.y;
	if (typeof a === "object" && typeof b === "object" && a && b) {
		const p = a as Color;
		const q = b as Color;
		return (
			typeof p.r === "number" &&
			p.r === q.r &&
			p.g === q.g &&
			p.b === q.b &&
			p.a === q.a
		);
	}
	return false;
}

/** Copies a slot's targets into its drawn values. */
export function copyTargetToCurrent(
	channel: ChannelColumn,
	slot: number,
): void {
	if (channel.kind === "discrete") {
		channel.values[slot] = channel.targets[slot];
		return;
	}
	const at = slot * channel.width;
	for (let k = 0; k < channel.width; k++)
		channel.current[at + k] = channel.to[at + k];
}

/**
 * Before a colour moves: an end without a colour (NaN red) takes the other
 * end's RGB, so a fade to or from `"none"` only changes alpha.
 */
export function fillColorEnds(
	current: Float64Array,
	to: Float64Array,
	at: number,
): void {
	const currentNone = Number.isNaN(current[at]);
	const targetNone = Number.isNaN(to[at]);
	if (currentNone && !targetNone) {
		current[at] = to[at];
		current[at + 1] = to[at + 1];
		current[at + 2] = to[at + 2];
		current[at + 3] = 0;
	} else if (targetNone && !currentNone) {
		to[at] = current[at];
		to[at + 1] = current[at + 1];
		to[at + 2] = current[at + 2];
	}
}

/** RGBA floats at `at` as a CSS colour; `"none"` when there is no colour. */
export function formatColor(values: Float64Array, at: number): string {
	if (Number.isNaN(values[at])) return "none";
	return toCss({
		r: values[at],
		g: values[at + 1],
		b: values[at + 2],
		a: values[at + 3],
	});
}

/** Grows a column to hold `size` slots, keeping its contents. */
export function resizeColumn(channel: ChannelColumn, size: number): void {
	const length = size * channel.width;
	if (channel.current.length >= length) return;
	const grow = (array: Float64Array) => {
		const next = new Float64Array(length);
		next.set(array.subarray(0, Math.min(array.length, length)));
		return next;
	};
	channel.current = grow(channel.current);
	channel.to = grow(channel.to);
	if (channel.from) channel.from = grow(channel.from);
	if (channel.velocity) channel.velocity = grow(channel.velocity);
}

/** Makes a column's `from` and `velocity` the first time anything moves. */
export function ensureMotionColumns(
	channel: ChannelColumn,
	size: number,
): void {
	const length = Math.max(size * channel.width, channel.current.length);
	if (!channel.from || channel.from.length < length) {
		const from = new Float64Array(length);
		if (channel.from) from.set(channel.from);
		channel.from = from;
	}
	if (!channel.velocity || channel.velocity.length < length) {
		const velocity = new Float64Array(length);
		if (channel.velocity) velocity.set(channel.velocity);
		channel.velocity = velocity;
	}
}

/** A column in the new slot order (`sources[s]`: old slot, or -1 for new). */
export function permuteColumn(
	channel: ChannelColumn,
	sources: readonly number[],
): void {
	const size = sources.length;
	const targets = new Array<unknown>(size);
	const values = new Array<unknown>(size);
	for (let slot = 0; slot < size; slot++) {
		const old = sources[slot];
		if (old < 0) continue;
		targets[slot] = channel.targets[old];
		values[slot] = channel.values[old];
	}
	channel.targets = targets;
	channel.values = values;
	const width = channel.width;
	if (width === 0) return;
	const take = (array: Float64Array) => {
		const next = new Float64Array(size * width);
		for (let slot = 0; slot < size; slot++) {
			const old = sources[slot];
			if (old < 0) continue;
			for (let k = 0; k < width; k++)
				next[slot * width + k] = array[old * width + k];
		}
		return next;
	};
	channel.current = take(channel.current);
	channel.to = take(channel.to);
	if (channel.from) channel.from = take(channel.from);
	if (channel.velocity) channel.velocity = take(channel.velocity);
}

/** The error for a value of the wrong shape for its channel. */
export function kindMismatch(channel: ChannelColumn, value: unknown): Error {
	return new TypeError(
		`instances: channel "${channel.key}" holds ${channel.kind} values, but an item gave ${JSON.stringify(value)}.`,
	);
}
