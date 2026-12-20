/**
 * Build-time access to the example files in `src/examples/<category>/<Name>.tsx`
 * (Solid components) and `src/examples/vanilla/<Name>.ts` (plain TypeScript):
 * their `meta` and their displayable source. Shared by Stage and the preview pages.
 */

export interface ExampleMeta {
	title: string;
	description: string;
}

/** Example categories. `dir` is the folder under `src/examples`. */
export const CATEGORIES = [
	{
		dir: "basic",
		title: "Basic concepts",
		blurb: "Stages, shapes and your first tweens.",
	},
	{
		dir: "animation",
		title: "Animations",
		blurb: "Sequencing, morphs and emphasis effects.",
	},
	{
		dir: "plotting",
		title: "Plotting and charts",
		blurb: "Axes, graphs and data-driven charts.",
	},
	{
		dir: "interaction",
		title: "Interaction",
		blurb: "Dragging, constraints and keyboard-accessible scenes.",
	},
	{
		dir: "maths",
		title: "Math and LaTeX",
		blurb: "Formulas as geometry that draws and transforms.",
	},
	{
		dir: "three-d",
		title: "3D",
		blurb: "Cameras, meshes and orbit controls projected onto the same canvas.",
	},
	{
		dir: "advanced",
		title: "Advanced projects",
		blurb: "Larger scenes that combine several features.",
	},
	{
		dir: "tours",
		title: "Tours",
		blurb: "The pieces the tours build, one step per chapter.",
	},
	{
		dir: "showcase",
		title: "Showcase",
		blurb:
			"The home page's pieces: longer scenes that show what the library can do.",
	},
	{
		dir: "vanilla",
		title: "Without a framework",
		blurb:
			"The same core from plain TypeScript: createScene, definitions, tracks and play.",
	},
] as const;

export type CategoryDir = (typeof CATEGORIES)[number]["dir"];

const sources = import.meta.glob<string>("../examples/*/*.{ts,tsx}", {
	query: "?raw",
	import: "default",
	eager: true,
});

export interface ExampleEntry {
	/** "basic/UnitCircle" */
	name: string;
	category: string;
	id: string;
	meta: ExampleMeta;
	/** The file's source with the `export const meta = {...};` block removed. */
	source: string;
	/** "tsx" for a Solid example, "ts" for a framework-free one. */
	lang: "ts" | "tsx";
}

const META_BLOCK = /^export const meta = (\{[\s\S]*?^\});\n(\n)?/m;

/**
 * Reads an example's `meta` out of its source text. The example modules are
 * deliberately not imported at build time: that would evaluate the whole
 * library in Astro's server environment just to read three fields.
 */
export function parseMeta(source: string): unknown {
	const block = META_BLOCK.exec(source)?.[1];
	// The block is a plain object literal in a file this repo owns.
	return block ? new Function(`return (${block});`)() : undefined;
}

/** Removes the `export const meta = {...};` block (and one trailing blank line). */
export function stripMeta(source: string): string {
	return source.replace(META_BLOCK, "");
}

function entryFor(key: string): ExampleEntry {
	const name = key.replace(/^\.\.\/examples\//, "").replace(/\.tsx?$/, "");
	const [category = "", id = ""] = name.split("/");
	const meta = parseMeta(sources[key] ?? "") as ExampleMeta | undefined;
	if (!meta?.title || !meta.description) {
		throw new Error(
			`Example "${name}" must export meta = { title, description } (both non-empty).`,
		);
	}
	const lang = key.endsWith(".tsx") ? "tsx" : "ts";
	return {
		name,
		category,
		id,
		meta,
		source: stripMeta(sources[key] ?? ""),
		lang,
	};
}

const REPO_BLOB = "https://github.com/BenjaminLucier/sophistry/blob/main";

/** The example's source file on GitHub. */
export function sourceUrl(example: ExampleEntry): string {
	return `${REPO_BLOB}/docs/src/examples/${example.name}.${example.lang}`;
}

/**
 * The stage's aspect ratio, so the placeholder that holds its space before it mounts is the
 * right height: from the first `<Stage aspect={...}>` in the source, or a framework-free
 * example's `createScene({ aspect: ... })`; 16 / 9 (the default) otherwise.
 */
export function exampleAspect(example: ExampleEntry): number {
	const match =
		/<Stage\b[^>]*?\baspect=\{\s*([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\}/.exec(
			example.source,
		) ??
		/createScene\(\{[^}]*?\baspect:\s*([\d.]+)(?:\s*\/\s*([\d.]+))?/.exec(
			example.source,
		);
	return match ? Number(match[1]) / Number(match[2] ?? 1) : 16 / 9;
}

export function getExample(name: string): ExampleEntry {
	const entry = getAll().find((e) => e.name === name);
	if (!entry) {
		throw new Error(
			`Unknown example "${name}". Known: ${getAll()
				.map((e) => e.name)
				.join(", ")}`,
		);
	}
	return entry;
}

let all: ExampleEntry[] | undefined;
function getAll(): ExampleEntry[] {
	all ??= Object.keys(sources).sort().map(entryFor);
	return all;
}

/** Every example of one category, in file-name order. */
export function examplesIn(category: string): ExampleEntry[] {
	return getAll().filter((e) => e.category === category);
}
