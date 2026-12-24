/**
 * Plans, compares and writes the generated component files.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { Target } from "./config.ts";
import { type EntryItem, renderEntry } from "./render.ts";

export interface GeneratedFile {
	/** Absolute path. */
	path: string;
	content: string;
}

/** Each source entry's definitions by export name. */
export type DefinitionsBySource = ReadonlyMap<
	string,
	Readonly<Record<string, { readonly name: string }>>
>;

export interface PlanOptions {
	/** The folder target paths are relative to. */
	directory: string;
	targets: readonly Target[];
	definitions: DefinitionsBySource;
}

/**
 * The file each target generates.
 *
 * @throws When a target's names are invalid or collide (see `validateItems`),
 *   or two targets write one file.
 */
export function planFiles(options: PlanOptions): GeneratedFile[] {
	const planned = new Set<string>();
	return options.targets.map((target) => {
		const path = resolve(options.directory, target.out);
		if (planned.has(path)) throw new Error(`two targets write ${path}.`);
		planned.add(path);
		const definitions = options.definitions.get(target.source) ?? {};
		const items: EntryItem[] = Object.entries(definitions).map(
			([exportName, definition]) => ({
				exportName,
				componentName: target.renames?.[exportName] ?? definition.name,
			}),
		);
		return {
			path,
			content: renderEntry({
				packageName: target.source,
				items,
				reserved: target.reserved ?? [],
				wrapModule: target.wrap,
			}),
		};
	});
}

async function readOrNull(path: string): Promise<string | null> {
	try {
		return await readFile(path, "utf8");
	} catch {
		return null;
	}
}

/**
 * The files whose content on disk differs from the plan (or that are missing).
 * Line endings do not count: git can check a file out with CRLF.
 */
export async function staleFiles(
	files: readonly GeneratedFile[],
): Promise<GeneratedFile[]> {
	const stale: GeneratedFile[] = [];
	for (const file of files) {
		const current = await readOrNull(file.path);
		if (current?.replaceAll("\r\n", "\n") !== file.content) stale.push(file);
	}
	return stale;
}

/** Writes the stale files and returns them. */
export async function writeFiles(
	files: readonly GeneratedFile[],
): Promise<GeneratedFile[]> {
	const changed = await staleFiles(files);
	for (const file of changed) {
		await mkdir(dirname(file.path), { recursive: true });
		await writeFile(file.path, file.content);
	}
	return changed;
}
