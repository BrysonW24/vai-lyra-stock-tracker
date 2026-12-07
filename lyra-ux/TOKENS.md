# Lyra Design Tokens

```
version: 2.0.0
date: 2026-12-07
mirrors: src/styles/lyra-tokens.css · tailwind.config.ts (both carry this version)
check:   node lyra-ux/check-tokens.mjs
```

The canonical token table. Values were EXTRACTED from the app's proven de-facto palette
(usage-counted across ~40k lines of view code, 2026-08-02) and ratified against the
founder-approved Model Lab target design - they are not an invention. Components consume tokens
only: Tailwind names (preferred) or CSS variables (plain-CSS contexts like the glass panel
classes). **Ad-hoc hex in a component is a defect.** Missing value? Add it to all three files in
one change with a version bump and a changelog line below.

## Theming (v2.0.0) - light is the default, dark is the trader's choice

The light column is the Vivacity SaaS palette (`vivacity.ai-saas`, `src/styles.css`): a lightly
tinted canvas, white panels, hairline borders, Vivacity blue `#005eff`, teal for good, rose for bad,
amber for caution and sample content. The server renders `data-theme="light"` on `<html>`; the head
script (`src/lib/theme.ts`) removes it for a reader who chose dark in Settings > Appearance, or who
has not chosen and whose system is dark. The `:root` block of `lyra-tokens.css` is the dark theme.

Every palette token carries two forms in `lyra-tokens.css`: the hex (`--lyra-x`, for `var()`
consumers) and the `"R G B"` triplet (`--lyra-x-rgb`), so Tailwind opacity modifiers keep working.
Gain, loss, caution and provenance mean the same thing in both themes.

## Palette

| Token (CSS var) | Tailwind name | Dark | Light | Role |
|---|---|---|---|---|
| `--lyra-ground` | `ground` | `#07090c` | `#f9fafb` | Page background |
| `--lyra-chrome` | `chrome` | `#0b1016` | `#ffffff` | Nav/chrome fill |
| `--lyra-panel` | `panel` | `#0d141c` | `#ffffff` | Panel card fill |
| `--lyra-panel-deep` | `panel-deep` | `#0d1117` | `#f4f5f7` | Deep/inner panel |
| `--lyra-well` | `well` | `#0a0e13` | `#f0f2f4` | Inset wells, segments |
| `--lyra-line` | `line` | `#1b2530` | `#e2e4e9` | Soft divider |
| `--lyra-line-strong` | `line-strong` | `#263241` | `#d6dae0` | Panel border |
| `--lyra-hairline` | `line-hair` | `#3a4754` | `#8b93a1` | Hairline emphasis |
| `--lyra-ink` | `ink` | `#eef3f8` | `#10141e` | Primary text |
| `--lyra-ink-title` | `ink-title` | `#dbe5ee` | `#10141e` | Headings |
| `--lyra-ink-2` | `ink-2` | `#a8b5c2` | `#2b3346` | Secondary text |
| `--lyra-ink-3` | `ink-3` | `#93a1b0` | `#4a505c` | Muted labels |
| `--lyra-ink-dim` | `ink-dim` | `#7d8b99` | `#5d636f` | Dim/disabled text (AA, 4.5:1 or better) |
| `--lyra-accent` | `accent` | `#f3a33a` | `#8a4f00` | Amber accent (active, highlight) |
| `--lyra-accent-border` | `accent-border` | `#9a6a1f` | `#b86e00` | Amber borders |
| `--lyra-accent-tint` | `accent-tint` | `#2a1f0f` | `#fff3de` | Amber tint fill |
| `--lyra-positive` | `positive` | `#43d18b` | `#06695f` | Green: gain, available, verified |
| `--lyra-positive-tint` | `positive-tint` | `#0d251b` | `#e8f6f2` | Green tint fill |
| `--lyra-negative` | `negative` | `#ff6b6b` | `#b73d47` | Red: loss, blocked, danger |
| `--lyra-negative-soft` | `negative-soft` | `#f0758a` | `#a3333e` | Softer red |
| `--lyra-pending` | `pending` | `#8aa2ff` | `#4f46e5` | Violet: queued, pending, in-flight |
| `--lyra-select` | `select` | `#f3a33a` | `#004bcc` | Chosen tab, filter or place (text) |
| `--lyra-select-border` | `select-border` | `#9a6a1f` | `#9cbcff` | Chosen state border |
| `--lyra-select-tint` | `select-tint` | `#2a1f0f` | `#eef4ff` | Chosen state fill |
| `--lyra-paper` | `paper` | `#07090c` | `#f8f6f1` | Front-door ground (website ivory) |
| `--lyra-blue` | `blue` | `#1e63ff` | `#005eff` | Primary blue |
| `--lyra-blue-deep` | `blue-deep` | `#3b5bdb` | `#004bcc` | Deep blue |
| `--lyra-blue-info` | `blue-info` | `#7fb0ff` | `#004bcc` | Info text blue |
| `--lyra-blue-focus` | `blue-focus` | `#60a5fa` | `#005eff` | Focus rings, selection |
| `--lyra-blue-tint` | `blue-tint` | `#0e1e3a` | `#eef4ff` | Blue tint fill |

## Gradient, shape, motion

| Token | Dark | Light | Rule |
|---|---|---|---|
| `--lyra-cta-gradient` | `linear-gradient(90deg, #43d18b, #1e63ff)` | `linear-gradient(90deg, #005eff, #004bcc)` | THE primary CTA. One per view, maximum. |
| `--lyra-radius-panel` / `rounded-panel` | `0.75rem` | - | Panel cards |
| `--lyra-radius-cell` / `rounded-cell` | `0.5rem` | - | Stat cells, inputs, small cards |
| `--lyra-radius-chip` | `9999px` | - | Pills and chips |
| `--lyra-ease` | `cubic-bezier(0.22, 1, 0.36, 1)` | - | Standard easing |
| `--lyra-dur-fast` / `--lyra-dur` | `120ms` / `200ms` | - | Micro / standard transitions |

## Status semantics (colours carry meaning, never decoration)

- **positive/green** = verified, available, gain, completed
- **accent/amber** = limited, caution, attention, sample content (chosen states use `select`)
- **pending/violet** = queued, pending, in-flight, count badges
- **negative/red** = blocked, loss, danger, risk-high
- Never repurpose a status colour as "series 4" of a chart or a decorative accent.

## Panel primitives (plain CSS, in globals.css)

`.terminal-panel` (standard glass panel) and `.terminal-panel-soft` (subdued) remain the panel
primitives - they are the app's established vocabulary with backdrop-filter fallbacks and
reduced-transparency support. Their translucent gradients are hardcoded, so their light-theme
appearance is defined by explicit `:root[data-theme="light"]` overrides in `globals.css` (white on the
canvas with a hairline and the smallest shadow), not by the tokens alone. Dialect ruling (v1.0.0, unchanged): the target surface
language is the Model Lab's - panels on ground, subtle `line-strong` borders, `rounded-panel`,
chip vocabulary, ONE gradient CTA - expressed through THESE tokens.

## Changelog

- **2.0.0 (2026-12-07)** - light is the default, in the Vivacity SaaS colours. New `select` (chosen
  states: blue in light, amber in dark) and `paper`. Hardcoded hex, `white/NN` and pastel classes
  moved onto tokens so every screen follows the theme. Dark values are unchanged.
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
