import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";
import expressiveCode from "astro-expressive-code";
import solid2 from "./src/integrations/solid2/index.ts";

// Served from the custom domain sophistry.dev (see public/CNAME), so no `base`.
export default defineConfig({
	site: "https://sophistry.dev",
	trailingSlash: "always",
	integrations: [
		// Before mdx(): Expressive Code renders the fenced blocks MDX hands it.
		expressiveCode(),
		mdx(),
		sitemap({ filter: (page) => !page.includes("/preview/") }),
		// `ssr: true` compiles the server bundle with SSR codegen (no DOM calls at
		// module scope) and the client with hydratable code, which renders fresh
		// when there are no hydration markers — exactly what `client:only` islands
		// need. Without it, client-codegen `template()` calls throw during prerender.
		solid2({ ssr: true }),
	],
	vite: {
		resolve: {
			// One copy of Solid across the library, the islands and the docs.
			dedupe: ["solid-js", "@solidjs/web"],
		},
	},
});
