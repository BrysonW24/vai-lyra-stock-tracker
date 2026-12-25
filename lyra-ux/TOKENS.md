# Lyra Design Tokens

```
version: 1.7.0
date: 2026-12-14
mirrors: src/styles/lyra-tokens.css · tailwind.config.ts (both carry this version)
check:   node lyra-ux/check-tokens.mjs
```

The canonical token table. Values were EXTRACTED from the app's proven de-facto palette
(usage-counted across ~40k lines of view code, 2026-08-02) and ratified against the
founder-approved Model Lab target design - they are not an invention. Components consume tokens
only: Tailwind names (preferred) or CSS variables (plain-CSS contexts like the glass panel
classes). **Ad-hoc hex in a component is a defect.** Missing value? Add it to all three files in
one change with a version bump and a changelog line below.

## Theming - light by default, dark by choice

The server renders `data-theme="light"` on `<html>`. Someone who chose dark (Settings > Appearance;
persisted in `localStorage`) has it removed before paint by the script in `layout.tsx`; the dark
values are the `:root` block. Every palette token carries two forms in
`lyra-tokens.css`: the hex (`--lyra-x`, for direct `var()` consumers) and the `"R G B"` channel
triplet (`--lyra-x-rgb`), so Tailwind's `rgb(var(--lyra-x-rgb) / <alpha-value>)` colours keep
opacity modifiers (`bg-panel/60`) working **and** re-theme. The light column below is the light
value; the `[data-theme="light"]` block overrides both forms. Glass panel surfaces (hardcoded
translucent gradients in `globals.css`) carry their own light overrides there.

## Palette

| Token (CSS var) | Tailwind name | Dark | Light | Role |
|---|---|---|---|---|
| `--lyra-ground` | `ground` | `#07090c` | `#f4f7fa` | Page background |
| `--lyra-chrome` | `chrome` | `#0b1016` | `#eef2f7` | Nav/chrome fill |
| `--lyra-panel` | `panel` | `#0d141c` | `#ffffff` | Panel card fill |
| `--lyra-panel-deep` | `panel-deep` | `#0d1117` | `#f2f5f9` | Deep/inner panel |
| `--lyra-well` | `well` | `#0a0e13` | `#e9eef4` | Inset wells, segments |
| `--lyra-track` | `track` | `#263241` | `#e9eef4` | The empty part of a bar or a step strip |
| `--lyra-line` | `line` | `#1b2530` | `#e2e8f0` | Soft divider |
| `--lyra-line-strong` | `line-strong` | `#263241` | `#cdd7e3` | Panel border |
| `--lyra-hairline` | `line-hair` | `#3a4754` | `#94a3b8` | Hairline emphasis |
| `--lyra-ink` | `ink` | `#eef3f8` | `#12222a` | Primary text |
| `--lyra-ink-title` | `ink-title` | `#dbe5ee` | `#0f1d24` | Headings |
| `--lyra-ink-2` | `ink-2` | `#a8b5c2` | `#46575f` | Secondary text |
| `--lyra-ink-3` | `ink-3` | `#93a1b0` | `#4f5e66` | Muted labels |
| `--lyra-ink-dim` | `ink-dim` | `#7d8b99` | `#5f6e76` | Dim/disabled text (AA, 4.5:1 or better) |
| `--lyra-accent` | `accent` | `#f3a33a` | `#b45309` | Amber accent (active, highlight) |
| `--lyra-accent-border` | `accent-border` | `#9a6a1f` | `#cf9640` | Amber borders |
| `--lyra-accent-tint` | `accent-tint` | `#2a1f0f` | `#fef3e2` | Amber tint fill |
| `--lyra-positive` | `positive` | `#43d18b` | `#047857` | Green: gain, available, verified |
| `--lyra-positive-tint` | `positive-tint` | `#0d251b` | `#d1fae5` | Green tint fill |
| `--lyra-negative` | `negative` | `#ff6b6b` | `#dc2626` | Red: loss, blocked, danger |
| `--lyra-negative-soft` | `negative-soft` | `#f0758a` | `#be123c` | Softer red |
| `--lyra-negative-tint` | `negative-tint` | `#2c1215` | `#fee2e2` | Red tint fill: the trouble notice, as the renders' `.notice.bad` |
| `--lyra-pending` | `pending` | `#8aa2ff` | `#4a41dd` | Violet: queued, pending, in-flight |
| `--lyra-pending-tint` | `pending-tint` | `#161c3a` | `#e7e6fb` | Violet tint fill: the Research group's tile |
| `--lyra-teal` | `teal` | `#5cc8dc` | `#0b6b82` | Teal: the Learn group's icon tile. A group colour, never a status |
| `--lyra-teal-tint` | `teal-tint` | `#0c2a31` | `#dcf3f7` | Teal tint fill |
| `--lyra-series-1` | `series-1` | `#338ced` | `#257de0` | Series 1 (blue): the first named thing in a chart. An identity, never a status |
| `--lyra-series-2` | `series-2` | `#e76624` | `#f47230` | Series 2 (orange): the second named thing in a chart. An identity, never a status |
| `--lyra-series-3` | `series-3` | `#00a888` | `#00b894` | Series 3 (aqua): the third named thing in a chart. An identity, never a status |
| `--lyra-series-4` | `series-4` | `#d28e05` | `#f2a600` | Series 4 (yellow): the fourth named thing in a chart. An identity, never a status |
| `--lyra-series-5` | `series-5` | `#e24d8b` | `#ee7fac` | Series 5 (pink): the fifth named thing in a chart. An identity, never a status |
| `--lyra-series-6` | `series-6` | `#0aac23` | `#008a17` | Series 6 (green): the sixth named thing in a chart. An identity, never a status |
| `--lyra-series-7` | `series-7` | `#9887ef` | `#6a4ce2` | Series 7 (violet): the seventh named thing in a chart. An identity, never a status |
| `--lyra-series-8` | `series-8` | `#eb6263` | `#ec4647` | Series 8 (red): the eighth named thing in a chart. An identity, never a status |
| `--lyra-blue` | `blue` | `#1e63ff` | `#2563eb` | Primary blue |
| `--lyra-blue-deep` | `blue-deep` | `#3b5bdb` | `#1d4ed8` | Deep blue |
| `--lyra-blue-info` | `blue-info` | `#7fb0ff` | `#1d4ed8` | Info text blue |
| `--lyra-blue-focus` | `blue-focus` | `#60a5fa` | `#2563eb` | Focus rings, selection |
| `--lyra-blue-tint` | `blue-tint` | `#0e1e3a` | `#e3ecff` | Blue tint fill |

