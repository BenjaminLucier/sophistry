---
title: "Roadmap"
summary: "Where sophistry is headed, and what is deliberately out of scope."
---

sophistry is pre-1.0, and all six packages are at version 0.10.0. Open work is tracked in the repository's [issues](https://github.com/BenjaminLucier/sophistry/issues), and the [stability policy](/project/stability/) says what may change between releases.

## Shipped

**Packages**

- `@sophistry/core`: scenes, animation, graphing, text, LaTeX, 3D, themes and the Canvas2D renderer, in framework-free TypeScript. Subpaths: `/geometry`, `/random`, `/latex`, `/renderer`.
- `@sophistry/layout`: a flexbox and grid engine with no DOM and no dependencies.
- `@sophistry/charts`: chart definitions with Solid and React components in `/solid` and `/react`.
- `@sophistry/solidjs` and `@sophistry/react`: `<Stage>`, hooks and one component per definition.
- `@sophistry/codegen`: the `sophistry-codegen` command that generates those components, so a package of your own can ship them too.

**Scenes and layout**

- A retained scene graph with tracks (`track`, `derive`, `watch`) and one shared frame loop.
- Relative placement, groups, cameras, split screens and picture-in-picture.
- Responsive `Box` styles and a `Stage` aspect ratio.
- Accessible stage figures and sliders.

**Animation**

- Seekable animations, `play()`, `timeline().seek(t)`, composites and presets.
- Morphing, easings, movement effects, seekable springs and live followers.
- Instancing for many items of one shape, keyed enter, update and exit, and path batches.
- `createSlots` for items with identity.

**Graphing and geometry**

- `Axes`, number lines, planes, log scales and every curve type, with domains, holes, jumps and steps.
- `Tangent`, `GraphPoint`, `ContourPlot`, regions, covariance ellipses and Riemann sums.
- Vector fields, tree and DAG layouts, bent arrows, `Matrix`, `MatrixImage` and `MapView`.
- Partition bars, Venn diagrams, seeded random numbers and numerical helpers.

**Charts**

- Bar, line, scatter, histogram, box, violin, radar, pie, heatmap, contour and hierarchy charts, among others.
- Axes for linear, log, sqrt, symlog, time and band scales.
- Legends, tooltips, reveals, keyed transitions, facets and linked views.
- Chart marks inside a core `Axes`.

**Text, maths and 3D**

- Rich `Text`, lists, titles, `DecimalNumber` and `Brace` labels.
- LaTeX as geometry: `MathTex` and `MathTransform`.
- `Camera3D`, primitives, surfaces, 3D charts, double-sided surfaces, camera zoom and orbit controls.

**Interaction and output**

- Draggable handles, constraints, hit testing with `hitPadding`, keyboard access and `disabled` states.
- Colour roles, light and dark themes, palettes and colormaps.
- `captureFrame`, `exportFrames` and a deterministic `renderFrames` path.

**Packaging**

- One main entry per package, typed, ESM only and tree-shakeable.
- `@sophistry/core/renderer` for custom hosts and renderers.

## Next

Planned work has no dates. The order is a guide, not a promise.

- **Maths**: `visible`, colour and `anchor` props on `MathTransform`, and colours for `Matrix`.
- **3D**: depth sorting for `Label3D`.
- **Interaction**: a drag-start event for `GraphPoint`.
- **Sizing**: text and stroke sizes that respond to the screen.
- **Playground**: an app in `apps/playground` to try scenes without a project.
- **Text**: `MarkupText` and syntax-highlighted `Code`.
- **Primitives**: `Table`, `ImageMobject`, SVG import and boolean shape operations.
- **Layout through scaled or rotated groups**: exact deltas.
- **Rendering**: exact 3D occlusion, soft masks, images and textures, per-point stroke width, and Bezier-native paths.
- **Batches**: per-item arc-length reveals in instances and path batches.
- **Platform**: a WebGPU renderer, audio hooks and Python bindings (`sophistry-py` reserves the name).
- **1.0**: a stable API, once Solid 2.0 is final for the Solid binding.

## Out of scope

- Video or GIF encoding and a file writer. sophistry is interactive and declarative. Encode stills and frame sequences with your own tooling.
- A Python to TypeScript converter.
- A `.animate` proxy. Drive tracks directly.
- `always_redraw` and `add_updater`. A `derive` passed as a prop, or `watch`, does the same job.
- Slides and render-time sections. Build guided lessons on tracks, the clock and draggable handles instead.

## Propose a feature

1. Search the [issues](https://github.com/BenjaminLucier/sophistry/issues) and this page.
2. For an idea or a question, start a [discussion](https://github.com/BenjaminLucier/sophistry/discussions).
3. For a concrete proposal, open a [feature request](https://github.com/BenjaminLucier/sophistry/issues/new?template=feature_request.yml). Describe the scene you want to build, how you build it today, and the API you would like.
4. Agree the approach in an issue before you send a larger pull request. See [CONTRIBUTING.md](https://github.com/BenjaminLucier/sophistry/blob/main/CONTRIBUTING.md).

## Next steps

- [Stability and versioning](/project/stability/)
- [Performance](https://github.com/BenjaminLucier/sophistry/blob/main/internals/performance.md), including today's limits at tens of thousands of nodes
- [Contributing](https://github.com/BenjaminLucier/sophistry/blob/main/CONTRIBUTING.md)
