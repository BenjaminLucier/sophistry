# @sophistry/core

## [0.11.0](https://github.com/BenjaminLucier/sophistry/compare/core-v0.10.0...core-v0.11.0) (2026-12-21)


### Features

* **core:** grow both sides of an arrowhead out of its point at once ([b3df39e](https://github.com/BenjaminLucier/sophistry/commit/b3df39e0c492f0d6b862e6f996a92e2cc2fcfab2))


### Bug Fixes

* **core:** reveal each vector field arrow with its tip ([#101](https://github.com/BenjaminLucier/sophistry/issues/101)) ([3131511](https://github.com/BenjaminLucier/sophistry/commit/3131511b215e60a684dace50d4cef24c40463733))
* reveal network graphs and sankey by graph order ([b3df39e](https://github.com/BenjaminLucier/sophistry/commit/b3df39e0c492f0d6b862e6f996a92e2cc2fcfab2))

## [0.10.0](https://github.com/BenjaminLucier/sophistry/compare/core-v0.9.0...core-v0.10.0) (2026-12-20)


### Miscellaneous Chores

* **core:** Synchronize sophistry versions

## [0.9.0](https://github.com/BenjaminLucier/sophistry/compare/core-v0.8.0...core-v0.9.0) (2026-12-20)


### ⚠ BREAKING CHANGES

* each package has one main entry, plus /latex for TeX. @sophistry/core/3d, /color and /themes move to @sophistry/core; /binding and /testing to @sophistry/core/renderer. @sophistry/charts/3d and /math move to @sophistry/charts; /3d/solid and /3d/react to /solid and /react. @sophistry/solidjs/3d and /wrap move to @sophistry/solidjs; @sophistry/react/3d and /wrap to @sophistry/react. Every /definitions entry is removed: codegen reads definitions from the main entry. cssColor is toCss. colorMode and modePreference are Readables (read with .peek()); colorModeReadable and modePreferenceReadable are removed. catppuccinPalette is palettes.catppuccin; catppuccinSeed, paletteTheme, completePalette and DEFAULT_THEME_DEFAULTS are no longer public. The 3D GraphPoint type is PlanePoint. Solid's hook types are Player, PlayerOptions, MovablePoint and DragOptions<Point>.

### Features

* one main entry per package ([#91](https://github.com/BenjaminLucier/sophistry/issues/91)) ([cb3c277](https://github.com/BenjaminLucier/sophistry/commit/cb3c277eb375c88caf73e48768c5375a408e90d4))

## [0.8.0](https://github.com/BenjaminLucier/sophistry/compare/core-v0.7.0...core-v0.8.0) (2026-12-20)


### ⚠ BREAKING CHANGES

* **core:** remove @sophistry/core/internal ([#88](https://github.com/BenjaminLucier/sophistry/issues/88))

### Features

* **core:** remove @sophistry/core/internal ([#88](https://github.com/BenjaminLucier/sophistry/issues/88)) ([8b3c81b](https://github.com/BenjaminLucier/sophistry/commit/8b3c81b05d09d0b50ff11dc1547d80185a15a48e))

## [0.7.0](https://github.com/BenjaminLucier/sophistry/compare/core-v0.6.1...core-v0.7.0) (2026-12-20)


### Features

* **core:** curveLabel, fromHierarchy, small-multiples and renderVertex examples ([#86](https://github.com/BenjaminLucier/sophistry/issues/86)) ([0d1a08f](https://github.com/BenjaminLucier/sophistry/commit/0d1a08ffe7818a586bb4bccaa5ef6aaf9ff89360))

## [0.6.1](https://github.com/BenjaminLucier/sophistry/compare/core-v0.6.0...core-v0.6.1) (2026-12-19)


### Bug Fixes

* **core:** 3D primitives forward hitPadding and disabled to their pieces ([#84](https://github.com/BenjaminLucier/sophistry/issues/84)) ([4d18429](https://github.com/BenjaminLucier/sophistry/commit/4d18429548f6059ba06eeac54a0ae0d3e2f94d54))

## [0.6.0](https://github.com/BenjaminLucier/sophistry/compare/core-v0.5.0...core-v0.6.0) (2026-12-19)


### Features

* **core:** @sophistry/core/renderer for custom hosts; /internal deprecated ([#81](https://github.com/BenjaminLucier/sophistry/issues/81)) ([a42874b](https://github.com/BenjaminLucier/sophistry/commit/a42874bf3085ee8ea602f8c343fefa9cdb307cae))

## [0.5.0](https://github.com/BenjaminLucier/sophistry/compare/core-v0.4.0...core-v0.5.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* **core:** public axis building blocks; charts on public entries only ([#80](https://github.com/BenjaminLucier/sophistry/issues/80))
* **core:** LaTeX and 3D in core, public authoring kit ([#79](https://github.com/BenjaminLucier/sophistry/issues/79))
* **core:** rng.normals, drag source, log-axis sampling, hitPadding, Stage view, lens and at ([#77](https://github.com/BenjaminLucier/sophistry/issues/77))

### Features

* **core:** keep rule and discrete stops on tracks, stops in useTrackControl ([#76](https://github.com/BenjaminLucier/sophistry/issues/76)) ([5b79dfb](https://github.com/BenjaminLucier/sophistry/commit/5b79dfb94ef345960aa9b396f0ccaad40a98fc05))
* **core:** LaTeX and 3D in core, public authoring kit ([#79](https://github.com/BenjaminLucier/sophistry/issues/79)) ([ee14f18](https://github.com/BenjaminLucier/sophistry/commit/ee14f188e337bd2b033e9d158afa46e800332064))
* **core:** public axis building blocks; charts on public entries only ([#80](https://github.com/BenjaminLucier/sophistry/issues/80)) ([52c86a1](https://github.com/BenjaminLucier/sophistry/commit/52c86a15df8e07691404d0f9a1c7bb8884baabbc))
* **core:** rng.normals, drag source, log-axis sampling, hitPadding, Stage view, lens and at ([#77](https://github.com/BenjaminLucier/sophistry/issues/77)) ([0b2625c](https://github.com/BenjaminLucier/sophistry/commit/0b2625c32cb5ac4f9d9e81cec1023ad64470c8d0))

## [0.4.0](https://github.com/BenjaminLucier/sophistry/compare/core-v0.3.2...core-v0.4.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* **core:** domain on every curve, labels through anchor, colour roles as defaults ([#75](https://github.com/BenjaminLucier/sophistry/issues/75))
* **core:** tree and DAG layouts, bent arrows and arrow loops ([#70](https://github.com/BenjaminLucier/sophistry/issues/70))
* **core:** plain values in derive, constant, combine, readValue and Show ([#72](https://github.com/BenjaminLucier/sophistry/issues/72))
* **charts:** chart marks inside a core Axes ([#65](https://github.com/BenjaminLucier/sophistry/issues/65))
* **core:** lines through points, Tangent, GraphPoint and node labels ([#64](https://github.com/BenjaminLucier/sophistry/issues/64))
* **core:** function graph holes, jumps, steps, domain and highlight ([#63](https://github.com/BenjaminLucier/sophistry/issues/63))
* **core:** responsive Box styles and Stage aspect, interactive={false} ([#61](https://github.com/BenjaminLucier/sophistry/issues/61))
* **core:** data-unit children, outer-box size and clipping for axes ([#59](https://github.com/BenjaminLucier/sophistry/issues/59))

### Features

* **3d:** SurfaceGraph3D, SurfacePoint3D and TangentPlane3D ([#71](https://github.com/BenjaminLucier/sophistry/issues/71)) ([ccf59b1](https://github.com/BenjaminLucier/sophistry/commit/ccf59b10255007251ce015ad5fb098321ae10157))
* **charts:** chart marks inside a core Axes ([#65](https://github.com/BenjaminLucier/sophistry/issues/65)) ([7b85b34](https://github.com/BenjaminLucier/sophistry/commit/7b85b34064e7f31747b80bb86eab9700e44ed471))
* **core:** accessible stage figures and sliders, drawIn and playOnChange ([#67](https://github.com/BenjaminLucier/sophistry/issues/67)) ([8e33e30](https://github.com/BenjaminLucier/sophistry/commit/8e33e30a7bc7e71e38f3bb7258d91d3ebe90219f))
* **core:** batched dots and keyed each for growing collections ([#62](https://github.com/BenjaminLucier/sophistry/issues/62)) ([d632f7e](https://github.com/BenjaminLucier/sophistry/commit/d632f7e5f2124db824fdc1a55ec332cd7a0e235b))
* **core:** cellGrid, seeded random and the @sophistry/core/random entry ([#57](https://github.com/BenjaminLucier/sophistry/issues/57)) ([a6d9e38](https://github.com/BenjaminLucier/sophistry/commit/a6d9e38e6ee29e51bd04b2a5d145e6718993d6bd))
* **core:** colour roles and text anchor, halo and keepInside ([#60](https://github.com/BenjaminLucier/sophistry/issues/60)) ([cff6f7f](https://github.com/BenjaminLucier/sophistry/commit/cff6f7f16b654c0d6ec64b5bc022c59afe159c26))
* **core:** ContourPlot, regions and covariance ellipses ([#66](https://github.com/BenjaminLucier/sophistry/issues/66)) ([4af78db](https://github.com/BenjaminLucier/sophistry/commit/4af78dbf7a83395d1ba95767e4b5f1d9a2d36fd1))
* **core:** data-unit children, outer-box size and clipping for axes ([#59](https://github.com/BenjaminLucier/sophistry/issues/59)) ([2c0c727](https://github.com/BenjaminLucier/sophistry/commit/2c0c727cbcceea2f6da5425940d0dd4f17f85fa5))
* **core:** disabled, fill hit areas, strokeOpacity, hollow dots, arrow buff and plane step ([#73](https://github.com/BenjaminLucier/sophistry/issues/73)) ([865e0f9](https://github.com/BenjaminLucier/sophistry/commit/865e0f9289cbf95c29938d69fed049e895cd5601))
* **core:** domain on every curve, labels through anchor, colour roles as defaults ([#75](https://github.com/BenjaminLucier/sophistry/issues/75)) ([a4b814c](https://github.com/BenjaminLucier/sophistry/commit/a4b814c4999189f830fdf3d640085d1af41d702f))
* **core:** function graph holes, jumps, steps, domain and highlight ([#63](https://github.com/BenjaminLucier/sophistry/issues/63)) ([7b15599](https://github.com/BenjaminLucier/sophistry/commit/7b15599a75167a351f9bf007e636815bf35a255e))
* **core:** lattices, linear images, Matrix, MatrixImage and MapView ([#69](https://github.com/BenjaminLucier/sophistry/issues/69)) ([a0869cd](https://github.com/BenjaminLucier/sophistry/commit/a0869cdebf0113d780fc919f362ddcd74cebf1c1))
* **core:** lines through points, Tangent, GraphPoint and node labels ([#64](https://github.com/BenjaminLucier/sophistry/issues/64)) ([97613c5](https://github.com/BenjaminLucier/sophistry/commit/97613c503f30f9723571160653ea147cca196dab))
* **core:** numerical helpers ([#54](https://github.com/BenjaminLucier/sophistry/issues/54)) ([313bd52](https://github.com/BenjaminLucier/sophistry/commit/313bd5259b64d90c1ce9a85b15a537a9b0f1bf0c))
* **core:** partition bar, Venn diagrams and circle geometry ([#74](https://github.com/BenjaminLucier/sophistry/issues/74)) ([5f4af47](https://github.com/BenjaminLucier/sophistry/commit/5f4af4741cdf269cd99d9b4f9eba87b4c85b2bb2))
* **core:** plain values in derive, constant, combine, readValue and Show ([#72](https://github.com/BenjaminLucier/sophistry/issues/72)) ([e552501](https://github.com/BenjaminLucier/sophistry/commit/e552501f49c00efd8ecce9df880d66808418847c))
* **core:** range, step and scale on tracks, and useTrackControl ([#58](https://github.com/BenjaminLucier/sophistry/issues/58)) ([0e53ade](https://github.com/BenjaminLucier/sophistry/commit/0e53ade26227eccc9eea1acc21bfc0fbc7257147))
* **core:** responsive Box styles and Stage aspect, interactive={false} ([#61](https://github.com/BenjaminLucier/sophistry/issues/61)) ([1f9a6be](https://github.com/BenjaminLucier/sophistry/commit/1f9a6be21a68099d70a4b7afc927789e29dbdb97))
* **core:** tree and DAG layouts, bent arrows and arrow loops ([#70](https://github.com/BenjaminLucier/sophistry/issues/70)) ([1131200](https://github.com/BenjaminLucier/sophistry/commit/1131200b939c7d5135427eddab149d6ad80a3050))


### Bug Fixes

* **core:** correct graph, arrow, axis and transform rendering ([#52](https://github.com/BenjaminLucier/sophistry/issues/52)) ([db31d8e](https://github.com/BenjaminLucier/sophistry/commit/db31d8ee58e6e65841ee9dfda8ecbe89395c2908))
* **core:** keyboard steps in value units ([#51](https://github.com/BenjaminLucier/sophistry/issues/51)) ([43fd6ad](https://github.com/BenjaminLucier/sophistry/commit/43fd6ade7a120d231e4d972487b18cc25f5079ba))
* **core:** resolve function graph mark colours against the theme ([#68](https://github.com/BenjaminLucier/sophistry/issues/68)) ([dabcd84](https://github.com/BenjaminLucier/sophistry/commit/dabcd8483826a121b42ad66aa1852db5870a0ea6))
* **solidjs:** read props once, Solid values in derive, sibling dependencies ([#53](https://github.com/BenjaminLucier/sophistry/issues/53)) ([457e85d](https://github.com/BenjaminLucier/sophistry/commit/457e85d242ce3f16bb80ba9572d6e6c82e2cfe67))

## [0.3.2](https://github.com/BenjaminLucier/sophistry/compare/core-v0.3.1...core-v0.3.2) (2026-11-19)


### Miscellaneous Chores

* **core:** Synchronize sophistry versions

## [0.3.1](https://github.com/BenjaminLucier/sophistry/compare/core-v0.3.0...core-v0.3.1) (2026-11-17)


### Bug Fixes

* **core:** harden colour parsing, the theme init script and storeTarget ([#27](https://github.com/BenjaminLucier/sophistry/issues/27)) ([a42cc7c](https://github.com/BenjaminLucier/sophistry/commit/a42cc7c0484bb5ce5366c660c93fce5ddb2a544b))
* **core:** read the pixel ratio from the window the scene is shown in ([#28](https://github.com/BenjaminLucier/sophistry/issues/28)) ([d9f9485](https://github.com/BenjaminLucier/sophistry/commit/d9f948522ed8a525bffe8177054c0f46a147f5e3))

## [0.3.0](https://github.com/BenjaminLucier/sophistry/compare/core-v0.2.0...core-v0.3.0) (2026-11-17)


### Miscellaneous Chores

* **core:** Synchronize sophistry versions

## 0.2.0

### Minor Changes

- [#5](https://github.com/BenjaminLucier/sophistry/pull/5) [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3) Thanks [@BenjaminLucier](https://github.com/BenjaminLucier)! - `box` (`<Box>` in the bindings) lays out text, other boxes and any scene node with flexbox or grid (`display: "grid"`, typed track templates and placements) computed by the new `@sophistry/layout` engine, and paints a background and a border with a width per side and rounded corners. Styles are typed inline objects in design pixels; text properties are handed down to the text inside. In the core, a container can give each child a space of its own (`childSpaceFor`), and text inherits a style from `textStyleContext` and takes `underline` and `strikethrough`.
  
  `layoutTo` animates boxes to a new style or new children: every box, text and scene node in the tree moves from its old place to its new one, matched by identity, and the change scrubs and rewinds like any animation. A box lays out again when a scene node inside it changes size; in the core, containers can watch their descendants' geometry (`watchesChildGeometry`, `childGeometryChanged`).

- [#5](https://github.com/BenjaminLucier/sophistry/pull/5) [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3) Thanks [@BenjaminLucier](https://github.com/BenjaminLucier)! - Lengths in design pixels. A scene is 1920 design pixels wide (`designWidth`), fixed against `units` when it is made, so a scene unit is 120 px at the defaults. `group` and `text` take `lengthUnit: "px" | "scene"`: a px group's children, strokes and text are sized in pixels while the group's own position stays in its parent's units. Theme defaults (stroke width, font size) keep their scene size inside a px group. `pixelsPerUnitContext` gives the ratio.

- [#5](https://github.com/BenjaminLucier/sophistry/pull/5) [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3) Thanks [@BenjaminLucier](https://github.com/BenjaminLucier)! - One text node for every kind of text. `label` is now `text` (`<Text>`), and it takes strings or spans with their own font, colour, opacity, underline, strikethrough and highlight, breaks at newlines, and wraps at a `width`, with lines broken by Pretext. `textAlign` sets how lines sit in a block. `paragraph` and `wrapText` are gone: use `text` with a `width`, and `layoutText` to lay text out yourself. `bulletedList` items take spans.
  
  Any scene node can sit inside a line of text: `{ inline: node }` among the runs is laid out like one wide glyph, lines break around it, and its line grows to hold it. `mathTex` sits on its own baseline (`textBaseline()`); other nodes are centred on the text or take a `baseline`. `layoutText` takes inline runs (`LayoutInline`), and nodes measure their box in their own units with `ownBounds()`.

- [#5](https://github.com/BenjaminLucier/sophistry/pull/5) [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3) Thanks [@BenjaminLucier](https://github.com/BenjaminLucier)! - Rounded corners are true curves, and `rect` and `square` take `cornerRadii` for a radius per corner (each optionally elliptical, `{ x, y }`); radii too large for the box shrink together, as in CSS. `roundedRectCurvePath` and `resolveCornerRadii` in `@sophistry/core/geometry` build the same outlines. New `image` definition (`<Image>` in the bindings) lays a picture into a box with `objectFit` (`"contain"`, `"cover"`, `"fill"`), and `loadImage` decodes a URL or `Blob` into its pixels.

### Patch Changes

- Updated dependencies [[`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3)]:
  - @sophistry/layout@0.2.0

## 0.1.0

### Patch Changes

- [#1](https://github.com/BenjaminLucier/sophistry/pull/1) [`16ca20a`](https://github.com/BenjaminLucier/sophistry/commit/16ca20a353637bee7ec350ba48a2df1ff422dd6d) Thanks [@BenjaminLucier](https://github.com/BenjaminLucier)! - `@sophistry/core/internal` no longer re-exports `mat4` and `vec3` from `wgpu-matrix`; import them from `wgpu-matrix` directly. (`/internal` is not covered by semver.) This keeps `wgpu-matrix`'s own declarations, which fail under `nodenext` resolution, out of the published types.

- [#1](https://github.com/BenjaminLucier/sophistry/pull/1) [`16ca20a`](https://github.com/BenjaminLucier/sophistry/commit/16ca20a353637bee7ec350ba48a2df1ff422dd6d) Thanks [@BenjaminLucier](https://github.com/BenjaminLucier)! - Types now resolve under every TypeScript module resolution, not only `bundler`. With `"moduleResolution": "node16"` or `"nodenext"` (what `tsc --init` sets up), every entry point's types previously failed to load: the packages are now compiled with `nodenext` themselves, so their declarations use explicit import paths.
  
  - `@sophistry/core` lists `@types/d3-ease` as a dependency: the types of `easings` come from it, and without it `strict` projects reported errors in, or silently lost the types of, the easing curves.
  - `@sophistry/react` imports `react-reconciler/constants.js` by its full path, as Node's ESM resolution requires for a package without an `exports` map.
  - `@sophistry/3d` no longer depends on `wgpu-matrix`, which it never imported.
  - The packages no longer ship declaration maps, which pointed at source files that are not published.
