/**
 * `sophistry-codegen.json`: the component files a package generates. Each
 * target turns one entry's definitions into one file of components for one
 * binding, so a package that defines its own shapes ships its own `/solid` and
 * `/react` components.
 */

import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

/** One generated file. */
export interface Target {
	/** The entry whose exported definitions get components (`@sophistry/charts`). */
	source: string;
	/** The module the file imports `wrap` and `ComponentProps` from (`@sophistry/solidjs`). */
	wrap: string;
	/** The file to write, relative to the config file. */
	out: string;
	/** Component names by export name, for a definition whose own name collides or reads badly. */
	renames?: Readonly<Record<string, string>>;
	/** Names the importing module already exports, which no component may take. */
	reserved?: readonly string[];
	/** A JSON file (relative to the config) holding more reserved names. */
	reservedFile?: string;
}

/** A parsed config: its targets, and the folder their paths are relative to. */
export interface Config {
	directory: string;
	targets: readonly Target[];
}

export const CONFIG_FILE = "sophistry-codegen.json";

function isStringArray(value: unknown): value is string[] {
	return (
		Array.isArray(value) && value.every((item) => typeof item === "string")
	);
}

function isStringRecord(value: unknown): value is Record<string, string> {
	return (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		isStringArray(Object.values(value))
	);
}

/** The JSON in the file at `path`; `what` names the file when there is none. */
async function readJson(path: string, what: string): Promise<unknown> {
	let text: string;
	try {
		text = await readFile(path, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		throw new Error(`no ${what} at ${path}.`, { cause: error });
	}
	try {
		return JSON.parse(text);
	} catch (error) {
		throw new Error(`${path} is not valid JSON: ${(error as Error).message}`, {
			cause: error,
		});
	}
}

/**
 * Reads and checks a config file.
 *
 * @param path - The file.
 * @returns Its targets and folder.
 * @throws When the file is missing or not JSON, or a field is missing or of the wrong type.
 */
export async function readConfig(path: string): Promise<Config> {
	const raw = await readJson(path, "config file");
	const targets = (raw as { targets?: unknown } | null)?.targets;
	if (!Array.isArray(targets)) {
		throw new Error(`${path}: expected a "targets" array.`);
	}
	const directory = dirname(resolve(path));
	const resolved: Target[] = [];
	for (const [index, target] of (targets as Partial<Target>[]).entries()) {
		for (const key of ["source", "wrap", "out"] as const) {
			if (typeof target?.[key] !== "string") {
				throw new Error(`${path}: targets[${index}].${key} must be a string.`);
			}
		}
		if (target.renames !== undefined && !isStringRecord(target.renames)) {
			throw new Error(
				`${path}: targets[${index}].renames must map export names to component names.`,
			);
		}
		if (target.reserved !== undefined && !isStringArray(target.reserved)) {
			throw new Error(
				`${path}: targets[${index}].reserved must be an array of strings.`,
			);
		}
		let reserved = target.reserved;
		if (target.reservedFile !== undefined) {
			if (typeof target.reservedFile !== "string") {
				throw new Error(
					`${path}: targets[${index}].reservedFile must be a string.`,
				);
			}
			const file = resolve(directory, target.reservedFile);
			const loaded = await readJson(file, "reserved names file");
			if (!isStringArray(loaded)) {
				throw new Error(`${file}: expected an array of strings.`);
			}
			reserved = [...(reserved ?? []), ...loaded];
		}
		resolved.push({ ...(target as Target), reserved });
	}
	return { directory, targets: resolved };
}
