---
title: "API"
description: "The sophistry packages and their entry points. Exact signatures, props and options come with the packages' types, in your editor."
---

Every export is typed and documented with JSDoc in the published packages, so
your editor is the API reference: hover a name for its documentation, and
autocomplete lists a definition's props and an option's allowed values. For
explanations and worked examples, read the [guides](/start/why/) and browse
the [gallery](/gallery/); every chart is listed in the
[chart catalogue](/reference/chart-catalogue/).

## Entry points

Each package has one main entry. Every package is side-effect free, so a
bundler keeps only what you import: a 2D scene never bundles the 3D code beside
it. KaTeX and opentype.js load only through the `/latex` entries.

| Import | What is in it |
|---|---|
| `@sophistry/core` | Scenes without a framework: `createScene`, the definitions (`circle`, `axes`, `text`, ...), groups, layout, tracks (`track`, `derive`, `watch`), clocks, animation verbs and timelines, springs, instancing, interaction, cameras, colour, themes and palettes, export, the custom-definition API and the axis building blocks; 3D: `camera3D`, the 3D primitives and plots, projection, `orbitControls3D` |
| `@sophistry/core/geometry` | Pure path, arc, shape, transform, scale, morph, vector-field and graph-layout maths |
| `@sophistry/core/random` | Seeded random numbers and `hashUnit`: no imports, no DOM, no side effects |
| `@sophistry/core/latex` | LaTeX as geometry: `mathTex`, `mathTransform`, `createLatex`. Needs the `katex` package; the only entry that loads KaTeX and opentype.js |
| `@sophistry/core/renderer` | The Canvas2D renderer and scene plumbing, for custom hosts, renderers, framework bindings and tests (`BaseNode`, `GroupNode`, `instancesDefinition`, `resetFrameLoop`, `sceneInternals`, ...). Scenes and definitions never need it |
| `@sophistry/charts` | Chart definitions (`barChart`, `histogram`, `scatter`, ...) taking `data` plus channels, and the 3D charts (`scatter3D`, `barChart3D`, ...); `chartHandle`; the data-to-geometry maths |
| `@sophistry/solidjs` | Solid components for every core definition (`<Circle>`, `<Axes>`, `<Camera3D>`), `<Stage>`, `<MultiStage>`, `<Camera>`, the hooks (`usePlayer`, `useTrack`, `useTrackValue`, `useMovablePoint`, `useTheme`, `useOrbitControls3D`, ...), `<PanZoom>`, `<SplitScreen>`, `<PictureInPicture>`, `<QuadView>`, and `wrap` and `ComponentProps` for packages that generate components for their own definitions |
| `@sophistry/solidjs/latex` | The components for the LaTeX definitions (`<MathTex>`, `<MathTransform>`) |
| `@sophistry/charts/solid` | The Solid components for every chart (`<BarChart>`, `<Scatter3D>`); `@sophistry/charts/react` the React ones |
| `@sophistry/react` | The same for React: components, `<Stage>`, `<MultiStage>`, `<Camera>`, hooks and `wrap`; `@sophistry/react/latex` mirrors the Solid one |

## Conventions

- **Definitions and components.** Every shape, chart or composite is a
  lowercase definition in its package (`circle`, used with
  `circle.create(props)` and `createScene`) and a PascalCase component in each
  binding (`<Circle>`). Both take the same props, typed as `CircleProps`.
- **Tracks** (`track`, `derive`, `watch`) are `Readable` values: read with
  `peek()`, write with `set()`, and pass them as props to animate.
- **Animations** are functions returning an `Animation`: `draw`, `moveTo`,
  `sequence`, `springTo`, and so on. Run them with `scene.play(...)`, or with
  `usePlayer` in a component.
- **Named options** such as `easing: "backOut"`, `layout: "spring"` or
  `colormap: "viridis"` are closed unions (`EasingName`, `GraphLayoutName`,
  `ColormapName`); any of them also accepts a function.

The core depends on no UI framework. The Solid binding is built on Solid 2
and the React binding on React 19. See
[Stability](/project/stability/) for what is covered by the versioning policy.
