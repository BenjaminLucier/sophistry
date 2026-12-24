---
name: sophistry
description: "Build animated, interactive maths and data figures on a canvas with sophistry (@sophistry/core, @sophistry/solidjs, @sophistry/react, @sophistry/charts): explainers in the style of 3Blue1Brown, formulas that draw and morph, function plots, draggable geometry, charts that animate, 3D surfaces and scrubbable timelines. Use when code imports @sophistry/*, when the user asks for an animated or interactive figure, diagram, maths explainer or Manim-like scene in a web page, or when porting a Manim scene to the web."
---

# sophistry

sophistry draws animated, interactive figures on a canvas. You describe a tree of nodes in
scene units, bind their props to **tracks**, and let animations, gestures or your own code write
those tracks. Nothing re-renders per frame.

- Site with live examples: https://sophistry.dev/ (every page also exists as Markdown: add `.md`
  to its address, for example https://sophistry.dev/gallery/fourier-epicycles.md).
- Everything in one file: https://sophistry.dev/llms-full.txt
- Every definition, prop, default and verb: the files in `references/` (see the list at the end).
  Read the matching file before you use a definition you have not used in this session. Do not
  guess prop names.

## Install

```sh
pnpm add @sophistry/core @sophistry/solidjs solid-js @solidjs/web   # Solid 2
pnpm add @sophistry/core @sophistry/react react react-dom            # React 19.3+
pnpm add @sophistry/core                                             # no framework
pnpm add @sophistry/charts   # charts, optional
pnpm add katex               # formulas, optional
```

With KaTeX, import `katex/dist/katex.css` once next to the entry point. Without it, formulas
are positioned wrong.

| What | Definitions | Solid | React |
|---|---|---|---|
| Shapes, text, coordinates, 3D | `@sophistry/core` | `@sophistry/solidjs` | `@sophistry/react` |
| Formulas | `@sophistry/core/latex` | `@sophistry/solidjs/latex` | `@sophistry/react/latex` |
| Charts | `@sophistry/charts` | `@sophistry/charts/solid` | `@sophistry/charts/react` |

## The model in five ideas

1. **Scene and scene units.** `<Stage units={10}>` (or `createScene({ host, units: 10 })`) puts
   10 units across the width; height follows `aspect` (16/9 by default). The origin is the
   centre and y points up. Strokes and font sizes are in units too. Never think in pixels.
2. **Nodes and definitions.** Each kind of node is a lowercase definition (`circle`, `axes`,
   `mathTex`) with `create(props)`; each binding has a component with the same props
   (`<Circle>`). A node lives until disposed; you change it by writing a prop.
3. **Tracks.** `track(value)` is a small observable: `peek()`, `set()`. `trackPoint(x, y)` holds
   a point. `derive([a, b], (a, b) => ...)` computes from readables. **Pass the track, not its
   value**: `radius={r}` binds, `radius={r.peek()}` reads once. Solid signals and React state are
   not animation targets; read a track in the DOM with `useTrackValue(track)`.
4. **Animations.** Verbs (`draw`, `fadeIn`, `moveTo`, `valueTo`, `morph`, ...) build lazy,
   seekable values that write tracks. Compose with `sequence`, `parallel`, `lagged`, `hold`,
   `repeat`, `forever`. Run with `usePlayer().play(...)` or `.timeline(...)`.
5. **The frame loop.** One loop for every scene; it sleeps when nothing changes, and a commit
   recomputes only nodes whose inputs changed. Thousands of similar items: `instances(...)`.

## A complete scene (Solid)

```tsx
import { draw, fadeIn, hold, moveTo, roles, sequence, track, trackPoint } from "@sophistry/core";
import { Circle, Stage, usePlayer } from "@sophistry/solidjs";
import { onSettled } from "solid-js";

function Orbit() {
  const drawn = track(0);
  const opacity = track(0);
  const center = trackPoint(-2, 0);
  const player = usePlayer(); // bound to the enclosing <Stage>: its clock and lifetime

  onSettled(() => {
    void player.play(
      sequence(draw(drawn), hold(0.3), fadeIn(opacity), moveTo(center, { x: 2, y: 0 })),
    );
  });

  return <Circle center={center} radius={1} progress={drawn} fill={roles.accent} opacity={opacity} />;
}

export default function Figure() {
  return (
    <Stage units={8} label="A circle draws itself, fills and slides right">
      <Orbit />
    </Stage>
  );
}
```

React is the same with `useEffect` in place of `onSettled`. Without a framework:
`const scene = createScene({ host, units: 8 }); scene.add(circle.create({...}));
await scene.play(draw(drawn));`.

## Patterns

**Hooks need the stage above them.** `usePlayer()`, `useScene()` and `useTheme()` find the
`<Stage>` above the component. Put the scene's content in an inner component (as `Orbit` above);
calling them in the component that renders `<Stage>` fails or gets the shared default clock.

**Start runs from `onSettled` (Solid) or `useEffect` (React)**, or from an event handler; never
in the component body.

**A looping showpiece.**

```tsx
const { play, signal } = usePlayer();
const reduced = useScene().reducedMotion.peek();
onSettled(() => {
  if (reduced) return; // tracks were created at their end values instead
  void (async () => {
    while (!signal.aborted) {
      drawn.set(0);
      await play(sequence(draw(drawn, { duration: 1.5 }), hold(2), fadeOut(opacity)));
    }
  })();
});
```

Prefer one `sequence` inside one `play` when steps must line up to the frame; two `await play`
calls in a row lose the leftover part of a frame. `forever(anim)` loops without code.

**Reduced motion.** Runs honour `prefers-reduced-motion` on their own: `play` jumps to the end
state and `forever` stays at rest. Mark motion the reader needs with `{ motion: "essential" }`.

