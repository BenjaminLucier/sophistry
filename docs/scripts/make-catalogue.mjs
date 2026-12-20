// Generates docs/src/content/docs/reference/catalogue.md from the packages' public types: every
// definition and every animation verb, grouped by its JSDoc `@category`, with the first sentence
// of its JSDoc and a link to a gallery example that uses it. Edit the JSDoc, not the page.
//
//   node docs/scripts/make-catalogue.mjs          write the page
//   node docs/scripts/make-catalogue.mjs --check  fail if the page is out of date
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const docs = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packages = resolve(docs, "../packages");
const target = join(docs, "src/content/docs/reference/catalogue.md");
const examplesDir = join(docs, "src/examples");
const GITHUB =
	"https://github.com/BenjaminLucier/sophistry/blob/main/docs/src/examples/";

/** The entries scanned, in order. An entry that does not resolve is skipped. */
const ENTRIES = [
	"@sophistry/core",
	"@sophistry/core/3d",
	"@sophistry/core/latex",
	"@sophistry/charts",
	"@sophistry/charts/3d",
];

/** Categories of animation verbs. Everything else listed is a definition. */
const ANIMATION_CATEGORIES = new Set([
	"Animation presets",
	"Animation composition & timelines",
	"Springs",
]);

// Workspace packages export their TypeScript source. Node strips the types; these hooks map a
// relative `.js` specifier to the `.ts` file beside it and stub asset imports, as codegen does.
const ASSET =
	/\?(url|raw|inline|worker)(&[\w-]+)*$|\.(css|woff2?|ttf|otf|png|svg)$/;
registerHooks({
	resolve(specifier, context, nextResolve) {
		if (ASSET.test(specifier)) {
			return {
				url: `data:text/javascript,export default ${JSON.stringify(specifier)};`,
				shortCircuit: true,
			};
		}
		try {
			return nextResolve(specifier, context);
		} catch (error) {
			const relative = specifier.startsWith(".") || specifier.startsWith("/");
			if (!relative || !specifier.endsWith(".js")) throw error;
			for (const extension of [".ts", ".tsx"]) {
				try {
					return nextResolve(specifier.slice(0, -3) + extension, context);
				} catch {}
			}
			throw error;
		}
	},
});

/** JSDoc of every exported const or function in the packages' source, by name. */
function jsdocIndex(root) {
	const docs = new Map();
	const DECL =
		/\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*(?:\/\/[^\n]*\n\s*)*export\s+(?:declare\s+)?(?:const|function\*?|let)\s+(\w+)/g;
	const walk = (dir) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) {
				if (entry.name !== "node_modules" && entry.name !== "dist") walk(path);
			} else if (
				/\.tsx?$/.test(entry.name) &&
				!/\.(test|gen)\./.test(entry.name)
			) {
				for (const [, body, name] of readFileSync(path, "utf8").matchAll(
					DECL,
				)) {
					if (docs.has(name)) continue;
					const lines = body.split("\n").map((l) => l.replace(/^\s*\* ?/, ""));
					const tagAt = lines.findIndex((l) => l.startsWith("@"));
					const text = (tagAt < 0 ? lines : lines.slice(0, tagAt)).join("\n");
					const tag = (t) =>
						lines
							.find((l) => l.startsWith(`@${t}`))
							?.slice(t.length + 1)
							.trim();
					docs.set(name, {
						text,
						category: tag("category")?.replace(/\s*\*\/?$/, ""),
						hidden: lines.some((l) => /^@(internal|deprecated)\b/.test(l)),
					});
				}
			}
		}
	};
	walk(root);
	return docs;
}

/** The catalogue's groups, in page order. */
const ORDER = [
	"Shapes",
	"Text and formulas",
	"Coordinates and plots",
	"Charts",
	"3D",
	"Structure and layout",
	"Verbs",
	"Composition and playback",
	"Springs",
];

/** Maps an export to a catalogue group, from its entry, name and JSDoc `@category`. */
function groupOf(name, entry, category) {
	if (
		category === "Animation presets" &&
		!/^[A-Z]|transformMatching/.test(name)
	)
		return "Verbs";
	if (category === "Animation composition & timelines")
		return "Composition and playback";
	if (category === "Springs") return "Springs";
	if (/3D$/.test(name) || entry.endsWith("/3d")) return "3D";
	if (entry.startsWith("@sophistry/charts")) return "Charts";
	if (entry.endsWith("/latex") || category === "Text & numbers")
		return "Text and formulas";
	if (category === "Coordinate systems & graphs" || category === "Plots")
		return "Coordinates and plots";
	if (["Shapes", "Diagrams", "Animation presets"].includes(category))
		return "Shapes";
	return "Structure and layout";
}

