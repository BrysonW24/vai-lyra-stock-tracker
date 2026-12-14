# Lyra UI Patterns - the component vocabulary

Companion to [`TOKENS.md`](./TOKENS.md) (same versioning contract). The reference implementation
is the Model Lab three-panel surface; every pattern below is named there. Restyle agents: build
THESE shapes with TOKEN names - no ad-hoc hex, no new pattern without adding it here first.

## Page anatomy

- **Ground**: `bg-ground` page, content in a max-width column, generous vertical rhythm.
- **Tab row** (view switcher): underlined active tab with icon, muted inactive tabs.
- **Three-panel desktop grid** where a surface has configure/execute/results roles; stacks
  vertically below `lg` in that order. Panels never scroll the page horizontally.

## New sentences, new lines

In every notice, status box, banner, card body, helper text and message, each sentence starts its
own line. The first is the headline. Dates, references and counts go small and muted below. Words do
not change, only the breaks. No sentence-shaped buttons.

- Use `Sentences` (`src/components/Sentences.tsx`): pass `headline`, `lines` and `facts`, not one
  joined string. `SentencesText` takes a string that arrives whole, from the server.
- The last two words of a line are joined with a no-break space, so none strands at 320.
- A notice that grows past two or three lines has too much in it: keep the headline and the trouble,
  and move standing detail under the box.
- Guard: `scripts/check-sentence-lines.mjs`, run by `scripts/lib/__tests__/sentence-lines.test.mjs`.
  `tests/sentence-lines.json` lists what was there when the rule arrived; it may only shrink. After
  converting a file, lower it with `node scripts/check-sentence-lines.mjs --write`.
- Legal pages (privacy, terms, disclaimer, support) are documents and are not held to this rule.
  A sent message (Telegram, email) takes the line breaks in its text.
- Not scanned: tests, model prompts and eval cases, generated content, `version.ts`, comments, step
  numbers. The Python workers' messages and the static pages in `public/` are a later batch.

## Screen kit

Fewer words first; then these pieces (`src/components/ScreenKit.tsx`), from an approved mockup.

