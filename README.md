<div align="center">

<img src="docs/public/og.png" alt="sophistry: controllable Manim for the web" width="720">

# sophistry

**Controllable Manim for the web.** Animated maths, charts and explorables,
painted on Canvas2D, with bindings for SolidJS and React.

[Documentation](https://sophistry.dev) ·
[Gallery](https://sophistry.dev/gallery/) ·
[Reference](https://sophistry.dev/reference/) ·
[Roadmap](ROADMAP.md) ·
[Contributing](CONTRIBUTING.md)

</div>

> **Pre-1.0.** The packages are `0.x`: minor releases may break. The SolidJS
> binding targets Solid 2 (`solid-js` and `@solidjs/web` `^2.0.0`). See the
> [stability policy](https://sophistry.dev/project/stability/).

sophistry brings the ideas of [Manim](https://www.manim.community/) to the
browser, with one difference: nothing is rendered to a file. Scenes are live,
declarative views. A framework-free core owns the scene graph and a hand-rolled
Canvas2D renderer; thin bindings mount it in your framework, and animations are
seekable descriptions you can
play, pause, scrub, or drive from a slider, a scroll position, or your own code.

## Features

- **Scenes you can lay out.** Shapes expose reactive bounds; place things
  relative to each other (`nextTo`, `alignTo`, `arrange`) like Manim.
- **Seekable animation.** `draw`, `fadeIn`, `moveTo`, morphs, and composites
  (`sequence`, `parallel`, `lagged`, `repeat`). `timeline(anim).seek(t)` scrubs a
  whole script, backwards too.
- **Graphing.** Axes, number planes, polar and complex planes, log scales,
  function, polar and implicit plots, Riemann sums, vector fields, network
  graphs.
- **Charts.** Bar, line, scatter, histogram, box, violin, radar, pie, heatmap,
  contour and more, from `data` plus channel props, in a `<Chart>` frame that
  fits its axes, legend and tooltips to the data.
- **LaTeX as geometry.** `<MathTex>` and `<MathTransform>` turn KaTeX into
  glyph outlines you can draw, morph and animate.
- **3D.** Primitives, surfaces and orbit controls, depth-sorted across solids
  and projected into the same 2D pipeline.
- **Interaction.** Draggable handles, constraints, hit testing, keyboard
  access.
- **Themable.** Catppuccin light and dark themes that follow the page.
- **Tree-shakeable.** Small packages with typed ES modules and `sideEffects: false`.

## Install

Install the core and one binding:

```sh
# SolidJS (Solid 2)
pnpm add @sophistry/core @sophistry/solidjs solid-js @solidjs/web

# React
pnpm add @sophistry/core @sophistry/react react
```

Add `@sophistry/charts` for charts, and `katex` to typeset LaTeX with
`@sophistry/core/latex`. The [install page](https://sophistry.dev/install/)
has the full setup.

The packages ship ES2024 and run in browsers at Baseline 2025 (Chrome, Edge,
Firefox and Safari releases from 2025 on) and Node 24 or newer. Older targets
need your bundler to transpile `@sophistry/*`.

## Example

```tsx
import { draw, track } from "@sophistry/core";
import { Circle, Stage, usePlayer } from "@sophistry/solidjs";
import { onSettled } from "solid-js";

function Drawing() {
  const { play } = usePlayer(); // clock and abort-on-dispose are bound for you
  const drawn = track(0);

  onSettled(() => {
    void play(draw(drawn, { duration: 1.5 }));
  });

  return <Circle radius={2} progress={drawn} />;
}

export const Scene = () => (
  <Stage units={8}>
    <Drawing />
  </Stage>
);
```

`track` makes a reactive value, `draw` animates it from 0 to 1 (presets take
`{ duration, delay, easing }`), and `<Stage>` paints whatever the tracks say.
More in the [Animated explainer tour](https://sophistry.dev/tours/animated-explainer/shapes-on-a-stage/).

Stages paint in the browser, and work with server rendering and in Astro
islands; see [embedding](https://sophistry.dev/recipes/embedding/).

## For coding agents

One command teaches Claude Code, Codex, Cursor and other agents how to build with sophistry:

```sh
npx skills add BenjaminLucier/sophistry
```

In Claude Code you can also install it as a plugin:

```
/plugin install sophistry --marketplace BenjaminLucier/sophistry
```

The skill is in [`skills/sophistry`](skills/sophistry/SKILL.md). The site also serves
[`llms.txt`](https://sophistry.dev/llms.txt), [`llms-full.txt`](https://sophistry.dev/llms-full.txt)
and every page as Markdown (add `.md` to its address).

## Packages

| Package | What it is |
| --- | --- |
| [`@sophistry/core`](packages/core) | Scenes, tweens, geometry, themes, 3D, Canvas2D renderer; LaTeX in `/latex` |
| [`@sophistry/solidjs`](packages/solidjs) | SolidJS components and hooks |
| [`@sophistry/react`](packages/react) | React components and hooks |
| [`@sophistry/charts`](packages/charts) | Charts and data marks |

## Status

Pre-1.0. The core depends on no UI framework; the Solid binding is on
Solid 2. In `0.x`, a minor version may
contain breaking changes and a patch version is fixes only. Details: [stability](https://sophistry.dev/project/stability/),
[roadmap](ROADMAP.md), [changelog](https://sophistry.dev/project/changelog/).

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers
the repository layout, commands and conventions; see also the
[Code of Conduct](CODE_OF_CONDUCT.md). Report security issues as
described in [SECURITY.md](SECURITY.md).

## License

Licensed under either of [Apache License, Version 2.0](LICENSE-APACHE) or
[MIT license](LICENSE-MIT) at your option.

Unless you explicitly state otherwise, any contribution intentionally
submitted for inclusion in this work by you, as defined in the Apache-2.0
license, shall be dual licensed as above, without any additional terms or
conditions.
