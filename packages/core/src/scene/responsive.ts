/**
 * Values that depend on the stage's width: a plain value, or a map from
 * breakpoints to values.
 */

/**
 * A value that depends on the stage's width: `base` applies at any width,
 * and each numeric key adds a value from that width up, in CSS pixels of the
 * stage as it is rendered (as `min-width` media queries, the narrowest
 * first). A plain value applies at every width.
 *
 * ```ts
 * const direction: Responsive<"row" | "column"> = { base: "column", 600: "row" };
 * ```
 *
 * @category Stage & cameras
 */
export type Responsive<T> =
	T | ({ base?: T } & { readonly [minWidth: number]: T });

const BREAKPOINT_KEY = /^\d+(?:\.\d+)?$/;

/** Whether a value is a breakpoint map: an object whose keys are `base` or widths. */
export function isResponsive(value: unknown): value is Record<string, unknown> {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return false;
	}
	const keys = Object.keys(value);
	return (
		keys.length > 0 && keys.every((k) => k === "base" || BREAKPOINT_KEY.test(k))
	);
}

/** The widths a value has breakpoints at, in CSS pixels (none for a plain value). */
export function responsiveBreakpoints(value: unknown): number[] {
	if (!isResponsive(value)) return [];
	return Object.keys(value)
		.filter((key) => key !== "base")
		.map(Number.parseFloat);
}

/** Whether two responsive values are equal: the same value, or breakpoint maps with equal keys and values. */
export function sameResponsive(a: unknown, b: unknown): boolean {
	if (Object.is(a, b)) return true;
	if (
		typeof a !== "object" ||
		typeof b !== "object" ||
		a === null ||
		b === null
	) {
		return false;
	}
	const left = a as Record<string, unknown>;
	const right = b as Record<string, unknown>;
	const keys = Object.keys(left);
	return (
		keys.length === Object.keys(right).length &&
		keys.every((key) => left[key] === right[key])
	);
}

/**
 * The value at a stage width: the `base` value, replaced by the value of the
 * largest breakpoint at or below `width`. A plain value is itself. Undefined
 * when `width` is below every breakpoint and there is no `base`.
 *
 * @example
 * ```ts
 * import { resolveResponsive } from "@sophistry/core";
 *
 * const columns = resolveResponsive({ base: 1, 600: 2, 1000: 3 }, 640); // 2
 * ```
 *
 * @param value - A plain value or a breakpoint map.
 * @param width - The stage's rendered width in CSS pixels (`scene.width`).
 * @returns The value in force at that width.
 * @category Stage & cameras
 */
export function resolveResponsive<T>(
	value: Responsive<T>,
	width: number,
): T | undefined {
	if (!isResponsive(value)) return value as T;
	let picked = value.base as T | undefined;
	let at = Number.NEGATIVE_INFINITY;
	for (const [bound, candidate] of Object.entries(value)) {
		if (bound === "base") continue;
		const from = Number.parseFloat(bound);
		if (from <= width && from > at) {
			at = from;
			picked = candidate as T;
		}
	}
	return picked;
}
