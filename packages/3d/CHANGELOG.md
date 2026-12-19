# @sophistry/3d

## [0.4.0](https://github.com/BenjaminLucier/sophistry/compare/3d-v0.3.2...3d-v0.4.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* **core:** domain on every curve, labels through anchor, colour roles as defaults ([#75](https://github.com/BenjaminLucier/sophistry/issues/75))
* **3d:** double-sided surfaces, camera zoom, depthBias and new primitives ([#55](https://github.com/BenjaminLucier/sophistry/issues/55))

### Features

* **3d:** double-sided surfaces, camera zoom, depthBias and new primitives ([#55](https://github.com/BenjaminLucier/sophistry/issues/55)) ([6ba4b3a](https://github.com/BenjaminLucier/sophistry/commit/6ba4b3aa2113a0c14cf4d5d114f5225b820affd2))
* **3d:** SurfaceGraph3D, SurfacePoint3D and TangentPlane3D ([#71](https://github.com/BenjaminLucier/sophistry/issues/71)) ([ccf59b1](https://github.com/BenjaminLucier/sophistry/commit/ccf59b10255007251ce015ad5fb098321ae10157))
* **core:** domain on every curve, labels through anchor, colour roles as defaults ([#75](https://github.com/BenjaminLucier/sophistry/issues/75)) ([a4b814c](https://github.com/BenjaminLucier/sophistry/commit/a4b814c4999189f830fdf3d640085d1af41d702f))

## [0.3.2](https://github.com/BenjaminLucier/sophistry/compare/3d-v0.3.1...3d-v0.3.2) (2026-11-19)


### Miscellaneous Chores

* **3d:** Synchronize sophistry versions

## [0.3.1](https://github.com/BenjaminLucier/sophistry/compare/3d-v0.3.0...3d-v0.3.1) (2026-11-17)


### Miscellaneous Chores

* **3d:** Synchronize sophistry versions

## [0.3.0](https://github.com/BenjaminLucier/sophistry/compare/3d-v0.2.0...3d-v0.3.0) (2026-11-17)


### Miscellaneous Chores

* **3d:** Synchronize sophistry versions

## 0.2.0

### Patch Changes

- Updated dependencies [[`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3), [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3), [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3), [`2ee6b3b`](https://github.com/BenjaminLucier/sophistry/commit/2ee6b3bd87cc9ec2dbe0e51961db3611a10567f3)]:
  - @sophistry/core@0.2.0

## 0.1.0

### Patch Changes

- [#1](https://github.com/BenjaminLucier/sophistry/pull/1) [`16ca20a`](https://github.com/BenjaminLucier/sophistry/commit/16ca20a353637bee7ec350ba48a2df1ff422dd6d) Thanks [@BenjaminLucier](https://github.com/BenjaminLucier)! - Types now resolve under every TypeScript module resolution, not only `bundler`. With `"moduleResolution": "node16"` or `"nodenext"` (what `tsc --init` sets up), every entry point's types previously failed to load: the packages are now compiled with `nodenext` themselves, so their declarations use explicit import paths.
  
  - `@sophistry/core` lists `@types/d3-ease` as a dependency: the types of `easings` come from it, and without it `strict` projects reported errors in, or silently lost the types of, the easing curves.
  - `@sophistry/react` imports `react-reconciler/constants.js` by its full path, as Node's ESM resolution requires for a package without an `exports` map.
  - `@sophistry/3d` no longer depends on `wgpu-matrix`, which it never imported.
  - The packages no longer ship declaration maps, which pointed at source files that are not published.
- Updated dependencies [[`16ca20a`](https://github.com/BenjaminLucier/sophistry/commit/16ca20a353637bee7ec350ba48a2df1ff422dd6d), [`16ca20a`](https://github.com/BenjaminLucier/sophistry/commit/16ca20a353637bee7ec350ba48a2df1ff422dd6d)]:
  - @sophistry/core@0.1.0
