/**
 * Loads an entry's `definitions` export under plain Node, resolved from the
 * package being generated for, as its own imports would be.
 *
 * Published packages ship JavaScript. Workspace packages' `exports` may point
 * at their TypeScript source instead, whose
 * relative imports name the emitted file (`import { x } from "./scene/index.js"`).
 * Node strips the types itself; these hooks map such a `.js` specifier to the
 * `.ts` or `.tsx` file beside it, as TypeScript does, and stub asset imports
 * (`?url`, `?raw`, fonts, styles), which only a bundler understands and no
 * definition needs.
 */

import { createRequire, registerHooks } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const ASSET =
	/\?(url|raw|inline|worker)(&[\w-]+)*$|\.(css|woff2?|ttf|otf|png|svg)$/;

let registered = false;

/** Registers the resolve and load hooks once per process. */
export function registerSourceHooks(): void {
	if (registered) return;
	registered = true;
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
}

/** A definition as codegen reads it. */
export interface LoadedDefinition {
	readonly name: string;
	readonly kind: string;
}

/**
 * Imports `<source>/definitions`, resolved from `directory`, and returns its
 * `definitions` record, or null when the entry has no `/definitions` subpath.
 *
 * @param source - The entry (`@sophistry/charts`).
 * @param directory - The folder to resolve it from (the config file's).
 * @throws When the package is not installed there, or its definitions module
 * fails to load or has no `definitions` export.
 */
export async function loadDefinitions(
	source: string,
	directory: string,
): Promise<Record<string, LoadedDefinition> | null> {
	registerSourceHooks();
	const specifier = `${source}/definitions`;
	let path: string;
	try {
		path = createRequire(join(directory, "noop.js")).resolve(specifier);
	} catch (error) {
		if ((error as { code?: string }).code === "ERR_PACKAGE_PATH_NOT_EXPORTED") {
			return null;
		}
		throw error;
	}
	const module: { definitions?: unknown } = await import(
		pathToFileURL(path).href
	);
	const definitions = module.definitions;
	if (typeof definitions !== "object" || definitions === null) {
		throw new Error(`${specifier} has no \`definitions\` export.`);
	}
	return definitions as Record<string, LoadedDefinition>;
}
