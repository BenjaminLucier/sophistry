import { defineConfig } from "vitest/config";
import { maxWorkers } from "../../vitest.shared.js";

export default defineConfig({
	test: {
		environment: "node",
		include: ["src/**/*.test.ts"],
		maxWorkers,
		coverage: {
			provider: "v8",
			reporter: ["text", "html", "json-summary"],
			include: ["src/**/*.ts"],
			exclude: ["src/**/*.test.ts", "src/**/*.d.ts", "src/**/index.ts"],
		},
	},
});
