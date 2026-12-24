# Design

How a Lyra screen is designed and built, written as rules a new lane (a person or an AI agent) can act on.

Read this before any screen work. For what Lyra is for read [PRODUCT.md](PRODUCT.md). The longer guide to each kit piece is [lyra-ux/PATTERNS.md](lyra-ux/PATTERNS.md), which stays and is not replaced by this file.

A rule here is one line, then why. Where the founder said it, his words and the date follow. A rule with no quote is a lane rule, and names the code or the check that holds it.

## Our way, not the usual way

These are the places where Lyra deliberately differs from how such an app is normally designed. If your instinct says otherwise, the rule wins.

1. **A row leads with the price and its move. The score is one tap down.** Because a bare score tells a friend nothing they can use. Founder, 24 Dec 2026: "I want to make sure every single data point is useful like the stock price or something and the movement not this random score thing, we can show that if it's clicked".
2. **A screen leads with a picture of its data. Words and tables are kept, one tap down.** Because he wants to see it, not read it. Founder, 24 Dec 2026: "make it as visual as possible - moving away from heavy wording and numbering - let's make the experience highly visual as much as we can whilst still allowing those deep dive sections".
3. **No block of explaining text on a first view.** Because a first view is for the answer. Method, source and build notes go to one small muted line at the foot, or one tap down. Lane rule, from the screen he approved on 13 Dec 2026 and his words that the old screens read like "engineers notes".
4. **Real company logos, across the app.** Because a logo is read faster than a ticker. Founder, 24 Dec 2026: "I want to see logos across the app please - the text is heavy here, some visuals are nice to break it up".
5. **A chart says the time it covers and never sits on a blank background.** Because a line floating in an empty box cannot be read. Founder, 24 Dec 2026: "ensure graphs have a view on their time horizon - not a blank background too".
6. **Drawing first, then the founder's yes, then the build, exactly to the drawing.** Because a screen built before it is agreed gets built twice. Founder, 13 Dec 2026: "get the mockups from the UX lanes before they build". A build keeps the drawing's sections, order, words, figures and empty states, and its pull request lists every place it differs and why.
7. **A new version of the drawings keeps every screen and is better than the last.** Because a version that loses screens is a step back. Founder, 24 Dec 2026: "v3 doesn't have all screens mate like v2 did, make this into a skill for new version mockups, it should improve each time not get worse".
8. **No upgrade prompt, lock icon or plan badge is ever drawn.** Because Lyra is free for friends. See [PRODUCT.md](PRODUCT.md).

## The look

1. **Type is the device's own.** The Apple system face first, then each platform's own. Held in `src/app/globals.css`, which sets no face of its own on purpose.
2. **Light is the default theme.** Dark is a choice, and every screen is drawn and checked in both. Held in `src/app/layout.tsx` and `src/lib/theme.ts`.
3. **Phone first, then the laptop.** Every screen is drawn at phone width first. Founder, 13 Dec 2026: the app is "phone driven".
4. **Green and red mean up and down only.** They never decorate. A chart draws in ink, blue and the kit's series colours, and a holding keeps its one colour on every screen (`seriesSlots`); green or red only where the value is itself a gain or a loss. Held by `src/components/ScreenKitCharts.tsx`.
5. **One button style, and at most one primary action on a screen.** Everything else is quiet. Held by the kit's `Action`.
6. **Each sentence starts its own line.** In every notice, status box, card body and message. Held by `scripts/check-sentence-lines.mjs`.
7. **A plain hyphen in copy, never an em dash.** Held in `CLAUDE.md`, Conventions.

## Sizes

Held by `lyra-ux/mobile-measure.mjs` and the browser tests in `tests/e2e/`.