**A scrubbable timeline.** `const tl = usePlayer().timeline(sequence(...))` gives `play`,
`pause`, `seek(t)` and the readables `time` and `playing`. Bind `time` to a range input with
`useTrackValue`; call `pause()` before `seek()` while dragging. If the component that owns the
controls also renders the `<Stage>`, make a `createClock()`, pass it to `<Stage clock>` and to
`timeline(..., { clock })`.

**Formulas.** `<MathTex tex="e^{i\pi} + 1 = 0" fontSize={0.9} progress={written} />` from
`@sophistry/solidjs/latex`. Typesetting is asynchronous: `await node.ready()` (from `ref`) before
you animate it. In a JSX string attribute write backslashes once; in a JS expression use
`String.raw` or double them. Colour parts with `partFill` or `\textcolor`. Morph one formula into
another with `<MathTransform>`; see `references/text-and-formulas.md`.

**Plots.** `<Axes>` holds data space; `<FunctionGraph function={(x) => Math.sin(x)} />` inside it
draws a function; `<GraphPoint of={f} x={xTrack} />` sits on the curve of `f` and is draggable
when `x` is a writable track; `tangentSlope(node)` reads the slope of a `<Tangent>` node, and
`derivative(f, x, h)` the slope of `f` at `x`, with `h` the half-width of the difference. See
`references/coordinates-and-plots.md`.

**Interaction writes values.** A gesture never moves a node; it writes a track the node reads.
`{...draggable(position)}` spreads a pointer drag plus its keyboard twin onto any node. Give every
interactive node a `label` (its accessible name). `hover={hoveredTrack}` writes hover state; touch
has no hover, so give hover-only features a tap route.

**Colour.** Use theme roles so light and dark mode both work:
`import { roles } from "@sophistry/core"`, then `roles.accent`, `roles.highlight`, `roles.muted`,
`roles.foreground`, `roles.positive`, `roles.negative`, `roles.series(2)`, `roles.ramp(0)`.
Roles are objects, never strings. A few props take only a concrete colour (`ColorInput`); there,
read the palette from `useScene().theme`. A scene follows `<html data-mode="light|dark">`. A
hard-coded hex colour that reads on one background usually vanishes on the other.

**Charts.** `@sophistry/charts`: data plus channels (`x`, `y`, `series`). Colour is a constant
or a function, never a field name; to colour by a field, name it in `series`. Marks animate when
the data track changes. See `references/charts.md`.

**3D.** Inside an ordinary `<Stage>`, wrap 3D nodes in `<Camera3D eye={eyeTrack}>`;
`useOrbitControls3D({ eye })` lets the pointer orbit by writing the same track. Surfaces:
`<SurfacePlot3D function={(u, v) => ({ x, y, z })} />`. See `references/3d.md`.

## Naming rules (they predict prop names)

- Names are spelled out: `radius`, `center`, `cornerRadius`. Single letters are coordinates only.
- Geometry takes `stroke` and `fill`; text and single-hue marks take `color`; a categorical list
  is `colors`; a continuous map is `ramp`.
- A part toggles by its bare name (`grid`, `legend`, `tip`, `labels`); its settings use the part
  as a prefix (`labelGap`, `tipLength`). `tip` is an arrowhead; a hover box is `tooltip`.
- `gap` is between things, `padding` inside a surround, `margin` from a frame edge, `spacing`
  centre to centre. Paint order is `zIndex`.
- `createX` makes a stateful object, `defineX` a definition, `useX` a hook. Time is in seconds.

## Mistakes to avoid

- Passing `track.peek()` (or a signal) where a binding was meant: the node never updates.
- Overlapping animations of one track in one script: the one that ends last wins, whatever
  the order in the list (the later in the source if they end together).
- Running one animation value in two timelines: build it again.
- Animating a formula before `ready()` resolves: nothing is drawn yet.
- Reading a sibling node in a `ref`: refs run in tree order; measure in `onSettled`.
- Mixing units inside a transformed `<Group>`: bounds are in stage units, geometry in the
  group's units.
- Forgetting `katex.css`: formulas render with broken spacing.

## Before you finish

Look at the result in a browser, in both light and dark mode, and at a narrow width. Check that
labels do not overlap, nothing is clipped at the stage edge, and every interactive node can be
reached with Tab and moved with the arrow keys.

## References

Generated from the packages' JSDoc; every prop with its type and default.

| File | Covers |
|---|---|
| `references/shapes.md` | circles, polygons, paths, arrows, dots, braces and other shapes |
| `references/text-and-formulas.md` | text, `MathTex`, `MathTransform`, numbers that animate |
| `references/coordinates-and-plots.md` | number lines, axes, planes, plots, vector fields, graphs |
| `references/charts.md` | bar, line, scatter, heatmap, treemap and other charts |
| `references/3d.md` | 3D stages, cameras, primitives, surfaces |
| `references/structure-and-layout.md` | groups, boxes, grids, placement helpers, `layoutTo`, `instances` |
| `references/animation-verbs.md` | `draw`, `fadeIn`, `moveTo`, `morph`, emphasis verbs |
| `references/composition-and-playback.md` | `sequence`, `parallel`, `lagged`, timelines, players |
| `references/springs.md` | `springTo`, `follow`, spring easing |
| `references/scenes-tracks-and-clocks.md` | scenes, stages, tracks, `derive`, clocks |
| `references/colour-and-theming.md` | themes, roles, colour helpers |
| `references/interaction.md` | `draggable` and its params, `dropTarget`, snapping, orbit controls |
| `references/extending-and-export.md` | `defineShape`, `defineComposite`, exporting stills and frames |

Worked, runnable examples for each capability are in the gallery: https://sophistry.dev/gallery/
