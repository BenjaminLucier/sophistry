# @sophistry/text

## [0.4.0](https://github.com/BenjaminLucier/sophistry/compare/text-v0.3.2...text-v0.4.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* **core:** data-unit children, outer-box size and clipping for axes ([#59](https://github.com/BenjaminLucier/sophistry/issues/59))

### Features

* **core:** accessible stage figures and sliders, drawIn and playOnChange ([#67](https://github.com/BenjaminLucier/sophistry/issues/67)) ([8e33e30](https://github.com/BenjaminLucier/sophistry/commit/8e33e30a7bc7e71e38f3bb7258d91d3ebe90219f))
* **core:** colour roles and text anchor, halo and keepInside ([#60](https://github.com/BenjaminLucier/sophistry/issues/60)) ([cff6f7f](https://github.com/BenjaminLucier/sophistry/commit/cff6f7f16b654c0d6ec64b5bc022c59afe159c26))
* **core:** data-unit children, outer-box size and clipping for axes ([#59](https://github.com/BenjaminLucier/sophistry/issues/59)) ([2c0c727](https://github.com/BenjaminLucier/sophistry/commit/2c0c727cbcceea2f6da5425940d0dd4f17f85fa5))
* **core:** lattices, linear images, Matrix, MatrixImage and MapView ([#69](https://github.com/BenjaminLucier/sophistry/issues/69)) ([a0869cd](https://github.com/BenjaminLucier/sophistry/commit/a0869cdebf0113d780fc919f362ddcd74cebf1c1))


### Bug Fixes

* **core:** correct graph, arrow, axis and transform rendering ([#52](https://github.com/BenjaminLucier/sophistry/issues/52)) ([db31d8e](https://github.com/BenjaminLucier/sophistry/commit/db31d8ee58e6e65841ee9dfda8ecbe89395c2908))
* **solidjs:** read props once, Solid values in derive, sibling dependencies ([#53](https://github.com/BenjaminLucier/sophistry/issues/53)) ([457e85d](https://github.com/BenjaminLucier/sophistry/commit/457e85d242ce3f16bb80ba9572d6e6c82e2cfe67))

## [0.3.2](https://github.com/BenjaminLucier/sophistry/compare/text-v0.3.1...text-v0.3.2) (2026-11-19)


### Miscellaneous Chores

* **text:** Synchronize sophistry versions

## [0.3.1](https://github.com/BenjaminLucier/sophistry/compare/text-v0.3.0...text-v0.3.1) (2026-11-17)


### Miscellaneous Chores

* **text:** Synchronize sophistry versions

## [0.3.0](https://github.com/BenjaminLucier/sophistry/compare/text-v0.2.0...text-v0.3.0) (2026-11-17)


### Miscellaneous Chores

* **text:** Synchronize sophistry versions

## 0.2.0

### Minor Changes

- [#5](https://github.com/BenjaminLucier/sophistry/pull/5) [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3) Thanks [@BenjaminLucier](https://github.com/BenjaminLucier)! - One text node for every kind of text. `label` is now `text` (`<Text>`), and it takes strings or spans with their own font, colour, opacity, underline, strikethrough and highlight, breaks at newlines, and wraps at a `width`, with lines broken by Pretext. `textAlign` sets how lines sit in a block. `paragraph` and `wrapText` are gone: use `text` with a `width`, and `layoutText` to lay text out yourself. `bulletedList` items take spans.
  
  Any scene node can sit inside a line of text: `{ inline: node }` among the runs is laid out like one wide glyph, lines break around it, and its line grows to hold it. `mathTex` sits on its own baseline (`textBaseline()`); other nodes are centred on the text or take a `baseline`. `layoutText` takes inline runs (`LayoutInline`), and nodes measure their box in their own units with `ownBounds()`.

### Patch Changes

- Updated dependencies [[`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3), [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3), [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3), [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3)]:
  - @sophistry/core@0.2.0

## 0.1.0

### Minor Changes

- [#1](https://github.com/BenjaminLucier/sophistry/pull/1) [`16ca20a`](https://github.com/BenjaminLucier/sophistry/commit/16ca20a353637bee7ec350ba48a2df1ff422dd6d) Thanks [@BenjaminLucier](https://github.com/BenjaminLucier)! - `@sophistry/text` no longer imports KaTeX's stylesheet itself, and `katex` is now a peer dependency. Importing the stylesheet from inside the package broke `import "@sophistry/text"` under plain Node (SSR, tests, scripts) and its types under TypeScript 6+. Install KaTeX alongside it and import the stylesheet once in your app:
  
  ```sh
  pnpm add katex
  ```
  
  ```ts
  // before: nothing (the package imported it)
  // after, next to your app's entry point:
  import "katex/dist/katex.css";
  ```
  
  Without the stylesheet formulas are positioned wrong, so the first formula logs a warning when it is missing.

### Patch Changes

- [#1](https://github.com/BenjaminLucier/sophistry/pull/1) [`16ca20a`](https://github.com/BenjaminLucier/sophistry/commit/16ca20a353637bee7ec350ba48a2df1ff422dd6d) Thanks [@BenjaminLucier](https://github.com/BenjaminLucier)! - Types now resolve under every TypeScript module resolution, not only `bundler`. With `"moduleResolution": "node16"` or `"nodenext"` (what `tsc --init` sets up), every entry point's types previously failed to load: the packages are now compiled with `nodenext` themselves, so their declarations use explicit import paths.
  
  - `@sophistry/core` lists `@types/d3-ease` as a dependency: the types of `easings` come from it, and without it `strict` projects reported errors in, or silently lost the types of, the easing curves.
  - `@sophistry/react` imports `react-reconciler/constants.js` by its full path, as Node's ESM resolution requires for a package without an `exports` map.
  - `@sophistry/3d` no longer depends on `wgpu-matrix`, which it never imported.
  - The packages no longer ship declaration maps, which pointed at source files that are not published.

- [#1](https://github.com/BenjaminLucier/sophistry/pull/1) [`16ca20a`](https://github.com/BenjaminLucier/sophistry/commit/16ca20a353637bee7ec350ba48a2df1ff422dd6d) Thanks [@BenjaminLucier](https://github.com/BenjaminLucier)! - `loadFace` now resolves to the exported `OpenTypeFont` type. Its type previously came from a declaration that was not published, so it did not resolve in your project.
- Updated dependencies [[`16ca20a`](https://github.com/BenjaminLucier/sophistry/commit/16ca20a353637bee7ec350ba48a2df1ff422dd6d), [`16ca20a`](https://github.com/BenjaminLucier/sophistry/commit/16ca20a353637bee7ec350ba48a2df1ff422dd6d)]:
  - @sophistry/core@0.1.0
