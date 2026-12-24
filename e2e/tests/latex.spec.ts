import { expect, type Page, test } from "@playwright/test";
import type { latexHooks, PixelBox, Shown } from "../fixtures/latex";
import { FIXTURES } from "./helpers";

/**
 * Formula layout and boxes with KaTeX's real fonts and a real canvas. Glyph
 * positions come from the browser's own layout, so nothing here can run under
 * happy-dom.
 */

type Hooks = typeof latexHooks;

const FORMULAS: Record<string, string> = {
	fraction: String.raw`\frac{a+b}{c}`,
	"nested fraction": String.raw`\cfrac{1}{1+\cfrac{1}{x}}`,
	root: String.raw`\sqrt{x^2+1}`,
	"root with an index": String.raw`\sqrt[3]{\frac{p}{q}}`,
	"sum with limits": String.raw`\sum_{n=1}^{\infty}\frac{1}{n^2}`,
	integral: String.raw`\int_0^1 f(x)\,dx`,
	matrix: String.raw`\begin{pmatrix}a & b\\ c & d\end{pmatrix}`,
	"tall matrix": String.raw`\begin{bmatrix}1\\2\\3\\4\end{bmatrix}`,
	accents: String.raw`\hat{x}+\vec{v}+\tilde{n}+\overline{AB}`,
	"wide accents": String.raw`\widehat{xyz}+\overrightarrow{AB}`,
	"stretched delimiters": String.raw`\left(\frac{a}{\frac{b}{c}}\right]`,
	braces: String.raw`\left\{\begin{array}{l}a\\b\\c\end{array}\right.`,
	underbrace: String.raw`\underbrace{a+b+c}_{n}`,
	colours: String.raw`\textcolor{red}{x}+\textcolor{blue}{\frac{y}{2}}`,
	sizes: String.raw`\tiny a\normalsize b\Huge c`,
	descenders: String.raw`\mathit{gypq}`,
	alphabets: String.raw`\mathbf{W}+\mathbb{R}+\mathcal{L}+\mathfrak{g}`,
	period: ".",
};

const call = <K extends keyof Hooks>(
	page: Page,
	name: K,
	...args: Parameters<Hooks[K]>
) =>
	page.evaluate(([hook, values]) => window.__t.latex[hook](...values), [
		name as string,
		args as unknown[],
	] as const) as Promise<Awaited<ReturnType<Hooks[K]>>>;

test.beforeEach(async ({ page }) => {
	await page.goto(`${FIXTURES}/?s=latex`);
	await page.waitForFunction(() => window.__t?.latex !== undefined);
});

/**
 * Every side of the painted box is within `tolerance` device pixels of the
 * reported one: outward, so the box encloses the ink, and inward, so it is no
 * larger than the ink. An anti-aliased edge covers part of a pixel, which
 * alone puts the two up to one pixel apart.
 */
function expectTight(
	name: string,
	{ bounds, ink }: { bounds: PixelBox | null; ink: PixelBox | null },
	tolerance = 1.5,
) {
	expect(bounds, `${name}: bounds`).not.toBeNull();
	expect(ink, `${name}: ink`).not.toBeNull();
	for (const side of ["left", "top", "right", "bottom"] as const) {
		const gap = Math.abs((bounds as PixelBox)[side] - (ink as PixelBox)[side]);
		expect(gap, `${name}: ${side}`).toBeLessThanOrEqual(tolerance);
	}
}

for (const dpr of [1, 1.5, 2]) {
	test.describe(`bounds at ${dpr} device pixels per CSS pixel`, () => {
		test.use({ deviceScaleFactor: dpr });

		test("enclose the painted ink and no more", async ({ page }) => {
			for (const [name, tex] of Object.entries(FORMULAS)) {
				expectTight(name, await call(page, "boundsAndInk", { tex }));
			}
		});
	});
}

const VARIANTS: Record<string, Omit<Shown, "tex">> = {
	small: { fontSize: 0.35 },
	large: { fontSize: 1.8 },
	scaled: { scale: 1.7 },
	"in a scaled group": { groupScale: 0.6, x: 1, y: 1 },
	"turned 30 degrees": { rotation: Math.PI / 6 },
	"turned a quarter": { rotation: Math.PI / 2, fontSize: 0.8 },
	"turned and scaled": { rotation: -1, scale: 1.4, x: -2, y: 1 },
	inline: { displayMode: false },
	"y down": { yUp: false, y: 1 },
	"y down and turned": { yUp: false, rotation: 0.5 },
};

test("bounds follow font size, scale, rotation and orientation", async ({
	page,
}) => {
	for (const [variant, shown] of Object.entries(VARIANTS)) {
		for (const name of ["fraction", "sum with limits", "root", "braces"]) {
			const tex = FORMULAS[name] as string;
			expectTight(
				`${name}, ${variant}`,
				await call(page, "boundsAndInk", { tex, ...shown }),
			);
		}
	}
});

/**
 * KaTeX's own rendering in the page is the reference for the layout: at 48 px
 * every dark pixel of one has a dark pixel of the other within 2 px, but for
 * the few that differ in how a rasteriser rounds a corner.
 */
test("a formula is laid out as KaTeX lays it out in the page", async ({
	page,
}) => {
	const formulas = Object.values(FORMULAS);
	await call(page, "renderKatex", formulas);
	const shot = await page
		.locator("#katex-sheet")
		.screenshot({ scale: "css", animations: "disabled" });
	const compared = await call(
		page,
		"compareWithKatex",
		formulas,
		shot.toString("base64"),
		2,
	);
	for (const { tex, stray, dark } of compared) {
		expect(dark, tex).toBeGreaterThan(10);
		expect(stray, tex).toBeLessThan(0.005);
	}
});

