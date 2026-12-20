---
version: alpha
name: sophistry
scheme: both
description: "Epicycle — calm blackboard maths for the web. The canvas is the hero and the chrome recedes: Catppuccin neutrals (Mocha dark by default, Latte light), one mauve, a serif that sits beside KaTeX, pills for anything you press."
colors:
  dark:
    surface: "#1e1e2e"
    sunken: "#181825"
    raised: "#272738"
    ink: "#cdd6f4"
    ink-strong: "#e1e6f8"
    ink-soft: "#a6adc8"
    ink-faint: "#6c7086"
    rule: "#313244"
    rule-strong: "#45475a"
    control-border: "#7f849c"
    primary: "#cba6f7"
    primary-hover: "#ccb4f6"
    on-primary: "#11111b"
    accent: "#89b4fa"
    on-accent: "#11111b"
    mark: "#cba6f7"
    mark-faint: "#60527a"
    focus: "#b4befe"
    danger: "#f38ba8"
    on-danger: "#11111b"
    success: "#a6e3a1"
    warning: "#fab387"
    info: "#74c7ec"
  light:
    surface: "#eff1f5"
    sunken: "#e6e9ef"
    raised: "#f9f9fb"
    ink: "#4c4f69"
    ink-strong: "#35374a"
    ink-soft: "#5c5f77"
    ink-faint: "#8c8fa1"
    rule: "#ccd0da"
    rule-strong: "#acb0be"
    control-border: "#7c7f93"
    primary: "#7632d0"
    primary-hover: "#672bb6"
    on-primary: "#eff1f5"
    accent: "#1e66f5"
    on-accent: "#eff1f5"
    mark: "#8839ef"
    mark-faint: "#d2bdf3"
    focus: "#7632d0"
    danger: "#d00f38"
    on-danger: "#eff1f5"
    success: "#307820"
    warning: "#b24608"
    info: "#177282"
typography:
  display: { fontFamily: "Source Serif 4", fontSize: 3.4rem, fontWeight: 600, lineHeight: 1.05, letterSpacing: -0.028em }
  h1: { fontFamily: "Source Serif 4", fontSize: 2.2rem, fontWeight: 600, lineHeight: 1.15, letterSpacing: -0.02em }
  h2: { fontFamily: "Source Serif 4", fontSize: 1.758rem, fontWeight: 600, lineHeight: 1.2, letterSpacing: -0.012em }
  h3: { fontFamily: "Source Serif 4", fontSize: 1.40625rem, fontWeight: 600, lineHeight: 1.2, letterSpacing: -0.012em }
  reading: { fontFamily: "Source Serif 4", fontSize: 1.125rem, fontWeight: 400, lineHeight: 1.68 }
  body: { fontFamily: "Hanken Grotesk", fontSize: 0.95rem, fontWeight: 400, lineHeight: 1.5 }
  ui: { fontFamily: "Hanken Grotesk", fontSize: 0.95rem, fontWeight: 600, lineHeight: 1 }
  small: { fontFamily: "Hanken Grotesk", fontSize: 0.75rem, fontWeight: 500, lineHeight: 1.3 }
  mono: { fontFamily: "JetBrains Mono", fontSize: 0.875rem, fontWeight: 400, lineHeight: 1.6 }
rounded: { none: 0, xs: 0.3rem, sm: 0.4rem, window: 0.6rem, md: 0.75rem, full: 999px }
spacing: { 1: 4px, 2: 8px, 3: 12px, 4: 16px, 6: 24px, 8: 32px, 12: 48px, 16: 64px, 24: 96px }
elevation:
  0: none
  1: { dark: none, light: "0 1px 2px rgb(76 79 105 / 0.08)" }
  2: { dark: "0 24px 80px -20px rgb(0 0 0 / 0.55)", light: "0 24px 64px -24px rgb(76 79 105 / 0.35)" }
motion:
  personality: quiet
  duration: { fast: 150ms, base: 200ms, slow: 320ms }
  easing: { out: "cubic-bezier(0.22, 1, 0.36, 1)", in-out: "cubic-bezier(0.65, 0, 0.35, 1)" }
components:
  button: { primary: { bg: primary, fg: on-primary, hover: primary-hover }, outline: { border: control-border, fg: ink-strong, hover-border: primary }, danger: { bg: danger, fg: on-danger } }
  chip: { rest: { border: rule-strong, fg: ink-soft }, hover: { border: control-border, fg: ink-strong }, pressed: { border: primary, bg: primary-wash, fg: ink-strong } }
  window: { frame: rule, bar: sunken, stage: surface, radius: window }
  dialog: { bg: raised, border: rule-strong, shadow: 2, radius: md, scrim: scrim }
  field: { bg: sunken, border: rule-strong, hover-border: control-border, focus: focus }
