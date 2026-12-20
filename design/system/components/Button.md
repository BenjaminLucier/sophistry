# Button

A pill that starts something: a tour, a navigation, a destructive action.

**Provide:** an `<a>` or `<button>` with class `button`, plus `primary` or `danger`; an optional leading 16px icon; a verb-first label.

- One `primary` per view: the thing you most want the reader to do next ("Take a tour"). Everything else is the outline button.
- `primary` fills with `primary` and labels in `on-primary`; hover moves to `primary-hover`. The outline button's edge is `control-border` (3:1), hover tints it `primary`.
- `danger` only for deleting or discarding, and only after the reader can see what will go.
- Height `control-lg`, radius `radius-full`, label style `button`. Never full-width on desktop; never two primaries side by side.
- Disabled: `opacity-disabled`, keep the label ("Saving…"), never hide the button.

**On the site:** `.button` in `docs/src/styles/site.css`.
