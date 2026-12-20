import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vitest/config";
import { maxWorkers, solidBrowser, solidInline } from "../../vitest.shared.js";

export default defineConfig({
	test: {
		maxWorkers,
		projects: [
			{
				test: {
					name: "charts",
					environment: "node",
					include: ["src/**/*.test.ts"],
					exclude: ["src/solid/**"],
				},
			},
			{
				// The Solid components, rendered through the Solid binding's TSX
				// sources.
				plugins: [solid()],
				...solidBrowser,
				test: {
					name: "solid",
					environment: "happy-dom",
					include: ["src/solid/**/*.test.ts"],
					server: { deps: { inline: solidInline } },
				},
			},
		],
	},
});