## Gradient, shape, motion

| Token | Dark | Light | Rule |
|---|---|---|---|
| `--lyra-cta-gradient` | `linear-gradient(90deg, #22764d, #1c5ff8)` | `linear-gradient(90deg, #047857, #0e7490)` | THE primary CTA. One per view, maximum. White text holds 4.5:1. |
| `--lyra-brand-gradient` | `linear-gradient(90deg, #5b7cf0, #43d18b, #f3a33a)` | same | The Lyra gradient, as on the landing page. The kit's primary button (`Action`), the mark and the reader's own chat bubble; nowhere else. Text on it is `--lyra-on-brand` (`#07090c`). Replaces the CTA gradient as screens are rebuilt. |
| `--lyra-text-gradient` | `linear-gradient(90deg, #43d18b, #1e63ff)` | `linear-gradient(90deg, #047857, #0e7490)` | Large gradient lettering only, never behind text. |
| `--lyra-radius-panel` / `rounded-panel` | `14px` | - | Cards and sheets: the renders' `--r-card` |
| `--lyra-radius-cell` / `rounded-cell` | `10px` | - | Buttons, fields, tiles, segmented controls: the renders' `--r-control` |
| `--lyra-radius-chip` | `9999px` | - | Pills and chips |
| `rounded-card` / `rounded-control` | `14px` / `10px` | - | The renders' names for the same two radii as `rounded-panel` / `rounded-cell`. Either name paints the same; new kit code uses card and control. `TickerLogo drawn` rounds a logo at 0.28 of its size (10px at 36, 8px at 28), the score chip is 8px and a segment 7px, as drawn. |
| `text-small` `text-sub` `text-body` `text-title` `text-figure` | `12` `14` `16` `20` `34px` | - | The kit's five type sizes in pixels. The root is 15px, so `text-base` paints 15 and `text-sm` 13.1: a screen matching its render uses these. Size only; line height is inherited. |
| `--lyra-ease` | `cubic-bezier(0.22, 1, 0.36, 1)` | - | Standard easing |
| `--lyra-dur-fast` / `--lyra-dur` | `120ms` / `200ms` | - | Micro / standard transitions |

## Motion

Motion tokens live here and in the `Motion` block of `lyra-tokens.css`, beside
`--lyra-ease`, `--lyra-dur-fast` and `--lyra-dur`. Add to these three before adding a fourth, and
honour `prefers-reduced-motion`. Sound has no tokens yet.

## Status semantics (colours carry meaning, never decoration)

