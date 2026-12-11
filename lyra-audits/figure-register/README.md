# Figure register (board row 521, item C9)

`figures.json` lists every figure the app shows (163 at the 7 Dec audit): the screen and component that draw it, the loader and writer behind it, the outside source its number comes from, its unit and currency, how old it can be and whether that is labelled, and what it shows when the value is missing, stale or failed. Seeded from Lyra-source-to-screen's v3 audit.

- `status` is the audit verdict when it was written: `PROVEN` (traced and run), `READ-ONLY-CHECKED` (traced in code), `BROKEN` (a defect was found). A `BROKEN` figure may have been fixed since: when you fix one, update its `evidence` and `status` in the same pull request.
- `files` are the repo paths named by the component, loader and writer. `tests/figure-register.test.ts` runs one test per figure: every field present, the status valid, every named file still on disk. A rename or a deleted file turns that figure's test red, so the register cannot quietly describe code that is gone.
- Rounding, adjustment and session are written into `unit_currency` and `max_age_and_labelled` where the audit recorded them; they are not separate fields yet.
- A new figure on screen gets a new entry here (id continues the letter of its area).

Item D1 (tap a figure to see its source and time) reads this register; item E3 (the 11px and 44px check at 375) is a separate gate.
