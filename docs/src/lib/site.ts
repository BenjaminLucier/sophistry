import { version } from "../../../packages/core/package.json";

export const SITE = {
	name: "sophistry",
	url: "https://sophistry.dev",
	repo: "https://github.com/BenjaminLucier/sophistry",
	version,
	/** One sentence for the home page, llms.txt and the social card. */
	summary:
		"sophistry is a mathematically precise interactive animation framework for agents: " +
		"shapes, formulas, charts and 3D on a canvas, animated with TypeScript you can pause, " +
		"scrub and drive with input.",
} as const;

/** The top bar's sections. `match` is the path prefix that marks a section current. */
export const SECTIONS = [
	{ label: "Tours", href: "/tours/", match: "/tours/" },
	{ label: "Atlas", href: "/atlas/", match: "/atlas/" },
	{ label: "Recipes", href: "/recipes/", match: "/recipes/" },
	{ label: "Reference", href: "/reference/", match: "/reference/" },
] as const;

/** `animated-explainer/02-motion` → `{ tour: "animated-explainer", chapter: "motion" }`. */
export function chapterSlug(id: string): { tour: string; chapter: string } {
	const [tour = "", file = ""] = id.split("/");
	return { tour, chapter: file.replace(/^\d+-/, "") };
}

export function chapterHref(id: string): string {
	const { tour, chapter } = chapterSlug(id);
	return `/tours/${tour}/${chapter}/`;
}

/** A page's Markdown twin: `/atlas/epicycles/` → `/atlas/epicycles.md`, `/` → `/index.md`. */
export function markdownHref(pathname: string): string {
	const trimmed = pathname.replace(/\/$/, "");
	return `${trimmed || "/index"}.md`;
}
