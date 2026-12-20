import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vitest/config";
import { maxWorkers, solidBrowser, solidInline } from "../vitest.shared.js";

// The examples mount under happy-dom with Solid's browser build.
export default defineConfig({
	plugins: [solid()],
	...solidBrowser,
	test: {
		environment: "happy-dom",
		server: {
			deps: { inline: [...solidInline, /@sophistry\//] },
		},
		include: ["src/**/*.test.{ts,tsx}"],
		maxWorkers,
	},
});
