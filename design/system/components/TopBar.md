# TopBar

The sticky bar on every docs page: the lockup, four sections, search and the theme switch.

**Provide:** a `header.topbar` with the Logo, a `nav` list of sections (`aria-current="page"` on the current one), and `.tools` (Search trigger, IconButtons).

- Height `bar-height`; background `page` at 86% with a 10px backdrop blur on the live site; `rule` underneath.
- Nav at rest `ink-soft`; hover and current `ink-strong`; current gets a 2px `primary` underline at 0.55em.
- At most five sections. On phones the wordmark and the search label hide; the mark stays.

**On the site:** `docs/src/components/site/TopBar.astro`.
