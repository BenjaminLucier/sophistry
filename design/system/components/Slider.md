# Slider

A native range input that scrubs or drives a scene: time, a parameter, a chapter.

**Provide:** `<input type="range" class="slider">` with a visible label; chapter marks under it in a `.marks` row, centred on where the thumb stops (half a thumb in from each end).

- Track `rule-strong`, thumb `primary` at 1rem. Focus ring `focus`, offset 3px.
- Show the value beside it in style `readout` (tabular numerals) when the number matters.
- Keep the native element: arrow keys, Page Up/Down and Home/End must keep working.

**On the site:** `.sophistry-island input[type="range"]` in `docs/src/styles/site.css`.
