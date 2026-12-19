import { expect, test } from "@playwright/test";
import { FIXTURES, frames } from "./helpers";

/**
 * A real, unmocked `MathTex` (fonts, KaTeX layout and outline extraction all
 * run for real) must reach the canvas. Unit tests mock `latexOutline`, and a
 * stage whose only node is still typesetting once painted nothing at all, so
 * this is the check that the async path ends in pixels.
 */
test("MathTex paints its formula in the stage's canvas", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(String(e)));
	page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
	await page.goto(`${FIXTURES}/?s=math`);
	await page.waitForFunction(() => window.__t.typeset === true);
	await frames(page, 5);

	const red = () =>
		page.evaluate(() => {
			const canvas = document.querySelector("canvas") as HTMLCanvasElement;
			const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
			const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
			let hits = 0;
			for (let i = 0; i < data.length; i += 4) {
				if (data[i] > 200 && data[i + 1] < 60 && data[i + 2] < 60) hits++;
			}
			return hits;
		});
	// A formula is hundreds of glyph pixels; a stray anti-aliased dot is not.
	await expect.poll(red).toBeGreaterThan(300);
	expect(errors).toEqual([]);
});

/**
 * `\\textcolor` reaches each glyph it wraps and no other: the colour is read
 * back per glyph from KaTeX's real DOM, so a glyph next to a coloured one must
 * not take its colour.
 */
test.describe("theme roles in a formula", () => {
	const parts = (page: import("@playwright/test").Page, tex: string) =>
		page.evaluate((source) => window.__t.typesetParts(source), tex);
	const pairs = (list: { char: string | null; color: string | null }[]) =>
		list.map((part) => `${part.char}:${part.color ?? "-"}`);

	test.beforeEach(async ({ page }) => {
		await page.goto(`${FIXTURES}/?s=math`);
		await page.waitForFunction(() => window.__t.typeset === true);
	});

	test("colours only the glyph a \\textcolor wraps", async ({ page }) => {
		const list = await parts(
			page,
			String.raw`E = \textcolor{highlight}{m}c^2 - \textcolor{series2}{k} + \textcolor{red}{r}`,
		);
		expect(pairs(list)).toEqual([
			"E:-",
			"=:-",
			"m:highlight",
			"c:-",
			"2:-",
			"\u2212:-",
			"k:series2",
			"+:-",
			"r:rgb(255, 0, 0)",
		]);
	});

	test("\\color runs to the end of its group", async ({ page }) => {
		const list = await parts(page, String.raw`a {b \color{series2} c d} e`);
		expect(pairs(list)).toEqual([
			"a:-",
			"b:-",
			"c:series2",
			"d:series2",
			"e:-",
		]);
	});

	test("nested colours restore the outer one", async ({ page }) => {
		const list = await parts(
			page,
			String.raw`\textcolor{highlight}{a\textcolor{series1}{b}c}d`,
		);
		expect(pairs(list)).toEqual([
			"a:highlight",
			"b:series1",
			"c:highlight",
			"d:-",
		]);
	});
});
