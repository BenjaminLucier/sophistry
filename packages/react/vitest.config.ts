import { defineConfig } from "vitest/config";
import { maxWorkers } from "../../vitest.shared.js";

export default defineConfig({
	test: {
		environment: "happy-dom",
		include: ["src/**/*.test.{ts,tsx}"],
		maxWorkers,
	},
});
