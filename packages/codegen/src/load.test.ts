import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadDefinitions } from "./load.ts";

/**
 * The charts package's folder: it has core installed and resolves itself, so
 * definitions load from it as they do when charts generates its components.
 */
const here = join(dirname(fileURLToPath(import.meta.url)), "../../charts");

describe("loadDefinitions", () => {
	it("returns null for an entry without a definitions subpath", async () => {
		// `@sophistry/charts/math/definitions` is not an export.
		expect(await loadDefinitions("@sophistry/charts/math", here)).toBeNull();
	});

	it("reads a feature package's definitions, and a subpath's", async () => {
		const charts = await loadDefinitions("@sophistry/charts", here);
		expect(charts?.chart?.name).toBe("Chart");
		const charts3d = await loadDefinitions("@sophistry/charts/3d", here);
		expect(charts3d?.scatter3D?.name).toBe("Scatter3D");
	});

	it("reads core's definitions by export name", async () => {
		const definitions = await loadDefinitions("@sophistry/core", here);
		expect(definitions?.circle?.name).toBe("Circle");
		expect(definitions?.group?.kind).toBe("primitive");
		expect(Object.keys(definitions ?? {})).not.toContain("track");
	});

	it("fails for a package that is not installed", async () => {
		await expect(loadDefinitions("@example/missing", here)).rejects.toThrow();
	});
});
