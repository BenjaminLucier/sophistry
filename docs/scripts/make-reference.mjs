// Generates the reference pages, docs/src/content/reference/<family>.md, from the packages' public
// exports and their JSDoc: every definition with its props (type, default, description), every
// animation verb and the core functions, grouped by JSDoc `@category`. Edit the JSDoc, not the
// pages.
//
//   node docs/scripts/make-reference.mjs          write the pages
//   node docs/scripts/make-reference.mjs --check  fail if a page is out of date
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const docs = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packages = resolve(docs, "../packages");
const outDir = join(docs, "src/content/reference");
// The agent skill ships the same pages, with links that work outside the site.
const skillDir = join(docs, "../skills/sophistry/references");
const galleryDir = join(docs, "src/content/gallery");
const examplesDir = join(docs, "src/examples");

/** The entries scanned, in order. An entry that does not resolve is skipped. */
const ENTRIES = [
	"@sophistry/core",
	"@sophistry/core/latex",
	"@sophistry/charts",
];

/**
 * The reference's families, in page order. `categories` are the JSDoc `@category` values that
 * file an export here. Definitions and verbs must land in a family (the build fails otherwise);
 * other functions appear only when their category is listed.
 */
const FAMILIES = [
	{
		slug: "shapes",
		title: "Shapes",
		summary:
			"Circles, polygons, paths, arrows and the other drawable shapes, with every prop.",
		kinds: ["definition"],
		categories: ["Shapes"],
	},
	{
		slug: "text-and-formulas",
		title: "Text and formulas",
		summary:
			"Text, numbers and LaTeX formulas that draw, colour by part and morph.",
		kinds: ["definition"],
		categories: ["Text and formulas"],
	},
	{
		slug: "coordinates-and-plots",
		title: "Coordinates and plots",
		summary:
			"Axes, number planes, function graphs, vector fields and their annotations.",
		kinds: ["definition"],
		categories: ["Coordinates and plots"],
	},
	{
		slug: "charts",
		title: "Charts",
		summary:
			"Data-driven charts from @sophistry/charts: bars, lines, scatter, hierarchies, networks.",
		kinds: ["definition"],
		categories: ["Charts"],
	},
	{
		slug: "3d",
		title: "3D",
		summary:
			"Surfaces, solids, curves and 3D axes, projected onto the same 2D stage.",
		kinds: ["definition"],
		categories: ["3D"],
	},
	{
		slug: "structure-and-layout",
		title: "Structure and layout",
		summary:
			"Groups, boxes, grids, placement helpers and instancing: everything that arranges nodes.",
		kinds: ["definition", "function"],
		categories: ["Structure and layout", "Box", "Layout", "Instancing"],
	},
	{
		slug: "animation-verbs",
		title: "Animation verbs",
		summary:
			"The verbs that animate a track or a node: draw, move, fade, morph, indicate.",
		kinds: ["verb"],
		categories: ["Animation verbs"],
	},
	{
		slug: "composition-and-playback",
		title: "Composition and playback",
		summary:
			"Sequence, overlap and loop animations, and play them on a seekable timeline.",
		kinds: ["verb"],
		categories: ["Composition and playback"],
	},
	{
		slug: "springs",
		title: "Springs",
		summary:
			"Physical springs that follow a moving target and settle on their own.",
		kinds: ["verb"],
		categories: ["Springs"],
	},
	{
		slug: "scenes-tracks-and-clocks",
		title: "Scenes, tracks and clocks",
		summary:
			"Create a scene, hold animated values in tracks, derive from them and drive time.",
		kinds: ["function"],
		categories: [
			"Scene graph",
			"Tracks & clocks",
			"Reactivity",
			"Stage & cameras",
			"Camera",
		],
	},
	{
		slug: "colour-and-theming",
		title: "Colour and theming",
		summary:
			"Palettes, light and dark modes, colour mixing, colormaps and ramps.",
		kinds: ["function"],
		categories: ["Theming", "Colour", "Colormaps & ramps"],
	},
	{
		slug: "interaction",
		title: "Interaction",
		summary:
			"Dragging, drop targets, keyboard control and page controls: input that writes tracks.",
		kinds: ["function"],
		categories: ["Interaction", "Controls", "Accessibility"],
	},
	{
		slug: "extending-and-export",
		title: "Extending and export",
		summary:
			"Define your own shapes and composites, and export a scene as stills or frames.",
		kinds: ["function"],
		categories: ["Extending", "Export"],
	},
];
const VERB_CATEGORIES = FAMILIES.filter((f) =>
	f.kinds.includes("verb"),
).flatMap((f) => f.categories);
const DEFINITION_CATEGORIES = FAMILIES.filter((f) =>
	f.kinds.includes("definition"),
).flatMap((f) => f.categories);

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

