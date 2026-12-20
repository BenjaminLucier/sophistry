# Search

The ⌘K trigger in the top bar and the dialog it opens.

**Provide:** the trigger (`button.search-open` with a search icon, "Search" and a `kbd`), and a modal `dialog` with an input and a `results` listbox of section, title and summary.

- The trigger sits on `sunken` with a `rule-strong` edge; on phones it collapses to the icon.
- The dialog floats on `raised` with `rule-strong`, `shadow-popover` and `radius-md`, over `scrim`.
- The selected result gets `primary-wash` and a 2px `primary` inset bar. Arrow keys move, Enter opens, Escape closes.
- The input says what it searches: "Search tours, gallery, recipes and reference". No results: "Nothing matches “x”. Try a shorter or different word."

**On the site:** `docs/src/components/site/Search.tsx`, `.search-*` in `docs/src/styles/site.css`.
