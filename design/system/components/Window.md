# Window

The frame around every stage and code block: a title bar with three dots and the file name, the content, and an optional foot of controls.

**Provide:** `.window` holding `.bar` (`.window-dots`, a `.file` name, optional `.tools` with a `segmented` Animation/Code switch), then the stage or `<pre>`, then an optional `.foot` of Chips.

- Frame `rule`, `radius-window`; bar and foot on `sunken`; the stage on `page`, so the canvas looks painted onto the page.
- The dots are Catppuccin red, yellow and green (`dot-red`, `dot-yellow`, `dot-green`): decoration, never buttons.
- Windows break out of the prose measure to `wide`.
- Code inside uses Catppuccin Mocha / Latte syntax colours (Expressive Code), style `code`.

**On the site:** `docs/src/components/Stage.astro` and the code blocks (`docs/ec.config.mjs`).
