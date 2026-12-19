import { defineConfig } from "vite";

/**
 * Library build. The entry points mirror the package's `exports` map;
 * everything bare is external (peers and dependencies ship from npm), except
 * the KaTeX fonts' `?url&no-inline` imports, which Vite emits as files under
 * `dist/assets/`. Types are emitted separately by `tsc -p tsconfig.build.json`.
 */
export default defineConfig({
	// Relative asset URLs, resolved against the module that references them.
	base: "./",
	build: {
		lib: {
			entry: {
				index: "src/index.ts",
				"entries/geometry": "src/entries/geometry.ts",
				"entries/color": "src/entries/color.ts",
				"entries/random": "src/entries/random.ts",
				"entries/themes": "src/entries/themes.ts",
				"entries/3d": "src/entries/3d.ts",
				"entries/3d-definitions": "src/entries/3d-definitions.ts",
				"entries/latex": "src/entries/latex.ts",
				"entries/latex-definitions": "src/entries/latex-definitions.ts",
				"entries/binding": "src/entries/binding.ts",
				"entries/testing": "src/entries/testing.ts",
				"entries/renderer": "src/entries/renderer.ts",
				"entries/internal": "src/entries/internal.ts",
				"entries/definitions": "src/entries/definitions.ts",
			},
			formats: ["es"],
		},
		rollupOptions: {
			output: { assetFileNames: "assets/[name][extname]" },
			external: (id) =>
				!id.includes("?url") && !id.startsWith(".") && !id.startsWith("/"),
		},
	},
});
