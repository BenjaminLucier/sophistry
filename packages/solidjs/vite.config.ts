import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite";
import { libEntries } from "../../scripts/lib-entries.js";

/**
 * Library build. One entry point per subpath of the package's `exports` map,
 * one output file per source module (so `sideEffects: false` lets an app's
 * bundler drop every module it does not use);
 * everything bare is external (peers and dependencies ship from npm).
 * Types are emitted separately by `tsc -p tsconfig.build.json`.
 */
export default defineConfig({
	plugins: [solid()],
	build: {
		lib: {
			entry: libEntries(import.meta.dirname),
			formats: ["es"],
		},
		rollupOptions: {
			output: { preserveModules: true, preserveModulesRoot: "src" },
			external: (id) => !id.startsWith(".") && !id.startsWith("/"),
		},
	},
});
