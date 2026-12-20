import { pluginCollapsibleSections } from "@expressive-code/plugin-collapsible-sections";
import { defineEcConfig } from "astro-expressive-code";
import { pluginCollapseImports } from "./src/lib/collapse-imports.mjs";

// Lives here rather than in astro.config.mjs because plugins are functions,
// which the `<Code>` component (used by Stage.astro) can only load from this file.
export default defineEcConfig({
	themes: ["catppuccin-mocha", "catppuccin-latte"],
	// The page sets `<html data-theme>` before first paint (see Base.astro).
	useDarkModeMediaQuery: false,
	themeCssSelector: (theme) => `[data-theme='${theme.type}']`,
	// Every block sits in a window with a title bar, so a block that is wider than the text
	// reads as an object on the page rather than a change of column.
	defaultProps: { frame: "terminal" },
	styleOverrides: {
		borderRadius: "0.6rem",
		borderColor: "var(--rule)",
		codeFontFamily: "var(--font-mono)",
		uiFontFamily: "var(--font-ui)",
		codeFontSize: "0.875rem",
		frames: {
			shadowColor: "transparent",
			terminalTitlebarBackground: "var(--mantle)",
			terminalTitlebarBorderBottomColor: "var(--rule)",
			terminalTitlebarForeground: "var(--subtext)",
			terminalBackground: ({ theme }) => theme.colors["editor.background"],
		},
	},
	// Order matters: the first marks a block's imports, the second folds them.
	plugins: [pluginCollapseImports(), pluginCollapsibleSections()],
});
