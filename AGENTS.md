# Sophistry

pnpm monorepo: the published libraries in `packages/*`, the playground in `apps/playground`, the
docs site in `docs/` and Playwright tests in `e2e/`. Commands are in the `Justfile` (`just check`
mirrors CI); contributor notes are in `CONTRIBUTING.md`.

## Conventions

- Browser support: Baseline 2025 (tsconfig `target`/`lib` ES2024). Newer or Limited availability
  features (Temporal, `field-sizing`, `scheduler.yield`, anchor positioning, ...) only as
  progressive enhancement behind `@supports` or feature detection, with conditionally loaded
  polyfills. The published packages never install a global polyfill.

## Design

- Read `DESIGN.md` before any UI work (docs site, playground, examples). Tokens:
  `design/system/tokens.json`; component usage: `design/system/components/<Name>.md`; styles:
  `docs/src/styles/` (`tokens.css` holds the values, `site.css` the shared components).
- Before building or restyling a page, look at the kit boards in `design/canvas/` and at the
  live pages: `/project/design/` on the docs site shows every role and control in both modes.
- No hex values in app CSS: use the `var(--…)` roles (`page`, `sunken`, `raised`, `ink`,
  `ink-strong`, `ink-soft`, `rule`, `control-border`, `primary`, `on-primary`, `focus`, …).
  In the docs only `docs/src/styles/tokens.css` holds values, until `@sophistry/core` emits them.
- Scenes use `canvas-*`, `series-*`, `axis-*`, `ramp-*`; the chrome never does. `primary`
  (mauve) is the only brand colour in the chrome.
- Mode is `<html data-mode="dark|light">`, set by core's `themeInitScript()`; Mocha (dark) is
  the default.
- When a token changes, change `design/system/tokens.json` and `docs/src/styles/tokens.css` in
  the same commit.
