---
title: "Entry points"
description: "Which package and entry holds what. Exact signatures come with the packages' types."
---

Every export has JSDoc in the published type declarations. Hover a name in your editor for its documentation; autocomplete lists a definition's props and the allowed values of each option. To see what exists, browse the [catalogue](/reference/catalogue/).

Each package has one main entry. Every package is side-effect free, so a bundler keeps only what you import: a 2D scene never bundles the 3D code beside it.

| Import | Contents |
|---|---|
| `@sophistry/core` | Scenes, every 2D and 3D definition, tracks, animations, timelines, springs, instancing, layout, interaction, cameras, colour, themes, export, and the API for your own definitions |
| `@sophistry/core/latex` | Formulas as geometry: `mathTex`, `mathTransform`, `createLatex`. Needs `katex`; the only entry that loads KaTeX and opentype.js |
| `@sophistry/core/geometry` | Pure maths: paths, arcs, transforms, scales, morphs, fields, graph layouts |
| `@sophistry/core/random` | Seeded random numbers. No imports, no DOM, no side effects |
| `@sophistry/core/renderer` | The Canvas2D renderer and scene plumbing, for custom hosts, framework bindings and tests |
| `@sophistry/charts` | Chart definitions, 2D and 3D, `chartHandle` and the data-to-geometry maths |
| `@sophistry/charts/solid`, `/react` | The chart components |
| `@sophistry/solidjs`, `@sophistry/react` | `<Stage>`, `<MultiStage>`, `<Camera>`, a component per core definition, the hooks, and `wrap` for packages that ship components for their own definitions |
| `@sophistry/solidjs/latex`, `@sophistry/react/latex` | `<MathTex>`, `<MathTransform>` |
| `@sophistry/codegen` | A CLI that generates components for a package's definitions |
| `@sophistry/layout` | The box layout engine, with no dependencies |
