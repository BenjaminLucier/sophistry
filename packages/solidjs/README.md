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

The `/latex` subpath holds the components of the core's LaTeX entry. `wrap` and `ComponentProps`, for packages that generate components for their own definitions, are on the main entry. The chart components ship with `@sophistry/charts`, in its `/solid` subpath.

## Links

[Documentation](https://sophistry.dev) · [Catalogue](https://sophistry.dev/reference/catalogue/) · [For LLMs](https://sophistry.dev/llms.txt) · [Source](https://github.com/BenjaminLucier/sophistry/tree/main/packages/solidjs) · MIT OR Apache-2.0