- `Action`: the one button style. One primary per screen at most, in the Lyra gradient
  (`--lyra-brand-gradient`, the landing page's own); everything else is `quiet`. No outlined-colour
  or text-link actions beside them.
- `HeadlineFigure`: label, big number, change, one muted line.
- `PlainRow` (in a `ul`): name left, value or state right, at most one muted line. Movers, what changed.
- `TickerRow` (in a `ul`): any list of companies: logo, symbol, company name, one value or a score chip.
- `Notice`: `Sentences` in a tinted box: information, caution or trouble.
- `ScoreChip` and `Tag`: green from 75, amber from 60, grey below. A tag is a short label.
- `IconTile`: an icon in a soft tile, coloured by group.
- `AppHeader`: the Lyra mark, search ticker, profile. Nothing else; settings live in Account.
- `HeadlineRow` (in a `ul`): a news headline, to two lines, source and age below. `GroupLabel`: a
  day or section name above a card.
- `CompareTable`: up to six names side by side, a name to a column, a measure to a row.
- `SourceLine`: the one muted line at the bottom: source, "Research, not advice", one link.

Controls and page furniture (`src/components/ScreenKitForms.tsx`):

- `PageHeader`: back, the page's name as its `h1`, one muted line.
- `SwitchRow` (in a `ul`): a setting that is on or off.
- `TextField`, `SelectField`: label above, one control, at most one hint.
- `Segmented`: two or three choices, one always chosen. `Chips`: filters and days, one row.
- `OpeningRow` (in a `ul`): a row that opens to show one or two lines.
- `Sheet`: a panel from the bottom on a phone, centred on a wide screen.
- `ConfirmSheet`: asking before something is removed for good.

**Removing something.** The row that starts it and both buttons are in ink, never red: red is kept
for falling figures. The confirm sheet carries a red notice that says what is lost, and its button
names the act ("Delete my account", not "OK"). A sheet that removes something has no gradient button.

**Pictures.** A chart, chain or map leads its card at full width, with one plain line above saying
what it is; the rows under it explain it.

Every piece is shown live at `/visual-library`, in light and dark.

**Colour.** The gradient: the primary button, the Lyra mark (the app icon: a white arrow on the
gradient, never a letter), the reader's own chat bubble and the send button in Ask. Not page
backgrounds, email strips, avatars, chart placeholders, "Undo" or anything that removes. A sheet may
carry one gradient button; the page behind it is left as it is. Tints:
score chips, tags, the selected chip, icon tiles (by group), notices. Green and red only ever mean
up and down. Content cards stay white.

**Icons.** Lucide only, stroke 1.75, sizes 16, 20 and 24. In a list an icon sits in a soft tinted
tile coloured by its Explore group, as on the Explore menu: Desk blue, Discover green, Research
violet, Practice amber, Learn teal. A tile's colour is its group, never a status.

**Rulings (render review, 14 Dec 2026).**

- Type sizes: 12, 14, 16, 20 and 34 only. 11, 17 and 24 are out; tab labels are 12. A mockup's phone
  screen is a true 375 wide.
- Company logos: the app shows the real logo (`TickerLogo`). Where there is none, and in every
  mockup, the two letters sit on one neutral fill. Nobody picks a colour for a company. Names are
  written as the exchange lists them ("NVIDIA Corporation").
- Bottom bar: six tabs in this order: Home, Watchlist, Portfolio, Updates, Ask, Explore. The current
  one is blue text, with no ring or fill. On a phone every page keeps the bar, inner pages too, with
  the tab it belongs to lit; Account lights none. It is hidden only during first setup and behind an
  open sheet. From 1024 wide the six move into the header.
- Switch: blue when on, the border grey when off. Never green.
- Sheet: card corners, a grab handle on a phone, a dim backdrop, full-width buttons (`Action wide`).
- Two or three choices are `Segmented`, chart ranges included. `Chips` are for filters and days.
- Score: green from 75, amber from 60, grey below; blue is never a score. `ScoreChip word` adds
  "Strong" from 75 and "Watch" from 60, and no word below 60.
- Source line: parts joined by a middle dot, no full stops, the link last. The words are fixed:
  "Research, not advice" and "How it works". Every page with figures has one.
- Sample data: one mark, the amber "Sample" tag beside the page title.
- `EmptyState`: icon tile, one line, one button. No headline above it.
- A right or wrong answer in a lesson is a notice: blue with "Right" first, amber with "Not quite"
  first, then the reason on its own line. Not green or red.
- A bell, or add and remove, on a row is a quiet icon button at the row's right edge.
- Bars are the meter. Node kinds take the group tints (blue, violet, teal), never green, red or amber.
- Lock-screen cards, email and Telegram carry the mark and at most one gradient button; their
  frames are not kit pieces.
- Lanes draw light only: every piece is dark from the tokens.
- Not built yet: the bottom bar, option card, step progress and Lyra's answer bubble are drawn in
  the mockup `kit.html` and have no component.

**Builder talk stays off the screen.** Where data is stored, how it is computed and what this build
does not do never sit in the body of a screen: they go behind the how-it-works link. The same script
counts them, with its own shrinking list (`tests/builder-talk.json`).

## Craft

How Lyra moves and sounds: playful on actions and wins, never on a loss, and never in the way of
reading a number. The approved demo is `mockups/motion.html`; its table is the contract for which
moment fires where. Every piece below plays on `/visual-library` under "Motion and sound".

- **Never animated:** a price, a figure, a drawn chart, or anything about a loss.
- **Reduced motion** is handled once, in `src/styles/lyra-craft.css`. A screen never checks for it.
- **Press** (`lyra-press`): already on `Action`, `Segmented`, `Chips` and `OpeningRow`.
- **Sheet** and **row opening**: already on `Sheet` and `OpeningRow`. Closing is instant.
- **List arriving** (`lyra-list-in` on the `<ul>`): the first six rows, on first paint only.
- **`Skeleton`** and **`SkeletonSwap`**: shapes the size of what is coming, then a fade. No movement.
- **`DoneTick`**: done as a mark, not the word. It draws itself only when the thing becomes done on screen.
- **`LyraMark`**: the mark as the character. Six states: still, hello, thinking, nod, win, sorry.
  It has no face and no moods, and it appears where Lyra is speaking to the reader.
- **Sound and vibration** (`src/lib/craft/feedback.ts`): six sounds, off until turned on in
  Settings, Appearance; vibration on. A screen marks an element with `data-lyra-sound` or
  `data-lyra-buzz`, or calls `playSound` and `buzz` after the reader's own action. Never on a loss,
  a falling price or a wrong answer.

## Panels and cells

- **PanelCard**: `.terminal-panel rounded-panel` + `border-line-strong` when emphasis is needed;
  `.terminal-panel-soft` for secondary cards. Title row: `text-ink-title` + optional status pill
  right-aligned. Never nest PanelCards more than one level.
- **StatCell**: `rounded-cell bg-well` label (`text-ink-3`, 11px uppercase tracking) over value
  (`text-ink`, tabular-nums). Grids of 2-4; queued/absent value renders "-", never a fake 0.
- **StatsStrip**: darker inset card of 4 StatCells summarising a run/list.

## Chips and pills

- **ChoiceChip** (single-select rows like Archetype/Vertical): active = filled `bg-accent-tint
  text-accent border-accent-border`; inactive = `border-line text-ink-2`.
- **StatusPill**: semantic only - `positive` (available/verified/live), `accent` (limited/
  caution), `pending` (queued/count), `negative` (blocked/risk). Icon + label, never colour alone.
- **TagPill**: muted metadata (theme, cap tier, country) - `border-line text-ink-3`, tiny.

## Actions

- **GradientCTA**: `--lyra-cta-gradient`, white bold label, arrow icon; ONE per view; muted
  caption underneath stating what the action uses ("This run will use the latest data...").
- **Primary/ghost buttons**: primary = `bg-blue` (or pending-violet in candidate contexts);
  ghost = `border-line text-ink-2 hover:bg-panel`. Disabled = dim + tooltip, never hidden.

## Progress and results

- **Stepper** (live execution): completed = `positive` ring + check + elapsed; running = pulsing
  `blue-focus` ring; queued = `line-hair` circle + "Queued". Per-stage metric right-aligned.
- **CandidateCard**: rank chip + monogram + ticker/name; expanded rank-1 gets a `pending`-tinted
  border glow; stat trio (probability large, percentile, confidence); domain chips; risk row
  (warning icon + severity in `accent`); action rows per Actions above.
- **Empty/insufficient states**: say "not enough evidence" / "no data yet" in `text-ink-3` -
  never a fake number, never a bare blank. Loading = skeleton blocks, not spinners.

## Honesty rules (design-level, non-negotiable)

- Provenance banners (shadow-live, demo labelling, "Research only - never advice") are part of
  every surface's composition. A restyle that loses one is a failed restyle.
- Numbers bind to real data flows; display formatting only. `tabular-nums` wherever digits align.
- Status colours never decorate. Charts use ink/blue scales, not status greens/reds, unless the
  value IS a gain/loss.

## Mobile

- Panels stack in role order; chip rows wrap (no horizontal page scroll); stat grids collapse to
  2 columns; tap targets >= 44px; sticky CTA only where the view's pattern already supports it.
