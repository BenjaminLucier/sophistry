import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { labelBox, measureLabel } from "./metrics.js";

const base = {
	fontFamily: "sans-serif",
	fontWeight: 500,
	italic: false,
	letterSpacing: 0,
};

describe("measureLabel is unit-agnostic", () => {
	it("scales linearly with font size, so scene-unit sizes measure like pixel ones", () => {
		const big = measureLabel("Hello", { ...base, fontSize: 64 });
		const small = measureLabel("Hello", { ...base, fontSize: 0.5 });
		const k = 0.5 / 64;
		expect(small.width).toBeCloseTo(big.width * k, 9);
		expect(small.ascent).toBeCloseTo(big.ascent * k, 9);
		expect(small.descent).toBeCloseTo(big.descent * k, 9);
	});

	it("letter spacing is in the same unit as the font size", () => {
		const plain = measureLabel("abcd", { ...base, fontSize: 2 });
		const spaced = measureLabel("abcd", {
			...base,
			fontSize: 2,
			letterSpacing: 0.25,
		});
		expect(spaced.width - plain.width).toBeCloseTo(4 * 0.25, 9);
	});

	it("is zero for empty text and non-positive sizes", () => {
		expect(measureLabel("", { ...base, fontSize: 1 }).width).toBe(0);
		expect(measureLabel("x", { ...base, fontSize: 0 }).width).toBe(0);
	});

	it("labelBox scales with the size too", () => {
		const a = labelBox("Hi", {
			...base,
			fontSize: 1,
			align: "center",
			baseline: "middle",
		});
		const b = labelBox("Hi", {
			...base,
			fontSize: 3,
			align: "center",
			baseline: "middle",
		});
		expect(b.maxX).toBeCloseTo(a.maxX * 3, 9);
		expect(b.maxY).toBeCloseTo(a.maxY * 3, 9);
	});
});

describe("labelBox is the line the canvas draws in", () => {
	/** Each `textBaseline`, in ems above the alphabetic one. */
	const LINES = {
		top: 0.75,
		hanging: 0.7,
		middle: 0.25,
		alphabetic: 0,
		ideographic: -0.2,
		bottom: -0.25,
	} as const;
	const INK: Record<string, [number, number]> = {
		x: [0.5, 0],
		y: [0.5, 0.2],
		H: [0.7, 0],
		É: [0.95, 0],
	};
	let metrics: typeof import("./metrics.js");

	/** A context whose font has the lines above, as a browser reports them. */
	class FakeContext {
		font = "";
		letterSpacing = "0px";
		textBaseline: keyof typeof LINES = "alphabetic";
		measureText(text: string) {
			const size = Number(/([\d.]+)px/.exec(this.font)?.[1]);
			const line = LINES[this.textBaseline];
			const [ascent, descent] = INK[text] ?? [0, 0];
			return {
				width: text.length * 0.5 * size,
				actualBoundingBoxAscent: (ascent - line) * size,
				actualBoundingBoxDescent: (descent + line) * size,
				fontBoundingBoxAscent: (0.9 - line) * size,
				fontBoundingBoxDescent: (0.3 + line) * size,
			};
		}
	}

	beforeEach(async () => {
		const canvas = { getContext: () => new FakeContext() };
		vi.stubGlobal("document", { createElement: () => canvas });
		vi.resetModules();
		metrics = await import("./metrics.js");
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	const box = (text: string, baseline: CanvasTextBaseline, yUp = true) =>
		metrics.labelBox(
			text,
			{ ...base, fontSize: 2, align: "left", baseline },
			yUp,
		);

	it("runs from the font's top line to its bottom one, for every baseline", () => {
		for (const [baseline, line] of Object.entries(LINES)) {
			const { minY, maxY } = box("x", baseline as CanvasTextBaseline);
			expect(maxY, baseline).toBeCloseTo((LINES.top - line) * 2, 9);
			expect(minY, baseline).toBeCloseTo((LINES.bottom - line) * 2, 9);
		}
	});

	it("is the same height and place whatever the letters", () => {
		for (const baseline of Object.keys(LINES) as CanvasTextBaseline[]) {
			for (const letters of ["y", "H"]) {
				expect(box(letters, baseline), letters).toEqual(box("x", baseline));
			}
		}
	});

	it("keeps the anchor's side on a y-down view", () => {
		const below = box("x", "top", false);
		expect(below.minY).toBeCloseTo(0, 9);
		expect(below.maxY).toBeCloseTo(2, 9);
		const above = box("x", "bottom", false);
		expect(above.minY).toBeCloseTo(-2, 9);
		expect(above.maxY).toBeCloseTo(0, 9);
	});

	it("grows only for ink that reaches past the line, with inkedLabelBox", () => {
		for (const baseline of Object.keys(LINES) as CanvasTextBaseline[]) {
			const style = { ...base, fontSize: 2, align: "left", baseline } as const;
			for (const yUp of [true, false]) {
				for (const letters of ["x", "y", "H"]) {
					expect(metrics.inkedLabelBox(letters, style, yUp)).toEqual(
						box(letters, baseline, yUp),
					);
				}
				const line = box("É", baseline, yUp);
				const inked = metrics.inkedLabelBox("É", style, yUp);
				const reach = (0.95 - LINES.top) * 2;
				const top = yUp ? inked.maxY - line.maxY : line.minY - inked.minY;
				const rest = yUp ? inked.minY - line.minY : line.maxY - inked.maxY;
				expect(top).toBeCloseTo(reach, 9);
				expect(rest).toBeCloseTo(0, 9);
			}
		}
	});

	it("measures ink with measureLabel still", () => {
		const { ascent, descent } = metrics.measureLabel("y", {
			...base,
			fontSize: 2,
		});
		expect(ascent).toBeCloseTo(1, 9);
		expect(descent).toBeCloseTo(0.4, 9);
	});
});
