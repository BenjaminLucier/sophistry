import { describe, expect, it } from "vitest";
import { headings, mdxToMarkdown, plainText } from "./markdown";

const lookup = (example: string) => ({
	caption: `about ${example}`,
	lang: "tsx",
	source: "export default function A() {}\n",
	url: `/gallery/${example}/`,
});

describe("mdxToMarkdown", () => {
	it("drops imports and comments", () => {
		const out = mdxToMarkdown(
			'import Stage from "../../components/Stage.astro";\n\n{/* note */}\nHello.\n',
			lookup,
		);
		expect(out).toBe("Hello.\n");
	});

	it("turns a stage into its caption and source", () => {
		const out = mdxToMarkdown(
			'Before.\n\n<Stage example="basic/A" caption="A circle." />\n',
			lookup,
		);
		expect(out).toContain(
			"*Live example: A circle.* ([run it](/gallery/basic/A/))",
		);
		expect(out).toContain("```tsx\nexport default function A() {}\n```");
	});

	it("falls back to the example's caption", () => {
		expect(mdxToMarkdown('<Stage example="basic/A" />', lookup)).toContain(
			"about basic/A",
		);
	});

	it("leaves tags in code alone", () => {
		const text =
			"Use `<Circle>` here.\n\n```tsx\n<Stage>\n  <Circle />\n</Stage>\n```\n";
		expect(mdxToMarkdown(text, lookup)).toBe(text);
	});

	it("keeps the text inside other components", () => {
		const out = mdxToMarkdown("<Aside>\nMind the gap.\n</Aside>\n", lookup);
		expect(out).toBe("Mind the gap.\n");
	});
});

describe("search text", () => {
	it("lists level two and three headings", () => {
		expect(headings("# T\n## One\ntext\n### Two\n#### Three")).toEqual([
			"One",
			"Two",
		]);
	});

	it("drops code blocks and keeps link text", () => {
		expect(
			plainText("See [the tour](/tours/).\n\n```ts\nconst x = 1;\n```\n"),
		).toBe("See the tour.");
	});
});
