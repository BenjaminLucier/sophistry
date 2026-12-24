/**
 * The statistics helpers over values of any size: a sample times a power of
 * two gives the same result times the matching power, although the squares of
 * its values are past what a number holds.
 */

import { random } from "@sophistry/core";
import { describe, expect, it } from "vitest";
import { normalizeValues, reduceValues, rollingValues } from "./aggregate.js";
import { distanceMatrix } from "./cluster.js";
import { histogramBins } from "./histogram.js";
import { loessBand, meanInterval, regression } from "./regression.js";
import { gaussianKde, violinProfile } from "./violin.js";

/** About 2e300, 3e-300 and 1e307. */
const UNITS = [2 ** 998, 2 ** -996, 2 ** 1020];

/** A seeded cloud with a trend: `x` in 0..1, `y` in about -1..3. */
function cloud(seed: number) {
	const draw = random(seed);
	const x = Array.from({ length: 12 + Math.floor(draw() * 60) }, () => draw());
	const y = x.map((at) => 2 * at + 2 * draw() - 1);
	return { x, y };
}

const times = (values: readonly number[], by: number) =>
	values.map((v) => v * by);

/** Every number in `value`, in order. */
const numbersIn = (value: unknown): number[] =>
	typeof value === "number"
		? [value]
		: Object.values(value as object).flatMap(numbersIn);

type Values = readonly number[];
const inUnits: Record<string, (x: Values, y: Values) => unknown> = {
	"a line fit": (x, y) => regression(x, y),
	"a cubic fit": (x, y) => regression(x, y, { degree: 3 }),
	"a fit past the data": (x, y) =>
		regression(x, y, { domain: [0, (x[0] as number) * 1.5] }),
	loess: (x, y) => loessBand(x, y, { iterations: 2 }),
	"a mean interval": (_, y) => {
		const { mean, low, high } = meanInterval(y);
		return [mean, low, high];
	},
	"a mean": (_, y) => reduceValues(y, "mean"),
	"a deviation": (_, y) => reduceValues(y, "deviation"),
	"a rolling mean": (_, y) => rollingValues(y),
	"distances between rows": (x, y) =>
		distanceMatrix(x.map((at, i) => [at, y[i] as number])),
	"histogram edges": (_, y) => histogramBins(y).edges,
	"where a density is sampled": (_, y) => gaussianKde(y).map((p) => p.x),
};
const unitless: Record<string, (x: Values, y: Values) => unknown> = {
	"a violin's widths": (_, y) => violinProfile(y)?.widths,
	"z-scores": (_, y) => normalizeValues(y, "deviation"),
	correlations: (x, y) => distanceMatrix([x, y, x.toReversed()], "correlation"),
	"histogram counts": (_, y) => histogramBins(y).counts,
};

describe.each(UNITS)("values in units of %s", (unit) => {
	const check = (
		of: (x: Values, y: Values) => unknown,
		resultUnit: number,
	): void => {
		for (let seed = 1; seed <= 20; seed++) {
			const { x, y } = cloud(seed);
			const plain = numbersIn(of(x, y));
			const scaled = numbersIn(of(times(x, unit), times(y, unit)));
			expect(plain.length).toBeGreaterThan(0);
			expect(scaled).toHaveLength(plain.length);
			scaled.forEach((value, i) => {
				expect(value / resultUnit).toBeCloseTo(plain[i] as number, 9);
			});
		}
	};

	it.each(Object.entries(inUnits))("scale %s", (_, of) => check(of, unit));
	it.each(Object.entries(unitless))("leave %s alone", (_, of) => check(of, 1));

	it("keep a density's area at 1", () => {
		const points = gaussianKde(times(cloud(3).y, unit), { samples: 200 });
		const step = (points[1]?.x ?? 0) - (points[0]?.x ?? 0);
		const area = points.reduce((sum, p) => sum + p.density * step, 0);
		expect(area).toBeCloseTo(1, 2);
	});
});

it("a correlation compares rows of very different sizes", () => {
	const row = [1, 4, 2, 8, 5];
	const [first] = distanceMatrix(
		[row, times(row, 1e200), times(row, -1e-200)],
		"correlation",
	);
	expect(first?.map((d) => Math.round(d * 1e9) / 1e9)).toEqual([0, 0, 2]);
});

it("a sample closer together than a density can show keeps a finite curve", () => {
	for (const p of gaussianKde([0, 1e-312, 2e-312]))
		expect(Number.isFinite(p.density)).toBe(true);
});
