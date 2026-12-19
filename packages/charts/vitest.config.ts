import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vitest/config";

// Most of a file's cost is importing its module graph, so beyond half the
// cores the run gets barely faster while the machine is pinned.
const maxWorkers = process.env.CI ? undefined : "50%";

export default defineConfig({
	test: {
		maxWorkers,
		coverage: {
			provider: "v8",
			reporter: ["text", "html", "json-summary"],
			include: ["src/**/*.ts"],
			exclude: ["src/**/*.test.ts", "src/**/*.d.ts", "src/**/index.ts"],
		},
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
				// The Solid components, rendered through the Solid binding: its
				// sources are TSX, and Solid's browser build is picked by export
				// condition, so Vite processes Solid itself.
				plugins: [solid()],
				test: {
					name: "solid",
					environment: "happy-dom",
					include: ["src/solid/**/*.test.ts"],
					server: { deps: { inline: [/solid-js/, /@solidjs\//] } },
				},
				resolve: { conditions: ["browser", "development"] },
				ssr: {
					resolve: {
						conditions: ["browser", "development"],
						externalConditions: ["browser", "development"],
					},
				},
			},
		],
	},
});
