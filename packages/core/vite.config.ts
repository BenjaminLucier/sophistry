import { defineConfig } from "vite";
import { libEntries } from "../../scripts/lib-entries.js";

/**
 * Library build. One entry point per subpath of the package's `exports` map;
 * everything bare is external (peers and dependencies ship from npm), except
 * the KaTeX fonts' `?url&no-inline` imports, which Vite emits as files under
 * `dist/assets/`. Types are emitted separately by `tsc -p tsconfig.build.json`.
 */
export default defineConfig({
	// Relative asset URLs, resolved against the module that references them.
	base: "./",
	build: {
		lib: {
			entry: libEntries(import.meta.dirname),
			formats: ["es"],
		},
		rollupOptions: {
			output: { assetFileNames: "assets/[name][extname]" },
			external: (id) =>
				!id.includes("?url") && !id.startsWith(".") && !id.startsWith("/"),
		},
	},
});