function sourceFiles(root) {
	const files = [];
	const walk = (dir) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) {
				if (entry.name !== "node_modules" && entry.name !== "dist") walk(path);
			} else if (
				/\.tsx?$/.test(entry.name) &&
				!/\.(test|gen)\.|test-helpers/.test(entry.name)
			) {
				files.push(readFileSync(path, "utf8"));
			}
		}
	};
	walk(root);
	return files;
}

/** A JSDoc body (between `/**` and `*\/`) as lines without the leading ` * `. */
function docLines(body) {
	return body.split("\n").map((l) => l.replace(/^\s*\* ?/, ""));
}

/**
 * JSDoc prose with its `{@link X}` tags as code, then its parameters, result and errors as a list,
 * then its `@example` blocks as fenced code.
 */
function docText(lines) {
	const prose = [];
	const details = [];
	const examples = [];
	let target = prose;
	for (const line of lines) {
		const tag = /^@(\w+)\s*(.*)$/.exec(line);
		if (tag) {
			const [, name, rest] = tag;
			const detail = DETAIL_TAGS[name]?.(rest);
			target = detail ? [detail] : [];
			if (detail) details.push(target);
			if (name === "example") examples.push(target);
			continue;
		}
		// A one-line comment carries its tags after the sentence.
		target.push(
			target === prose
				? line.replace(/\s@(?:default|category)\s.*$/, "")
				: line,
		);
	}
	const list = details
		.map((detail) => detail.join(" ").replace(/\s+/g, " ").trim())
		.filter((detail) => detail !== "Returns: An {@link Animation}.");
	return [
		prose.join("\n"),
		list.map((detail) => `- ${detail}`).join("\n"),
		...examples.map(fence),
	]
		.map((part) => part.trim())
		.filter(Boolean)
		.join("\n\n")
		.replace(
			/\{@link\s+([^}|\s]+)(?:\s*\|\s*([^}]+)|\s+([^}]+))?\}/g,
			(_, name, a, b) =>
				a || b ? `${(a || b).trim()} (\`${name}\`)` : `\`${name}\``,
		)
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

/** Block tags the reference shows, as the start of a list entry. */
const DETAIL_TAGS = {
	param: (rest) => rest.replace(/^(\S+)\s*(?:-\s*)?/, "`$1`: "),
	returns: (rest) => `Returns: ${rest}`,
	throws: (rest) => `Throws: ${rest.replace(/^\{(\w+)\}/, "`$1`")}`,
};

function fence(lines) {
	const body = lines
		.join("\n")
		.replace(/^\s*```\w*\n?|\n?```\s*$/g, "")
		.trim();
	return body ? `\n\`\`\`ts\n${body}\n\`\`\`\n` : "";
}

/**
 * Scans from `start` (an opening bracket) to its matching close, honouring nesting and strings.
 * Returns the index just past the close.
 */
function skipBalanced(text, start) {
	const pairs = { "(": ")", "{": "}", "[": "]", "<": ">" };
	const stack = [pairs[text[start]]];
	for (let i = start + 1; i < text.length; i++) {
		const c = text[i];
		if (c === '"' || c === "'" || c === "`") {
			const end = text.indexOf(c, i + 1);
			i = end < 0 ? text.length : end;
		} else if (c === "=" && text[i + 1] === ">") {
			i++;
		} else if (pairs[c] && (c !== "<" || /\w/.test(text[i - 1] ?? ""))) {
			stack.push(pairs[c]);
		} else if (c === stack.at(-1)) {
			stack.pop();
			if (stack.length === 0) return i + 1;
		}
	}
	return text.length;
}

