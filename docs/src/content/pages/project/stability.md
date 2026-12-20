---
title: "Stability and versioning"
summary: "Versioning policy, what each package entry makes public, the renderer entry, and the Solid binding's Solid 2 dependency."
---

This page describes how sophistry versions its API, which entry points you can rely on, and how the Solid binding tracks Solid 2.

## Versioning

sophistry follows [semantic versioning](https://semver.org/), with the usual pre-1.0 reading:

- **0.x minor releases may break the API.** While the version starts with `0.`, a minor bump (`0.1` to `0.2`) may contain breaking changes, and patch releases are fixes only.
- **Breaking changes come with a migration.** Release notes are generated from the commit history ([Conventional Commits](https://www.conventionalcommits.org/)), and a breaking change's notes show a before/after snippet. Removed names are not left behind as deprecated aliases: the 0.x line prefers a small, consistent surface to a long tail of old spellings.
- **The packages version together.** All six packages (core, layout, charts, the Solid and React bindings, and codegen) are released as one set at one version; a binding generated from one core version is tested against that version.

Release notes are on the [changelog](/project/changelog/) page.

## Stable vs unstable surface

| Entry point | What is public |
|---|---|
| `@sophistry/core` | Scene authoring: `createScene`, the definitions (`circle`, `axes`, `text`, ...), groups, tracks (`track`, `derive`, `watch`), clocks, animations and timelines, springs, instancing and path batches, interaction, cameras, colour, themes and palettes, export, the custom-definition API (`defineShape`, `defineComposite`, ...), and 3D (`camera3D`, the 3D primitives and plots, projection helpers, `orbitControls3D`). Covered by the versioning policy. |
| `@sophistry/core/geometry`, `/random` | Pure helpers: path, shape, transform, scale and morph maths; seeded random numbers. Public. |
| `@sophistry/core/latex` | `mathTex`, `mathTransform`, `createLatex`, fonts and outline measurement. Public. Needs `katex`, an optional peer. |
| `@sophistry/charts` | Chart definitions, 2D and 3D, channels, transforms, `chartHandle` and the pure chart maths. Public. |
| `@sophistry/solidjs`, `@sophistry/react` (and their `/latex` subpaths), `@sophistry/charts/solid`, `/react` | `<Stage>`, `<MultiStage>`, `<Camera>`, the hooks, `wrap`, and one generated component per public definition. Public. A component's props are its definition's props, so they change exactly when the definition does. |
| `@sophistry/codegen` | The `sophistry-codegen` command, its flags and the `sophistry-codegen.json` format; the generated files' shape. Public, for packages that ship components. |
| `@sophistry/core/renderer` | The Canvas2D renderer, bake and scene-graph plumbing, for custom hosts, renderers, framework bindings and tests: the node classes a binding recognises, the instancing definition, the scene box's default classes, a clean frame loop and a scene's internals. Public, but the seams between the scene graph and the renderer change more often than the rest; breaking changes come in minor releases with notes, as everywhere in `0.x`. |

Everything a scene author needs, including the [custom-definition API](/reference/extending-and-export/), is on the public entry points. If you find yourself importing from `/renderer` to build a scene, that is a gap worth [reporting](https://github.com/BenjaminLucier/sophistry/issues).

Anything not exported from an entry point (a file path inside `src/`) is private, whatever its name suggests.

## Solid 2 policy

The core and charts packages depend on no UI framework. The **Solid binding** is built on **Solid 2**; `solid-js` and `@solidjs/web` are its peer dependencies, with the range `^2.0.0` (see [Installation](/install/)).

- **Any Solid 2 release works.** The peer range follows Solid's semver; the repository develops and tests against the latest 2.x.
- **Solid upgrades are deliberate.** When Solid publishes a new minor, the binding is tested against it (unit tests and the docs' end-to-end tests) before the repository moves to it, and the release notes say so.
- **Solid's changes stay in the binding.** Because the scene graph lives in the core, a change in how Solid schedules effects can only affect `@sophistry/solidjs`, never a scene built with `createScene` or the React binding.

The React binding targets React 19 through `react-reconciler`.

## Supported environments

- **Browsers:** any evergreen browser with Canvas2D. The packages are compiled to ES2024 and leave dependencies external, so your bundler decides the final target.
- **Without a framework:** `createScene({ host })` in any page; `createScene({ headless: true })` in tests and Node, where nothing touches the DOM.
- **Solid 2 start mode:** `@solidjs/vite-plugin`'s start mode works in client mode and SSR mode. A server-rendered `<Stage>` emits its host and an empty canvas, hydrates, and paints after mount.
- **Astro:** as a `client:only` island via a Solid 2 integration (the official `@astrojs/solid-js` targets Solid 1; see [Embedding](/recipes/embedding/#astro)), or as a plain script calling `createScene`.

## Next steps

- [Roadmap](/project/roadmap/): what is planned and what is out of scope.
- [Installation](/install/): the packages, pinned versions and bundler setup.
