# @sophistry/charts

## [0.13.0](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.12.5...charts-v0.13.0) (2026-12-28)


### ⚠ BREAKING CHANGES

* **charts:** the Regression component of @sophistry/charts/solid and @sophistry/charts/react is named RegressionPlot, and the RegressionProps type is named RegressionPlotProps.

### Features

* **charts:** rename Regression to RegressionPlot ([#227](https://github.com/BenjaminLucier/sophistry/issues/227)) ([64d26c7](https://github.com/BenjaminLucier/sophistry/commit/64d26c737ae4c2f7e3e985d15db5d6a1c625213b))


### Bug Fixes

* **charts:** keep a shared tooltip open after a tap ([#230](https://github.com/BenjaminLucier/sophistry/issues/230)) ([5547146](https://github.com/BenjaminLucier/sophistry/commit/55471467f21bdcaf9e7c0cab2d8749e7e19a244f))

## [0.12.5](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.12.4...charts-v0.12.5) (2026-12-28)


### Bug Fixes

* **charts:** center a funnel label that moves inside its stage ([#221](https://github.com/BenjaminLucier/sophistry/issues/221)) ([fee4716](https://github.com/BenjaminLucier/sophistry/commit/fee4716883561f1b6600a30871550cbb306c1b6f))
* **charts:** draw the tooltip panel from its first frame ([#219](https://github.com/BenjaminLucier/sophistry/issues/219)) ([4ad91d8](https://github.com/BenjaminLucier/sophistry/commit/4ad91d85fbf536299f85da0143a35d6c77ae3c2b))
* **charts:** honor nice: false on a log axis ([#222](https://github.com/BenjaminLucier/sophistry/issues/222)) ([bbd585a](https://github.com/BenjaminLucier/sophistry/commit/bbd585ab9ceb96e5b9de283fa75e2053751baadc))
* **charts:** keep tooltips open after a tap on a touch screen ([#220](https://github.com/BenjaminLucier/sophistry/issues/220)) ([2015b43](https://github.com/BenjaminLucier/sophistry/commit/2015b43553821f8f4f62a9876bb8b6aa6555cff9))

## [0.12.4](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.12.3...charts-v0.12.4) (2026-12-25)


### Miscellaneous Chores

* **charts:** Synchronize sophistry versions

## [0.12.3](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.12.2...charts-v0.12.3) (2026-12-24)


### Miscellaneous Chores

* **charts:** Synchronize sophistry versions

## [0.12.2](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.12.1...charts-v0.12.2) (2026-12-24)


### Miscellaneous Chores

* **charts:** Synchronize sophistry versions

## [0.12.1](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.12.0...charts-v0.12.1) (2026-12-24)


### Bug Fixes

* **charts:** keep LOESS fits of small sets steady under rounding ([#197](https://github.com/BenjaminLucier/sophistry/issues/197)) ([1a80ba5](https://github.com/BenjaminLucier/sophistry/commit/1a80ba53728c2ab70ba8b5de647d424f8caa443b))
* **core:** draw fields whose range starts at or below zero on a log axis ([#193](https://github.com/BenjaminLucier/sophistry/issues/193)) ([1bf5ee2](https://github.com/BenjaminLucier/sophistry/commit/1bf5ee253b0cb1fdcfb54e2772007aa9a06aee84))
* **core:** let enter and leave follow an item's key, not its index ([#194](https://github.com/BenjaminLucier/sophistry/issues/194)) ([920c100](https://github.com/BenjaminLucier/sophistry/commit/920c100949029dc6b2cc8b2cdb648496226d89d9))

## [0.12.0](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.11.1...charts-v0.12.0) (2026-12-24)


### Bug Fixes

* **charts:** fit, smooth and summarise values of any size ([#175](https://github.com/BenjaminLucier/sophistry/issues/175)) ([d2d5178](https://github.com/BenjaminLucier/sophistry/commit/d2d5178d8e5f3b8ca2263a33ccad206e2e63ded9))
* **charts:** keep an open tooltip up to date when the data change ([#185](https://github.com/BenjaminLucier/sophistry/issues/185)) ([478a86d](https://github.com/BenjaminLucier/sophistry/commit/478a86d13e75e9064f29d55d5ea38558734e9a6a))
* **charts:** leave a gap where a log axis has no place for a value ([#182](https://github.com/BenjaminLucier/sophistry/issues/182)) ([7a2453a](https://github.com/BenjaminLucier/sophistry/commit/7a2453a90ea4b130a4bf50d5afb03bb0b2b60d04))


### Performance Improvements

* **charts:** place large beeswarms and fit LOESS bands faster ([#190](https://github.com/BenjaminLucier/sophistry/issues/190)) ([62ec799](https://github.com/BenjaminLucier/sophistry/commit/62ec799188c267d8f09a994a839cbcfd2587893f))

## [0.11.1](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.11.0...charts-v0.11.1) (2026-12-24)


### Bug Fixes

* **charts:** close an item's tooltip after a redraw or when its mark goes ([#166](https://github.com/BenjaminLucier/sophistry/issues/166)) ([c69fdfe](https://github.com/BenjaminLucier/sophistry/commit/c69fdfebcca77ca3b659edb7c59a35150ee992e9))
* **charts:** keep beeswarm circles of different radii apart, and pack large swarms faster ([#162](https://github.com/BenjaminLucier/sophistry/issues/162)) ([cf5ac1a](https://github.com/BenjaminLucier/sophistry/commit/cf5ac1a9de7fd8e9df93dcc696a16cad1b55ccc1))
* **charts:** leave gaps and enter from empty data in curve marks ([#154](https://github.com/BenjaminLucier/sophistry/issues/154)) ([801bb05](https://github.com/BenjaminLucier/sophistry/commit/801bb058bb40f17711a6ac24ac0b15fcc70e46f2))


### Performance Improvements

* **charts:** fit loess and morph long lines in less time ([#163](https://github.com/BenjaminLucier/sophistry/issues/163)) ([475f0ae](https://github.com/BenjaminLucier/sophistry/commit/475f0ae0e7907c2a96aa11671645ca8c44948a94))

## [0.11.0](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.10.0...charts-v0.11.0) (2026-12-21)


### ⚠ BREAKING CHANGES

* **charts:** standardize chart prop vocabulary ([#107](https://github.com/BenjaminLucier/sophistry/issues/107))

### Features

* **charts:** standardize chart prop vocabulary ([#107](https://github.com/BenjaminLucier/sophistry/issues/107)) ([a1f6473](https://github.com/BenjaminLucier/sophistry/commit/a1f6473ff4516e26cbbcd2e58c17b7209af23958))
* **core:** grow both sides of an arrowhead out of its point at once ([b3df39e](https://github.com/BenjaminLucier/sophistry/commit/b3df39e0c492f0d6b862e6f996a92e2cc2fcfab2))


### Bug Fixes

* **core:** reveal each vector field arrow with its tip ([#101](https://github.com/BenjaminLucier/sophistry/issues/101)) ([3131511](https://github.com/BenjaminLucier/sophistry/commit/3131511b215e60a684dace50d4cef24c40463733))
* reveal network graphs and sankey by graph order ([b3df39e](https://github.com/BenjaminLucier/sophistry/commit/b3df39e0c492f0d6b862e6f996a92e2cc2fcfab2))

## [0.10.0](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.9.0...charts-v0.10.0) (2026-12-20)


### ⚠ BREAKING CHANGES

* each package has one main entry, plus /latex for TeX. @sophistry/core/3d, /color and /themes move to @sophistry/core; /binding and /testing to @sophistry/core/renderer. @sophistry/charts/3d and /math move to @sophistry/charts; /3d/solid and /3d/react to /solid and /react. @sophistry/solidjs/3d and /wrap move to @sophistry/solidjs; @sophistry/react/3d and /wrap to @sophistry/react. Every /definitions entry is removed: codegen reads definitions from the main entry. cssColor is toCss. colorMode and modePreference are Readables (read with .peek()); colorModeReadable and modePreferenceReadable are removed. catppuccinPalette is palettes.catppuccin; catppuccinSeed, paletteTheme, completePalette and DEFAULT_THEME_DEFAULTS are no longer public. The 3D GraphPoint type is PlanePoint. Solid's hook types are Player, PlayerOptions, MovablePoint and DragOptions<Point>.
* charts ship their own Solid and React components; publish @sophistry/codegen ([#82](https://github.com/BenjaminLucier/sophistry/issues/82))
* **core:** public axis building blocks; charts on public entries only ([#80](https://github.com/BenjaminLucier/sophistry/issues/80))
* **core:** LaTeX and 3D in core, public authoring kit ([#79](https://github.com/BenjaminLucier/sophistry/issues/79))
* **core:** rng.normals, drag source, log-axis sampling, hitPadding, Stage view, lens and at ([#77](https://github.com/BenjaminLucier/sophistry/issues/77))
* **core:** domain on every curve, labels through anchor, colour roles as defaults ([#75](https://github.com/BenjaminLucier/sophistry/issues/75))
* **charts:** chart marks inside a core Axes ([#65](https://github.com/BenjaminLucier/sophistry/issues/65))
* **3d:** double-sided surfaces, camera zoom, depthBias and new primitives ([#55](https://github.com/BenjaminLucier/sophistry/issues/55))

### Features

* **3d:** double-sided surfaces, camera zoom, depthBias and new primitives ([#55](https://github.com/BenjaminLucier/sophistry/issues/55)) ([6ba4b3a](https://github.com/BenjaminLucier/sophistry/commit/6ba4b3aa2113a0c14cf4d5d114f5225b820affd2))
* charts ship their own Solid and React components; publish @sophistry/codegen ([#82](https://github.com/BenjaminLucier/sophistry/issues/82)) ([78099a1](https://github.com/BenjaminLucier/sophistry/commit/78099a15632a8b463e07b6f8200e0976edce05af))
* **charts:** chart marks inside a core Axes ([#65](https://github.com/BenjaminLucier/sophistry/issues/65)) ([7b85b34](https://github.com/BenjaminLucier/sophistry/commit/7b85b34064e7f31747b80bb86eab9700e44ed471))
* **core:** colour roles and text anchor, halo and keepInside ([#60](https://github.com/BenjaminLucier/sophistry/issues/60)) ([cff6f7f](https://github.com/BenjaminLucier/sophistry/commit/cff6f7f16b654c0d6ec64b5bc022c59afe159c26))
* **core:** domain on every curve, labels through anchor, colour roles as defaults ([#75](https://github.com/BenjaminLucier/sophistry/issues/75)) ([a4b814c](https://github.com/BenjaminLucier/sophistry/commit/a4b814c4999189f830fdf3d640085d1af41d702f))
* **core:** LaTeX and 3D in core, public authoring kit ([#79](https://github.com/BenjaminLucier/sophistry/issues/79)) ([ee14f18](https://github.com/BenjaminLucier/sophistry/commit/ee14f188e337bd2b033e9d158afa46e800332064))
* **core:** public axis building blocks; charts on public entries only ([#80](https://github.com/BenjaminLucier/sophistry/issues/80)) ([52c86a1](https://github.com/BenjaminLucier/sophistry/commit/52c86a15df8e07691404d0f9a1c7bb8884baabbc))
* **core:** rng.normals, drag source, log-axis sampling, hitPadding, Stage view, lens and at ([#77](https://github.com/BenjaminLucier/sophistry/issues/77)) ([0b2625c](https://github.com/BenjaminLucier/sophistry/commit/0b2625c32cb5ac4f9d9e81cec1023ad64470c8d0))
* one main entry per package ([#91](https://github.com/BenjaminLucier/sophistry/issues/91)) ([cb3c277](https://github.com/BenjaminLucier/sophistry/commit/cb3c277eb375c88caf73e48768c5375a408e90d4))


### Bug Fixes

* **core:** correct graph, arrow, axis and transform rendering ([#52](https://github.com/BenjaminLucier/sophistry/issues/52)) ([db31d8e](https://github.com/BenjaminLucier/sophistry/commit/db31d8ee58e6e65841ee9dfda8ecbe89395c2908))

## [0.9.0](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.8.0...charts-v0.9.0) (2026-12-20)


### ⚠ BREAKING CHANGES

* each package has one main entry, plus /latex for TeX. @sophistry/core/3d, /color and /themes move to @sophistry/core; /binding and /testing to @sophistry/core/renderer. @sophistry/charts/3d and /math move to @sophistry/charts; /3d/solid and /3d/react to /solid and /react. @sophistry/solidjs/3d and /wrap move to @sophistry/solidjs; @sophistry/react/3d and /wrap to @sophistry/react. Every /definitions entry is removed: codegen reads definitions from the main entry. cssColor is toCss. colorMode and modePreference are Readables (read with .peek()); colorModeReadable and modePreferenceReadable are removed. catppuccinPalette is palettes.catppuccin; catppuccinSeed, paletteTheme, completePalette and DEFAULT_THEME_DEFAULTS are no longer public. The 3D GraphPoint type is PlanePoint. Solid's hook types are Player, PlayerOptions, MovablePoint and DragOptions<Point>.

### Features

* one main entry per package ([#91](https://github.com/BenjaminLucier/sophistry/issues/91)) ([cb3c277](https://github.com/BenjaminLucier/sophistry/commit/cb3c277eb375c88caf73e48768c5375a408e90d4))

## [0.8.0](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.7.0...charts-v0.8.0) (2026-12-20)


### Miscellaneous Chores

* **charts:** Synchronize sophistry versions

## [0.7.0](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.6.1...charts-v0.7.0) (2026-12-20)


### Miscellaneous Chores

* **charts:** Synchronize sophistry versions

## [0.6.1](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.6.0...charts-v0.6.1) (2026-12-19)


### Miscellaneous Chores

* **charts:** Synchronize sophistry versions

## [0.6.0](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.5.0...charts-v0.6.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* charts ship their own Solid and React components; publish @sophistry/codegen ([#82](https://github.com/BenjaminLucier/sophistry/issues/82))

### Features

* charts ship their own Solid and React components; publish @sophistry/codegen ([#82](https://github.com/BenjaminLucier/sophistry/issues/82)) ([78099a1](https://github.com/BenjaminLucier/sophistry/commit/78099a15632a8b463e07b6f8200e0976edce05af))

## [0.5.0](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.4.0...charts-v0.5.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* **core:** public axis building blocks; charts on public entries only ([#80](https://github.com/BenjaminLucier/sophistry/issues/80))
* **core:** LaTeX and 3D in core, public authoring kit ([#79](https://github.com/BenjaminLucier/sophistry/issues/79))
* **core:** rng.normals, drag source, log-axis sampling, hitPadding, Stage view, lens and at ([#77](https://github.com/BenjaminLucier/sophistry/issues/77))

### Features

* **core:** LaTeX and 3D in core, public authoring kit ([#79](https://github.com/BenjaminLucier/sophistry/issues/79)) ([ee14f18](https://github.com/BenjaminLucier/sophistry/commit/ee14f188e337bd2b033e9d158afa46e800332064))
* **core:** public axis building blocks; charts on public entries only ([#80](https://github.com/BenjaminLucier/sophistry/issues/80)) ([52c86a1](https://github.com/BenjaminLucier/sophistry/commit/52c86a15df8e07691404d0f9a1c7bb8884baabbc))
* **core:** rng.normals, drag source, log-axis sampling, hitPadding, Stage view, lens and at ([#77](https://github.com/BenjaminLucier/sophistry/issues/77)) ([0b2625c](https://github.com/BenjaminLucier/sophistry/commit/0b2625c32cb5ac4f9d9e81cec1023ad64470c8d0))

## [0.4.0](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.3.2...charts-v0.4.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* **core:** domain on every curve, labels through anchor, colour roles as defaults ([#75](https://github.com/BenjaminLucier/sophistry/issues/75))
* **charts:** chart marks inside a core Axes ([#65](https://github.com/BenjaminLucier/sophistry/issues/65))
* **3d:** double-sided surfaces, camera zoom, depthBias and new primitives ([#55](https://github.com/BenjaminLucier/sophistry/issues/55))

### Features

* **3d:** double-sided surfaces, camera zoom, depthBias and new primitives ([#55](https://github.com/BenjaminLucier/sophistry/issues/55)) ([6ba4b3a](https://github.com/BenjaminLucier/sophistry/commit/6ba4b3aa2113a0c14cf4d5d114f5225b820affd2))
* **charts:** chart marks inside a core Axes ([#65](https://github.com/BenjaminLucier/sophistry/issues/65)) ([7b85b34](https://github.com/BenjaminLucier/sophistry/commit/7b85b34064e7f31747b80bb86eab9700e44ed471))
* **core:** colour roles and text anchor, halo and keepInside ([#60](https://github.com/BenjaminLucier/sophistry/issues/60)) ([cff6f7f](https://github.com/BenjaminLucier/sophistry/commit/cff6f7f16b654c0d6ec64b5bc022c59afe159c26))
* **core:** domain on every curve, labels through anchor, colour roles as defaults ([#75](https://github.com/BenjaminLucier/sophistry/issues/75)) ([a4b814c](https://github.com/BenjaminLucier/sophistry/commit/a4b814c4999189f830fdf3d640085d1af41d702f))


### Bug Fixes

* **core:** correct graph, arrow, axis and transform rendering ([#52](https://github.com/BenjaminLucier/sophistry/issues/52)) ([db31d8e](https://github.com/BenjaminLucier/sophistry/commit/db31d8ee58e6e65841ee9dfda8ecbe89395c2908))

## [0.3.2](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.3.1...charts-v0.3.2) (2026-11-19)


### Miscellaneous Chores

* **charts:** Synchronize sophistry versions

## [0.3.1](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.3.0...charts-v0.3.1) (2026-11-17)


### Miscellaneous Chores

* **charts:** Synchronize sophistry versions

## [0.3.0](https://github.com/BenjaminLucier/sophistry/compare/charts-v0.2.0...charts-v0.3.0) (2026-11-17)


### Miscellaneous Chores

* **charts:** Synchronize sophistry versions

## 0.2.0

### Patch Changes

- Updated dependencies [[`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3), [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3), [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3), [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3)]:
  - @sophistry/core@0.2.0
  - @sophistry/3d@0.2.0

## 0.1.0

### Patch Changes

- [#1](https://github.com/BenjaminLucier/sophistry/pull/1) [`16ca20a`](https://github.com/BenjaminLucier/sophistry/commit/16ca20a353637bee7ec350ba48a2df1ff422dd6d) Thanks [@BenjaminLucier](https://github.com/BenjaminLucier)! - Types now resolve under every TypeScript module resolution, not only `bundler`. With `"moduleResolution": "node16"` or `"nodenext"` (what `tsc --init` sets up), every entry point's types previously failed to load: the packages are now compiled with `nodenext` themselves, so their declarations use explicit import paths.
  
  - `@sophistry/core` lists `@types/d3-ease` as a dependency: the types of `easings` come from it, and without it `strict` projects reported errors in, or silently lost the types of, the easing curves.
  - `@sophistry/react` imports `react-reconciler/constants.js` by its full path, as Node's ESM resolution requires for a package without an `exports` map.
  - `@sophistry/3d` no longer depends on `wgpu-matrix`, which it never imported.
  - The packages no longer ship declaration maps, which pointed at source files that are not published.
- Updated dependencies [[`16ca20a`](https://github.com/BenjaminLucier/sophistry/commit/16ca20a353637bee7ec350ba48a2df1ff422dd6d), [`16ca20a`](https://github.com/BenjaminLucier/sophistry/commit/16ca20a353637bee7ec350ba48a2df1ff422dd6d)]:
  - @sophistry/core@0.1.0
  - @sophistry/3d@0.1.0
