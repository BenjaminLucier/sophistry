/**
 * Turns a page's MDX source into plain Markdown for its twin (`<page>.md`), llms-full.txt and
 * the search index. A `<Stage>` becomes its caption and the example's source; other components
 * keep only their text.
 */

export interface StageSource {
	caption: string;
	lang: string;
	source: string;
	url: string;
}

/** Looks up a `<Stage example="...">`'s text by example name. */
export type StageLookup = (example: string) => StageSource;

const IMPORT = /^import\s[\s\S]*?\sfrom\s+["'][^"']+["'];?[ \t]*\n/gm;
const COMMENT = /\{\/\*[\s\S]*?\*\/\}\n?|<!--[\s\S]*?-->\n?/g;
const STAGE = /<Stage\b([^>]*?)\/>/g;
const ATTR = /(\w+)=(?:"([^"]*)"|\{"([^"]*)"\})/g;
const TAG_LINE = /^[ \t]*<\/?[A-Z][\w.]*(?:\s[^>]*)?\/?>[ \t]*\n/gm;
const INLINE_TAG = /<\/?[A-Z][\w.]*(?:\s[^>]*)?\/?>/g;

function attributes(raw: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [, key, a, b] of raw.matchAll(ATTR)) {
		if (key) out[key] = a ?? b ?? "";
	}
	return out;
}

const CODE = /^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[ \t]*$|`[^`\n]+`/gm;

export function mdxToMarkdown(body: string, stage: StageLookup): string {
	// Code is set aside first, so a `<Circle>` in a code span or block survives the tag removal.
	const code: string[] = [];
	const shielded = body.replace(CODE, (m) => `\uE000${code.push(m) - 1}\uE000`);
	const text = withoutComments(shielded.replace(IMPORT, ""))
		.replace(STAGE, (_, raw: string) => {
			const attrs = attributes(raw);
			const found = stage(attrs.example ?? "");
			const caption = attrs.caption ?? found.caption;
			const fence = found.source.includes("```") ? "````" : "```";
			const block = [
				`${fence}${found.lang}`,
				found.source.trimEnd(),
				fence,
			].join("\n");
			return [
				caption
					? `*Live example: ${caption}* ([run it](${found.url}))`
					: `[Live example](${found.url})`,
				"",
				`\uE000${code.push(block) - 1}\uE000`,
			].join("\n");
		})
		.replace(TAG_LINE, "")
		.replace(INLINE_TAG, "")
		.replace(/\n{3,}/g, "\n\n")
		.replace(/\uE000(\d+)\uE000/g, (_, i: string) => code[Number(i)] ?? "");
	return `${text.trim()}\n`;
}

/** Removes comments until none is left, so removing one cannot join the pieces of another. */
function withoutComments(text: string): string {
	let previous: string;
	let current = text;
	do {
		previous = current;
		current = current.replace(COMMENT, "");
	} while (current !== previous);
	return current;
}

/** The `##`/`###` headings of a Markdown text, for search. */
export function headings(markdown: string): string[] {
	return [...markdown.matchAll(/^#{2,3}\s+(.+)$/gm)].map((m) =>
		(m[1] ?? "").trim(),
	);
}

/** Markdown reduced to words, for search: no code, links kept as their text. */
export function plainText(markdown: string): string {
	return markdown
		.replace(/^(`{3,})[\s\S]*?^\1/gm, " ")
		.replace(/`([^`]*)`/g, "$1")
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/[#*_>|-]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}
