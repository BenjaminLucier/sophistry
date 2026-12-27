# Contributing to sophistry

Thanks for helping out! Before starting anything larger than a fix, open an
issue so we can agree on the approach. The [roadmap](ROADMAP.md) lists what is planned and what is out of scope.

## Setup

Requires Node >= 24, pnpm and [just](https://just.systems).

```sh
pnpm install
just check   # exactly what CI's check job runs
just play    # playground
just docs    # docs site at http://localhost:4321
```

## Repository layout

```
packages/
  layout/    @sophistry/layout: the layout engine
  core/      @sophistry/core: scenes, tweens, geometry, themes, 3D, Canvas2D renderer; LaTeX in /latex
  solidjs/   @sophistry/solidjs: SolidJS components and hooks
  react/     @sophistry/react: React components and hooks
  charts/    @sophistry/charts: charts and data marks; their Solid and React components
  codegen/   @sophistry/codegen: the sophistry-codegen command, which generates components
apps/
  playground/  Vite + Solid + Tailwind scratch app (workspace-linked, instant HMR)
docs/          documentation site (Astro, served at sophistry.dev)
skills/        the agent skill (SKILL.md and generated references)
e2e/           Playwright suite (engine fixtures, example visual regression)
sophistry-py/  reserved placeholder for future Python bindings
```

Each published package is built with Vite (library mode) plus `tsc` for
declarations, into its own `dist`. Inside the workspace the packages' `exports`
point at `src/`, so the playground and docs get instant HMR with no build; on
publish, `publishConfig.exports` swaps them for `dist/`. `just pack` shows
exactly what would be published. The six published packages are versioned
together (a `linked-versions` group in `release-please-config.json`). Shared dependency
versions live in the `catalog:` block of `pnpm-workspace.yaml`. Components are
generated, from each package's `sophistry-codegen.json`: run `pnpm codegen`
after changing a definition (`pnpm codegen:check` verifies it).

How the library is layered internally is in
[Architecture](https://github.com/BenjaminLucier/sophistry/blob/main/internals/architecture.md); the plan and open
gaps are in the [roadmap](ROADMAP.md).

### Commands

| command               | what it does                                                  |
| --------------------- | ------------------------------------------------------------- |
| `just setup`          | `pnpm install`                                                |
| `just play` / `build` | run / build the playground                                    |
| `just check`          | exactly what CI's check job runs (needs Playwright's Chromium) |
| `just typecheck`      | typecheck every package                                       |
| `just lint` / `fmt`   | biome check / biome check --write                             |
| `just test`           | run every package's tests                                     |
| `just watch`          | core tests in watch mode                                      |
| `just examples`       | typecheck every `@example` in the packages' JSDoc             |
| `just coverage`       | core tests with coverage                                      |
| `just build-lib`      | build every published package to `dist/`                      |
| `just pack`           | dry-run the npm tarball                                       |
| `just smoke`          | install the packed tarball in a fresh project, load every entry in Chromium |
| `just docs`           | docs dev server                                               |
| `just docs-typecheck` | typecheck the docs sources and examples                       |
| `just build-docs` / `docs-preview` | production docs build / build and serve it       |
| `just e2e`            | build the docs, run the Playwright suite                      |
| `just e2e-visual` / `e2e-update` | gallery visual regression / regenerate baselines (Docker) |
| `just outdated`       | check for dependency upgrades                                 |
| `just ci-install`     | reinstall from the lockfile exactly as CI does                |
| `just clean-build` / `clean` | remove build output and caches / also node_modules     |

### Using a local checkout from another project

```json
"@sophistry/core": "link:../sophistry/packages/core",
"@sophistry/solidjs": "link:../sophistry/packages/solidjs"
```

A link resolves to `src/`, so the consumer's bundler compiles the TypeScript.
Add `resolve.dedupe: ["solid-js", "@solidjs/web"]` to the consumer's Vite
config so there is a single copy of Solid. Inside this workspace, depend on it
with `"@sophistry/core": "workspace:*"`.

## Workflow

- Branch from `main` and open a pull request.
- Run `pnpm format`, then `just check` (or at least `pnpm typecheck`,
  `pnpm lint` and `pnpm test`) before pushing.
- Give the pull request a [Conventional Commit](https://www.conventionalcommits.org/)
  title; it becomes the release notes (below).

## Coding style

- [Biome](https://biomejs.dev) formats and lints: tabs, double quotes.
- TypeScript is strict and compiles with `erasableSyntaxOnly`: no enums or
  parameter properties.
- Keep scenes a pure function of signals (no `Math.random` in geometry).
  Prefer clarity over micro-optimization.

### Naming

Public names follow the user-facing
[naming rules](skills/sophistry/SKILL.md#naming-rules-they-predict-prop-names).
In short:

1. Spell names out (`radius`, `center`, `function`, `columns`); single letters
   only for coordinates (`x y z`, `u v w`), `t`, `dx` and `id`.
2. Position by `center: Point`, never `cx`/`cy`.
3. Geometry takes `stroke`/`fill`; text and single-hue marks take `color`;
   categorical lists are `colors`; continuous maps are `ramp`.
4. A part toggles by its bare name (`grid`, `tip`, `labels`), `boolean | Options`;
   no `include*`/`show*`/`has*`. `visible` hides the whole component.
5. `label` is the text; `labels` draws them. Part settings are prefixed by the
   part (`numberFontSize`, `labelGap`).
6. Spacing: `gap` between things, `padding` inside a surround, `margin` from a
   frame edge, `spacing` centre-to-centre, `lineHeight` a font-size multiple.
7. min/max first: `maxRadius`, `minRadius`.
8. `samples` along one parameter, `resolution` per axis of a surface, `binCount`
   for bins.
9. `tip` is an arrowhead; the hover box is `tooltip`.
10. `orientation: "vertical" | "horizontal"`.
11. Paint order is `zIndex`; `z` is only a coordinate.
12. `createX` makes a reactive primitive, `useX` reads context (`requireX`
    throws), a bare noun is a plain value, `resolveX` turns a spec into a value.
    No `makeX`/`buildX`. Time is in seconds.

Until 1.0, renames are hard renames: no aliases.

### JSDoc

JSDoc is the API reference users read in their editor, so write it for them:

- **Props**: one sentence in the user's terms, plus a `@default` tag. Units only
  when they are not scene units. At most one more line for a non-obvious
  interaction.
- **Components and functions**: one to three sentences on what it is and when
  to use it, and `@see` to the guide section. Behavioural detail belongs in the
  guide, once.
- **`@example`** only on main entry points (`Stage`, `Chart`, `BarChart`,
  `MathTex`, `play`, `timeline`, `draggable`, ...) or where it teaches
  something no guide covers. Every example must typecheck (`just examples`).
- **Shared semantics** are documented once (for example on a shared props
  interface) and not restated per component.
- No rationale, history, comparisons with other libraries or internal function
  names in public docs. Module headers stay under ten lines; contributor notes
  go in a `//` comment or here.

## Tests

New behaviour needs a test; a bug fix needs a regression test. Tests live next
to the source as `*.test.ts(x)` (Vitest + happy-dom).

```sh
pnpm --filter @sophistry/core test                  # one package
pnpm --filter @sophistry/docs test                  # the docs only
pnpm --filter @sophistry/charts exec vitest run src/bars
pnpm --filter @sophistry/core exec vitest run -t "keyed transitions"
```

Run a single file or package while you work and the whole suite once before
you push. Each suite uses at most half your cores locally.

- **No wall-clock time.** Drive animations with `createClock()` and `advance`.

## Releases

Pull requests are squash-merged: the title becomes the commit subject and the
description its body. [release-please](https://github.com/googleapis/release-please)
reads those commits on `main`, so the title decides the release:

- `feat: …` adds to the next release, and `fix: …` too. While we are `0.x`, a
  breaking change bumps the **minor** version and anything else the **patch**.
- `feat!: …` (or any type with `!`) marks a breaking change. Describe it in the
  pull request description under a `BREAKING CHANGE:` line, with a before/after
  migration snippet; that paragraph goes into the changelog.
- `docs:`, `test:`, `refactor:`, `ci:` and `chore:` don't appear in the
  changelog or trigger a release.

Write the title for users of the packages: it is the changelog line. The
release workflow keeps a release PR open with the next versions and
`CHANGELOG.md` entries; merging it tags the release, creates the GitHub
releases and publishes every package to npm with provenance.

release-please skips a commit whose message it cannot parse, so CI fails a
release PR whose changelogs leave out a merged change
(`scripts/check-release-notes.mjs`); its message says how to put the change back.

## Docs and examples

- The docs site is plain Astro in `docs/`: guided tours, a gallery of live
  pieces, recipes and a generated reference. How pages are written (voice,
  structure, stages, word budgets) is in [docs/WRITING.md](docs/WRITING.md).
- The docs teach; the JSDoc is the reference. A detail that the JSDoc already
  gives stays out of the prose.
- The [reference](https://sophistry.dev/reference/) is generated from the JSDoc
  of every definition, verb and listed function by
  `docs/scripts/make-reference.mjs`, one page per family. A definition's or
  verb's `@category` names its family (`Shapes`, `Charts`, `3D`, `Animation
  verbs`, ...); the generator fails on any other. The same run writes the agent
  skill's `skills/sophistry/references/`; `pnpm codegen:check` fails when either
  is out of date (`pnpm codegen` updates them).
- Every page also exists as Markdown (`<page>.md`), and the site serves
  `llms.txt` and `llms-full.txt`, all built from one page index
  (`docs/src/lib/pages.ts`). `skills/sophistry/SKILL.md` is the agent skill,
  written by hand; keep it in step with the API.
- Contributor notes (architecture, performance, design records) live in
  `internals/`, not on the site.
- Examples are typechecked modules in
  `docs/src/examples/<category>/<Name>.tsx`; `pnpm typecheck` compiles them and
  `pnpm test` mounts every one. See
  [docs/src/examples/README.md](docs/src/examples/README.md).
- `ROADMAP.md` is mirrored into the docs by `docs/scripts/sync-roadmap.mjs`
  on every docs build.
- Run `just build-docs` when you change docs structure or add API.

## Browser tests and visual regression

`just e2e` builds the docs and runs the Playwright suite in `e2e/`. The
`gallery` project mounts every example (from the `/preview/<category>/` test
pages), checks that it paints without errors,
and compares its canvas with a baseline in
`e2e/__screenshots__/gallery/<category>/<Name>.png` (more than 10 noticeably
different pixels fails).

- **Captures are deterministic.** Pages open with `?capture`, which holds each
  example's clock and steps it in fixed 1/60 s steps until it rests. Examples
  with their own clock are captured under reduced motion. An example that
  never stops must be listed in `LOOPS` in `e2e/tests/gallery.spec.ts`; the
  test tells you when one is missing. Capture mode is compiled in only on the
  dev server and in builds with `PUBLIC_SOPHISTRY_CAPTURE=1`.
- **Baselines are Linux-only**, rendered in the official Playwright container
  (linux/amd64), which CI also uses. Locally, plain `pnpm test:e2e` skips the
  comparison; with Docker:

  ```sh
  pnpm test:e2e:visual            # just e2e-visual: compare in the container
  pnpm test:e2e:visual --native   # arm64 image on Apple silicon: faster, nearly identical
  pnpm test:e2e:update            # just e2e-update: rewrite every baseline (amd64 only)
  just e2e-update -g UnitCircle   # extra arguments go to Playwright
  ```

- **Update baselines in the same PR** as any change meant to alter an example,
  and check every changed PNG. Never update them to silence an unexplained
  failure: read `e2e/test-results/` (`*-expected`, `*-actual`, `*-diff`), or
  CI's `playwright-report` artifact, first.
- **Bumping Playwright**: pin the version exactly in `package.json`, update the
  image tag in `.github/workflows/ci.yml`, then regenerate the baselines.
  `pnpm check:playwright` fails when they disagree.

## Who decides

This project is maintained by one person, who reviews every change and makes
the final call on direction. That's a matter of scale, not a closed door: if
you contribute regularly and want a bigger role, such as reviewing, owning a
part of the code or helping steer it, say so in an issue. This section will
change as the project gains maintainers.

## License

Unless you explicitly state otherwise, any contribution intentionally
submitted for inclusion in this project by you shall be licensed under the
project's license (`MIT OR Apache-2.0`), as defined in the Apache-2.0
license, without any additional terms or conditions.
There is no CLA and no sign-off requirement.

## Conduct and security

See the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities as
described in [SECURITY.md](SECURITY.md), not in public issues.
