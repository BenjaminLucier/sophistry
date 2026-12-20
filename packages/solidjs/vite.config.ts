import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite";
import { libraryConfig } from "../../scripts/library-config.js";

export default defineConfig(
	libraryConfig({
		directory: import.meta.dirname,
		plugins: [solid()],
	}),
);
