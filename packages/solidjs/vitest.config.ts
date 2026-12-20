import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vitest/config";
import { maxWorkers, solidBrowser, solidInline } from "../../vitest.shared.js";

export default defineConfig({
	plugins: [solid()],
	...solidBrowser,
	test: {
		environment: "happy-dom",
		server: { deps: { inline: solidInline } },
		include: ["src/**/*.test.{ts,tsx}"],
		maxWorkers,
	},
});