/** `export function name<T>(params): Ret` from the declaration's start, without its body. */
function signature(text, at) {
	let i = text.indexOf("(", at);
	const lt = text.indexOf("<", at);
	if (lt >= 0 && lt < i) i = text.indexOf("(", skipBalanced(text, lt));
	let end = skipBalanced(text, i);
	const brace = text.indexOf("{", end);
	const semi = text.indexOf(";", end);
	const rest = text.slice(
		end,
		brace < 0 ? semi : semi < 0 ? brace : Math.min(brace, semi),
	);
	if (/^\s*:/.test(rest)) {
		// A return type that is itself an object type: skip it to the body's brace.
		const colon = text.indexOf(":", end);
		let j = colon + 1;
		while (/\s/.test(text[j])) j++;
		if (text[j] === "{") end = skipBalanced(text, j);
		else end = end + rest.length;
	}
	return text
		.slice(at, end)
		.replace(/^export\s+(declare\s+)?/, "")
		.replace(/\s+$/, "");
}

/**
 * The props type of the definition whose declaration continues at `at`:
 * `= defineShape<DotProps, ...>(`, `: Definition<DotProps>`, or `= helper(` where the file's
 * `helper` calls `defineShape<DotProps>`.
 */
function propsType(text, at) {
	const [, annotated, defined, helper] =
		/^\s*(?::\s*\w+\s*<\s*(\w+)|=\s*\w+\s*<\s*(\w+)|=\s*(\w+)\s*\()/.exec(
			text.slice(at, at + 200),
		) ?? [];
	if (!helper) return annotated ?? defined;
	const start = text.search(new RegExp(`^function ${helper}\\(`, "m"));
	if (start < 0) return undefined;
	const body = text.slice(start, text.indexOf("\n}\n", start));
	return /\bdefine\w+\s*<\s*(\w+)/.exec(body)?.[1];
}

/** JSDoc and signatures of every exported const or function, by name. */
function declarationIndex(files) {
	const index = new Map();
	const DECL =
		/\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*(?:\/\/[^\n]*\n\s*)*(export\s+(?:declare\s+)?(const|(?:async\s+)?function\*?|let)\s+(\w+))/g;
	for (const text of files) {
		for (const match of text.matchAll(DECL)) {
			const [, body, , kind, name] = match;
			if (index.has(name)) continue;
			const lines = docLines(body);
			const tag = (t) =>
				lines
					.find((l) => l.startsWith(`@${t}`))
					?.slice(t.length + 1)
					.replace(/\s*\*\/?$/, "")
					.trim();
			index.set(name, {
				text: docText(lines),
				category: tag("category"),
				hidden: lines.some((l) => /^@(internal|deprecated)\b/.test(l)),
				signature: kind.includes("function")
					? signature(text, match.index + match[0].length - match[2].length)
					: undefined,
				propsType: propsType(text, match.index + match[0].length),
			});
		}
	}
	return index;
}

/**
 * The interface a heritage clause names: `ShapeProps` for `ShapeProps`, `Omit<ShapeProps, "x">`
 * or `Partial<ShapeProps>`. Keys an `Omit` removes are still looked up there; the descriptor
 * decides which props exist.
 */
function baseName(clause) {
	const text = clause.trim();
	const wrapped =
		/^(?:Omit|Pick|Partial|Required|Readonly)\s*<\s*([\w.]+)/.exec(text);
	return wrapped ? wrapped[1] : text.replace(/<[\s\S]*$/, "").trim();
}

/**
 * Every interface's members (type and JSDoc) and the interfaces it extends. A type
 * alias that intersects names and object literals (`type P = Omit<A, "x"> & { b: number }`)
 * counts as an interface extending those names.
 */
function interfaceIndex(files) {
	const index = new Map();
	const HEAD =
		/(export\s+)?interface\s+(\w+)\s*(<[^{]*?>)?\s*(?:extends\s+([^{]+?))?\s*\{/g;
	const ALIAS = /export\s+type\s+(\w+)\s*(?:<(?:[^<>]|<[^<>]*>)*>)?\s*=\s*/g;
	for (const text of files) {
		for (const match of text.matchAll(HEAD)) {
			const [, exported, name, , ext] = match;
			// A private interface never replaces a public one of the same name.
			if (!exported && index.has(name)) continue;
			const open = match.index + match[0].length - 1;
			const body = text.slice(open + 1, skipBalanced(text, open) - 1);
			index.set(name, {
				extends: ext ? splitTopLevel(ext, ",").map(baseName) : [],
				members: members(body),
				exported: Boolean(exported),
			});
		}
		for (const match of text.matchAll(ALIAS)) {
			const name = match[1];
			if (index.has(name)) continue;
			const start = match.index + match[0].length;
			const end = text.indexOf(";\n", start);
			const rhs = text.slice(start, end < 0 ? undefined : end);
			const parts = splitTopLevel(rhs, "&").map((p) => p.trim());
			if (parts.length === 0 || parts.some((p) => !/^(\{|[A-Z])/.test(p)))
				continue;
			const entry = {
				extends: [],
				members: new Map(),
				exported: true,
				alias: true,
			};
			for (const part of parts) {
				if (part.startsWith("{")) {
					for (const [k, v] of members(part.slice(1, -1)))
						entry.members.set(k, v);
				} else entry.extends.push(baseName(part));
			}
			index.set(name, entry);
		}
	}
	return index;
}

function splitTopLevel(text, sep) {
	const parts = [];
	let depth = 0;
	let current = "";
	for (const c of text) {
		if ("({[<".includes(c)) depth++;
		else if (")}]>".includes(c)) depth--;
		if (c === sep && depth === 0) {
			parts.push(current);
			current = "";
		} else current += c;
	}
	if (current.trim()) parts.push(current);
	return parts;
}

/** An interface body's members: `name -> { type, doc, documentedDefault, optional }`. */
function members(body) {
	const out = new Map();
	let i = 0;
	let doc = "";
	let documentedDefault = "";
	while (i < body.length) {
		const rest = body.slice(i);
		const ws = /^\s+/.exec(rest);
		if (ws) {
			i += ws[0].length;
			continue;
		}
		if (rest.startsWith("/**")) {
			const end = body.indexOf("*/", i);
			const lines = docLines(body.slice(i + 3, end));
			doc = docText(lines);
			documentedDefault =
				/(?:^|\s)@default\s+(.+?)\s*$/m
					.exec(lines.join("\n"))?.[1]
					.replaceAll("`", "") ?? "";
			i = end + 2;
			continue;
		}
		if (rest.startsWith("//")) {
			i = body.indexOf("\n", i) + 1 || body.length;
			continue;
		}
		if (rest.startsWith("/*")) {
			i = body.indexOf("*/", i) + 2;
			continue;
		}
		const head = /^(?:readonly\s+)?(\w+)(\?)?\s*:/.exec(rest);
		let end = i;
		while (end < body.length && body[end] !== ";" && body[end] !== "\n") {
			end =
				"({[<".includes(body[end]) && body[end] !== "<"
					? skipBalanced(body, end)
					: end + 1;
			if (body[end - 1] === "<") end = skipBalanced(body, end - 1);
		}
		// A member's type can continue on the next line (a union starting with `|`).
		while (/^\n\s*\|/.test(body.slice(end, end + 40))) {
			end++;
			while (end < body.length && body[end] !== ";" && body[end] !== "\n") {
				end = "({[".includes(body[end]) ? skipBalanced(body, end) : end + 1;
			}
		}
		if (head) {
			out.set(head[1], {
				type: body
					.slice(i + head[0].length, end)
					.replace(/\s+/g, " ")
					.trim(),
				doc,
				documentedDefault,
				optional: head[2] === "?",
			});
		}
		doc = "";
		documentedDefault = "";
		i = end + 1;
	}
	return out;
}

/**
 * A member of `name` or of an interface it extends, nearest first, with `owner` naming the
 * interface that declares it.
 */
function findMember(interfaces, name, key, seen = new Set()) {
	if (seen.has(name)) return undefined;
	seen.add(name);
	const iface = interfaces.get(name);
	if (!iface) return undefined;
	if (iface.members.has(key)) {
		const member = iface.members.get(key);
		// A redeclared member without a comment of its own keeps the inherited one.
		const inherited = member.doc
			? undefined
			: iface.extends
					.map((parent) => findMember(interfaces, parent, key, seen))
					.find((m) => m?.doc);
		return {
			...member,
			doc: member.doc || inherited?.doc || "",
			documentedDefault:
				member.documentedDefault || inherited?.documentedDefault || "",
			owner: name,
		};
	}
	for (const parent of iface.extends) {
		const found = findMember(interfaces, parent, key, seen);
		if (found) return found;
	}
	return undefined;
}

/** Interfaces searched for a prop that its definition's own props type leaves undescribed. */
const BASES = [
	"ShapeProps",
	"Shape3DProps",
	"NodeProps",
	"InteractionProps",
	"InteractionHandlers",
	"ChartProps",
];

/** A props table: one row per `[key, default as shown, member]`. */
function propsTable(rows) {
	let out = "| Prop | Type | Default | Description |\n|---|---|---|---|\n";
	for (const [key, shown, member] of rows) {
		const required = member && !member.optional ? " (required)" : "";
		out += `| \`${key}\`${required} | ${member ? `\`${cell(member.type)}\`` : ""} | ${shown} | ${cell(firstParagraph(member?.doc ?? ""))} |\n`;
	}
	return `${out}\n`;
}

function formatDefault(value) {
	if (value === undefined) return "";
	if (typeof value === "function") return "";
	const json = JSON.stringify(value);
	if (json === undefined || json.length > 40) return "";
	return `\`${json}\``;
}

/**
 * The default a table shows: the descriptor's value, or the `@default` of a prop whose definition
 * applies its default while it builds.
 */
function shownDefault(desc, member) {
	const { default: value } = desc ?? {};
	if (value !== undefined) return formatDefault(value);
	const documented = member?.documentedDefault;
	if (!documented) return "";
	// "the identity" is prose; everything else is code.
	return /^[a-z]+ [a-z]/i.test(documented)
		? cell(documented)
		: `\`${cell(documented)}\``;
}

/** The value most of `values` share; the first of them on a tie. */
function mostCommon(values) {
	const counts = new Map();
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
	return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** A definition's props, split into its own and those a public interface it extends declares. */
function propRows(item) {
	const { interfaces } = item;
	const propsName = [item.doc.propsType, `${item.value.name}Props`].find(
		(n) => n && interfaces.has(n),
	);
	const type = interfaces.get(propsName);
	const base = (key) =>
		BASES.map((b) => findMember(interfaces, b, key)).find(Boolean);
	return (
		Object.entries(item.value.descriptor)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([key, desc]) => {
				let member =
					(propsName && findMember(interfaces, propsName, key)) || base(key);
				if (member && !member.doc) {
					const same = base(key);
					if (same?.type === member.type)
						member = {
							...member,
							doc: same.doc,
							documentedDefault: same.documentedDefault,
						};
				}
				const own =
					!member ||
					member.owner === propsName ||
					!interfaces.get(member.owner).exported;
				return {
					key,
					shown: shownDefault(desc, member),
					member,
					owner: own ? undefined : member.owner,
					declares: member?.owner === propsName,
					part: Boolean(type?.alias && type.extends.includes(member?.owner)),
				};
			})
			// A descriptor can spread a wider set than its props type accepts.
			.filter((row) => row.member || !propsName)
	);
}

/**
 * The default a shared table shows for each `Interface.prop`: the one most definitions have, and
 * on a tie the one of the definition whose props type the interface is. A definition with another
 * default lists the prop in its own table.
 */
function usualDefaults(rows) {
	const values = new Map();
	for (const { key, shown, member, declares } of rows) {
		if (!member) continue;
		const id = `${member.owner}.${key}`;
		const list = values.get(id) ?? [];
		if (declares) list.unshift(shown);
		else list.push(shown);
		values.set(id, list);
	}
	return new Map([...values].map(([id, list]) => [id, mostCommon(list)]));
}

// A pipe would end the table cell, so it is escaped. Backslashes stay as they are: cells hold
// code spans, where a doubled backslash would show as two.
function cell(text) {
	return text.split("|").join("\\|").replace(/\n+/g, " ").trim();
}

function firstParagraph(text) {
	return (
		text
			.split(/\n\s*\n/)[0]
			?.replace(/\s+/g, " ")
			.trim() ?? ""
	);
}

/** Gallery entries by the definitions and verbs their main example uses. */
function galleryIndex() {
	if (!existsSync(galleryDir)) return () => undefined;
	const entries = [];
	for (const file of readdirSync(galleryDir).filter((f) =>
		f.endsWith(".mdx"),
	)) {
		const text = readFileSync(join(galleryDir, file), "utf8");
		const example = /^example:\s*"?([^"\n]+)"?/m.exec(text)?.[1];
		const title = /^title:\s*"?([^"\n]+)"?/m.exec(text)?.[1];
		if (!example) continue;
		for (const ext of [".tsx", ".ts"]) {
			const path = join(examplesDir, `${example}${ext}`);
			if (existsSync(path)) {
				entries.push({
					id: file.replace(/\.mdx$/, ""),
					title,
					source: readFileSync(path, "utf8"),
				});
			}
		}
	}
	entries.sort((a, b) => a.id.localeCompare(b.id));
	return (name, component) =>
		entries.find(
			(e) =>
				new RegExp(`<${component}[\\s/>]`).test(e.source) ||
				new RegExp(`\\b${name}(\\.create)?\\(`).test(e.source),
		);
}

/** Chart examples (`src/examples/plotting/`) by the definitions they use, linked to /charts/. */
function chartIndex() {
	const dir = join(examplesDir, "plotting");
	if (!existsSync(dir)) return () => undefined;
	const charts = readdirSync(dir)
		.filter((f) => f.endsWith(".tsx"))
		.sort()
		.map((file) => {
			const source = readFileSync(join(dir, file), "utf8");
			const id = file
				.replace(/\.tsx$/, "")
				.replace(/([a-z0-9])([A-Z])/g, "$1-$2")
				.replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
				.toLowerCase();
			const title = /^\s*title:\s*"([^"]+)"/m.exec(source)?.[1] ?? id;
			return { id, title, source };
		});
	return (name, component) =>
		charts.find(
			(e) =>
				new RegExp(`<${component}[\\s/>]`).test(e.source) ||
				new RegExp(`\\b${name}(\\.create)?\\(`).test(e.source),
		);
}

