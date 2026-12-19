/**
 * `@sophistry/core/random` is a leaf: no imports beyond the generator module, no DOM, no side
 * effects.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as entry from "./random.js";

const here = dirname(fileURLToPath(import.meta.url));

function withoutComments(source: string): string {
	return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

/** Every relative module reachable from `file` through import and export-from statements. */
function reachable(file: string, seen = new Set<string>()): Set<string> {
	const path = file.replace(/\.js$/, ".ts");
	if (seen.has(path)) return seen;
	seen.add(path);
	const source = withoutComments(readFileSync(path, "utf8"));
	for (const match of source.matchAll(
		/(?:import|export)\s[^"';]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g,
	)) {
		const specifier = (match[1] ?? match[2] ?? match[3]) as string;
		if (!specifier.startsWith(".")) {
			throw new Error(`${path} imports the bare module ${specifier}`);
		}
		reachable(resolve(dirname(path), specifier), seen);
	}
	return seen;
}

describe("@sophistry/core/random entry", () => {
	it("reaches only the generator module", () => {
		const modules = [...reachable(resolve(here, "random.ts"))].map((p) =>
			p.slice(resolve(here, "..").length + 1),
		);
		expect(modules.sort()).toEqual(["entries/random.ts", "geometry/random.ts"]);
	});

	it("touches no browser global", () => {
		const source = readFileSync(resolve(here, "../geometry/random.ts"), "utf8");
		const code = source
			.replace(/\/\*[\s\S]*?\*\//g, "")
			.replace(/\/\/.*$/gm, "");
		for (const name of [
			"document",
			"window",
			"navigator",
			"HTMLElement",
			"Canvas",
			"requestAnimationFrame",
		]) {
			expect(code, name).not.toMatch(new RegExp(`\\b${name}\\b`));
		}
	});

	it("exports the generator and the key hash, nothing else", () => {
		expect(Object.keys(entry).sort()).toEqual(["hashUnit", "random"]);
		expect(entry.random(1)()).toBe(entry.random(1)());
	});

	it("is the same generator the root exports", async () => {
		const root = await import("../index.js");
		expect(root.random).toBe(entry.random);
	});
});