- **positive/green** = verified, available, gain, completed
- **accent/amber** = limited, caution, attention, active-selection
- **pending/violet** = queued, pending, in-flight, count badges
- **negative/red** = blocked, loss, danger, risk-high
- Never repurpose a status colour as "series 4" of a chart or a decorative accent.

## Panel primitives (plain CSS, in globals.css)

`.terminal-panel` (standard glass panel) and `.terminal-panel-soft` (subdued) remain the panel
primitives - they are the app's established vocabulary with backdrop-filter fallbacks and
reduced-transparency support. Their translucent gradients are hardcoded, so their light-theme
appearance is defined by explicit `:root[data-theme="light"]` overrides in `globals.css` (frosted
white on pearl), not by the tokens alone. Dialect ruling (v1.0.0, unchanged): the target surface
language is the Model Lab's - panels on ground, subtle `line-strong` borders, `rounded-panel`,
chip vocabulary, ONE gradient CTA - expressed through THESE tokens.

## Changelog

- **1.7.0 (2026-12-25)** - `track`, the empty part of a bar. In dark the well is all but the panel's own
  colour, so a bar looked as if it ended where its fill did. In light it is the well's colour, so nothing
  there changes.
- **1.6.0 (2026-12-24)** - Eight series colours, `series-1` to `series-8`, for the pictures of visual
  standard v3 (the founder, 24 Dec: every holding "with it's own colour"). A holding takes one and keeps
  it on every chart and screen. They are taken in order and never cycled; a name past the limit folds
  into "Other". Each set was checked on its own card colour (`#ffffff`, `#0d141c`) for colour-blind
  separation between neighbours. On white, orange, aqua, yellow and pink are under 3:1 against the
  card, so a series colour never carries meaning alone: the name is always printed beside it.
- **1.5.0 (2026-12-15)** - The token pass against the renders. `rounded-panel` and `rounded-cell` are
  now the renders' 14px and 10px (they painted 11.25px and 7.5px on the 15px root), so every card and
  control on every screen takes its drawn corner. Light `blue-tint` takes the renders' `#e3ecff`. New
  `pending-tint` (the Research tile, which was `pending/10`) and `negative-tint` (the trouble notice,
  which was `negative/10`). Two differences stay on purpose: `ink-3` is darker than the renders'
  `#5f6e76`, which is 4.45:1 on the blue tint, under the 4.5:1 floor (see 1.1.1); and light `blue`
  stays `#2563eb` against the renders' `#1e63ff`, because the landing page's version dot reads it and
  the landing page changes only with the founder's yes.

- **1.4.0 (2026-12-15)** - The kit's sizes in pixels: `text-small` to `text-figure` (12, 14, 16, 20,
  34) and `rounded-card` / `rounded-control` (14, 10), so a screen can match its render exactly on
  the 15px root. Added, nothing renamed: screens move to them as they are matched to their renders.

- **1.3.0 (2026-12-14)** - `teal` and `teal-tint`, for the fifth Explore group (Learn), as drawn on
  the Explore menu the founder approved by eye.

- **1.2.0 (2026-12-13)** - `--lyra-brand-gradient` and `--lyra-on-brand`: the landing page's gradient
  as one definition, for the screen kit's primary button. Founder, 13 Dec 2026, on the Ask mockup
  that uses it: "That is exactly the type of thing we're looking for."

- **1.1.3 (2026-12-07)** - light contrast. `negative-soft` #e11d48 -> #be123c and `pending`
  #4f46e5 -> #4a41dd: both fell under 4.5:1 on their own tints. Dark values unchanged.
- **1.1.1 (2026-12-07)** - contrast. `ink-dim` measured 2.7-3.7:1 on dark surfaces and `ink-3` sat
  close behind it. Both lifted so dim text reads at 4.5:1 or better in either theme.
- **1.1.0 (2026-08-05)** - app-wide theming. Every palette token gains a `--lyra-x-rgb` channel
  triplet; Tailwind colours now reference `rgb(var(--lyra-x-rgb) / <alpha-value>)` so utilities
  re-theme while opacity modifiers keep working. Added the light palette (pearl grounds, deep-ink,
  emerald accent) under `:root[data-theme="light"]`, plus light overrides for the glass panels in
  globals.css. Dark stays the `:root` default. Toggle lives in Settings > Appearance.
- **1.0.0 (2026-08-02)** - initial extraction from the de-facto palette + Model Lab target.
  Removed the dead "warm paper" light palette (cream/paper/ink/muted/line/cobalt/mint/slate +
  soft/insetGlass shadows) from tailwind.config.ts - zero usages existed. Repurposed `ink` and
  `line` names for the real dark palette.
