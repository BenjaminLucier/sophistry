/**
 * Loads an entry under plain Node, resolved from the package being generated
 * for, as its own imports would be, and picks out the definitions among its
 * exports.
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
	readonly kind: "primitive" | "composite";
	readonly name: string;
	readonly descriptor: object;
	readonly container: boolean;
	readonly create: (...args: never[]) => unknown;
}

/**
 * Whether an export is a definition: what `definePrimitive`, `defineShape`,
 * `defineComposite` and friends return. That is a non-null object with
 *
 * - `kind`: `"primitive"` or `"composite"`,
 * - `name`: a non-empty string (the component name),
 * - `descriptor`: a non-null object (the per-prop metadata),
 * - `container`: a boolean (whether its nodes take children),
 * - `create`: a function (makes a node).
 *
 * Every other export (functions, constants, classes, contexts, records of
 * options) fails at least one of these and is ignored.
 *
 * @param value - An export of the source entry.
 * @returns Whether codegen generates a component for it.
 */
export function isDefinition(value: unknown): value is LoadedDefinition {
	if (typeof value !== "object" || value === null) return false;
	const candidate = value as Record<string, unknown>;
	return (
		(candidate.kind === "primitive" || candidate.kind === "composite") &&
		typeof candidate.name === "string" &&
		candidate.name.length > 0 &&
		typeof candidate.descriptor === "object" &&
		candidate.descriptor !== null &&
		typeof candidate.container === "boolean" &&
		typeof candidate.create === "function"
	);
}

/**
 * The definitions among a module's exports, by export name, sorted by name so
 * the output is stable. See {@link isDefinition}.
 *
 * @param module - A module namespace (`import * as entry from "..."`).
 */
export function pickDefinitions(
	module: object,
): Record<string, LoadedDefinition> {
	const found = Object.entries(module)
		.filter(([, value]) => isDefinition(value))
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
	return Object.fromEntries(found) as Record<string, LoadedDefinition>;
}

/**
 * Imports `source`, resolved from `directory`, and returns the definitions it
 * exports, by export name (empty when it exports none).
 *
 * @param source - The entry (`@sophistry/charts`, `@sophistry/core/latex`).
 * @param directory - The folder to resolve it from (the config file's).
 * @throws When the entry is not installed there, or fails to load.
 */
export async function loadDefinitions(
	source: string,
	directory: string,
): Promise<Record<string, LoadedDefinition>> {
	registerSourceHooks();
	const path = createRequire(join(directory, "noop.js")).resolve(source);
	const module: object = await import(pathToFileURL(path).href);
	return pickDefinitions(module);
}
