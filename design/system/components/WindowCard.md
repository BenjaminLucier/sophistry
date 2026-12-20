# WindowCard

A piece as a card: a small window with the piece running, then its name and a line of tags. The
gallery, the charts and the tours use it.

**Provide:** an `<a class="card">` with a `.bar` (dots, file name), the running stage, and a
`.foot` with `.title` and optional `.tags`. In the gallery the tags start with a capability dot
in its `tag-*` colour, then "Capability, level".

- Hover and focus turn the frame and the title `primary`; light mode adds `shadow-raised`.
- The foot sits on `sunken`. The title is `card-title`.
- Lay cards out in a grid with `space-6` gaps; every card in a row the same height.
- The piece loops while the card is hovered or focused, and plays once otherwise.

**On the site:** `docs/src/components/WindowCard.astro`, `GalleryCard.astro`.
