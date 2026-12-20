import type { Options } from "minisearch";

/** Shared by the index builder (search-index.json.ts) and the search dialog, which must match. */
export const SEARCH_OPTIONS: Options = {
	fields: ["title", "summary", "headings", "text"],
	storeFields: ["title", "section", "summary"],
	searchOptions: {
		boost: { title: 4, headings: 2, summary: 1.5 },
		prefix: true,
		fuzzy: 0.15,
		combineWith: "AND",
	},
};
