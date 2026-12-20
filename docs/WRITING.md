# Writing the docs

How the content under `docs/src/content/` is written. Read the samples first and copy their
shape:

- Tour chapter: `src/content/tours/animated-explainer/01-shapes-on-a-stage.mdx`
- Atlas entries: `src/content/atlas/fourier-epicycles.mdx`, `sine-from-the-unit-circle.mdx`
- Recipe: `src/content/recipes/scrub-slider.mdx`
- Plain page: `src/content/pages/install.mdx`

## The idea

The docs are the product: a guided tour and an atlas to explore, not a list of everything. Show
the canvas first; code waits behind "Show code". Fewer, better pages beat complete ones. Write
new pages from the library as it is now, for a reader who has never seen it. Pages of an
earlier site are in `docs/port-source/`: use them only as a source of facts, never as text to
copy, and check every fact against the code.

The reference pages are generated from JSDoc (`scripts/make-reference.mjs`); never write API
detail by hand that the reference or the JSDoc already holds. Link to it instead. A definition's
anchor joins its two names (`/reference/charts/#bars-bars`); a verb's is its name
(`/reference/animation-verbs/#valueto`). Copy the anchor from the reference page's rail.

## Frontmatter

Every page has `title` and `summary`. The summary is one sentence, at most 200 characters, that
stands alone: it is the lead paragraph, the meta description, the llms.txt line and the search
snippet. Do not repeat it as the first paragraph.

- Chapters: `src/content/tours/<tour>/<nn>-<slug>.mdx`. `nn` orders them; the URL drops it.
- Atlas: `src/content/atlas/<slug>.mdx` with `example`, `capability`, `level`, optional
  `related` (atlas slugs, which must exist: the build fails otherwise) and `featured`. Capabilities and levels are in
  `src/lib/taxonomy.ts`.
- Recipes: `src/content/recipes/<slug>.mdx` with `order`.
- Other pages: `src/content/pages/<path>.mdx`.

## Stages

```mdx
import Stage from "../../../components/Stage.astro";

<Stage example="basic/FirstSceneShapes" />
<Stage example="maths/FormulaMorph" caption="Override the example's description." />
<Stage example="plotting/BarChartRace" width="column" />   {/* column | wide (default) | full */}
<Stage example="animation/Sequencing" open />              {/* source starts open: rare */}
```

`example` is a file in `src/examples/<category>/<Name>.tsx` (or `vanilla/<Name>.ts`). Every
claim about an example must match its code: read the file before describing it.

Use an existing example when one shows exactly the step. When a tour needs a step that no
example shows, write a new one in `src/examples/tours/<Name>.tsx`, following
`src/examples/README.md`: `meta` with a one-sentence title and description, a default Solid
component, colours from theme roles, reduced motion respected. A tour's examples build one
piece: chapter 3's example is chapter 2's plus one idea, so the reader sees the piece grow.

## Voice

Simplified Technical English: one idea per short sentence, active voice, present tense, "you".
No filler, no hedging, no selling, no idioms. Name the thing instead of "it" or "this". British
spelling as in the samples ("colour", "centre"). Never mention a previous version, a migration
or what used to be.

Word budgets: chapter ≤ 700 words, atlas entry ≤ 180 words, recipe ≤ 600 words.

## Code blocks

Short fenced blocks (≤ 10 lines) teach one idea. A block with an `import` is typechecked by
`src/content/snippets.test.ts`; a fragment that cannot compile alone takes the `nocheck` marker:
` ```tsx nocheck `. Prefer a Stage with its real source over a long block.

## Structure rules

- No Starlight components (`Tabs`, `Steps`, `Aside`, `Card`). Use headings, lists and stages.
- Links: absolute paths with a trailing slash (`/atlas/fourier-epicycles/`). Only link to pages
  that exist. Paths of the earlier site (`/guides/`, `/gallery/`, `/start/`) do not exist.
- Headings: sentence case. `##` for sections; no `#` in the body.

## Check your work

The dev server runs at http://localhost:4381 (start it with `pnpm --filter @sophistry/docs dev`
if it does not answer). Open every page you write, in dark and light mode, and look at it.

```sh
pnpm --filter @sophistry/docs typecheck
pnpm --filter @sophistry/docs exec vitest run src/content/snippets.test.ts
pnpm --filter @sophistry/docs exec vitest run src/examples src/components/islands.test.tsx  # new examples
pnpm exec biome check --write <your files>
```
