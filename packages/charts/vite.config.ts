import { defineConfig } from "vite";
import { libEntries } from "../../scripts/lib-entries.js";

/**
 * Library build. One entry point per subpath of the package's `exports` map;
 * everything bare is external (peers and dependencies ship from npm).
 * Types are emitted separately by `tsc -p tsconfig.build.json`.
 */
export default defineConfig({
	build: {
		lib: {
			entry: libEntries(import.meta.dirname),
			formats: ["es"],
		},
		rollupOptions: {
			external: (id) => !id.startsWith(".") && !id.startsWith("/"),
		},
	},
});
