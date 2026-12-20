import type { APIRoute } from "astro";
import { allPages, asMarkdown } from "../lib/pages";
import { SITE } from "../lib/site";

/** Every page's Markdown in one file, in site order, each headed by its URL. */
export const GET: APIRoute = async () => {
	const pages = await allPages();
	const body = pages
		.map((page) => `<!-- ${SITE.url}${page.url} -->\n\n${asMarkdown(page)}`)
		.join("\n---\n\n");
	return new Response(body, {
		headers: { "Content-Type": "text/plain; charset=utf-8" },
	});
};
