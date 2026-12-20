# Lyra-ux-ui uplift: the kit's text sizes on the 15px root

A plan for Lyra-comms to approve before anything is built (asked 20 Dec 2026). Approved by Lyra-comms
on 20 Dec, with the walk before READY; built in the text size PR, results below.

## The problem

The app's root font size is 15px (`src/app/globals.css`, the "Global density baseline"). Tailwind's
rem text sizes therefore paint below the renders:

| Class | Paints today | Renders draw | Kit token with the right size |
|---|---|---|---|
| `text-xs` | 12px (configured as 0.8rem) | 12px | `text-small` |
| `text-sm` | 13.1px | 14px | `text-sub` |
| `text-base` | 15px | 16px | `text-body` |

`text-xs` is already right. The kit's pixel tokens (`text-small`, `text-sub`, `text-body`,
`text-title`, `text-figure`) are right.

Use today, counted in `src` `.tsx` files on main at b16a731c:

- `text-sm`: 338 uses in 139 files.
- `text-base`: 61 uses in 35 files.
- The pixel tokens: `text-sub` 402 uses, `text-body` 233.
- Rarer stock sizes: `text-lg` 26 (paints 16.9px), `text-xl` 13 (18.75px), `text-2xl` 18 (22.5px),
  `text-3xl` 9 (28.1px). No render size matches them exactly, so each screen's own exact pass
  settles them. They are not in this plan.

## The smallest change (proposed)

Two entries in `tailwind.config.ts`, under `theme.extend.fontSize`:

```ts
sm: ['14px', { lineHeight: '1.25rem' }],
base: ['16px', { lineHeight: '1.5rem' }],
```

- Every `text-sm` paints 14px and every `text-base` 16px, the renders' sub and body sizes.
- No class is edited and no screen file is touched, so nothing conflicts with another lane's open PR.
- Line heights stay as they are today (Tailwind's own 1.25rem = 18.75px and 1.5rem = 22.5px), so no
  row grows taller. The change is width only. The ratios become 1.34 and 1.41, against the renders'
  1.4.
- Tests pin class names, not pixels: none should need editing. Six test files pin `text-sm` or
  `text-base` and keep passing.

## Why not the other ways

- **Root from 15px to 16px.** Also one line, but it grows every rem space too (`px-4`, `gap-3`, `h-9`
  and the rest) by 6.7%. That undoes the density choice and moves every screen's layout, far more
  than the ask.
- **Replace the classes** (`text-sm` with `text-sub`, `text-base` with `text-body`) in 174 files. Same
  pixels as the proposal, but it touches files that every lane has open.

## The risk, and the check before merge

Words get 6 to 7% wider. A tight row at 375px can wrap or cut off where it fits today. Known case:
Home's move column was kept at 14px because at 16px a symbol beside +12.3% was cut at 375px.

Check before merge, in one dev server turn: walk the wave 1 screens (Home, Watchlist, Portfolio,
Updates, Ask, Explore, Account hub) and the ticker page at 375 light and dark and at 1280, against
their renders. The watch points are rows with `text-sm` figures beside a symbol. Any row that breaks
gets its own fix in the same PR, listed.

## Added by ruling (Lyra-comms, 20 Dec)

- The default `OfferCard` head takes the renders' 1.4 line height on its title and its line
  (home.html / updates.html `.top2`): `leading-[1.4]` on both, so the 16px title sits on 22.4px and
  the 14px line on 19.6px. It ships in this plan's PR, not a separate one. The `large` head keeps
  telegram-connect.html's 1.15 on its title. `StatusCard`'s default head is the same drawing
  (home.html "Telegram, connected"), so it takes the same 1.4 in the same PR.
- `HeadlineFigure` figures (asked 20 Dec from Lyra-check-a's #1294 review: "mono, the renders draw
  them in the system sans"). Checked: they already paint in the system sans. Since 13 Dec (#925,
  v0.255.0) `tailwind.config.ts` maps `font-mono` to the same Apple system stack as `font-sans`, and
  `globals.css` uses the class only to turn on tabular numerals, which the renders also set
  (`font-variant-numeric: tabular-nums` on the body). Only `pre` code blocks get a typewriter face.
  The figure's size, weight 700, line height 1.1 and -0.02em tracking match `.fig .big`. So no paint
  change here. Renaming the class would touch 495 uses in 139 files for no visible change; not
  proposed.
  If a screen shows a typewriter figure, it is not drawing through the kit, and a 375 walk would
  name it.
- Updates' visible "Example" label on its Telegram sample stays: samples are labelled, so it is a
  deliberate difference from telegram-connect.html, not a gap.

## Not in this plan

- Spacing on the 15px root (`px-4` paints 15px against the renders' 16, `gap-3` 11.25px against 12).
  New kit pieces use pixel values; screens fix theirs in their own exact passes.
- Line height 1.5 against the renders' 1.4 elsewhere in the kit (reported 15 Dec) stays a separate
  ruling. The two default card heads above are the only exceptions.
- Radius tokens. Lyra-comms asked to set `rounded-panel` and `rounded-cell` in px if they were still
  rem. They are not: since 15 Dec (#1016) `panel` and `card` are 14px and `cell` and `control` are
  10px, as the current renders draw them. Nothing to change.

## The walk (20 Dec, before READY)

Wave 1 (Home, Watchlist, Portfolio, Updates, Ask, the Explore menu, Sign in, Create account, Account
hub) and the ticker page (`/tickers/NVDA`), at 375 light, 1280 light and 375 dark, on one dev server
in demo mode, with six watched names and four holdings saved on the device so the rows are full.

Method: each screen was loaded once, then Tailwind's own `text-sm` / `text-base` rules were switched
between the old rem sizes and the new pixel sizes in the same page, and every piece of text measured
both ways: lines, whether its box clips it, whether it runs off the screen, and the page's width.
Same content, same moment, so loading and live data cannot cause a false difference. (globals.css
already lifts small running copy in phone paragraphs to 14px; that rule is unchanged and was left
alone.)

| | 375 light | 1280 light | 375 dark |
|---|---|---|---|
| Text that got bigger | 1 to 56 pieces a screen | 1 to 57 | 1 to 56 |
| Clips that did not before | 0 | 0 | 0 |
| Runs off the screen | 0 | 0 | 0 |
| Page wider than the screen | 0 | 0 | 0 |
| Wraps onto one more line | 2 | 0 | 2 |

The two that wrap one more line, at 375, and why neither is fixed:

- Ask, "What's the next big event on the calendar?" in the question list: one line to two (44px to
  53px tall). Its neighbour "Which signals improved the most this scan?" already took two lines. It
  stays readable and a full tap target. ask.html does not draw this list, so the Ask exact pass
  settles it.
- Watchlist, Broadcom's second line "Broadcom · AI infrastructure" (12px, not resized): it wraps
  only where the row is about 360px wide (the measuring frame had a desktop scroll bar). On a 375
  phone, checked in the phone view, it still fits on one line.

Nothing broke, so nothing else in this PR.
