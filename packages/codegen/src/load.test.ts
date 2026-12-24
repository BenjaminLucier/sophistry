import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isDefinition, loadDefinitions, pickDefinitions } from "./load.ts";

/**
 * The charts package's folder: it has core installed and resolves itself, so
 * definitions load from it as they do when charts generates its components.
 */
const here = join(dirname(fileURLToPath(import.meta.url)), "../../charts");

const circle = {
	kind: "primitive",
	name: "Circle",
	descriptor: {},
	container: false,
	create: () => ({}),
};

describe("isDefinition", () => {
	it("accepts the shape every definition has", () => {
		expect(isDefinition(circle)).toBe(true);
		expect(
			isDefinition({ ...circle, kind: "composite", container: true }),
		).toBe(true);
	});

	it("rejects anything missing a part or with a part of the wrong type", () => {
		for (const value of [
			null,
			undefined,
			42,
			"circle",
			() => circle,
			{ ...circle, kind: "shape" },
			{ ...circle, name: "" },
			{ ...circle, name: undefined },
			{ ...circle, descriptor: null },
			{ ...circle, container: "no" },
			{ ...circle, create: undefined },
		]) {
			expect(isDefinition(value), JSON.stringify(value)).toBe(false);
		}
	});
});

describe("pickDefinitions", () => {
	it("keeps the definitions among a module's exports, sorted by export name", () => {
		const picked = pickDefinitions({
			ring: circle,
			TAU: Math.PI * 2,
			circle,
			track: () => 0,
			options: { kind: "primitive" },
		});
		expect(Object.keys(picked)).toEqual(["circle", "ring"]);
	});
});

// The first load of charts runs some 700 source files, so a busy machine needs
// longer than the default timeout.
describe("loadDefinitions", { timeout: 30_000 }, () => {
	it("returns nothing for an entry without definitions", async () => {
		expect(await loadDefinitions("@sophistry/core/geometry", here)).toEqual({});
	});

	it("reads a feature package's definitions, 3D charts included", async () => {
		const charts = await loadDefinitions("@sophistry/charts", here);
		expect(charts.chart?.name).toBe("Chart");
		expect(charts.scatter3D?.name).toBe("Scatter3D");
		expect(Object.keys(charts)).not.toContain("chartHandle");
	});

	it("reads core's definitions by export name", async () => {
		const definitions = await loadDefinitions("@sophistry/core", here);
		expect(definitions.circle?.name).toBe("Circle");
		expect(definitions.group?.kind).toBe("primitive");
		expect(definitions.camera3D?.container).toBe(true);
		expect(Object.keys(definitions)).not.toContain("track");
	});

	it("reads a subpath's definitions", async () => {
		const latex = await loadDefinitions("@sophistry/core/latex", here);
		expect(Object.keys(latex)).toContain("mathTex");
	});

	it("resolves an entry as an import would", async () => {
		const directory = await mkdtemp(join(tmpdir(), "codegen-"));
		const installed = join(directory, "node_modules/esm-only");
		try {
			await mkdir(installed, { recursive: true });
			await writeFile(
				join(installed, "package.json"),
				JSON.stringify({
					name: "esm-only",
					type: "module",
					exports: { ".": { import: "./index.js" } },
				}),
			);
			await writeFile(
				join(installed, "index.js"),
				`export const disc = { kind: "primitive", name: "Disc", descriptor: {}, container: false, create() {} };`,
			);
			const found = await loadDefinitions("esm-only", directory);
			expect(Object.keys(found)).toEqual(["disc"]);
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	});

	it("fails for a package that is not installed", async () => {
		await expect(loadDefinitions("@example/missing", here)).rejects.toThrow();
	});
});
