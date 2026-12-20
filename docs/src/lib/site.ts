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

/** The top bar's sections. A path under any of `match` marks a section current. */
export const SECTIONS = [
	{
		label: "Learn",
		href: "/learn/",
		match: ["/learn/", "/tours/", "/recipes/", "/install/", "/from-manim/"],
	},
	{ label: "Gallery", href: "/gallery/", match: ["/gallery/"] },
	{ label: "Charts", href: "/charts/", match: ["/charts/"] },
	{ label: "Reference", href: "/reference/", match: ["/reference/"] },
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

/** A page's Markdown twin: `/gallery/epicycles/` → `/gallery/epicycles.md`, `/` → `/index.md`. */
export function markdownHref(pathname: string): string {
	const trimmed = pathname.replace(/\/$/, "");
	return `${trimmed || "/index"}.md`;
}
