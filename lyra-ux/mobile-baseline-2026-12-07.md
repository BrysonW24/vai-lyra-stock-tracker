# Phone walk 2026-12-07

Solo mode, `node lyra-ux/walk-mobile.mjs`. Text floor 12px, tap floor 44px (a global hit-area pseudo-element counts).

- 375px: 59 pages, 0 overflow, 210 small text, 8 small targets, 194 controls drawn under 28px, 1180 body text under 14px, 1 below the fold
- 390px: 60 pages, 0 overflow, 204 small text, 8 small targets, 197 controls drawn under 28px, 1181 body text under 14px, 1 below the fold

| Page | 375: overflow px | small text | small targets | drawn <28 | body <14 | content above fold | 390: overflow px | small text | small targets | drawn <28 | body <14 | content above fold |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| / | 0 | 0 | 0 | 12 | 10 | yes | 0 | 0 | 0 | 12 | 10 | yes |
| /account | 0 | 0 | 0 | 1 | 3 | yes | 0 | 0 | 0 | 1 | 3 | yes |
| /account/ai | 0 | 0 | 0 | 1 | 3 | yes | 0 | 0 | 0 | 1 | 3 | yes |
| /account/how-it-works | 0 | 0 | 0 | 1 | 12 | no (873px) | 0 | 0 | 0 | 1 | 12 | no (873px) |
| /account/notifications | 0 | 0 | 0 | 1 | 3 | yes | 0 | 0 | 0 | 1 | 3 | yes |
| /ai-ops | 0 | 0 | 0 | 0 | 0 | yes | 0 | 0 | 0 | 0 | 0 | yes |
| /auth/login | 0 | 0 | 1 | 0 | 1 | yes | 0 | 0 | 1 | 0 | 1 | yes |
| /auth/signup | 0 | 0 | 0 | 0 | 1 | yes | 0 | 0 | 0 | 0 | 1 | yes |
| /awards | 0 | 19 | 0 | 1 | 38 | yes | 0 | 13 | 0 | 1 | 31 | yes |
| /briefing | 0 | 0 | 0 | 1 | 2 | yes | 0 | 0 | 0 | 1 | 2 | yes |
| /calculators | 0 | 0 | 0 | 1 | 0 | yes | 0 | 0 | 0 | 1 | 0 | yes |
| /calendar | 0 | 0 | 0 | 1 | 0 | yes | 0 | 0 | 0 | 1 | 0 | yes |
| /charts | 0 | 0 | 0 | 1 | 0 | yes | 0 | 0 | 0 | 1 | 0 | yes |
| /commodities | 0 | 0 | 0 | 1 | 2 | yes | 0 | 0 | 0 | 1 | 2 | yes |
| /comparison | 0 | 0 | 0 | 4 | 2 | yes | 0 | 0 | 0 | 4 | 2 | yes |
| /economy | 0 | 0 | 0 | 9 | 28 | yes | 0 | 0 | 0 | 9 | 28 | yes |
| /education | 0 | 0 | 0 | 11 | 4 | yes | 0 | 0 | 0 | 11 | 4 | yes |
| /emerging-winners | 0 | 0 | 0 | 1 | 1 | yes | 0 | 0 | 0 | 1 | 1 | yes |
| /filings | 0 | 1 | 0 | 1 | 17 | yes | 0 | 1 | 0 | 1 | 17 | yes |
| /findings | 0 | 0 | 0 | 1 | 4 | yes | 0 | 0 | 0 | 1 | 4 | yes |
| /flows | 0 | 0 | 0 | 2 | 18 | yes | 0 | 0 | 0 | 2 | 18 | yes |
| /fundamentals | 0 | 0 | 0 | 1 | 2 | yes | 0 | 0 | 0 | 1 | 2 | yes |
| /graph | 0 | 14 | 0 | 1 | 1 | yes | 0 | 14 | 0 | 1 | 1 | yes |
| /intelligence | 0 | 0 | 0 | 3 | 5 | yes | 0 | 0 | 0 | 3 | 5 | yes |
| /investors | 0 | 13 | 0 | 1 | 18 | yes | 0 | 13 | 0 | 1 | 18 | yes |
| /ipos | 0 | 0 | 0 | 1 | 1 | yes | 0 | 0 | 0 | 1 | 1 | yes |
| /ipos/[symbol] | 0 | 0 | 0 | 0 | 1 | yes | 0 | 0 | 0 | 0 | 1 | yes |
| /models | 0 | 0 | 0 | 3 | 3 | yes | 0 | 0 | 0 | 3 | 3 | yes |
| /onboarding (-> /) | 0 | 0 | 0 | 12 | 10 | yes | 0 | 0 | 0 | 12 | 10 | yes |
| /onboarding/activation (-> /) | 0 | 0 | 0 | 12 | 10 | yes | 0 | 0 | 0 | 12 | 10 | yes |
| /paper | failed | 0 | 0 | 0 | 4 | 6 | yes |
| /paper-bot | 0 | 0 | 0 | 4 | 6 | yes | 0 | 0 | 0 | 3 | 6 | yes |
| /plan | 0 | 0 | 2 | 1 | 3 | yes | 0 | 0 | 2 | 1 | 3 | yes |
| /portfolio | 0 | 0 | 0 | 1 | 1 | yes | 0 | 0 | 0 | 1 | 1 | yes |
| /privacy | 0 | 0 | 0 | 0 | 18 | yes | 0 | 0 | 0 | 0 | 18 | yes |
| /radar | 0 | 0 | 1 | 12 | 0 | yes | 0 | 0 | 1 | 12 | 0 | yes |
| /saved | 0 | 0 | 0 | 1 | 1 | yes | 0 | 0 | 0 | 1 | 1 | yes |
| /settings | 0 | 0 | 0 | 1 | 2 | yes | 0 | 0 | 0 | 1 | 2 | yes |
| /simulation | 0 | 0 | 0 | 1 | 2 | yes | 0 | 0 | 0 | 1 | 2 | yes |
| /small-caps | 0 | 73 | 0 | 45 | 22 | yes | 0 | 73 | 0 | 45 | 22 | yes |
| /smart-money | 0 | 16 | 0 | 1 | 13 | yes | 0 | 16 | 0 | 1 | 13 | yes |
| /strategy-lab | 0 | 0 | 0 | 1 | 3 | yes | 0 | 0 | 0 | 1 | 3 | yes |
| /subscribe | 0 | 0 | 0 | 0 | 5 | yes | 0 | 0 | 0 | 0 | 5 | yes |
| /supply-chain | 0 | 16 | 0 | 2 | 2 | yes | 0 | 16 | 0 | 2 | 2 | yes |
| /support | 0 | 0 | 2 | 2 | 7 | yes | 0 | 0 | 2 | 2 | 7 | yes |
| /terms | 0 | 0 | 2 | 2 | 8 | yes | 0 | 0 | 2 | 2 | 8 | yes |
| /themes | 0 | 24 | 0 | 2 | 25 | yes | 0 | 24 | 0 | 2 | 25 | yes |
| /themes/[slug] | 0 | 10 | 0 | 2 | 27 | yes | 0 | 10 | 0 | 2 | 27 | yes |
| /tickers/[symbol] | 0 | 0 | 0 | 7 | 7 | yes | 0 | 0 | 0 | 7 | 7 | yes |
| /track-record | 0 | 0 | 0 | 1 | 1 | yes | 0 | 0 | 0 | 1 | 1 | yes |
| /trades | 0 | 0 | 0 | 1 | 1 | yes | 0 | 0 | 0 | 1 | 3 | yes |
| /trading | 0 | 0 | 0 | 1 | 14 | yes | 0 | 0 | 0 | 1 | 14 | yes |
| /transparency | 0 | 0 | 0 | 1 | 28 | yes | 0 | 0 | 0 | 1 | 28 | yes |
| /twin | 0 | 0 | 0 | 1 | 3 | yes | 0 | 0 | 0 | 1 | 3 | yes |
| /updates | 0 | 0 | 0 | 1 | 8 | yes | 0 | 0 | 0 | 1 | 8 | yes |
| /usage | 0 | 0 | 0 | 9 | 2 | yes | 0 | 0 | 0 | 9 | 2 | yes |
| /watchlist | 0 | 0 | 0 | 2 | 3 | yes | 0 | 0 | 0 | 2 | 3 | yes |
| /welcome | 0 | 24 | 0 | 1 | 15 | yes | 0 | 24 | 0 | 1 | 15 | yes |
| /whats-new | 0 | 0 | 0 | 1 | 751 | yes | 0 | 0 | 0 | 1 | 751 | yes |
| /wire | 0 | 0 | 0 | 5 | 2 | yes | 0 | 0 | 0 | 5 | 2 | yes |
