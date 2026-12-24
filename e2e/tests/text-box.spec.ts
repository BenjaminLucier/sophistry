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
