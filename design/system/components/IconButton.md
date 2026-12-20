# IconButton

A square, borderless button for a tool that is understood by its icon: the theme switch, the repository link.

**Provide:** `<button class="icon-button" aria-label="…">` holding one 20px-grid stroke icon.

- Always an `aria-label` that says what happens ("Switch to light mode"), not what it is.
- `ink-soft` at rest; hover fills `sunken` and lifts to `ink-strong`. Size `control-md`, radius `radius-sm`.
- Only in toolbars (the top bar, a window's title bar). In content, use a Button with a label.

**On the site:** `.icon-button` in `docs/src/components/site/TopBar.astro`.
