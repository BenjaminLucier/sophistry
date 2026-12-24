// @vitest-environment node
/**
 * What a page that imports one component carries: a bundle built as an app's
 * bundler would, checked for modules only other components need.
 */

import { fileURLToPath } from "node:url";
import solid from "@solidjs/vite-plugin";
import { build, type Rollup } from "vite";
import { expect, it } from "vitest";

const ENTRY = "virtual:entry";

/** The core source files left in a bundle that exports only `names`. */
async function bundledCoreFiles(names: string): Promise<string[]> {
	const index = fileURLToPath(new URL("./index.ts", import.meta.url));
	const result = await build({
		configFile: false,
		logLevel: "error",
		plugins: [
			solid(),
			{
				name: "entry",
				resolveId: (id) => (id === ENTRY ? id : null),
				load: (id) =>
					id === ENTRY
						? `export { ${names} } from ${JSON.stringify(index)};`
						: null,
			},
		],
		build: {
			write: false,
			minify: false,
			rollupOptions: {
				input: ENTRY,
				preserveEntrySignatures: "strict",
				external: [/^solid-js/, /^@solidjs\//, /^katex/],
			},
		},
	});
	const [bundle] = [result].flat() as Rollup.RollupOutput[];
	return (bundle?.output ?? []).flatMap((chunk) =>
		chunk.type === "chunk" && chunk.isEntry
			? Object.keys(chunk.modules).flatMap(
					(id) => id.split("/core/src/")[1] ?? [],
				)
			: [],
	);
}

it("a Stage and a Circle carry no axes, text layout or instancing", async () => {
	const files = await bundledCoreFiles("Stage, Circle");
	expect(files).toContain("shapes/circle.ts");
	expect(files).not.toContain("coords/axes.ts");
	expect(files).not.toContain("scene/text.ts");
	expect(files).not.toContain("scene/instance-node.ts");
});
