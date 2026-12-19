/**
 * KaTeX and opentype.js are reached only through `@sophistry/core/latex`:
 * katex is an optional peer, so an app that never typesets must be able to
 * import every other entry without it installed.
 */

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const IMPORT =
	/(?:import|export)\s[^"']*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s*["']([^"']+)["']/g;
const HEAVY = /^(katex|opentype\.js)(\/|$)/;

/** Every bare specifier reachable from `entry` through relative imports. */
function reachable(entry: string): Map<string, string> {
	const bare = new Map<string, string>();
	const seen = new Set<string>();
	const queue = [entry];
	while (queue.length > 0) {
		const file = queue.pop() as string;
		if (seen.has(file)) continue;
		seen.add(file);
		const source = readFileSync(file, "utf8").replace(
			/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm,
			"",
		);
		for (const match of source.matchAll(IMPORT)) {
			const specifier = match[1] ?? match[2] ?? match[3];
			if (specifier.startsWith(".")) {
				queue.push(resolve(dirname(file), specifier.replace(/\.js$/, ".ts")));
			} else if (!bare.has(specifier)) {
				bare.set(specifier, file);
			}
		}
	}
	return bare;
}

describe("katex and opentype.js stay behind the latex entry", () => {
	for (const entry of [
		"../index.ts",
		"geometry.ts",
		"color.ts",
		"random.ts",
		"themes.ts",
		"3d.ts",
		"binding.ts",
		"testing.ts",
		"renderer.ts",
		"internal.ts",
		"definitions.ts",
		"3d-definitions.ts",
	]) {
		it(entry, () => {
			const heavy = [...reachable(join(here, entry))].filter(([specifier]) =>
				HEAVY.test(specifier),
			);
			expect(heavy).toEqual([]);
		});
	}

	it("the latex entry does reach them", () => {
		const specifiers = [...reachable(join(here, "latex.ts")).keys()];
		expect(specifiers.some((specifier) => HEAVY.test(specifier))).toBe(true);
	});
});
