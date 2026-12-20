/**
 * `@sophistry/codegen`: generates framework components from sophistry
 * definitions. The `sophistry-codegen` command reads a package's
 * `sophistry-codegen.json`; these are the functions behind it.
 *
 * @module @sophistry/codegen
 */

export type { Config, Target } from "./config.ts";
export { CONFIG_FILE, readConfig } from "./config.ts";
export type {
	DefinitionsBySource,
	GeneratedFile,
	PlanOptions,
} from "./generate.ts";
export { planFiles, staleFiles, writeFiles } from "./generate.ts";
export type { LoadedDefinition } from "./load.ts";
export { isDefinition, loadDefinitions, pickDefinitions } from "./load.ts";
export type { EntryInput, EntryItem } from "./render.ts";
export { renderEntry, validateItems } from "./render.ts";
