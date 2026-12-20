import { defineConfig } from "vitest/config";
import { maxWorkers } from "../../vitest.shared.js";

export default defineConfig({
	test: {
		environment: "node",
		include: ["src/**/*.test.ts", "test/**/*.test.ts"],
		maxWorkers,
	},
});
