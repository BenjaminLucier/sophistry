# @sophistry/codegen

Generates Solid and React components from [sophistry](https://sophistry.dev) definitions. A package of definitions (charts, a chess board, your own shapes) uses it to ship its own `/solid` and `/react` entries, one line per component:

```ts
export const BarChart = wrap(barChart);
export type BarChartProps = ComponentProps<typeof barChart>;
```

Pre-1.0: minor releases may break.

## Install

```sh
pnpm add -D @sophistry/codegen
```

Node 24 or newer.

## Use

Export your definitions from an entry, and add a `/definitions` subpath beside it that exports them as one `definitions` record. Then write a `sophistry-codegen.json` beside your `package.json`, with one target per entry and binding:

```json
{
	"targets": [
		{ "source": "my-shapes", "wrap": "@sophistry/solidjs/wrap", "out": "src/solid/shapes.gen.ts" },
		{ "source": "my-shapes", "wrap": "@sophistry/react/wrap", "out": "src/react/shapes.gen.ts" }
	]
}
```

```sh
sophistry-codegen           # writes the files that changed
sophistry-codegen --check   # writes nothing, exits 1 when any file is stale (for CI)
```

Each target has these fields:

- `source`: the entry whose `/definitions` subpath lists the definitions. It is resolved from the config's folder, as your package's own imports would be.
- `wrap`: the module to import `wrap` and `ComponentProps` from.
- `out`: the file to write, relative to the config.
- `renames` (optional): component names by export name, for a definition whose name collides.
- `reserved` (optional): names no component may take.

Two components with one name, or one taking a reserved name, stop the run.

Export each generated file from its own subpath (`./solid`, `./react`), and make the bindings optional peer dependencies. See [Components for your own package](https://sophistry.dev/guides/bindings/#components-for-your-own-package).

## Links

- [Documentation](https://sophistry.dev)
- [Source](https://github.com/BenjaminLucier/sophistry/tree/main/packages/codegen)

## License

MIT OR Apache-2.0
