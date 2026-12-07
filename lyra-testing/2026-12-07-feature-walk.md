# Feature walk - 7 December 2026

Does each feature work, and is what it shows true, given the backend Lyra actually has today?
Looks and readability were lane B's job and are not judged here.

## What was tested

| Target | What it is | Version walked | How far |
|---|---|---|---|
| Solo | `solo.lyra.vivacityai.com.au`, no database, live Yahoo prices | 0.143.0, then 0.144.0 | All 61 pages, writes included |
| Tour | `lyra.vivacityai.com.au`, "Explore the demo first", live database, read-only | 0.144.0 | 56 pages and the read APIs |
| Local | `next dev` on port 3043, demo mode (same code path as Solo) | 0.144.0 | Writes and error answers by API |
| Signed in | Production with the founder's account | - | **Not walked.** It needs the founder to sign in |

**Redeployed during the walk.** By the end production ran 0.148.1 and Solo 0.146.0, with `main` at 0.149.0.
Calculators, the filing and flow sample labels, ANSS, IPOs and government awards were re-checked on the new
versions. Everything else was walked on 0.143.0 - 0.144.0; fixes merged since (BrysonW24/vai-lyra-stock-tracker#12,
#17) are named in the rows and were **not** re-tested.

## Verdicts

Counted from the matrix below.

| WORKS | BROKEN | SHOWS SAMPLE AS REAL | BLOCKED | NOT TESTED | Rows |
|---|---|---|---|---|---|
| 41 | 12 | 1 | 8 | 15 | 77 |

- **WORKS** - did what it says, and the numbers matched where they could be checked.
- **BROKEN** - wrong result, or the feature does not do its job.
- **SHOWS SAMPLE AS REAL** - invented or demo data a reader would take as real.
- **BLOCKED** - cannot work today because a job, key or setting is off. The screen may or may not say so.
- **NOT TESTED** - not exercised, or the result was inconclusive.

## Ten worst problems for a real user today

1. **Sample IPOs are listed as real, recent listings in production.** Discord (5 December), Stripe, Canva, Plaid, Databricks and others sit under "Live calendar · synced 2026-07-16". Still there on 0.148.1. They are stored demo rows; the founder has to run the cleanup SQL from #17.
2. **ANSS is the wrong company.** Production shows "Ansys, $10.05, do not add"; the price is a Leverage Shares 1X Short Anthropic ETF that now trades under that symbol. Still there on 0.148.1 until migration 061 is applied.
3. **Government awards are attributed to the wrong ticker.** `APPLIED DIGITAL SOLUTIONS INC` is tagged APLD because the search is a fuzzy name match and the ticker is stamped from the watchlist entry. No fix.
4. **Solo's money totals are wrong.** A book with an unscanned ASX holding showed value $3,192.66 against cost $5,800 with profit "+$1,392.66", and USD and AUD added together. The full view showed "-A$3,611.90 (-72.24%)" on a book that was up. A fix merged (#12) but Solo has not been redeployed with it.
5. **Solo promises far more than it does.** Only 9 names are scored (ADBE, AMD, AVGO, CRM, CRWD, MSFT, NVDA, PANW, SNOW) while onboarding says about 100 hourly plus any US or ASX ticker, and `/settings` lists many more as enabled and stored in Supabase.
6. **The Solo watchlist triggers table is always empty**, so a watch rule you just saved never appears there (`src/app/watchlist/page.tsx` passes `[]` in Solo). No fix.
7. **The AI briefing never arrives and the page promises it will.** Solo says the first one goes out at 8pm Sydney; production's latest was 24 October. The workflow is disabled. #14 adds a free replacement that is not merged.
8. **Old data with no warning in production.** The track record stops at 31 July, the scout board at 23 October. Nightly Maintenance is off.
9. **Searching a company name and pressing Return opens a dead page** (`/tickers/PALO`: the raw text, not the first suggestion).
10. **The track record page crashes when its API answers an error**, including its own rate limit.

Close behind: `/api/feedback` answers "ok" when the message was only written to a server log.

Fixed and live during the walk: all six calculators (they answered the previous input) and the missing sample labels on `/filings` and `/flows`.

## Matrix

Owner: A = workflows, workers, Supabase, scripts. B = components and layouts. C = data layer, onboarding, API routes.
P = principal (updates, briefing, circle, Telegram). F = needs the founder.

### Setup and your own book

| Feature | Target | Verdict | Evidence | Owner / state |
|---|---|---|---|---|
| Welcome and first-run gate (`/welcome`, `/`) | Solo, tour | WORKS | New visitor reaches `/welcome`; demo button enters the tour. One SVG path console error on 0.144.0, fixed in 0.146.0 | - |
| Onboarding, primer and questions (`/onboarding`) | Solo | WORKS | Completed; holdings and watchlist saved on the device. An illustrative NVDA card is not labelled; "Next: Watchlist" still shows after that step | B, C |
| Activation (`/onboarding/activation`) | Solo, tour | WORKS | Loads clean. Individual steps not exercised | C |
| Ticker lookup (`/api/ticker-lookup`) | Solo | WORKS | CBA resolves to CBA.AX A$174.46, ZZZZQQ refused; NVDA and BHP.AX match Yahoo | C |
| Header ticker search by symbol | Solo | WORKS | Opens the ticker | B |
| Header ticker search by company name | Solo | BROKEN | "Palo" + Return opens `/tickers/PALO` | B |
| Add a watch rule (`/watchlist`) | Solo | WORKS | Saved, survives reload. An ASX target shows "$", not "A$" | B |
| Watchlist triggers table | Solo | BROKEN | Always empty. Screenshot `mcp-Claude_Browser-blob-1796604421301-z42cbd.jpg` | C |
| Add and remove a holding (`/portfolio`) | Solo | WORKS | Saved, survives reload, removed. No confirmation on remove | B |
| Negative quantity | Solo | WORKS | Refused. No message was seen | B |
| Portfolio totals and full-view capital | Solo | BROKEN | Problem 4 | C; merged in #12, not re-tested |
| Charts of your book (`/charts`) | Solo | BROKEN | NVDA 100% and Technology 100% for a mixed book (unscanned names dropped) | C; #12 merged, not re-tested |
| Save to research queue and note (`/saved`) | Solo | WORKS | Item and note survive a reload | - |
| Trade log (`/trades`, `/api/trades`) | Solo | BLOCKED | Trades can only be logged through Ask Lyra, which has no model. API answers `{"demo":true,"logs":[]}` | C |
| Trade plan (`/plan`) | Solo | WORKS | AUD entry 335, stop 320, target 365: 11 shares = A$3,685 under the 20% cap, reward to risk 2:1 | - |
| Account and profile (`/account`) | Solo | NOT TESTED | Loads; profile save, PIN lock, export and delete not exercised | - |
| Account explainer (`/account/how-it-works`) | Solo, tour | WORKS | Loads clean | - |
| Settings (`/settings`) | Solo | BROKEN | Lists many tickers as "enabled" and stored in Supabase on a build with no database | C |
| Sign up and log in (`/auth/signup`, `/auth/login`) | Production | NOT TESTED | Pages load. No password was typed | F |
| Usage (`/usage`) | Solo, tour | WORKS | Loads from device counts | - |

### Scanning and signals

| Feature | Target | Verdict | Evidence | Owner / state |
|---|---|---|---|---|
| Engine numbers (RSI, vs 200-day, 1-day) | Solo | WORKS | NVDA RSI 34.6 (previous 39.2), -31.2%, -7.8% match an independent recompute from Yahoo | - |
| Signal API (`/api/signals/[symbol]`, tried with NVDA) | Tour | WORKS | Matches Yahoo | - |
| Scan freshness (`/api/health`) | Tour | WORKS | `lastScanAt` 2026-12-07T01:25Z | - |
| Home dashboard | Tour | WORKS | Economy and world board render. A failed read fell back to the sample book before #12 (from the audit, not forced here) | C; merged in #12, not re-tested |
| Radar and filters (`/radar`) | Solo, tour | WORKS | Filters narrow 9 → 6 → 3 on Solo; 99 symbols on production | - |
| Radar "Explain" | Solo | NOT TESTED | - | - |
| Scan coverage | Solo | BROKEN | 9 names scored against a promise of about 100 (problem 5) | C |
| "Scan timeframe 1H" and "since last scan" | Solo | BROKEN | Solo uses daily bars | B |
| Ticker page metrics (`/tickers/[symbol]`) | Solo, tour | WORKS | Known names show metrics; unknown ones say "not in the current scan" | - |
| TradingView chart drawing | Solo | NOT TESTED | The widget mounts; the pane was hidden so nothing could be seen | - |
| Retired and reused symbols (ANSS, CFLT, QRVO) | Tour | BROKEN | Problem 2 | A, F; #17 merged, migration 061 not applied |
| Track record (`/track-record`, `/api/track-record`) | Tour | BLOCKED | Screen matches the API (3,194 rows) but ends 31 July: Nightly Maintenance off | A, F |
| Track record when its API answers an error | Local (CI browser) | BROKEN | A JSON error body, such as the route's own 429 rate limit, crashes the page: `TrackRecordView` reads `data.groups` without checking `ok` | B |
| Comparison (`/comparison`) | Solo | WORKS | Compares the chosen names | - |
| Simulation (`/simulation`) | Solo | WORKS | Risk A$120, reward A$280, ratio 2.33 checked by hand | - |
| Strategy lab (`/strategy-lab`) | Solo | WORKS | Selection works; the backtest is labelled sample | - |
| Calculators, all six (`/calculators`) | Solo | WORKS | Was BROKEN on 0.144.0 (each answered the previous input). Re-checked on 0.146.0: 2% risk gives 200 shares, $1,000 | - |
| Education (`/education`) | Solo | WORKS | Lessons open | - |
| Simple / Full view switch | Solo | WORKS | Switches | - |

### Market intelligence

| Feature | Target | Verdict | Evidence | Owner / state |
|---|---|---|---|---|
| Calendar (`/calendar`) | Tour | WORKS | "Live - synced nightly"; RBA 8 December, FOMC 9 December. Solo rows are each marked SAMPLE | - |
| IPOs (`/ipos`, `/ipos/[symbol]`) | Tour | SHOWS SAMPLE AS REAL | Problem 1 | F (run the SQL from #17), C (`ipos-live.ts` still calls them live) |
| IPOs | Solo | WORKS | Labelled sample | - |
| Government awards (`/awards`) | Tour | BROKEN | Problem 3; curated US rows are mixed with live ones; React error #418 | C |
| Filings (`/filings`) | Solo, tour | WORKS | Invented quotes, now under a "Sample data" banner. Was SHOWS SAMPLE AS REAL on 0.144.0 | - |
| Flows (`/flows`) | Solo, tour | WORKS | Invented insider buys, now under a "Sample data" banner. Was SHOWS SAMPLE AS REAL on 0.144.0 | - |
| Investors, themes (`/investors`, `/themes`, `/themes/[slug]`) | Solo, tour | WORKS | Load; top-of-page sample labels and a Fusion "NaN" fix arrived in 0.146.0 | - |
| Sample-data pages (`/commodities`, `/fundamentals`, `/findings`, `/graph`, `/smart-money`) | Solo | WORKS | Labelled sample. The fundamentals table appears to repeat the NVDA row | B |
| Emerging winners (`/emerging-winners`, `/api/emerging-winners`) | Solo, tour | WORKS | Labelled illustrative (generated 1 August), production API says `"demo":true`; React error #418 | C; merged in #12, not re-tested |
| Intelligence (`/intelligence`) | Solo | WORKS | Labelled sample; items read "6 months ago" | - |
| Live wire (`/wire`) | Tour | BROKEN | Every change reads "0 seconds ago"; news rows are sample | C |
| Scout board (`/api/scout/feed`, on `/findings`) | Tour | BLOCKED | Last run 23 October; entries include "Astronomy Picture" | A, F |
| Economy (`/economy`) | Tour | WORKS | GDP 1.9%, per person 0.5%, unemployment 4.9%, inflation 4.9% match the ABS releases; cash rate shown as a November average (4.83%, target 4.85%) | - |
| World board index levels | Tour | NOT TESTED | Not compared field by field | - |
| Small caps (`/small-caps`, `/api/small-caps/research`) | Solo, tour | NOT TESTED | Loads and answers with sources; figures not checked | - |
| Supply chain (`/supply-chain`) | Solo, tour | NOT TESTED | Loads; content not checked | - |
| Product pages (`/ai-ops`, `/transparency`, `/privacy`, `/terms`, `/support`, `/whats-new`, `/twin`) | Solo, tour | WORKS | Load clean. #12 restricted `/ai-ops` to the founder, not re-tested | C |

### Updates, briefing and messaging

| Feature | Target | Verdict | Evidence | Owner / state |
|---|---|---|---|---|
| Updates free read (`/updates`, `/api/updates/latest`, `/api/updates/facts`) | Solo, tour | WORKS | Session 4 December; moves (S +20.0%, DOCU +15.1%, CRWV -12.2%) match Yahoo | P |
| AI briefing (`/briefing`) | Solo, tour | BLOCKED | Problem 7 | P, F |
| Subscribe page (`/subscribe`) | Solo, tour | NOT TESTED | Not submitted on a live site (it would message a real address) | P |
| Subscribe by email (`/api/subscribe`) | Local | BLOCKED | 503 "Email subscriptions are not switched on here yet - choose Telegram." | P, F |
| Notification settings (`/account/notifications`) | Solo | WORKS | States honestly that Solo has no background delivery. Chips still offer "-10% notify" and "Turn on alerts" | B |
| Telegram, Slack, WhatsApp, web push delivery | Signed in | NOT TESTED | Needs an account | F |
| Feedback form (`/api/feedback`) | Local | BROKEN | `{"ok":true,"filed":false}`: success shown, message only logged. Empty input answers 400. Live delivery not tested | C |
| Community ideas and voting (`/api/community/ideas`, `/api/community/ideas/brief`, `/api/community/ideas/status`, `/api/community/key`, `/api/community/vote`) | Solo, tour | NOT TESTED | Reads work (Solo returns example ideas marked demo); nothing was posted or voted | C |

### AI

| Feature | Target | Verdict | Evidence | Owner / state |
|---|---|---|---|---|
| Ask Lyra | Solo | BLOCKED | Honest "Connect a model": no free model or saved key | F |
| Ask Lyra, hosted | Signed in | NOT TESTED | `/api/ai/status` reports hosted available | F |
| Bring your own key (`/account/ai`) | Solo | NOT TESTED | No key was typed | F |
| Models lab "Run" (`/models`) | Solo | WORKS | All six stages complete over the illustrative set of 3 names, as the page says | - |
| Paper bot propose (`/paper-bot`) | Solo | BLOCKED | Shows the raw text "Could not run: no_key" | B, C |
| Live bot page (`/trading`) | Solo | WORKS | Says live trading is disabled, 0 of 7 gates met. #12 merged a demo label, not re-tested | C |
| Paper orders and account (`/paper`, which redirects to `/paper-bot`) | Solo, tour | NOT TESTED | No paper order was placed; the tour logs a 401 from `/api/trading/notifications` | C |

### API answers without a session

| Routes | Target | Verdict | Evidence | Owner / state |
|---|---|---|---|---|
| `/api/trades`, `/api/account/export`, `/api/notifications`, `/api/trading/notifications`, `/api/ai/insights`, `/api/ai/metrics` | Tour | WORKS | 401 | - |
| `/api/trades`, `/api/notifications`, `/api/account/export`, `/api/portfolio`, `/api/watchlist` | Solo, local | WORKS | Say they are in demo mode; GET on write-only routes answers 405 | - |
| `/api/ai/status`, `/api/ai/system-card`, `/api/trading/benchmarks`, `/api/trading/paper-account`, `/api/webhooks/whatsapp` | Solo, tour | WORKS | 200 with sensible bodies; benchmarks are Yahoo; the webhook refuses with 403 | - |
| `/api/ai/chat` | Local | BLOCKED | `{"ok":false,"reason":"disabled"}` | F |
| `/api/ai/agent`, `/api/ai/brief`, `/api/ai/explain-signal`, `/api/findings/genui`, `/api/findings/lifecycle`, `/api/scout/attach-exception`, `/api/account/goal`, `/api/activation`, `/api/interaction`, `/api/demo`, `/api/onboarding`, `/api/push/subscribe`, `/api/push/unsubscribe`, `/api/push/test`, `/api/notifications/engaged`, `/api/notifications/telegram/pair`, `/api/subscribe/confirm`, `/api/subscribe/unsubscribe`, `/api/trading/paper-bot`, `/api/trading/paper-bot/command` | - | NOT TESTED | Not exercised directly (some ran inside a page journey) | C, P |
| `/api/circle/broadcast`, `/api/notifications/dispatch`, `/api/updates/publish`, `/api/webhooks/telegram`, `/api/ingestion/gov-awards` | - | NOT TESTED | Deliberately not called: they send messages or write data | P, A |

## Blocked on the founder

- Sign in on `lyra.vivacityai.com.au` for the signed-in walk (saved book, alert channels, hosted AI).
- Redeploy Solo, and deploy production again when the remaining PRs are in.
- Run the demo-row cleanup SQL and apply migration 061 (both came with #17).
- Decide which disabled jobs come back on: Nightly Maintenance, AI Briefing, scout.
- A model key or free-model account for Ask Lyra and the paper bot; email sending for subscribe.

## Browser smoke suite

`tests/e2e/` with `.github/workflows/e2e-smoke.yml`, Playwright 1.65.2, demo-mode build. Every page at phone and
desktop size (no console error, no crash screen, no sideways scroll on phones) and the journeys above.

Allowed for now, each to be removed with its fix: React #418 on `/awards` and `/emerging-winners`, sideways scroll
on `/small-caps`, and two `fixme` tests (empty watchlist triggers table, track record crash on an error answer).

First green run on 7 December, on `main` at 0.149.0: 132 passed, 2 skipped (the two `fixme` tests).

```bash
npm run build && npm run test:e2e
```
