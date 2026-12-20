# Chip

The small pill under a stage: playback (Pause, Loop, speed, Restart) and toggles.

**Provide:** `<button class="chip">` with an optional 12px filled icon; `aria-pressed` for toggles; class `speed` for a label that changes width (tabular numerals, fixed min width).

- Rest: `rule-strong` edge, `ink-soft` label. Hover: `control-border`, `ink-strong`. Pressed: `primary` edge on `primary-wash`.
- Height `control-sm`, gap `space-2` between chips, style `chip`.
- A chip never navigates; use a Button. A pressed state must be a real toggle (`aria-pressed`), never decoration.

**On the site:** `.chip` and the playback controls (`.sophistry-island button`) in `docs/src/styles/site.css`.
