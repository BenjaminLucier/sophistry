/**
 * `sophistry-codegen.json`: the component files a package generates. Each
 * target turns one entry's definitions into one file of components for one
 * binding, so a package that defines its own shapes (charts, a chess board)
 * ships its own `/solid` and `/react` components without any binding knowing
 * about it.
 *
 * ```json
 * {
 * 	"targets": [
 * 		{
 * 			"source": "@sophistry/charts",
 * 			"wrap": "@sophistry/solidjs/wrap",
 * 			"out": "src/solid/charts.gen.ts"
 * 		}
 * 	]
 * }
 * ```
 */

import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

/** One generated file. */
export interface Target {
	/** The entry whose `/definitions` subpath lists the definitions (`@sophistry/charts`). */
	source: string;
	/** The module the file imports `wrap` and `ComponentProps` from (`@sophistry/solidjs/wrap`). */
	wrap: string;
	/** The file to write, relative to the config file. */
	out: string;
	/** Component names by export name, for a definition whose own name collides or reads badly. */
	renames?: Readonly<Record<string, string>>;
	/** Names the importing module already exports, which no component may take. */
	reserved?: readonly string[];
}

/** A parsed config: its targets, and the folder their paths are relative to. */
export interface Config {
	directory: string;
	targets: readonly Target[];
}

export const CONFIG_FILE = "sophistry-codegen.json";

/**
 * Reads and checks a config file.
 *
 * @param path - The file.
 * @returns Its targets and folder.
 * @throws When the file is missing a field or has one of the wrong type.
 */
export async function readConfig(path: string): Promise<Config> {
	const raw: unknown = JSON.parse(await readFile(path, "utf8"));
	const targets = (raw as { targets?: unknown }).targets;
	if (!Array.isArray(targets)) {
		throw new Error(`${path}: expected a "targets" array.`);
	}
	targets.forEach((target: Partial<Target>, index) => {
		for (const key of ["source", "wrap", "out"] as const) {
			if (typeof target?.[key] !== "string") {
				throw new Error(`${path}: targets[${index}].${key} must be a string.`);
			}
		}
	});
	return { directory: dirname(resolve(path)), targets: targets as Target[] };
}
