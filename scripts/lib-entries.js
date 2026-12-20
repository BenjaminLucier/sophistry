// The `build.lib.entry` map of a package's Vite config, read from its package.json: one entry per
// subpath, named after the file `publishConfig.exports` publishes (`./dist/entries/latex.js` →
// `entries/latex`) and built from the source file `exports` points at in the workspace.
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * @param {string} directory - The package's folder (its vite.config's `import.meta.dirname`).
 * @returns {Record<string, string>} Output name → source file, relative to the package.
 */
export function libEntries(directory) {
	const pkg = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
	const entries = {};
	for (const [subpath, published] of Object.entries(
		pkg.publishConfig.exports,
	)) {
		const source = pkg.exports[subpath];
		const file = typeof published === "string" ? published : published.default;
		const name = /^\.\/dist\/(.+)\.js$/.exec(file)?.[1];
		if (typeof source !== "string" || !name) {
			throw new Error(
				`${pkg.name}: "${subpath}" needs a source and a ./dist/*.js file`,
			);
		}
		entries[name] = source.slice(2);
	}
	return entries;
}