export async function render() {
	const files = {
		core: sourceFiles(join(packages, "core/src")),
		charts: sourceFiles(join(packages, "charts/src")),
	};
	const decls = {
		core: declarationIndex(files.core),
		charts: declarationIndex(files.charts),
	};
	// The packages reuse a few names (`TreeProps`), so each looks in its own files first.
	const interfaces = {
		core: interfaceIndex(files.core),
		charts: new Map([
			...interfaceIndex(files.core),
			...interfaceIndex(files.charts),
		]),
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
		const pkg = entry.split("/")[1];
		for (const [name, value] of Object.entries(module)) {
			// An entry can export another's value again; `tree` is a different definition in each.
			if ([...seen.values()].some((item) => item.value === value)) continue;
			const doc = decls[pkg].get(name);
			if (!doc || doc.hidden) continue;
			const isDefinition =
				value !== null &&
				typeof value === "object" &&
				"create" in value &&
				"descriptor" in value;
			const isVerb =
				typeof value === "function" && VERB_CATEGORIES.includes(doc.category);
			const kind = isDefinition
				? "definition"
				: isVerb
					? "verb"
					: typeof value === "function"
						? "function"
						: undefined;
			if (!kind) continue;
			const family = FAMILIES.find(
				(f) => f.kinds.includes(kind) && f.categories.includes(doc.category),
			);
			if (!family && kind !== "function") {
				const allowed =
					kind === "definition" ? DEFINITION_CATEGORIES : VERB_CATEGORIES;
				throw new Error(
					`Give ${name} an @category that names a reference family (${allowed.join(", ")}); it has "${doc.category ?? "none"}".`,
				);
			}
			if (!family) continue;
			seen.set(`${pkg}.${name}`, {
				name,
				entry,
				kind,
				family: family.slug,
				doc,
				value,
				interfaces: interfaces[pkg],
			});
		}
	}

	const rowsOf = new Map(
		[...seen.values()]
			.filter((item) => item.kind === "definition")
			.map((item) => [item, propRows(item)]),
	);
	// The base of a props type written as an intersection is shared only if another uses it.
	const users = new Map();
	for (const [item, rows] of rowsOf)
		for (const { owner } of rows)
			users.set(owner, (users.get(owner) ?? new Set()).add(item));
	for (const row of [...rowsOf.values()].flat())
		if (row.part && users.get(row.owner)?.size === 1) row.owner = undefined;
	const sharedDefaults = usualDefaults([...rowsOf.values()].flat());

	const findGallery = galleryIndex();
	const findChart = chartIndex();
	const pages = new Map();
	for (const [order, family] of FAMILIES.entries()) {
		const items = [...seen.values()]
			.filter((i) => i.family === family.slug)
			.sort((a, b) => a.name.localeCompare(b.name));
		let body = "";
		/** Inherited props interfaces used on this page: name -> rows, for "Shared props". */
		const shared = new Map();
		const intro = {
			definition:
				"Each definition is a lowercase value in the core (`circle.create(props)`) and a component in each binding (`<Circle>`), with the same props.",
			verb: "Each verb returns an animation; `play()` it, or pass it to a composition such as `sequence()`.",
			function: "Plain functions from the core package.",
		}[family.kinds[0]];
		body += `${intro}\n\n`;
		for (const item of items) {
			const component = item.value.name;
			const heading =
				item.kind === "definition"
					? `\`${item.name}\`, \`<${component}>\``
					: `\`${item.name}\``;
			body += `## ${heading}\n\n`;
			body += `\`\`\`ts\nimport { ${item.name} } from "${item.entry}";\n\`\`\`\n\n`;
			if (item.doc.signature && item.kind !== "definition") {
				body += `\`\`\`ts\n${item.doc.signature}\n\`\`\`\n\n`;
			}
			if (item.doc.text) body += `${item.doc.text}\n\n`;
			if (item.kind === "definition") {
				const own = [];
				const inherited = new Map();
				for (const { key, shown, member, owner } of rowsOf.get(item)) {
					const usual = owner && sharedDefaults.get(`${owner}.${key}`);
					if (!owner || (shown && shown !== usual))
						own.push([key, shown, member]);
					if (owner) {
						const rows = inherited.get(owner) ?? [];
						rows.push([key, usual, member]);
						inherited.set(owner, rows);
					}
				}
				if (own.length > 0) body += propsTable(own);
				if (inherited.size > 0) {
					const names = [...inherited.keys()].sort();
					body += `Also takes the ${names.map((n) => `[\`${n}\`](#${n.toLowerCase()})`).join(", ")} props.\n\n`;
					for (const [name, rows] of inherited) {
						const table = shared.get(name) ?? new Map();
						for (const row of rows) table.set(row[0], row);
						shared.set(name, table);
					}
				}
			}
			const gallery = findGallery(item.name, component);
			const chart = gallery ? undefined : findChart(item.name, component);
			if (gallery)
				body += `Seen in the gallery: [${gallery.title}](/gallery/${gallery.id}/).\n\n`;
			else if (chart)
				body += `Seen in the charts: [${chart.title}](/charts/${chart.id}/).\n\n`;
		}
		if (shared.size > 0) {
			body +=
				"## Shared props\n\nProps that several definitions on this page take.\n\n";
			for (const name of [...shared.keys()].sort()) {
				body += `### \`${name}\`\n\n${propsTable([...shared.get(name).values()].sort(([a], [b]) => a.localeCompare(b)))}`;
			}
		}
		pages.set(
			family.slug,
			`---\ntitle: ${JSON.stringify(family.title)}\nsummary: ${JSON.stringify(family.summary)}\norder: ${order}\n---\n\n` +
				`<!-- Generated by docs/scripts/make-reference.mjs from the packages' JSDoc. Do not edit. -->\n\n` +
				body.trimEnd() +
				"\n",
		);
	}
	return pages;
}

