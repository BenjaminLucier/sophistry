# @sophistry/solidjs

SolidJS bindings for sophistry: `<Stage>`, one component per core definition, and hooks (`usePlayer`, `useTrack`, `useScene`).

Part of [sophistry](https://sophistry.dev), controllable Manim for the web. Pre-1.0: minor releases may break.

## Install

```sh
pnpm add @sophistry/core @sophistry/solidjs solid-js @solidjs/web
```

## Example

```tsx
import { draw, track } from "@sophistry/core";
import { Circle, Stage, usePlayer } from "@sophistry/solidjs";
import { onSettled } from "solid-js";

function Drawing() {
  const { play } = usePlayer();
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

Subpaths `/latex`, `/charts`, `/charts/3d` and `/3d` hold the components of the core's LaTeX and 3D entries and of `@sophistry/charts`.

## Links

[Documentation](https://sophistry.dev) · [API](https://sophistry.dev/reference/api/) · [Source](https://github.com/BenjaminLucier/sophistry/tree/main/packages/solidjs) · MIT OR Apache-2.0