---
<!-- DESIGN.md (logos-brand, references/design-md.md). Tokens: design/system/tokens.json. Kit boards: design/canvas/*.png. -->

# sophistry

## Overview

**Epicycle.** Calm blackboard maths for the web, for developers and teachers who explain things with animation. Precise, quiet, literate. The canvas is the hero; the chrome recedes. It is deliberately not a neon dev tool: no gradients, glass, glows or decoration that competes with a scene.

The mark is an epicycle: a pen on two circles, turning −1× and 4×, traces a five-lobed orbit, z(t) = 16.774·e^(−it) + 9.226·e^(4it). That's the library's idea in one drawing: describe the motion and the picture follows. "Sophistry", a clever argument, plays on the scenes making an idea persuasive.

The values are in `design/system/tokens.json`. The docs site paints with them, and its [design system page](https://sophistry.dev/project/design/) shows every role, type style and control live in both modes, with contrast ratios computed from the tokens.

## Colors

Two schemes from Catppuccin: **Mocha** (dark, the default and the fallback with no script) and **Latte** (light). Light is designed, not inverted: Latte's mauve and status hues are darkened until text passes AA. Every value is a semantic role in `@sophistry/core`; apps never hold a hex.

- `surface` (`--page` in CSS) is the page and every stage: a canvas sits on the page with no frame. It also paints theme-color, the loading screen and the manifest.
- `sunken` for wells set into the page (inline code, title bars, card feet, the search field); `raised` for what floats (dialogs, menus, toasts).
- `ink` body, `ink-strong` headings and strong, `ink-soft` secondary text: all 4.5:1 or better on surface, sunken and raised in both schemes. `ink-faint` is for marks only, never text.
- `rule` separates and is decorative; `rule-strong` frames dialogs and table heads; `control-border` (3:1) is the edge that says "this is a control".
- `primary` (mauve) is the one hue with a job in the chrome: the primary button, links, the current nav underline, pressed chips, slider thumbs. At most about 5% of a screen. Put `on-primary` on it; `primary-wash` tints selections.
- `focus`: a solid 2px ring, 2px offset; lavender in Mocha, primary in Latte.
- `mark` and `mark-faint` belong to the logo only.
- Status (`danger`, `success`, `warning`, `info`) always comes with a word or an icon.
- `accent` is the **canvas** accent (Catppuccin blue, `--canvas-accent`): shapes default to it so a scene never competes with the brand. Chrome never uses `canvas-*`, `series-*`, `axis-*` or `ramp-*`; scenes never use chrome roles.

| Pair | Mocha | Latte |
| --- | --- | --- |
| ink on surface | 11.3 | 7.1 |
| ink-soft on sunken | 7.9 | 5.1 |
| primary on surface | 8.1 | 5.9 |
| on-primary on primary | 9.2 | 5.9 |
| control-border on raised | 4.0 | 3.8 |
| success on sunken | 11.8 | 4.5 |

## Typography

- **Source Serif 4** (optical sizes on) for reading and display: maths texts are set in serifs, and it sits beside KaTeX's Computer Modern without a clash. Prose is 18px / 1.68 at a 40rem measure, on a major-third scale.
- **Hanken Grotesk** for everything you operate: buttons, nav, labels, tables, the wordmark.
- **JetBrains Mono** for code, file names and live readouts, always `tabular-nums` where numbers update or line up.
- Headings 600, slight negative tracking, `text-wrap: balance`.
- The wordmark is Hanken Grotesk 650, −0.02em, always lowercase. The UI's display face is the serif, so the wordmark stands apart from headings.

## Layout

- A 4px grid: `space-1` (4px) to `space-24` (96px).
- Widths: prose `--measure` 40rem; windows and stages break out to `--wide` 60rem; the page and top bar stop at `--page-width` 84rem; side padding `--gutter` (fluid, 1–2.5rem).
- Controls come in three heights: 1.9rem (chips), 2.2rem (icon buttons, search), 2.6rem (buttons).
- Below 44rem the top bar drops the wordmark and the search label; the mark stays.

## Elevation & Depth

Depth is tone first: `sunken` below, `raised` above, a `rule` between. In Mocha nothing casts a shadow except a popover (elevation 2); Latte adds elevation 1 to hovered cards. Only dialogs, menus and toasts float.

## Shapes

Pills (`full`) for anything you press. `window` (0.6rem) for code windows, stage windows and cards; `md` for dialogs; `sm` for small fills (inline code, nav links, rows); `xs` for `kbd`. Icons: stroke on a 20px grid (16px in chips), 1.6 stroke, round caps and joins, `currentColor`, drawn to match Lucide so Lucide fills gaps; playback glyphs (play, pause, loop, restart) are filled. Icon-only buttons always carry an `aria-label`.

## Imagery & Illustration

No photography. The pictures are the scenes themselves, drawn with the canvas tokens on a faint grid. The mark is the only illustration. Masters are in `design/masters/` (`mark.svg`, `mark-small.svg` for 32px and under).

## Motion & Micro-interaction

Quiet, and only in the chrome: colour and border changes `fast` (150ms), cards and menus `base` (200ms), dialogs `slow` (320ms), all on `out`. The chrome never animates a stage; a stage owns its own time. Under reduced motion chrome transitions stop and scenes open paused on their last frame. The mark animates only on the loading screen (the trace drawing in).

## Voice

- **Plain and exact.** Real names: "Scrub to any frame with `seek(t)`", not "Unlock powerful timeline control".
- **Verb first, sentence case.** Buttons: "Take a tour", "Open the gallery", "Restart". Never Title Case, never "Click here".
- **Errors say what, where, then what to do.** "Couldn't parse `x^2+`. Missing operand at column 4." No apologies, no exclamation marks.
- **Empty states point to the next step.** "No scenes yet. Add one with `scene()`."
- The name is always lowercase, **sophistry**, also at the start of a sentence; packages as published (`@sophistry/core`). "You" for the reader, never "we". No emoji.

## Components

Each has a usage note in `design/system/components/<Name>.md` and styles in `design/system/components.css`.

- **Button:** pill, `control-lg`. Primary fills `primary`/`on-primary`; outline has a `control-border` edge that turns `primary` on hover; danger only for destructive actions. One primary per view.
- **Chip:** playback and toggles under a stage. `rule-strong` edge at rest; pressed = `primary` edge on `primary-wash` (`aria-pressed`).
- **Field / Search:** `sunken`, `rule-strong` edge, `control-border` on hover, `focus` ring.
- **Window:** `rule` frame, `sunken` bar with three decorative dots (Catppuccin red, yellow, green) and the file name, stage on `surface`, optional foot of chips.
- **Dialog:** `raised`, `rule-strong`, elevation 2, `md` radius, over `scrim`. Selected rows: `primary-wash` plus a 2px `primary` inset bar.
- **Card:** a small window with the piece running; frame and title turn `primary` on hover. Gallery capabilities are marked with a `tag-*` dot beside their name.
- **Callout:** `sunken` box; only the icon takes the status colour.
- **Prose:** links underlined in `primary`; inline code on `sunken`; tables in the sans with `rule` rows, no zebra stripes.

## Do's and Don'ts

- Do read colours from `var(--…)` roles. Don't write a hex in app CSS.
- Do give a view one primary action. Don't put two filled buttons side by side.
- Do let stages sit on the page. Don't put a canvas on a card or a tint.
- Do underline links. Don't rely on `primary` alone to mark them.
- Do use the darkened Latte roles for text. Don't put raw Latte green, yellow or peach text on the page.
- Do colour shapes with `canvas-*` and `series-*`. Don't colour a shape `primary` because it is the brand.
- Do keep the window dots decorative. Don't make them buttons.
- Don't add gradients, glass, glows, emoji or coloured left-border cards.

## Stack mapping and decisions

- **Source of truth (target):** `@sophistry/core` owns every value. The canvas palette is `catppuccinSeed` in `packages/core/src/themes/catppuccin.ts`; the chrome roles above are to be added as `uiTokens(palette)` and emitted by `paletteCss({ ui: true })` (pure, opt-in, no global side effects). Until then, `design/system/tokens.json` is the reference and `docs/src/styles/tokens.css` is the one file in the apps that holds values.
- **Mode contract:** one attribute, `<html data-mode>`, set before first paint by core's `themeInitScript()` with storage key `theme-pref`. The docs use it, and their toggle calls `setModePreference()`; Expressive Code's selector is `data-mode` too.
- **Apps:** `apps/playground` (Tailwind v4: the stock palette goes, `@theme inline` maps to the roles) and `docs/` both consume the variables. The docs do now: `docs/src/styles/tokens.css` holds the roles until core emits them, and nothing else in the docs holds a colour value. The playground still has to move.
- **Names:** CSS `--page` is DESIGN.md's `surface`; the width token is `--page-width` (it must not collide with `--page`).
- **Brand kit:** `design/brand.toml` and `just brand` (logos-brand `kit.py`) will generate `design/brand/` from `design/masters/`; targets `web` and `github`.
- **Decisions where the standards were silent:** the canvas keeps blue as its default accent while the brand is mauve (no visual break for library users); syntax colours in code use the text-safe roles (primary, info, success, warning) so they pass on `sunken` in Latte; `control-border` was added because Catppuccin's surface tones give outline controls less than 3:1.
