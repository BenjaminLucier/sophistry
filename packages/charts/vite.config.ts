import { defineConfig } from "vite";

/**
 * Library build. The entry points mirror the package's `exports` map;
 * everything bare is external (peers and dependencies ship from npm).
 * Types are emitted separately by `tsc -p tsconfig.build.json`.
 */
export default defineConfig({
	build: {
		lib: {
			entry: {
				index: "src/index.ts",
				"math/index": "src/math/index.ts",
				"3d/index": "src/3d/index.ts",
				"3d/definitions": "src/3d/definitions.ts",
				"solid/index": "src/solid/index.ts",
				"solid/3d": "src/solid/3d.ts",
				"react/index": "src/react/index.ts",
				"react/3d": "src/react/3d.ts",
				"entries/definitions": "src/entries/definitions.ts",
			},
			formats: ["es"],
		},
		rollupOptions: {
			external: (id) => !id.startsWith(".") && !id.startsWith("/"),
		},
	},
});
