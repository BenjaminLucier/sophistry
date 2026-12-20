/**
 * Every page of the site as data: its URL, title, one-sentence summary and Markdown text. The
 * Markdown twins, llms.txt, llms-full.txt and the search index all read this one list, so they
 * cannot disagree with each other or with the pages.
 */
import { type CollectionEntry, getCollection } from "astro:content";
import { getExample } from "./examples";
import { mdxToMarkdown } from "./markdown";
import { chapterHref, SITE } from "./site";
import { capability } from "./taxonomy";

export interface PageRecord {
	url: string;
	title: string;
	summary: string;
	/** The section the page belongs to, as the top bar names it. */
	section: string;
	/** The page as Markdown, without its title and summary (see `asMarkdown`). */
	body: string;
}

const byOrder = <T extends { data: { order: number } }>(a: T, b: T) =>
	a.data.order - b.data.order;

/** Tours in their listed order, each with its chapters in file-name order. */
export async function toursWithChapters() {
	const tours = (await getCollection("tours")).sort(byOrder);
	const chapters = await getCollection("chapters");
	return tours.map((tour) => ({
		tour,
		chapters: chapters
			.filter((c) => c.id.startsWith(`${tour.id}/`))
			.sort((a, b) => a.id.localeCompare(b.id)),
	}));
}

export async function atlasEntries() {
	const entries = await getCollection("atlas");
	return entries.sort(
		(a, b) =>
			Number(b.data.featured) - Number(a.data.featured) ||
			a.data.title.localeCompare(b.data.title),
	);
}

export async function recipes() {
	return (await getCollection("recipes")).sort(byOrder);
}

export async function referenceFamilies() {
	return (await getCollection("reference")).sort(byOrder);
}

/** The Markdown of an MDX entry, with each stage linking back to where it runs. */
function bodyOf(entry: { body?: string }, url: string): string {
	return mdxToMarkdown(entry.body ?? "", (name) => {
		const example = getExample(name);
		return {
			caption: example.meta.description,
			lang: example.lang,
			source: example.source,
			url: `${SITE.url}${url}#${example.id}`,
		};
	});
}

const list = (items: { title: string; url: string; summary: string }[]) =>
	items
		.map((i) => `- [${i.title}](${SITE.url}${i.url}): ${i.summary}`)
		.join("\n");

export async function allPages(): Promise<PageRecord[]> {
	const pages: PageRecord[] = [];
	const tours = await toursWithChapters();
	const atlas = await atlasEntries();
	const recipeList = await recipes();
	const families = await referenceFamilies();
	const others = await getCollection("pages");

	const tourCards = tours.map(({ tour }) => ({
		title: tour.data.title,
		url: `/tours/${tour.id}/`,
		summary: tour.data.summary,
	}));

	pages.push({
		url: "/tours/",
		title: "Tours",
		summary:
			"Four short guided tours, each building one finished piece step by step.",
		section: "Tours",
		body: list(tourCards),
	});
	for (const { tour, chapters } of tours) {
		const url = `/tours/${tour.id}/`;
		pages.push({
			url,
			title: tour.data.title,
			summary: tour.data.summary,
			section: "Tours",
			body: list(
				chapters.map((c) => ({
					title: c.data.title,
					url: chapterHref(c.id),
					summary: c.data.summary,
				})),
			),
		});
		for (const chapter of chapters) {
			const href = chapterHref(chapter.id);
			pages.push({
				url: href,
				title: chapter.data.title,
				summary: chapter.data.summary,
				section: `Tours › ${tour.data.title}`,
				body: bodyOf(chapter, href),
			});
		}
	}

	pages.push({
		url: "/atlas/",
		title: "Atlas",
		summary:
			"Everything sophistry can draw and animate, as live pieces you can open, run and read.",
		section: "Atlas",
		body: list(
			atlas.map((e) => ({
				title: e.data.title,
				url: `/atlas/${e.id}/`,
				summary: e.data.summary,
			})),
		),
	});
	for (const entry of atlas) {
		const url = `/atlas/${entry.id}/`;
		const example = getExample(entry.data.example);
		const main = [
			`*Live example* ([run it](${SITE.url}${url}))`,
			"",
			`\`\`\`${example.lang}`,
			example.source.trimEnd(),
			"```",
		].join("\n");
		pages.push({
			url,
			title: entry.data.title,
			summary: entry.data.summary,
			section: `Atlas › ${capability(entry.data.capability).label}`,
			body: `${bodyOf(entry, url)}\n${main}\n`,
		});
	}

	pages.push({
		url: "/recipes/",
		title: "Recipes",
		summary:
			"Short answers to common jobs: scrubbing, scroll-driven scenes, embedding and export.",
		section: "Recipes",
		body: list(
			recipeList.map((r) => ({
				title: r.data.title,
				url: `/recipes/${r.id}/`,
				summary: r.data.summary,
			})),
		),
	});
	for (const recipe of recipeList) {
		const url = `/recipes/${recipe.id}/`;
		pages.push({
			url,
			title: recipe.data.title,
			summary: recipe.data.summary,
			section: "Recipes",
			body: bodyOf(recipe, url),
		});
	}

	pages.push({
		url: "/reference/",
		title: "Reference",
		summary:
			"Every public definition, verb and binding, grouped by family, with props and defaults.",
		section: "Reference",
		body: list(
			families.map((f) => ({
				title: f.data.title,
				url: `/reference/${f.id}/`,
				summary: f.data.summary,
			})),
		),
	});
	for (const family of families) {
		const url = `/reference/${family.id}/`;
		pages.push({
			url,
			title: family.data.title,
			summary: family.data.summary,
			section: "Reference",
			body: bodyOf(family, url),
		});
	}

	for (const page of others) {
		const url = `/${page.id}/`;
		pages.push({
			url,
			title: page.data.title,
			summary: page.data.summary,
			section: page.id.startsWith("project/") ? "Project" : "Guides",
			body: bodyOf(page, url),
		});
	}

	pages.unshift({
		url: "/",
		title: SITE.name,
		summary: SITE.summary,
		section: "Home",
		body: [
			"Start with a tour, or browse the atlas.",
			"",
			list([
				...tourCards,
				{
					title: "Atlas",
					url: "/atlas/",
					summary: "Every capability, as live pieces.",
				},
			]),
			"",
			"Install: `pnpm add @sophistry/core @sophistry/solidjs`",
		].join("\n"),
	});
	return pages;
}

/** A page as a standalone Markdown document: title, summary, then its text. */
export function asMarkdown(page: PageRecord): string {
	return `# ${page.title}\n\n> ${page.summary}\n\n${page.body.trim()}\n`;
}

export type AtlasEntry = CollectionEntry<"atlas">;
export type Chapter = CollectionEntry<"chapters">;
