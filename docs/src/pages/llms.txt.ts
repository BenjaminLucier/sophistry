import type { APIRoute } from "astro";
import { allPages } from "../lib/pages";
import { markdownHref, SITE } from "../lib/site";

/** The llms.txt index (https://llmstxt.org): every page's Markdown twin, by section. */
export const GET: APIRoute = async () => {
	const pages = await allPages();
	const sections = new Map<string, string[]>();
	for (const page of pages) {
		const name = page.section.split(" › ")[0] ?? page.section;
		const lines = sections.get(name) ?? [];
		lines.push(
			`- [${page.title}](${SITE.url}${markdownHref(page.url)}): ${page.summary}`,
		);
		sections.set(name, lines);
	}
	const body = [
		`# ${SITE.name}`,
		"",
		`> ${SITE.summary}`,
		"",
		"Packages: `@sophistry/core` (framework-free), `@sophistry/solidjs` and `@sophistry/react` " +
			"(bindings), `@sophistry/charts`, `@sophistry/layout`. Every export has JSDoc in the " +
			"published type declarations. Every page below is also one file: " +
			`[llms-full.txt](${SITE.url}/llms-full.txt).`,
		"",
		...[...sections].flatMap(([name, lines]) => [
			`## ${name}`,
			"",
			...lines,
			"",
		]),
	].join("\n");
	return new Response(body, {
		headers: { "Content-Type": "text/plain; charset=utf-8" },
	});
};
