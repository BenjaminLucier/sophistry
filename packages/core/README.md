# @sophistry/core

Framework-free animation and visualization engine: a retained scene graph, tracks, seekable animations, geometry, themes and a Canvas2D renderer. Pair it with a binding ([`@sophistry/solidjs`](../solidjs) or [`@sophistry/react`](../react)).

Part of [sophistry](https://sophistry.dev), controllable Manim for the web. Pre-1.0: minor releases may break.

## Install

```sh
pnpm add @sophistry/core
```

## Example

```ts
import { circle, createScene, draw, track } from "@sophistry/core";

const scene = createScene({ host: document.getElementById("stage") as HTMLElement });
const drawn = track(0);
scene.root.add(circle.create({ radius: 2, progress: drawn }));
void scene.play(draw(drawn, { duration: 1.5 }));
```

3D (`camera3D`, 3D primitives and surfaces) is on the main entry. Subpaths: `/geometry`, `/random` (pure helpers), `/latex` (LaTeX as geometry: `mathTex`, `mathTransform`) and `/renderer` (the renderer and scene plumbing, for custom hosts, bindings and tests).

`/latex` needs `katex`, an optional peer dependency (`pnpm add katex`); import its stylesheet once, next to your entry point:

```ts
import "katex/dist/katex.css";
```

## Links

[Documentation](https://sophistry.dev) · [Catalogue](https://sophistry.dev/reference/catalogue/) · [For LLMs](https://sophistry.dev/llms.txt) · [Source](https://github.com/BenjaminLucier/sophistry/tree/main/packages/core) · MIT OR Apache-2.0
