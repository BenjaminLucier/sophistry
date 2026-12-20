# Logo

The epicycle mark beside the lowercase wordmark: the product's signature in the top bar, the footer and social images.

**Provide:** a link (`<a class="brand">`) holding the inline mark SVG and a `<span>sophistry</span>`. Add `lg` for hero lockups.

- The mark is inline SVG with classes `orbit`, `trace`, `pen`, so it repaints from `mark` and `mark-faint` when the theme flips. Use the masters in `design/masters/` only where CSS can't reach (social images, README banners, favicons).
- The wordmark is Hanken Grotesk 650, `-0.02em`, always lowercase: **sophistry**, never "Sophistry" or "SOPHISTRY", even at the start of a sentence in UI chrome.
- Gap between mark and word: 0.55em (0.9rem at `lg`). Clear space around the lockup: a quarter of the mark's width.
- Don't recolour the mark with `primary` (it is `mark`, the unadjusted Catppuccin mauve), add a tile behind it in product UI, or animate it except on the loading screen.

**On the site:** `docs/src/components/site/TopBar.astro` (the mark as an image per mode, for now), `docs/public/logo-*.svg`.
