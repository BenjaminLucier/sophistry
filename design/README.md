# design/

The sophistry design language ("Epicycle"). Start with `../DESIGN.md`.

| Path | What |
| --- | --- |
| `system/tokens.json` | Every token, Mocha (dark) and Latte (light): colour roles, canvas colours, type styles, spacing, radii, shadows, motion. |
| `system/components/<Name>.md` | Usage notes per component: what to provide, when to use it, do and don't, and where the site implements it. |
| `canvas/*.png` | The kit boards: palettes, logo, foundations and components, in dark and light, and the playground screen, which is not built yet. |
| `masters/` | Logo masters: `mark.svg`, and `mark-small.svg` for 32px and under. |

The docs site is the reference for page layouts and the live components:
[sophistry.dev/project/design](https://sophistry.dev/project/design/) shows every role, type
style and control in both modes. Its styles are in `docs/src/styles/` (`tokens.css` holds the
values, `site.css` the shared components).

The design system and brand canvas were drawn in Claude Design:

- Design system: https://claude.ai/artifact/LkNNCqMTWemJtVaceofuag
- Brand canvas: https://claude.ai/artifact/8Cfck9nq4tTg8L1EGHYx6h

When a token changes, change `system/tokens.json` and `docs/src/styles/tokens.css` in the same
commit.
