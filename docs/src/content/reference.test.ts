// The generated reference pages (docs/scripts/make-reference.mjs) describe every prop and leave
// out no public function of the categories they cover. `pnpm codegen:check` keeps the pages
// current; this checks what the generator finds.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const dir = join(dirname(fileURLToPath(import.meta.url)), "reference");
const pages = new Map(
	readdirSync(dir).map((file) => [file, readFileSync(join(dir, file), "utf8")]),
);

/** The section under a `## ` or `### ` heading that starts with the name in code. */
function section(file: string, name: string): string {
	const text = pages.get(file) ?? "";
	const start = text.search(new RegExp(`^##+ \`${name}\``, "m"));
	if (start < 0) return "";
	const end = text.slice(start + 3).search(/^##+ /m);
	return end < 0 ? text.slice(start) : text.slice(start, start + 3 + end);
}

test("every prop in the reference has a type and a description", () => {
	const gaps: string[] = [];
	for (const [file, text] of pages) {
		let heading = "";
		for (const line of text.split("\n")) {
			if (/^##+ /.test(line)) heading = line;
			// Pipes inside a cell are escaped, so an unescaped one ends the cell.
			const cells = line.split(/(?<!\\)\|/).map((c) => c.trim());
			if (!/^`\w+`/.test(cells[1] ?? "") || cells.length !== 6) continue;
			if (!cells[2] || !cells[4] || /@default/.test(cells[4]))
				gaps.push(`${file} ${heading}: ${cells[1]}`);
		}
	}
	expect(gaps).toEqual([]);
});

test("async functions are in the reference", () => {
	for (const name of ["captureFrame", "exportFrames", "renderFrames"])
		expect(section("extending-and-export.md", name)).toContain(
			"async function",
		);
});

test("a default a definition applies while it builds is in the Default column", () => {
	expect(section("charts.md", "pairPlot")).toMatch(
		/^\| `radius` \|.*\| `0\.05` \| Marker radius\. \|$/m,
	);
});

test("a definition shows its own default where it differs from the shared one", () => {
	expect(section("coordinates-and-plots.md", "ShapeProps")).toMatch(
		/^\| `fillOpacity` \|.*\| `1` \|/m,
	);
	expect(section("coordinates-and-plots.md", "areaUnderGraph")).toMatch(
		/^\| `fillOpacity` \|.*\| `0\.3` \|/m,
	);
});

test("definitions that share a name across packages keep their own props", () => {
	expect(section("coordinates-and-plots.md", "tree")).toContain(
		"| `root` (required) | `TreeNodeSpec` |",
	);
	expect(section("charts.md", "tree")).toContain(
		'import { tree } from "@sophistry/charts";',
	);
});
