// Shared Vite library-build config for the published packages: one entry per
// `publishConfig.exports` subpath (see lib-entries.js), every bare import
// external, and one output file per source module so `sideEffects: false`
// lets a consumer's bundler drop unused modules.
import { libEntries } from "./lib-entries.js";

/**
 * @param {object} options
 * @param {string} options.directory - The package folder (`import.meta.dirname`).
 * @param {unknown[]} [options.plugins] - Extra Vite plugins (for example Solid's).
 * @param {boolean} [options.assets] - Emit `?url` assets under `dist/assets` with relative base URLs.
 */
export function libraryConfig({ directory, plugins = [], assets = false }) {
	return {
		...(assets ? { base: "./" } : {}),
		plugins,
		build: {
			lib: {
				entry: libEntries(directory),
				formats: ["es"],
			},
			rollupOptions: {
				output: {
					...(assets ? { assetFileNames: "assets/[name][extname]" } : {}),
					preserveModules: true,
					preserveModulesRoot: "src",
				},
				external: (id) =>
					!(assets && id.includes("?url")) &&
					!id.startsWith(".") &&
					!id.startsWith("/"),
			},
		},
	};
}
