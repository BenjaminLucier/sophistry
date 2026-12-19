/**
 * Float-exact snapping to a step grid, shared by tracks and the drag params.
 */

/** Digits after the decimal point of `value`'s shortest decimal form. */
export function decimalPlaces(value: number): number {
	const text = String(Math.abs(value));
	const exponent = /^(?:\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(text);
	if (exponent) {
		return Math.max(0, (exponent[1]?.length ?? 0) - Number(exponent[2]));
	}
	return text.split(".")[1]?.length ?? 0;
}

/** `value` rounded to `places` decimals: the nearest double to that decimal. */
export function roundTo(value: number, places: number): number {
	if (!Number.isFinite(value) || places > 100) return value;
	return Number(value.toFixed(places));
}

/**
 * Snaps `value` to the nearest `from + k * step`, then rounds to the decimal
 * places of `step` and `from`, so the result is the nearest representable
 * number to the decimal it names (`-4 + 60 * 0.1` is `2`, not
 * `2.0000000000000004`). Steps are counted from `from`, so `from` itself is
 * always on the grid.
 *
 * @param value - The number to snap.
 * @param step - The grid spacing. A non-positive step returns `value` unchanged.
 * @param from - Where the grid starts.
 * @returns The snapped number.
 *
 * @category Interaction
 */
export function snapToStep(value: number, step: number, from = 0): number {
	if (!(step > 0) || !Number.isFinite(value)) return value;
	return gridPoint(Math.round((value - from) / step), step, from);
}

/** The `index`-th point of the grid `from + k * step`, without float noise. */
export function gridPoint(index: number, step: number, from: number): number {
	const places = Math.max(decimalPlaces(step), decimalPlaces(from));
	return roundTo(from + index * step, places);
}
