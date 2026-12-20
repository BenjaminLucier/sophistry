# @sophistry/react

React bindings for sophistry: `<Stage>`, one component per core definition, and hooks.

Part of [sophistry](https://sophistry.dev), controllable Manim for the web. Pre-1.0: minor releases may break.

## Install

```sh
pnpm add @sophistry/core @sophistry/react react
```

## Example

```tsx
import { draw, track } from "@sophistry/core";
import { Circle, Stage, usePlayer } from "@sophistry/react";
import { useEffect, useState } from "react";

function Drawing() {
  const player = usePlayer();
  const [drawn] = useState(() => track(0));
  useEffect(() => {
    void player.play(draw(drawn, { duration: 1.5 }));
  }, [player, drawn]);
  return <Circle radius={2} progress={drawn} />;
}

export const Scene = () => (
  <Stage units={8}>
    <Drawing />
  </Stage>
);
```

The `/latex` subpath holds the components of the core's LaTeX entry. `wrap` and `ComponentProps`, for packages that generate components for their own definitions, are on the main entry. The chart components ship with `@sophistry/charts`, in its `/react` subpath.

## Links

[Documentation](https://sophistry.dev) · [Catalogue](https://sophistry.dev/reference/catalogue/) · [For LLMs](https://sophistry.dev/llms.txt) · [Source](https://github.com/BenjaminLucier/sophistry/tree/main/packages/react) · MIT OR Apache-2.0
