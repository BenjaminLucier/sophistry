import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const cli = fileURLToPath(new URL("./cli.ts", import.meta.url));

let folder: string;
beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "sophistry-codegen-"));
});
afterEach(async () => {
	await rm(folder, { recursive: true });
});

function run(...args: string[]) {
	const { status, stderr } = spawnSync(process.execPath, [cli, ...args], {
		cwd: folder,
		encoding: "utf8",
	});
	return { status, stderr };
}

describe("sophistry-codegen says what is wrong, without a stack", () => {
	it.each([
		["no config", undefined, [], /no config file at .*sophistry-codegen\.json/],
		["a config that is not JSON", "{ targets", [], /is not valid JSON/],
		["a config without targets", "{}", [], /expected a "targets" array/],
		["an unknown option", "{}", ["--chek"], /'--chek'/],
	])("%s", async (_name, config, args, message) => {
		if (config !== undefined) {
			await writeFile(join(folder, "sophistry-codegen.json"), config);
		}
		const { status, stderr } = run(...args);
		expect(status).toBe(1);
		expect(stderr).toMatch(message);
		expect(stderr).toMatch(/^sophistry-codegen: /);
		expect(stderr).not.toMatch(/^\s+at /m);
	});
});
