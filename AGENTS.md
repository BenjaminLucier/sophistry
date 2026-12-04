# Sophistry

pnpm monorepo: the published libraries in `packages/*`, the playground in `apps/playground`, the
docs site in `docs/` and Playwright tests in `e2e/`. Commands are in the `Justfile` (`just check`
mirrors CI); contributor notes are in `CONTRIBUTING.md`.

## Conventions

- Browser support: Baseline 2025 (tsconfig `target`/`lib` ES2024). Newer or Limited availability
  features (Temporal, `field-sizing`, `scheduler.yield`, anchor positioning, ...) only as
  progressive enhancement behind `@supports` or feature detection, with conditionally loaded
  polyfills. The published packages never install a global polyfill.
