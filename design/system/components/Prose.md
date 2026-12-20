# Prose

The reading column of tours, recipes and reference pages.

**Provide:** an `<article class="prose">` of plain HTML (Markdown/MDX output): headings, paragraphs, lists, links, inline code, blockquotes, tables. Code windows and stages inside it break out to `wide`.

- Body `body` in `ink` at the `measure`; headings `h2`/`h3` in `ink-strong`; `strong` in `ink-strong` at 650.
- Links `primary`, underlined 1px at 0.2em offset; never colour without the underline.
- Inline code: mono at 0.84em on `sunken`, `radius-sm`. List markers `ink-faint`. Blockquote: 2px `primary` rule, italic `ink-soft`.
- Tables switch to the `ui-small` sans; a `rule-strong` head, `rule` rows, no zebra stripes.
- Maths is KaTeX, inheriting `ink`; never colour an equation except to match a shape on the stage.

**On the site:** `.prose` in `docs/src/styles/site.css`.
