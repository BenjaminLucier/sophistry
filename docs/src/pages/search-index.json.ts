import type { APIRoute } from "astro";
import MiniSearch from "minisearch";
import { headings, plainText } from "../lib/markdown";
import { allPages } from "../lib/pages";
import { SEARCH_OPTIONS } from "../lib/search-options";

/** The search dialog's index, built from the same Markdown as the twins. */
export const GET: APIRoute = async () => {
	const pages = await allPages();
	const search = new MiniSearch(SEARCH_OPTIONS);
	search.addAll(
		pages.map((page) => ({
			id: page.url,
			title: page.title,
			section: page.section,
			summary: page.summary,
			headings: headings(page.body).join(" "),
			text: plainText(page.body),
		})),
	);
	return new Response(JSON.stringify(search), {
		headers: { "Content-Type": "application/json" },
	});
};
