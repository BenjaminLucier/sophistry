# @sophistry/core

## [0.13.0](https://github.com/BenjaminLucier/sophistry/compare/core-v0.12.5...core-v0.13.0) (2026-12-28)


### ⚠ BREAKING CHANGES

* **core:** compose and the Placed type are no longer exported from @sophistry/core. Build compositions with parallel, sequence, lagged or timeline. To start a child later, use sequence(wait(seconds), child). The matrix compose in @sophistry/core/geometry is unchanged.
* **core:** the f prop of surfaceGraph3D, surfacePoint3D and tangentPlane3D, and the f option of functionGraph3D and levelCurve, are named function. So is the f field of SurfaceGraph3DScope. Before: functionGraph3D({ f, xRange, yRange }). After: functionGraph3D({ function: f, xRange, yRange }).
* **core:** matrixFromRows is removed. Use linearMap, which takes the same rows and returns the same Matrix. Before: matrixFromRows([[1, 1], [0, 1]]). After: linearMap([[1, 1], [0, 1]]).

### Features

* **core:** accept matrix rows everywhere and build maps with linearMap ([#224](https://github.com/BenjaminLucier/sophistry/issues/224)) ([53db91d](https://github.com/BenjaminLucier/sophistry/commit/53db91ded3b97f01aa5b51da74854439c328a3f5))
* **core:** name the function of 3D graphs `function` ([#225](https://github.com/BenjaminLucier/sophistry/issues/225)) ([d58eb6c](https://github.com/BenjaminLucier/sophistry/commit/d58eb6c846f367706ff0edf0babbb5ea6457d909))
* **core:** report the pointer's type on ScenePointer ([#228](https://github.com/BenjaminLucier/sophistry/issues/228)) ([1c7b905](https://github.com/BenjaminLucier/sophistry/commit/1c7b90528d551f19f9c5a37e8054dfcf1741921e))
* **core:** stop exporting the animation compose ([#226](https://github.com/BenjaminLucier/sophistry/issues/226)) ([9b5ed57](https://github.com/BenjaminLucier/sophistry/commit/9b5ed571cd0e9e14b994ed0bb344475a1991d9fc))

## [0.12.5](https://github.com/BenjaminLucier/sophistry/compare/core-v0.12.4...core-v0.12.5) (2026-12-28)


### Bug Fixes

* **core:** keep a graph point's label clear when its radius changes ([#215](https://github.com/BenjaminLucier/sophistry/issues/215)) ([fd79a01](https://github.com/BenjaminLucier/sophistry/commit/fd79a0145e10f7ec339fe54fdc77cf1726db8aca))
* **core:** move an anchored formula when its position changes ([#214](https://github.com/BenjaminLucier/sophistry/issues/214)) ([45e79c5](https://github.com/BenjaminLucier/sophistry/commit/45e79c52c3c6abe9902c8753d5f94de7ecf2e757))
* **core:** resolve theme colors in instances ([#216](https://github.com/BenjaminLucier/sophistry/issues/216)) ([7b704a8](https://github.com/BenjaminLucier/sophistry/commit/7b704a8ca045bb325d156f01907c3dcebbca3dad))
* **core:** restyle 3D surface graph parts when colors change ([#217](https://github.com/BenjaminLucier/sophistry/issues/217)) ([8850f86](https://github.com/BenjaminLucier/sophistry/commit/8850f86426087235255cc635894d91d5c402a041))

## [0.12.4](https://github.com/BenjaminLucier/sophistry/compare/core-v0.12.3...core-v0.12.4) (2026-12-25)


### Miscellaneous Chores

* **core:** Synchronize sophistry versions

## [0.12.3](https://github.com/BenjaminLucier/sophistry/compare/core-v0.12.2...core-v0.12.3) (2026-12-24)


### Bug Fixes

* **core:** keep a ruled line in place and accents in view ([#203](https://github.com/BenjaminLucier/sophistry/issues/203)) ([3c0c3b5](https://github.com/BenjaminLucier/sophistry/commit/3c0c3b58c6d7d9f10f75494ef7d464714bfbc85b))
* **core:** keep a stage's shape past the canvas size limit ([#205](https://github.com/BenjaminLucier/sophistry/issues/205)) ([f5b6dea](https://github.com/BenjaminLucier/sophistry/commit/f5b6deaefe7865dd557023e85e77c9bf2d5b25fd))

## [0.12.2](https://github.com/BenjaminLucier/sophistry/compare/core-v0.12.1...core-v0.12.2) (2026-12-24)


### Performance Improvements

* **react:** look for what a dragged point is over only when asked to ([#200](https://github.com/BenjaminLucier/sophistry/issues/200)) ([b1300f0](https://github.com/BenjaminLucier/sophistry/commit/b1300f00bb2c963176bf532b32426e652731dbf4))

## [0.12.1](https://github.com/BenjaminLucier/sophistry/compare/core-v0.12.0...core-v0.12.1) (2026-12-24)


### Bug Fixes

* **core:** draw fields whose range starts at or below zero on a log axis ([#193](https://github.com/BenjaminLucier/sophistry/issues/193)) ([1bf5ee2](https://github.com/BenjaminLucier/sophistry/commit/1bf5ee253b0cb1fdcfb54e2772007aa9a06aee84))
* **core:** keep confidence ellipses exact at extreme magnitudes ([#192](https://github.com/BenjaminLucier/sophistry/issues/192)) ([3632a48](https://github.com/BenjaminLucier/sophistry/commit/3632a48458bb886196d27f3e5af1e8b62a7ffccb))
* **core:** keep the keyboard on the same item when the data change ([#199](https://github.com/BenjaminLucier/sophistry/issues/199)) ([7e3e8ea](https://github.com/BenjaminLucier/sophistry/commit/7e3e8ea5b72bb8821362cbedeb8a689fdc013059))
* **core:** let enter and leave follow an item's key, not its index ([#194](https://github.com/BenjaminLucier/sophistry/issues/194)) ([920c100](https://github.com/BenjaminLucier/sophistry/commit/920c100949029dc6b2cc8b2cdb648496226d89d9))

## [0.12.0](https://github.com/BenjaminLucier/sophistry/compare/core-v0.11.1...core-v0.12.0) (2026-12-24)


### Features

* **core:** let a mark outline fill only its later subpaths, so items of a bent arrow keep an open shaft ([#183](https://github.com/BenjaminLucier/sophistry/issues/183)) ([ea09fcf](https://github.com/BenjaminLucier/sophistry/commit/ea09fcf9e7599e5c87447295d65c52ffb391235d))


### Bug Fixes

* **core:** let the animation that ends last win where animations of one track overlap ([#180](https://github.com/BenjaminLucier/sophistry/issues/180)) ([55bd969](https://github.com/BenjaminLucier/sophistry/commit/55bd9695d0bac02b699d3fd4386bb270cd03cbbb))
* **core:** make a line of text report the box it is drawn in ([#186](https://github.com/BenjaminLucier/sophistry/issues/186)) ([e477122](https://github.com/BenjaminLucier/sophistry/commit/e4771228e4d2a88ec01246178ec7a05fff662899))
* **core:** measure cubics with cusps and tight turns to their true length ([#188](https://github.com/BenjaminLucier/sophistry/issues/188)) ([0bb971f](https://github.com/BenjaminLucier/sophistry/commit/0bb971fd2e0e463c6dfaa317e09adee64c6d4f73))
* **latex:** draw formulas upright on a y-down stage ([#178](https://github.com/BenjaminLucier/sophistry/issues/178)) ([1bd24e0](https://github.com/BenjaminLucier/sophistry/commit/1bd24e04781da38371aed6f17d7a5a090b371413))
* **latex:** lay a formula out after its bold and italic fonts load ([#176](https://github.com/BenjaminLucier/sophistry/issues/176)) ([f74fea5](https://github.com/BenjaminLucier/sophistry/commit/f74fea5ce289535b7fcb703813ab81e3994aba63))
* **latex:** stop warning about row breaks in a matrix or an array ([#179](https://github.com/BenjaminLucier/sophistry/issues/179)) ([59eb589](https://github.com/BenjaminLucier/sophistry/commit/59eb58969d41606c50a1ba7d3c2c202a42b1ee18))
* **layout:** align absolute boxes between opposite insets as browsers do ([#177](https://github.com/BenjaminLucier/sophistry/issues/177)) ([4e0cf47](https://github.com/BenjaminLucier/sophistry/commit/4e0cf478b8dd9caa301ae12c883225b71e453712))


### Performance Improvements

* **core:** do the camera maths locally, so a 3D scene is 10 kB smaller ([#191](https://github.com/BenjaminLucier/sophistry/issues/191)) ([3901e5c](https://github.com/BenjaminLucier/sophistry/commit/3901e5c39a8c925079b0a17eb7fcd35a76b99686))

## [0.11.1](https://github.com/BenjaminLucier/sophistry/compare/core-v0.11.0...core-v0.11.1) (2026-12-24)


### Bug Fixes

* **core:** accept a repeated value in an axis's numbersToInclude ([#157](https://github.com/BenjaminLucier/sophistry/issues/157)) ([74d6a20](https://github.com/BenjaminLucier/sophistry/commit/74d6a20334afc04901390e53ba30f756ad7309ff))
* **core:** apply strokeOpacity to instances ([#129](https://github.com/BenjaminLucier/sophistry/issues/129)) ([3e5ea9f](https://github.com/BenjaminLucier/sophistry/commit/3e5ea9fbfd9a6fe2a0428388505c3e5668c06c84))
* **core:** bound counts that are not finite in star, polygram and Riemann shapes ([#142](https://github.com/BenjaminLucier/sophistry/issues/142)) ([a31f976](https://github.com/BenjaminLucier/sophistry/commit/a31f976a52980ae4d4148e8e50d9e76b9ed043d9))
* **core:** break function graphs exactly at domain ends and on large inputs ([#120](https://github.com/BenjaminLucier/sophistry/issues/120)) ([77b47b5](https://github.com/BenjaminLucier/sophistry/commit/77b47b539fc6d5ff62005d777015aff4c2535595))
* **core:** correct tangents at the end of closed curves and degenerate morphs ([#116](https://github.com/BenjaminLucier/sophistry/issues/116)) ([6efd6b2](https://github.com/BenjaminLucier/sophistry/commit/6efd6b27f211ff20ad4f643a6b8a16d0de6d8be2))
* **core:** draw inline nodes that are a text's whole content ([#168](https://github.com/BenjaminLucier/sophistry/issues/168)) ([fafc217](https://github.com/BenjaminLucier/sophistry/commit/fafc2171b87a812858cd0618701712ec25bab8e1))
* **core:** drop the stray head of a 3D vector seen end on ([#170](https://github.com/BenjaminLucier/sophistry/issues/170)) ([b68a144](https://github.com/BenjaminLucier/sophistry/commit/b68a1444eb5d2f6dec71b75ecc6b7b081ad6e73e))
* **core:** end every held drag and hover when a gesture is interrupted ([#126](https://github.com/BenjaminLucier/sophistry/issues/126)) ([743271a](https://github.com/BenjaminLucier/sophistry/commit/743271a4299cc43d5ae3791e21c1b4ad1412fa74))
* **core:** keep a track with the newest run when runs interrupt each other ([#121](https://github.com/BenjaminLucier/sophistry/issues/121)) ([94fdeec](https://github.com/BenjaminLucier/sophistry/commit/94fdeec5191201de43b0bd43768c188f1d47c087))
* **core:** keep painting after a draw the canvas rejects ([#128](https://github.com/BenjaminLucier/sophistry/issues/128)) ([aa5dd66](https://github.com/BenjaminLucier/sophistry/commit/aa5dd66ef2821a03fd99b8a97f38258535e9f7b8))
* **core:** keep every corner of a morph's shapes at both ends ([#144](https://github.com/BenjaminLucier/sophistry/issues/144)) ([fa7f835](https://github.com/BenjaminLucier/sophistry/commit/fa7f835ce0955ed01050f14beccdba205ade1771))
* **core:** keep square caps and spaced text at the edge of the view ([#169](https://github.com/BenjaminLucier/sophistry/issues/169)) ([be7c1e6](https://github.com/BenjaminLucier/sophistry/commit/be7c1e67c235d296c711581d75e0bb1a2b39eee3))
* **core:** keep the accessibility mirror's focus and activation right ([#167](https://github.com/BenjaminLucier/sophistry/issues/167)) ([9d5a830](https://github.com/BenjaminLucier/sophistry/commit/9d5a8308005722b983c2ba591ffa0bb8182d2769))
* **core:** lay out trees of any depth ([#165](https://github.com/BenjaminLucier/sophistry/issues/165)) ([8be9418](https://github.com/BenjaminLucier/sophistry/commit/8be941805664f11519d99aff4feb6a88633c6984))
* **core:** leave gaps and keep pole quads in 3D ([#131](https://github.com/BenjaminLucier/sophistry/issues/131)) ([380d424](https://github.com/BenjaminLucier/sophistry/commit/380d424e75b693f5c945974f68495a13137cd37a))
* **core:** let an instances enter, exit or animateItem duration replace a base spring ([#137](https://github.com/BenjaminLucier/sophistry/issues/137)) ([e56a38d](https://github.com/BenjaminLucier/sophistry/commit/e56a38d1666ef7193f1395ef5e97d32f1f35fef4))
* **core:** let formulas recover after the font parser fails to load ([#125](https://github.com/BenjaminLucier/sophistry/issues/125)) ([0a583a1](https://github.com/BenjaminLucier/sophistry/commit/0a583a14202f963460ca25b54064b234c2f571a8))
* **core:** orbit by CSS pixels at every devicePixelRatio ([#130](https://github.com/BenjaminLucier/sophistry/issues/130)) ([569ad9b](https://github.com/BenjaminLucier/sophistry/commit/569ad9b41a56f731abaabe24f22796340b535484))
* **core:** pick batched items only where they paint ([#127](https://github.com/BenjaminLucier/sophistry/issues/127)) ([d7a41c5](https://github.com/BenjaminLucier/sophistry/commit/d7a41c5d0d187ace13fcf3cf5e4eb8938c30deb8))
* **core:** replay grow presets, fadeInFrom and accumulating repeats from their true start ([#117](https://github.com/BenjaminLucier/sophistry/issues/117)) ([db54fd3](https://github.com/BenjaminLucier/sophistry/commit/db54fd3249f5a4c9e2e6cdb18e099ca4909bfbb5))
* **core:** start a sequence step from the value a zero-length step before it left ([#118](https://github.com/BenjaminLucier/sophistry/issues/118)) ([1d0a617](https://github.com/BenjaminLucier/sophistry/commit/1d0a61716f5ed60f2fbab4e3a1dd50c3eae7ac24))
* **core:** stop axis ticks hanging on ranges at the limit of number precision ([#114](https://github.com/BenjaminLucier/sophistry/issues/114)) ([9d506da](https://github.com/BenjaminLucier/sophistry/commit/9d506dab60570eed318eb29638a4e8282105e95c))
* **core:** stop clock listeners, followers and frame requests at once ([#122](https://github.com/BenjaminLucier/sophistry/issues/122)) ([fbcb1a4](https://github.com/BenjaminLucier/sophistry/commit/fbcb1a4eeaa7a117d106ecefab856197c9a76d4d))
* **core:** stop integrate running away and solve reporting poles as roots ([#115](https://github.com/BenjaminLucier/sophistry/issues/115)) ([f947fb6](https://github.com/BenjaminLucier/sophistry/commit/f947fb6e896128d5f8241227330f83172478e169))
* **core:** survive huge arc angles, missing shares and a NaN trail ([#164](https://github.com/BenjaminLucier/sophistry/issues/164)) ([b0175d5](https://github.com/BenjaminLucier/sophistry/commit/b0175d5ab86e87df2f79b077a93b360aa0f9dbec))
* **core:** triangulate scattered points without overlaps or gaps ([#119](https://github.com/BenjaminLucier/sophistry/issues/119)) ([bc18cb2](https://github.com/BenjaminLucier/sophistry/commit/bc18cb28020d922ce7fd822b59be52854d4116d8))
* **core:** tween dates, typed arrays and nested values as fresh copies ([#123](https://github.com/BenjaminLucier/sophistry/issues/123)) ([b3d3282](https://github.com/BenjaminLucier/sophistry/commit/b3d3282a068d232805c0312b7fbbe3aac7f20a0b))
* **latex:** draw upright brackets for a matrix with no rows ([#155](https://github.com/BenjaminLucier/sophistry/issues/155)) ([4d82eca](https://github.com/BenjaminLucier/sophistry/commit/4d82ecaf337bc5d10c0ae12f0d924bf69b59d338))


### Performance Improvements

* **core:** lay a tree or dag out once per change, not once per label ([#151](https://github.com/BenjaminLucier/sophistry/issues/151)) ([c548061](https://github.com/BenjaminLucier/sophistry/commit/c54806139f40b55155756bab770b299f117710f2))
* **core:** sort 3D pieces faster while the camera moves ([#132](https://github.com/BenjaminLucier/sophistry/issues/132)) ([aceee89](https://github.com/BenjaminLucier/sophistry/commit/aceee89310c61be0263c7bfae759da9a55d80142))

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
