/**
 * Multiples of π in reduced form: the shared arithmetic and text/TeX
 * formatting behind `piMultipleLabel` (exact rationals from a polar axis) and
 * the `piMultiple` / `piMultipleTex` tick formatters (recovered from a value).
 */

/** A reduced multiple of π: `sign top π / bottom`, or `0`. */
export type PiMultiple = { sign: "" | "-"; top: number; bottom: number } | 0;

/** The largest denominator searched when recovering a small multiple of π from a value. */
const MAX_PI_DENOMINATOR = 12;
const PI_TOLERANCE = 1e-6;

/** Euclid, so that 6π/12 is written π/2 and 18π/12 is written 3π/2. */
function gcd(a: number, b: number): number {
	let x = Math.abs(Math.round(a));
	let y = Math.abs(Math.round(b));
	while (y > 0) {
		const remainder = x % y;
		x = y;
		y = remainder;
	}
	return x || 1;
}

/** Reduces an exact `numerator × π / denominator`, or null for invalid or zero-denominator inputs. */
export function piPartsFromRational(
	numerator: number,
	denominator: number,
): PiMultiple | null {
	if (
		!Number.isFinite(numerator) ||
		!Number.isFinite(denominator) ||
		Math.round(denominator) === 0
	) {
		return null;
	}
	const top = Math.abs(Math.round(numerator));
	const bottom = Math.abs(Math.round(denominator));
	if (top === 0) return 0;
	const divisor = gcd(top, bottom);
	return {
		sign: numerator * Math.round(denominator) < 0 ? "-" : "",
		top: top / divisor,
		bottom: bottom / divisor,
	};
}

/**
 * Recovers the nearest clean multiple of π from a value: `0` for zero, `null`
 * when it is not cleanly a small multiple (within `1e-6`) or not finite.
 */
export function piPartsOfValue(value: number): PiMultiple | null {
	if (!Number.isFinite(value)) return null;
	if (value === 0) return 0;
	const turns = value / Math.PI;

	let bestNumerator = Math.round(turns);
	let bestDenominator = 1;
	let bestError = Math.abs(turns - bestNumerator);
	for (let denominator = 2; denominator <= MAX_PI_DENOMINATOR; denominator++) {
		const numerator = Math.round(turns * denominator);
		const error = Math.abs(turns - numerator / denominator);
		if (error < bestError - 1e-9) {
			bestNumerator = numerator;
			bestDenominator = denominator;
			bestError = error;
		}
	}
	if (bestError > PI_TOLERANCE) return null;
	if (bestNumerator === 0) return 0;
	const top = Math.abs(bestNumerator);
	const divisor = gcd(top, bestDenominator);
	return {
		sign: bestNumerator < 0 ? "-" : "",
		top: top / divisor,
		bottom: bestDenominator / divisor,
	};
}

/** Formats a reduced multiple of π as plain text (`π/2`, `2π`) or TeX (`\frac{\pi}{2}`). */
export function formatPiMultiple(
	parts: PiMultiple,
	style: "label" | "tex",
): string {
	if (parts === 0) return "0";
	const coefficient = parts.top === 1 ? "" : String(parts.top);
	if (style === "label") {
		const denominator = parts.bottom === 1 ? "" : `/${parts.bottom}`;
		return `${parts.sign}${coefficient}π${denominator}`;
	}
	const pi = `${coefficient}\\pi`;
	return `${parts.sign}${parts.bottom === 1 ? pi : `\\frac{${pi}}{${parts.bottom}}`}`;
}
