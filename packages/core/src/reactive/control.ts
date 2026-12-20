/**
 * Framework-independent state for binding a number track to a page control:
 * the derived range, step, stop index and slider position `useTrackControl`
 * exposes in each binding.
 */

import type { NumberConstraint, TrackScale } from "./constraint.js";
import type { Readable } from "./readable.js";
import type { Track } from "./track.js";
import { constraintOf } from "./track.js";

/** The constraint-derived fields of a track control at one value. */
export interface TrackControlState {
	/** Low end of the range, or `0` for a stops track; undefined when unbounded. */
	min: number | undefined;
	/** High end of the range, or the last stop index; undefined when unbounded. */
	max: number | undefined;
	/** Input step: the track's step, `1` for stops, or `"any"` for continuous/log. */
	step: number | "any";
	/** The constraint's scale. */
	scale: TrackScale;
	/** The stops, when the track has them. */
	stops: readonly number[] | undefined;
	/** Nearest stop index, or `-1` without stops. */
	index: number;
	/** Value's place along the range, 0..1. */
	position: number;
}

/** Derives a track control's displayed state from its resolved constraint fields. */
export function trackControlState(
	constraint: NumberConstraint | undefined,
	value: number,
	range: readonly [number, number] | undefined,
	stepSize: number | undefined,
	stops: readonly number[] | undefined,
): TrackControlState {
	const scale = constraint?.scale ?? "linear";
	return {
		min: stops ? 0 : range?.[0],
		max: stops ? stops.length - 1 : range?.[1],
		step: stops ? 1 : scale === "log" ? "any" : (stepSize ?? "any"),
		scale,
		stops,
		index: constraint ? constraint.stopIndex(value) : -1,
		position: constraint ? constraint.position(value) : 0,
	};
}

/** The stop value a control's `setIndex` should write, or undefined without stops. */
export function controlStopAt(
	stops: readonly number[] | undefined,
	at: number,
): number | undefined {
	if (!stops || stops.length === 0) return undefined;
	const index = Math.min(stops.length - 1, Math.max(0, Math.round(at)));
	return stops[index];
}

/** The value a control's `setPosition` should write. */
export function controlValueAt(
	constraint: NumberConstraint | undefined,
	at: number,
): number {
	return constraint ? constraint.valueAt(at) : at;
}

const NO_CONSTRAINT_FIELD: Readable<undefined> = {
	peek: () => undefined,
	subscribe: () => () => {},
};

/** A number track's resolved constraint and the fields a control follows. */
export interface TrackControlSources {
	readonly constraint: NumberConstraint | undefined;
	readonly range: Readable<readonly [number, number] | undefined>;
	readonly step: Readable<number | undefined>;
	readonly stops: Readable<readonly number[] | undefined>;
}

/** Resolves a number track's constraint and its optional fields to Readables. */
export function trackControlSources(
	source: Track<number> & { readonly constraint?: NumberConstraint },
): TrackControlSources {
	const constraint = constraintOf(source) as NumberConstraint | undefined;
	return {
		constraint,
		range: constraint?.range ?? NO_CONSTRAINT_FIELD,
		step: constraint?.step ?? NO_CONSTRAINT_FIELD,
		stops: constraint?.stops ?? NO_CONSTRAINT_FIELD,
	};
}
