// Vitest settings shared by the workspace's test suites.

/**
 * Half the cores locally, Vitest's default in CI. Most of a file's cost is
 * importing its module graph, so beyond half the cores the run gets barely
 * faster while the machine is pinned.
 */
export const maxWorkers = process.env.CI ? undefined : "50%";

/**
 * Solid ships separate server and browser builds, picked by export condition.
 * Tests must run the browser build, so Vite has to process Solid itself
 * instead of leaving it to Node's resolver: spread this into a config or
 * project that uses Solid's Vite plugin, and inline `solidInline` there.
 */
export const solidBrowser = {
	resolve: { conditions: ["browser", "development"] },
	ssr: {
		resolve: {
			conditions: ["browser", "development"],
			externalConditions: ["browser", "development"],
		},
	},
};

/** The dependencies `solidBrowser` configs pass to `test.server.deps.inline`. */
export const solidInline = [/solid-js/, /@solidjs\//];