function firstSentence(text) {
	const flat = text.replace(/\s+/g, " ").trim();
	const match = /^(.*?[.!?])(\s|$)/.exec(flat);
	return (match ? match[1] : flat).replace(
		/\{@link\s+([^}|\s]+)[^}]*\}/g,
		"`$1`",
	);
}

function pascal(name) {
	return name[0].toUpperCase() + name.slice(1);
}

/** Example files by the names they use, for "seen in" links. */
function exampleIndex() {
	const files = [];
	for (const dir of readdirSync(examplesDir, { withFileTypes: true })) {
		if (!dir.isDirectory()) continue;
		for (const f of readdirSync(join(examplesDir, dir.name))) {
			if (/\.tsx?$/.test(f) && !f.includes(".test.")) {
				files.push({
					path: `${dir.name}/${f}`,
					text: readFileSync(join(examplesDir, dir.name, f), "utf8"),
				});
			}
		}
	}
	files.sort((a, b) => a.path.localeCompare(b.path));
	return (name, component) =>
		files.find(
			(f) =>
				new RegExp(`<${component}[\\s/>]`).test(f.text) ||
				new RegExp(`\\b${name}(\\.create)?\\(`).test(f.text),
		)?.path;
}

export async function render() {
	const jsdoc = {
		core: jsdocIndex(join(packages, "core/src")),
		charts: jsdocIndex(join(packages, "charts/src")),
	};
	const require = createRequire(join(docs, "noop.js"));
	const seen = new Map();
	for (const entry of ENTRIES) {
		let module;
		try {
			module = await import(pathToFileURL(require.resolve(entry)).href);
		} catch (error) {
			if (error?.code === "ERR_PACKAGE_PATH_NOT_EXPORTED") continue;
			throw error;
		}
		for (const [name, value] of Object.entries(module)) {
			if (seen.has(name)) continue;
			const doc = jsdoc[entry.split("/")[1]].get(name);
			if (doc?.hidden) continue;
			const isDefinition =
				value !== null &&
				typeof value === "object" &&
				"create" in value &&
				"descriptor" in value;
			const isVerb =
				typeof value === "function" &&
				doc?.category &&
				ANIMATION_CATEGORIES.has(doc.category);
			if (!isDefinition && !isVerb) continue;
			seen.set(name, {
				name,
				entry,
				kind: isDefinition ? "definition" : "verb",
				category: groupOf(name, entry, doc?.category),
				summary: doc?.text ? firstSentence(doc.text) : "",
			});
		}
	}

	const findExample = exampleIndex();
	const items = [...seen.values()];
	const section = (kind, title, intro) => {
		const groups = new Map();
		for (const item of items.filter((i) => i.kind === kind)) {
			const key = `${item.category}`;
			if (!groups.has(key)) groups.set(key, []);
			groups.get(key).push(item);
		}
		let out = `## ${title}\n\n${intro}\n`;
		for (const [category, list] of [...groups].sort(
			([a], [b]) => ORDER.indexOf(a) - ORDER.indexOf(b),
		)) {
			out += `\n### ${category}\n\n| Name | Import | What it is |\n|---|---|---|\n`;
			for (const item of list.sort((a, b) => a.name.localeCompare(b.name))) {
				const component = pascal(item.name);
				const label =
					kind === "definition"
						? `\`${item.name}\` · \`<${component}>\``
						: `\`${item.name}\``;
				const example = findExample(item.name, component);
				const seenIn = example ? ` [Example](${GITHUB}${example})` : "";
				out += `| ${label} | \`${item.entry}\` | ${item.summary.replaceAll("|", "\\|")}${seenIn} |\n`;
			}
		}
		return out;
	};

	const count = (kind) => items.filter((i) => i.kind === kind).length;
	return `---
title: "Catalogue"
description: "Every definition and animation verb, generated from the packages' JSDoc."
---

{/* Generated by docs/scripts/make-catalogue.mjs from the packages' JSDoc. Do not edit. */}

Everything you can draw (${count("definition")} definitions) and every animation verb (${count("verb")}). Each definition is a lowercase value in the core (\`circle.create(props)\`) and a component in each binding (\`<Circle>\`). Components of \`@sophistry/core\` come from \`@sophistry/solidjs\` or \`@sophistry/react\`; those of \`/latex\` from their \`/latex\` entry; chart components from \`@sophistry/charts/solid\` or \`/react\`. Hover a name in your editor for its props.

${section("definition", "Definitions", "Shapes, text, coordinate systems, charts and 3D.")}
${section("verb", "Animations", "Verbs take the track to drive and an options object. See [Animation](/guides/animation/).")}`;
}

const page = await render();
if (process.argv.includes("--check")) {
	if (readFileSync(target, "utf8") !== page) {
		console.error(
			"catalogue.md is out of date: run node docs/scripts/make-catalogue.mjs",
		);
		process.exit(1);
	}
} else {
	writeFileSync(target, page);
}