1. **Anything tappable is at least 44px on a phone, and with touch at every width. With a mouse on a laptop (768px wide and up) the floor is 28px.** Because a thumb is not a pointer. Held by the floor tests in `src/components/__tests__/` (`home-older-floor`, `page-frame-floor`, `phone-button-widths`, `phone-top-bar`).
2. **No text under 12px, and body text is at least 14px.** Because a friend reads this on a phone, outdoors.
3. **No sideways scroll of the page, at any width.** Chip rows wrap. A table that must scroll does so inside its own card.
4. **Tickers and names stay readable.** A long name wraps or shortens with its meaning kept. No label is cut by its box. Held by the label-fit tests in `tests/e2e/label-fit.ts`.

## Every state is drawn

1. **Loading, empty, failed and offline each have their own drawing.** Because a screen is judged in the state a friend actually meets.
2. **Loading is grey outlines in the screen's final shape.** No spinner, nothing jumping. Approved by the founder on 24 Dec 2026 as part of the visual standard ("excellent this is the standard yes").
3. **A screen says when its data was read and from where.** One small line, the kit's `SourceLine`.
4. **A failed read says it failed.** Nothing stands in its place: no old figure dressed as new, no sample dressed as real.
5. **A sample says it is a sample,** on the page and on each row. Held by the kit's `SampleTag` and the provenance rule in [lyra-ux/PATTERNS.md](lyra-ux/PATTERNS.md).
6. **A figure that was not read is shown as not read,** never as zero.

## The kit

1. **Screens are built from the kit's named pieces only.** Because one owner keeps every screen looking like one app.
2. **The kit lives in five files** under `src/components/`: `ScreenKit.tsx` (rows, tiles, notices, list cards, the score chip and meter, the one `Action`), `ScreenKitForms.tsx` (page head, fields, switches, chips, sheets, choice lists), `ScreenKitCards.tsx` (stat tiles, answer, step, status and lesson cards, the ticker head, the factor meters), `ScreenKitCharts.tsx` (line charts, bars, sparklines, tiles and their loading outlines) and `ScreenKitOpen.tsx` (a row that opens what is behind it). A new piece goes into one of these five. Where the owner lets a pull request carry a file of its own, the owner moves the pieces in afterwards.
3. **Every piece is shown at `/visual-library`,** and several browser tests measure it there.
4. **If a screen needs a piece the kit lacks, ask the kit's owner for it.** Do not fork one and do not build a look-alike beside it. Lane rule: one owned kit before many lanes draw.
5. **A change to a kit piece, or a new one, needs the kit owner's yes,** because it changes every screen that uses it. The yes is a line on the board at the pull request's exact head, and is separate from the reader's MERGE.
6. **The picture library and the tests use made-up companies only, and a label there starts with Example.** Because a made-up name on a real screen reads as a real one. The sentence check reads those labels as reader copy (`scripts/check-sentence-lines.mjs`).

## Where the longer guides live

- [lyra-ux/PATTERNS.md](lyra-ux/PATTERNS.md): every kit piece and how to use it, the sentence rule, and the honesty rules.
- [lyra-ux/](lyra-ux/): the phone walk and the measures behind the size floors.
- [docs/product/mobile-experience.md](docs/product/mobile-experience.md): the phone experience in longer form.

## Confirmed by the kit's owner

The kit's owner read this list against main on 24 Dec 2026. The sizes, the colour rule and the kit rules above carry that owner's corrections. A 24px floor was asked for and is held nowhere in code, so it is not a rule.

## Where two sources disagree

Listed for the founder. No lane picks a side.

1. **Text size.** [The product principles](docs/product/product-principles.md) (11 June 2026) describe 9px micro-labels as the density baseline. The size check in code sets a 12px floor.
2. **The bottom bar.** The same principles describe a bottom bar that scrolls sideways. The rule held by today's checks is no sideways scroll.
3. **Density.** The same principles say "maximum information density". The founder's words of 24 Dec 2026 move away from "heavy wording and numbering".

## How this file changes

1. **A rule is added or changed only on the founder's word,** with his quote and the date beside it, or on the kit owner's ruling for a kit rule, named as such.
2. **A lane does not edit a rule.** It proposes the change in the [backlog](backlog/README.md), with the page, the place on the page and the change it recommends.
3. **A lane may correct a file name or a check's name** after reading main, and says so in its pull request.