test("a formula in a line of text shares its baseline", async ({ page }) => {
	const formulas = [
		String.raw`\textcolor{red}{\mathrm{H}}`,
		String.raw`\frac{a}{b}\textcolor{red}{\mathrm{H}}`,
		String.raw`\textcolor{red}{\mathrm{H}}_{g}^{2}`,
		String.raw`\sum_{n=1}^{N}\textcolor{red}{\mathrm{H}}`,
		String.raw`\begin{pmatrix}a\\b\\c\end{pmatrix}\textcolor{red}{\mathrm{H}}`,
	];
	const placements = [
		{ fontSize: 0.5 },
		{ fontSize: 1.2 },
		{ fontSize: 1, groupScale: 0.7 },
		{ fontSize: 1, yUp: false },
	];
	for (const tex of formulas) {
		for (const placement of placements) {
			const name = `${tex} ${JSON.stringify(placement)}`;
			const found = await call(page, "baselines", { tex, ...placement });
			expect(found.formula, name).toBeDefined();
			expect(
				Math.abs((found.formula ?? 0) - (found.text ?? 0)),
				name,
			).toBeLessThanOrEqual(1);
		}
	}
});

test("a part is found, coloured and boxed by its character", async ({
	page,
}) => {
	const cases: { tex: string; char: string; chars: string[] }[] = [
		{ tex: "a+b=c", char: "b", chars: ["a", "+", "b", "=", "c"] },
		{ tex: "x^2+y_1", char: "2", chars: ["x", "2", "+", "y", "1"] },
		{
			tex: String.raw`\frac{x}{y}`,
			char: "y",
			chars: ["rule", "x", "y"],
		},
		{ tex: "x+x", char: "x", chars: ["x", "+", "x"] },
		{
			tex: String.raw`\sqrt{\alpha}`,
			char: "\u03b1",
			chars: ["svg", "\u03b1"],
		},
	];
	for (const { tex, char, chars } of cases) {
		for (const shown of [{}, { rotation: 0.6, scale: 1.3, x: 1 }]) {
			const name = `${char} in ${tex} ${JSON.stringify(shown)}`;
			const found = await call(page, "selectPart", { tex, ...shown }, char);
			expect([...found.chars].sort(), name).toEqual([...chars].sort());
			expectTight(name, { bounds: found.bounds, ink: found.red });
		}
	}
});

test("a morph starts on the first formula and ends on the second", async ({
	page,
}) => {
	const pairs: [string, string, ("fade" | "morph")?][] = [
		["a^2+b^2=c^2", String.raw`c=\sqrt{a^2+b^2}`],
		[String.raw`\frac{a}{b}`, "a/b"],
		[
			String.raw`\int_0^1 x\,dx`,
			String.raw`\left[\frac{x^2}{2}\right]_0^1`,
			"morph",
		],
		[
			String.raw`\begin{pmatrix}1&2\\3&4\end{pmatrix}`,
			String.raw`\sum_{n=1}^{4}n`,
			"morph",
		],
	];
	for (const [from, to, mismatch] of pairs) {
		const ends = await call(page, "morphEnds", from, to, mismatch);
		for (const [index, end] of ends.entries()) {
			const name = `${from} to ${to}, ${mismatch ?? "fade"}, end ${index}`;
			expect(end.painted, name).toBe(true);
			expect(end.deviation, name).toBeLessThan(1e-9);
			// A reshaped part gains vertices along its outline, and a rasteriser
			// may smooth those edges differently.
			expect(end.difference, name).toBeLessThanOrEqual(
				mismatch === "morph" ? 64 : 0,
			);
		}
	}
});

test("a formula changed while its fonts load shows only the last source", async ({
	page,
}) => {
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route(/KaTeX_.*\.(ttf|woff2?)/, async (route) => {
		await held;
		await route.continue();
	});
	const run = await page.evaluateHandle(
		(sources) => window.__t.latex.changeWhileLoading(sources),
		["a+b", String.raw`\frac{x}{y}`, "u=v"],
	);
	const waiting = await run.evaluate((state) => state.look());
	expect(waiting).toEqual({ ink: null, pending: true });
	release();
	const settled = await run.evaluate((state) => state.settle());
	expect(settled).toEqual({ typeset: ["u=v"], difference: 0 });
});

test("a formula stays up until the one that replaces it is ready", async ({
	page,
}) => {
	const replaced = await call(
		page,
		"replace",
		"a+b",
		String.raw`\sqrt{\frac{x}{y}}`,
	);
	expect(replaced).toEqual({ pending: true, kept: true, difference: 0 });
});

test("empty TeX is ready and paints nothing", async ({ page }) => {
	for (const tex of ["", " ", "{}"]) {
		expect(await call(page, "outcome", tex), JSON.stringify(tex)).toEqual({
			status: "ready",
			parts: 0,
			bounds: null,
			ink: null,
			red: null,
			errors: [],
		});
	}
});

test("invalid TeX shows its source in KaTeX's error colour", async ({
	page,
}) => {
	for (const tex of [String.raw`\frac{a}`, String.raw`\left( x`, "x^"]) {
		const found = await call(page, "outcome", tex);
		expect(found.status, tex).toBe("ready");
		expect(found.errors, tex).toEqual([]);
		expect(found.parts, tex).toBe(tex.replaceAll(" ", "").length);
		expect(found.red, tex).toEqual(found.ink);
		expectTight(tex, found);
	}
});
