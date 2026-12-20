# Changelog

## [0.11.0](https://github.com/BenjaminLucier/sophistry/compare/codegen-v0.10.0...codegen-v0.11.0) (2026-12-20)


### ⚠ BREAKING CHANGES

* each package has one main entry, plus /latex for TeX. @sophistry/core/3d, /color and /themes move to @sophistry/core; /binding and /testing to @sophistry/core/renderer. @sophistry/charts/3d and /math move to @sophistry/charts; /3d/solid and /3d/react to /solid and /react. @sophistry/solidjs/3d and /wrap move to @sophistry/solidjs; @sophistry/react/3d and /wrap to @sophistry/react. Every /definitions entry is removed: codegen reads definitions from the main entry. cssColor is toCss. colorMode and modePreference are Readables (read with .peek()); colorModeReadable and modePreferenceReadable are removed. catppuccinPalette is palettes.catppuccin; catppuccinSeed, paletteTheme, completePalette and DEFAULT_THEME_DEFAULTS are no longer public. The 3D GraphPoint type is PlanePoint. Solid's hook types are Player, PlayerOptions, MovablePoint and DragOptions<Point>.
* charts ship their own Solid and React components; publish @sophistry/codegen ([#82](https://github.com/BenjaminLucier/sophistry/issues/82))
* **core:** LaTeX and 3D in core, public authoring kit ([#79](https://github.com/BenjaminLucier/sophistry/issues/79))

### Features

* charts ship their own Solid and React components; publish @sophistry/codegen ([#82](https://github.com/BenjaminLucier/sophistry/issues/82)) ([78099a1](https://github.com/BenjaminLucier/sophistry/commit/78099a15632a8b463e07b6f8200e0976edce05af))
* **core:** batched dots and keyed each for growing collections ([#62](https://github.com/BenjaminLucier/sophistry/issues/62)) ([d632f7e](https://github.com/BenjaminLucier/sophistry/commit/d632f7e5f2124db824fdc1a55ec332cd7a0e235b))
* **core:** LaTeX and 3D in core, public authoring kit ([#79](https://github.com/BenjaminLucier/sophistry/issues/79)) ([ee14f18](https://github.com/BenjaminLucier/sophistry/commit/ee14f188e337bd2b033e9d158afa46e800332064))
* one main entry per package ([#91](https://github.com/BenjaminLucier/sophistry/issues/91)) ([cb3c277](https://github.com/BenjaminLucier/sophistry/commit/cb3c277eb375c88caf73e48768c5375a408e90d4))

## [0.10.0](https://github.com/BenjaminLucier/sophistry/compare/codegen-v0.9.0...codegen-v0.10.0) (2026-12-20)


### ⚠ BREAKING CHANGES

* each package has one main entry, plus /latex for TeX. @sophistry/core/3d, /color and /themes move to @sophistry/core; /binding and /testing to @sophistry/core/renderer. @sophistry/charts/3d and /math move to @sophistry/charts; /3d/solid and /3d/react to /solid and /react. @sophistry/solidjs/3d and /wrap move to @sophistry/solidjs; @sophistry/react/3d and /wrap to @sophistry/react. Every /definitions entry is removed: codegen reads definitions from the main entry. cssColor is toCss. colorMode and modePreference are Readables (read with .peek()); colorModeReadable and modePreferenceReadable are removed. catppuccinPalette is palettes.catppuccin; catppuccinSeed, paletteTheme, completePalette and DEFAULT_THEME_DEFAULTS are no longer public. The 3D GraphPoint type is PlanePoint. Solid's hook types are Player, PlayerOptions, MovablePoint and DragOptions<Point>.
* charts ship their own Solid and React components; publish @sophistry/codegen ([#82](https://github.com/BenjaminLucier/sophistry/issues/82))
* **core:** LaTeX and 3D in core, public authoring kit ([#79](https://github.com/BenjaminLucier/sophistry/issues/79))

### Features

* charts ship their own Solid and React components; publish @sophistry/codegen ([#82](https://github.com/BenjaminLucier/sophistry/issues/82)) ([78099a1](https://github.com/BenjaminLucier/sophistry/commit/78099a15632a8b463e07b6f8200e0976edce05af))
* **core:** batched dots and keyed each for growing collections ([#62](https://github.com/BenjaminLucier/sophistry/issues/62)) ([d632f7e](https://github.com/BenjaminLucier/sophistry/commit/d632f7e5f2124db824fdc1a55ec332cd7a0e235b))
* **core:** LaTeX and 3D in core, public authoring kit ([#79](https://github.com/BenjaminLucier/sophistry/issues/79)) ([ee14f18](https://github.com/BenjaminLucier/sophistry/commit/ee14f188e337bd2b033e9d158afa46e800332064))
* one main entry per package ([#91](https://github.com/BenjaminLucier/sophistry/issues/91)) ([cb3c277](https://github.com/BenjaminLucier/sophistry/commit/cb3c277eb375c88caf73e48768c5375a408e90d4))

## [0.9.0](https://github.com/BenjaminLucier/sophistry/compare/codegen-v0.8.0...codegen-v0.9.0) (2026-12-20)


### ⚠ BREAKING CHANGES

* each package has one main entry, plus /latex for TeX. @sophistry/core/3d, /color and /themes move to @sophistry/core; /binding and /testing to @sophistry/core/renderer. @sophistry/charts/3d and /math move to @sophistry/charts; /3d/solid and /3d/react to /solid and /react. @sophistry/solidjs/3d and /wrap move to @sophistry/solidjs; @sophistry/react/3d and /wrap to @sophistry/react. Every /definitions entry is removed: codegen reads definitions from the main entry. cssColor is toCss. colorMode and modePreference are Readables (read with .peek()); colorModeReadable and modePreferenceReadable are removed. catppuccinPalette is palettes.catppuccin; catppuccinSeed, paletteTheme, completePalette and DEFAULT_THEME_DEFAULTS are no longer public. The 3D GraphPoint type is PlanePoint. Solid's hook types are Player, PlayerOptions, MovablePoint and DragOptions<Point>.

### Features

* one main entry per package ([#91](https://github.com/BenjaminLucier/sophistry/issues/91)) ([cb3c277](https://github.com/BenjaminLucier/sophistry/commit/cb3c277eb375c88caf73e48768c5375a408e90d4))

## [0.8.0](https://github.com/BenjaminLucier/sophistry/compare/codegen-v0.7.0...codegen-v0.8.0) (2026-12-20)


### Miscellaneous Chores

* **codegen:** Synchronize sophistry versions

## [0.7.0](https://github.com/BenjaminLucier/sophistry/compare/codegen-v0.6.1...codegen-v0.7.0) (2026-12-20)


### Miscellaneous Chores

* **codegen:** Synchronize sophistry versions

## [0.6.1](https://github.com/BenjaminLucier/sophistry/compare/codegen-v0.6.0...codegen-v0.6.1) (2026-12-19)


### Miscellaneous Chores

* **codegen:** Synchronize sophistry versions

## [0.6.0](https://github.com/BenjaminLucier/sophistry/compare/codegen-v0.5.0...codegen-v0.6.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* charts ship their own Solid and React components; publish @sophistry/codegen ([#82](https://github.com/BenjaminLucier/sophistry/issues/82))
* **core:** LaTeX and 3D in core, public authoring kit ([#79](https://github.com/BenjaminLucier/sophistry/issues/79))

### Features

* charts ship their own Solid and React components; publish @sophistry/codegen ([#82](https://github.com/BenjaminLucier/sophistry/issues/82)) ([78099a1](https://github.com/BenjaminLucier/sophistry/commit/78099a15632a8b463e07b6f8200e0976edce05af))
* **core:** batched dots and keyed each for growing collections ([#62](https://github.com/BenjaminLucier/sophistry/issues/62)) ([d632f7e](https://github.com/BenjaminLucier/sophistry/commit/d632f7e5f2124db824fdc1a55ec332cd7a0e235b))
* **core:** LaTeX and 3D in core, public authoring kit ([#79](https://github.com/BenjaminLucier/sophistry/issues/79)) ([ee14f18](https://github.com/BenjaminLucier/sophistry/commit/ee14f188e337bd2b033e9d158afa46e800332064))
