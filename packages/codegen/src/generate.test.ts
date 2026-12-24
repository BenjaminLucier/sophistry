import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readConfig, type Target } from "./config.ts";
import {
	type DefinitionsBySource,
	planFiles,
	staleFiles,
	writeFiles,
} from "./generate.ts";

const targets: Target[] = [
	{
		source: "@example/core",
		wrap: "../wrap.js",
		out: "src/generated/core.gen.ts",
		reserved: ["Stage"],
		renames: { disc: "Disc" },
	},
	{
		source: "@example/text",
		wrap: "../wrap.js",
		out: "src/generated/text.gen.ts",
	},
	{
		source: "@example/core",
		wrap: "@example/react",
		out: "src/react/core.gen.ts",
		renames: { disc: "Disc" },
	},
];
const definitions: DefinitionsBySource = new Map<
	string,
	Record<string, { name: string }>
>([
	["@example/core", { circle: { name: "Circle" }, disc: { name: "Circle" } }],
	["@example/text", {}],
]);

let directory: string;
beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), "codegen-"));
});
afterEach(async () => {
	await rm(directory, { recursive: true, force: true });
});

describe("planFiles", () => {
	it("plans one file per target, applying renames and the wrap module", () => {
		const files = planFiles({ directory, targets, definitions });
		expect(files.map((file) => file.path.slice(directory.length))).toEqual([
			"/src/generated/core.gen.ts",
			"/src/generated/text.gen.ts",
			"/src/react/core.gen.ts",
		]);
		expect(files[0]?.content).toContain(
			"export const Disc = /* @__PURE__ */ wrap(disc);",
		);
		expect(files[1]?.content).toContain("export {};");
		expect(files[2]?.content).toContain(
			'import { type ComponentProps, wrap } from "@example/react";',
		);
	});

	it("fails on an unrenamed collision", () => {
		expect(() =>
			planFiles({
				directory,
				targets: [{ source: "@example/core", wrap: "w", out: "a.ts" }],
				definitions,
			}),
		).toThrow(/generated for both circle and disc/);
	});

	it("fails when two targets write one file", () => {
		const target = { source: "@example/text", wrap: "w" };
		expect(() =>
			planFiles({
				directory,
				targets: [
					{ ...target, out: "src/a.gen.ts" },
					{ ...target, out: "./src/a.gen.ts" },
				],
				definitions,
			}),
		).toThrow(/two targets write .*a\.gen\.ts/);
	});

	it("reserves names per target", () => {
		const stage = new Map([["@example/core", { stage: { name: "Stage" } }]]);
		expect(() =>
			planFiles({
				directory,
				targets: [targets[0] as Target],
				definitions: stage,
			}),
		).toThrow(/"Stage" is reserved for this target/);
		const [file] = planFiles({
			directory,
			targets: [targets[2] as Target],
			definitions: stage,
		});
		expect(file?.content).toContain(
			"export const Stage = /* @__PURE__ */ wrap(stage);",
		);
	});
});

describe("staleness", () => {
	it("writes missing files, then reports nothing stale until one changes", async () => {
		const files = planFiles({ directory, targets, definitions });
		expect(await staleFiles(files)).toHaveLength(3);
		expect(await writeFiles(files)).toHaveLength(3);
		expect(await staleFiles(files)).toEqual([]);
		expect(await writeFiles(files)).toEqual([]);

		const edited = files[1]?.path as string;
		await writeFile(edited, `${await readFile(edited, "utf8")}// hand edit\n`);
		expect((await staleFiles(files)).map((file) => file.path)).toEqual([
			edited,
		]);
	});
});

describe("line endings", () => {
	it("treats a checkout with CRLF as up to date", async () => {
		const files = planFiles({ directory, targets, definitions });
		await writeFiles(files);
		for (const file of files) {
			await writeFile(file.path, file.content.replaceAll("\n", "\r\n"));
		}
		expect(await staleFiles(files)).toEqual([]);
	});
});

describe("readConfig", () => {
	it("reads targets relative to the config file", async () => {
		const path = join(directory, "sophistry-codegen.json");
		await writeFile(path, JSON.stringify({ targets: [targets[1]] }));
		const config = await readConfig(path);
		expect(config.directory).toBe(directory);
		expect(config.targets).toEqual([targets[1]]);
	});

	it("reads reserved names from reservedFile relative to the config", async () => {
		await writeFile(
			join(directory, "reserved.json"),
			JSON.stringify(["Stage", "Camera"]),
		);
		const path = join(directory, "sophistry-codegen.json");
		await writeFile(
			path,
			JSON.stringify({
				targets: [
					{
						...targets[1],
						reserved: ["Shared"],
						reservedFile: "reserved.json",
					},
				],
			}),
		);
		const config = await readConfig(path);
		expect(config.targets[0]?.reserved).toEqual(["Shared", "Stage", "Camera"]);
	});

	it("rejects a reservedFile that is not a string array", async () => {
		await writeFile(join(directory, "reserved.json"), JSON.stringify({}));
		const path = join(directory, "sophistry-codegen.json");
		await writeFile(
			path,
			JSON.stringify({
				targets: [{ ...targets[1], reservedFile: "reserved.json" }],
			}),
		);
		await expect(readConfig(path)).rejects.toThrow(/array of strings/);
	});

	it.each([
		["null", null, /expected a "targets" array/],
		[
			"reserved that is one string",
			{ targets: [{ ...targets[1], reserved: "Stage" }] },
			/targets\[0\]\.reserved must be an array of strings/,
		],
		[
			"renames that is not an object of strings",
			{ targets: [{ ...targets[1], renames: { disc: null } }] },
			/targets\[0\]\.renames must map export names to component names/,
		],
		[
			"renames that is an array",
			{ targets: [{ ...targets[1], renames: ["Disc"] }] },
			/targets\[0\]\.renames must map export names to component names/,
		],
	])("rejects %s", async (_name, config, message) => {
		const path = join(directory, "sophistry-codegen.json");
		await writeFile(path, JSON.stringify(config));
		await expect(readConfig(path)).rejects.toThrow(message);
	});

	it("names the missing field", async () => {
		const path = join(directory, "sophistry-codegen.json");
		await writeFile(path, JSON.stringify({ targets: [{ source: "x" }] }));
		await expect(readConfig(path)).rejects.toThrow(/targets\[0\]\.wrap/);
	});
});
