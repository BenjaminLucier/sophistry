/**
 * `draggable`'s prop bag spreads into a node's props under `exactOptionalPropertyTypes`: a bag that
 * set an optional prop to `undefined` would not compile there. The fixture is compiled with that
 * flag; errors in other files of the program are not this test's concern.
 */

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { draggable } from "./drag.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const fixtures = "src/interact/fixtures";
const tsc = resolve(root, "node_modules/typescript/lib/tsc.js");

const project = "tsconfig.exact-optional.json";

/** The compiler's complaints about one fixture, with `exactOptionalPropertyTypes` on. */
function diagnostics(fixture: string): string[] {
	const result = spawnSync(
		process.execPath,
		[tsc, "-p", project, "--pretty", "false"],
		{ cwd: root, encoding: "utf8" },
	);
	const lines = `${result.stdout}${result.stderr}`.split("\n");
	const own: string[] = [];
	let reporting = false;
	for (const line of lines) {
		if (/^\S/.test(line)) reporting = line.startsWith(`${fixtures}/${fixture}`);
		if (reporting && line.length > 0) own.push(line);
	}
	return own;
}

describe("draggable under exactOptionalPropertyTypes", () => {
	it("compiles when a consumer spreads the bag into a node's props", () => {
		expect(diagnostics("exact-optional-consumer.ts")).toEqual([]);
	}, 120_000);

	it("would not compile if the bag set an optional prop to undefined", () => {
		const errors = diagnostics("exact-optional-undefined.ts");
		expect(errors.join("\n")).toContain("exactOptionalPropertyTypes");
	}, 120_000);

	it("leaves pointerEvents out of the bag unless one was asked for", () => {
		const target = { peek: () => ({ x: 0, y: 0 }), set: () => {} };
		expect("pointerEvents" in draggable(target)).toBe(false);
		expect(draggable(target, { pointerEvents: "fill" }).pointerEvents).toBe(
			"fill",
		);
		expect(Object.values(draggable(target)).includes(undefined)).toBe(false);
	});
});
