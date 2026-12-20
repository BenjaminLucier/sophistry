import type { APIRoute, GetStaticPaths } from "astro";
import { allPages, asMarkdown, type PageRecord } from "../lib/pages";

/** Every page's Markdown twin: `/gallery/epicycles/` is also `/gallery/epicycles.md`. */
export const getStaticPaths = (async () => {
	const pages = await allPages();
	return pages.map((page) => ({
		params: {
			path: page.url === "/" ? "index" : page.url.replace(/^\/|\/$/g, ""),
		},
		props: { page },
	}));
}) satisfies GetStaticPaths;

export const GET: APIRoute<{ page: PageRecord }> = ({ props }) =>
	new Response(asMarkdown(props.page), {
		headers: { "Content-Type": "text/markdown; charset=utf-8" },
	});
