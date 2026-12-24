/**
 * Every page of the site as data: its URL, title, one-sentence summary and Markdown text. The
 * Markdown twins, llms.txt, llms-full.txt and the search index all read this one list, so they
 * cannot disagree with each other or with the pages.
 */
import { type CollectionEntry, getCollection } from "astro:content";
import { CHART_GROUPS, CHARTS } from "./charts";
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

export async function galleryEntries() {
	const entries = await getCollection("gallery");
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
	const gallery = await galleryEntries();
	const recipeList = await recipes();
	const families = await referenceFamilies();
	const others = [
		...(await getCollection("pages")),
		...(await getCollection("changelog")),
	];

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
		section: "Learn › Tours",
		body: list(tourCards),
	});
	for (const { tour, chapters } of tours) {
		const url = `/tours/${tour.id}/`;
		pages.push({
			url,
			title: tour.data.title,
			summary: tour.data.summary,
			section: "Learn › Tours",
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
				section: `Learn › ${tour.data.title}`,
				body: bodyOf(chapter, href),
			});
		}
	}

	pages.push({
		url: "/gallery/",
		title: "Gallery",
		summary:
			"Everything sophistry can draw and animate, as live pieces you can open, run and read.",
		section: "Gallery",
		body: list(
			gallery.map((e) => ({
				title: e.data.title,
				url: `/gallery/${e.id}/`,
				summary: e.data.summary,
			})),
		),
	});
	for (const entry of gallery) {
		const url = `/gallery/${entry.id}/`;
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
			section: `Gallery › ${capability(entry.data.capability).label}`,
			body: `${bodyOf(entry, url)}\n${main}\n`,
		});
	}

	pages.push({
		url: "/recipes/",
		title: "Recipes",
		summary:
			"Short answers to common jobs: scrubbing, scroll-driven scenes, embedding and export.",
		section: "Learn › Recipes",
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
			section: "Learn › Recipes",
			body: bodyOf(recipe, url),
		});
	}

	pages.push({
		url: "/charts/",
		title: "Charts",
		summary: `Every chart sophistry draws, ${CHARTS.length} of them, grouped by kind. Open one to read its code.`,
		section: "Charts",
		body: CHART_GROUPS.map(
			(g) =>
				`## ${g.title}\n\n${g.blurb}\n\n${list(
					CHARTS.filter((c) => c.group === g).map((c) => ({
						title: c.example.meta.title,
						url: `/charts/${c.slug}/`,
						summary: c.example.meta.description,
					})),
				)}`,
		).join("\n\n"),
	});
	const chartNotes = await getCollection("chartNotes");
	for (const chart of CHARTS) {
		const url = `/charts/${chart.slug}/`;
		const { example } = chart;
		const notes = chartNotes.find((n) => n.id === chart.slug);
		pages.push({
			url,
			title: example.meta.title,
			summary: example.meta.description,
			section: `Charts › ${chart.group.title}`,
			body: [
				notes ? bodyOf(notes, url) : "",
				`*Live example* ([run it](${SITE.url}${url}))`,
				"",
				`\`\`\`${example.lang}`,
				example.source.trimEnd(),
				"```",
			].join("\n"),
		});
	}

	pages.push({
		url: "/reference/",
		title: "Reference",
		summary:
			"The public definitions, animation verbs and core functions, grouped by family, with props and defaults.",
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
			section: page.id.startsWith("project/") ? "Project" : "Learn",
			body: bodyOf(page, url),
		});
	}

	pages.unshift({
		url: "/learn/",
		title: "Learn",
		summary:
			"Where to start: install sophistry, read how it works, then take a tour or look up a recipe.",
		section: "Learn",
		body: list([
			{
				title: "Install",
				url: "/install/",
				summary: "Add the packages and set up TypeScript.",
			},
			{
				title: "How it works",
				url: "/learn/how-it-works/",
				summary: "The mental model in one page.",
			},
			{
				title: "Tours",
				url: "/tours/",
				summary: "Build one finished piece step by step.",
			},
			{
				title: "Recipes",
				url: "/recipes/",
				summary: "Short answers to common jobs.",
			},
			{
				title: "Coming from Manim",
				url: "/from-manim/",
				summary: "Manim's names in sophistry.",
			},
		]),
	});

	pages.unshift({
		url: "/",
		title: SITE.name,
		summary: SITE.summary,
		section: "Home",
		body: [
			"Start with how it works or a tour, or browse the gallery and the charts.",
			"",
			list([
				...tourCards,
				{
					title: "How it works",
					url: "/learn/how-it-works/",
					summary: "The mental model in one page.",
				},
				{
					title: "Gallery",
					url: "/gallery/",
					summary: "Every capability, as live pieces.",
				},
				{
					title: "Charts",
					url: "/charts/",
					summary: "Every chart, grouped by kind.",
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

export type GalleryEntry = CollectionEntry<"gallery">;
export type Chapter = CollectionEntry<"chapters">;