/** A site page as a skill reference: a plain heading for the frontmatter, absolute links. */
function forSkill(text) {
	const [, front, body] =
		/^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/.exec(text) ?? [];
	const title = JSON.parse(/^title: (.*)$/m.exec(front)[1]);
	const summary = JSON.parse(/^summary: (.*)$/m.exec(front)[1]);
	return `# ${title}\n\n${summary}\n\n${body}`.replace(
		/\]\(\/(?!\/)/g,
		"](https://sophistry.dev/",
	);
}

const pages = await render();
const outputs = [
	...[...pages].map(([slug, text]) => [join(outDir, `${slug}.md`), text]),
	...[...pages].map(([slug, text]) => [
		join(skillDir, `${slug}.md`),
		forSkill(text),
	]),
];
if (process.argv.includes("--check")) {
	const stale = outputs.filter(
		([path, text]) => !existsSync(path) || readFileSync(path, "utf8") !== text,
	);
	if (stale.length > 0) {
		console.error(
			`Reference pages out of date (${stale.map(([p]) => relative(join(docs, ".."), p)).join(", ")}): run node docs/scripts/make-reference.mjs`,
		);
		process.exit(1);
	}
} else {
	for (const dir of [outDir, skillDir]) {
		rmSync(dir, { recursive: true, force: true });
		mkdirSync(dir, { recursive: true });
	}
	for (const [path, text] of outputs) writeFileSync(path, text);
}
