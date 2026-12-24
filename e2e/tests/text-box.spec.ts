import { expect, type Page, test } from "@playwright/test";
import { FIXTURES } from "./helpers";

/**
 * The box a text reports against the pixels it paints. The canvas places a
 * line by its font's own lines, so only a browser can tell whether the two
 * agree.
 */

interface Rows {
	top: number;
	bottom: number;
}

const look = (page: Page, props: object, beside = false) =>
	page.evaluate(([given, by]) => window.__t.look(given, by), [
		props,
		beside,
	] as const) as Promise<{ ink: Rows; box: Rows }>;

const LETTERS = ["x", "y", "H", "1,024"];
const PLACED = [
	{ anchor: "top" },
	{ anchor: "center" },
	{ anchor: "bottom" },
	{ baseline: "alphabetic" },
	{ baseline: "hanging" },
];

for (const yUp of [true, false]) {
	test.describe(`a line of text, y ${yUp ? "up" : "down"}`, () => {
		test.beforeEach(async ({ page }) => {
			await page.goto(`${FIXTURES}/?s=text-box${yUp ? "" : "&yUp=0"}`);
			await page.waitForFunction(() => window.__t.look !== undefined);
		});

		test("is painted inside its box, by every anchor", async ({ page }) => {
			for (const placed of PLACED) {
				for (const text of LETTERS) {
					for (const extra of [{}, { text: `${text}\n${text}` }]) {
						const props = { text, ...placed, ...extra };
						const name = JSON.stringify(props);
						const { ink, box } = await look(page, props);
						expect(ink.top, name).toBeGreaterThanOrEqual(box.top - 1);
						expect(ink.bottom, name).toBeLessThanOrEqual(box.bottom + 1);
					}
				}
			}
		});

		test("has its box on the position, by every anchor", async ({ page }) => {
			const middle = 200;
			for (const text of LETTERS) {
				const top = await look(page, { text, anchor: "top" });
				expect(top.box.top, text).toBeCloseTo(middle, 3);
				const center = await look(page, { text, anchor: "center" });
				const { box } = center;
				expect((box.top + box.bottom) / 2, text).toBeCloseTo(middle, 0);
				const bottom = await look(page, { text, anchor: "bottom" });
				expect(bottom.box.bottom, text).toBeCloseTo(middle, 3);
			}
		});
	});
}

test("a label keeps its baseline when its letters change", async ({ page }) => {
	await page.goto(`${FIXTURES}/?s=text-box`);
	await page.waitForFunction(() => window.__t.look !== undefined);
	for (const placed of PLACED) {
		// `x` and `H` stand on the baseline.
		const low = await look(page, { text: "x", ...placed });
		const tall = await look(page, { text: "H", ...placed });
		expect(tall.ink.bottom).toBe(low.ink.bottom);
		expect(tall.box).toEqual(low.box);
	}
	// Placed by its box, under a rule.
	const low = await look(page, { text: "x" }, true);
	const tall = await look(page, { text: "H" }, true);
	const deep = await look(page, { text: "Hy" }, true);
	expect(tall.ink.bottom).toBe(low.ink.bottom);
	expect(deep.ink.top).toBe(tall.ink.top);
});

test("a rule through a line does not move the line", async ({ page }) => {
	await page.goto(`${FIXTURES}/?s=text-box`);
	await page.waitForFunction(() => window.__t.look !== undefined);
	for (const placed of PLACED) {
		for (const text of ["H", "x"]) {
			const plain = await look(page, { text, ...placed });
			const name = JSON.stringify({ text, ...placed });
			// Within a row: some browsers report a font's lines in whole pixels.
			const near = (row: number, other: number) =>
				expect(Math.abs(row - other), name).toBeLessThanOrEqual(1);
			const ruled = await look(page, { text, ...placed, strikethrough: true });
			near(ruled.ink.top, plain.ink.top);
			near(ruled.ink.bottom, plain.ink.bottom);
			const under = await look(page, { text, ...placed, underline: true });
			near(under.ink.top, plain.ink.top);
			expect(ruled.box, name).toEqual(plain.box);
			expect(under.box, name).toEqual(plain.box);
		}
	}
});

for (const yUp of [true, false]) {
	test(`keepInside keeps an accent in view, y ${yUp ? "up" : "down"}`, async ({
		page,
	}) => {
		await page.goto(`${FIXTURES}/?s=text-box${yUp ? "" : "&yUp=0"}`);
		await page.waitForFunction(() => window.__t.look !== undefined);
		const height = (rows: Rows) => rows.bottom - rows.top;
		const free = await look(page, { text: "É" });
		const edge = { text: "É", y: yUp ? 4 : -4, keepInside: true };
		for (const extra of [{}, { underline: true }, { anchor: "top" }]) {
			const kept = await look(page, { ...edge, ...extra });
			const rule = "underline" in extra;
			const whole = rule ? await look(page, { text: "É", ...extra }) : free;
			// One row for how the edge of a glyph falls on the pixels.
			expect(height(kept.ink)).toBeGreaterThanOrEqual(height(whole.ink) - 1);
		}
	});
}
