#!/usr/bin/env node
/**
 * `sophistry-codegen`: generates the component files a package's
 * `sophistry-codegen.json` lists, or with `--check` fails when any is out of
 * date (for CI).
 *
 *   sophistry-codegen [--check] [--config <path>]
 *
 * The config defaults to `sophistry-codegen.json` in the working directory.
 */

import { relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { CONFIG_FILE, readConfig } from "./config.ts";
import { planFiles, staleFiles, writeFiles } from "./generate.ts";
import { loadDefinitions } from "./load.ts";

/** Ends with the message alone: for what the user can put right, not a fault in the code. */
function fail(error: unknown): never {
	const message = error instanceof Error ? error.message : String(error);
	console.error(`sophistry-codegen: ${message}`);
	process.exit(1);
}

function readArgs() {
	try {
		return parseArgs({
			options: {
				check: { type: "boolean", default: false },
				config: { type: "string", default: CONFIG_FILE },
				help: { type: "boolean", short: "h", default: false },
			},
		}).values;
	} catch (error) {
		return fail(error);
	}
}

const values = readArgs();
if (values.help) {
	console.log("Usage: sophistry-codegen [--check] [--config <path>]");
	process.exit(0);
}

const config = await readConfig(resolve(values.config)).catch(fail);
const definitions = new Map<
	string,
	Awaited<ReturnType<typeof loadDefinitions>>
>();
for (const target of config.targets) {
	if (definitions.has(target.source)) continue;
	const found = await loadDefinitions(target.source, config.directory);
	definitions.set(target.source, found);
	console.log(`${target.source}: ${Object.keys(found).length} definitions`);
}

const files = planFiles({
	directory: config.directory,
	targets: config.targets,
	definitions,
});
const show = (path: string) => relative(process.cwd(), path);

if (values.check) {
	const stale = await staleFiles(files);
	if (stale.length > 0) {
		console.error(
			`Stale generated files (run \`sophistry-codegen\`):\n  ${stale.map((file) => show(file.path)).join("\n  ")}`,
		);
		process.exit(1);
	}
	console.log(`${files.length} generated files are up to date.`);
} else {
	const changed = await writeFiles(files);
	console.log(
		changed.length > 0
			? `Wrote:\n  ${changed.map((file) => show(file.path)).join("\n  ")}`
			: `${files.length} generated files are up to date.`,
	);
}
