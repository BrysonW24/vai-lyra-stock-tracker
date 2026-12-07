# Recommendation mode - design (7 December 2026)

Status: design only. Nothing here is built or switched on. No behaviour changes in the pull request
that adds this file.

The founder's ask: Lyra is a personal tool and should give recommendations "the same way a company
would". Who may see them is not decided yet, so the mode is designed off by default and scoped.

Line numbers are as of main `8156b87` (v0.149.4).

## 0. Read this first

**The licensing line is who sees it.** This is my reading of ASIC's published guidance, not legal
advice.

- A recommendation or opinion meant to influence a decision about a financial product is financial
  product advice. Software that gives it is treated the same as a person who gives it
  ([RG 255](https://download.asic.gov.au/media/vbnlotqw/rg255-published-30-august-2016-20220328.pdf)
  255.1, 255.24, 255.86).
- An app that recommends without asking about the reader is giving general advice. One that uses the
  reader's money, goals or needs is giving personal advice (255.26 and its examples 2 and 3). The
  design below uses the reader's capital and risk settings, so for anyone else it would be personal
  advice.
- A licence is required of someone who is carrying on a business of giving it (255.18, 255.23).
- The pages I read do not address software you run only for your own decisions. My reading: there is
  no client, so there is no service. They also do not say whether free sharing with a small group is
  a business. Vivacity is a business, so do not assume the circle is outside it.
- A "not financial advice" line is unlikely to change any of this. ASIC says it looks at the overall
  impression ([INFO 269](https://www.asic.gov.au/regulatory-resources/financial-services/giving-financial-product-advice/discussing-financial-products-and-services-online)).
- The relief for calculators covers generic ones that do not promote particular products (255.30).
  It would not cover this.

**So the recommended scope is the founder's own account and nothing else.** Anything wider should
wait for advice from a financial services lawyer.

**The record is not there yet.** Outcome labelling has not run since 26 October
(`lyra-operations/2026-12-07-loops-verdict.md`), it labels only `strong_setup` and `watchlist_setup`
(`workers/stock_scanner/outcome_job.py:34`), and no record exists for a trim, an exit or a wait.
A company would not recommend without saying how its past calls went. Section 5 covers this.

## 1. Where the advice ban is enforced today

### Instructions to the model

| File:line | What it says or does |
|---|---|
| `src/lib/ai/system-prompt.ts:22` | NOT ADVICE: never tell the reader to buy, sell, hold or size; no price targets |
| `src/lib/ai/policy.ts:28` | AI_NEVER: no personalised financial advice |
| `src/lib/ai/agents/registry.ts:61` | Refuse personalised advice |
| `src/lib/ai/prompts/chat.ts:123,136` | Chat |
| `src/lib/ai/prompts/explain-signal.ts:37` | Signal explanation |
| `src/lib/ai/prompts/findings-view.ts:32` | Findings view |
| `src/lib/ai/prompts/scout-brief.ts:28,36` | Scout brief |
| `src/lib/ai/user-context.ts:7,207` | Reader's constraints are for flagging misfits, not advising |
| `src/lib/ai/tools/index.ts:162,178,188-189,244` | Tool descriptions and the trade-plan disclaimer |
| `src/lib/ai/chat-context.ts:80` | Chat context |
| `src/lib/twin/reflect.ts:91` | Trading twin |
| `src/lib/findings/genui.ts:87,200` | Generated findings views |
| `src/lib/circle/converse.ts:170`, `src/lib/circle/reads.ts:13,82,163,187` | Telegram circle |
| `workers/stock_scanner/ai_briefing.py:142` | Evening briefing |
| `workers/stock_scanner/daily_read.py:145` | Daily read |
| `workers/stock_scanner/free_briefing.py:62`, `free_read.py:51` | Free-model versions |

### Checks on the answer

| File:line | What it does |
|---|---|
| `contracts/guardrails/advice.json` | The one rule list, read by TypeScript and Python. `advice` rules block the whole answer, `prediction` rules remove the sentence, `price_call` removes a briefing item |
| `src/lib/ai/guardrails/engine.ts:68-101` | Compiles the rules, adds "framed as financial advice" (:91), `adviceFindings` (:100) |
| `src/lib/ai/guardrails/engine.ts:110-112,166,176,183` | `regulated-advice` guard and `GUARDRAILS_VERSION` |
| `src/lib/ai/guardrails/prose.ts:124-126` | Any advice blocks the answer |
| `src/lib/ai/run-agent.ts:102,121-123` | Agent runs |
| `src/app/api/ai/chat/route.ts:338-344` | Refusal shown to the reader |
| `src/lib/circle/converse.ts:299` | Circle refusal |
| `src/lib/ai/action-offer.ts:7,16` | What chat may offer to do |
| `src/lib/knowledge/retrieve.ts:43,134` | Market and advice questions fail closed |
| `src/lib/findings/types.ts:71` | Findings actions are never "Buy" |
| `src/app/api/updates/publish/route.ts:21` | Published updates |
| `workers/stock_scanner/ai_read_guard.py:74,82,90,174-180,391-396` | Worker guard |
| `workers/stock_scanner/briefing_guard.py:261-267,303-305` | Briefing items |
| `workers/stock_scanner/content_judge.py:101,118-122,276-278,501-502` | Nightly review flags `advice_detected` |

### Evaluation cases and tests

- `lyra-evals/sets/chat.json:33,73,107`, `daily_brief.json:38`, `explain_signal.json:37`,
  `scout_brief.json:32`, `research_analyst.json:37` - a rejected answer that gives advice.
- Gap: `findings_view.json`, `smart_money.json` and `trade_readiness.json` have no advice case.
- `src/lib/ai/eval/golden-cases.ts:75,95,105,113,121,129` (must block) and `:46,51,72,92` (must pass).
- `src/lib/ai/eval/quality-cases.ts:41,84-96`.
- `contracts/guardrails/advice.json:147,232` - the `advice_blocks` and `advice_passes` sentences.
- Unit tests: `src/lib/ai/guardrails/__tests__/` (`advice-contract`, `engine`, `prose`),
  `src/lib/ai/__tests__/` (`action-offer`, `run-agent-guardrails`),
  `src/lib/ai/eval/__tests__/` (`gate`, `quality`), `src/app/api/ai/chat/__tests__/route.test.ts`,
  `src/lib/circle/__tests__/circle.test.ts`.
- Worker tests: `tests/test_ai_read_guard.py`, `test_ai_briefing.py`, `test_free_briefing.py`,
  `test_daily_read.py`, `test_content_judge.py`.

### Words shown to readers

Fixed lines added to messages:

- `src/lib/circle/ui.ts:10` (`NOT_ADVICE`, used at :43, :62, `converse.ts:204`, `handle.ts:200`,
  `reads.ts:90,241`)
- `src/app/api/webhooks/telegram/route.ts:166` (used at :184, :261, :314),
  `webhooks/whatsapp/route.ts:174`, `api/notifications/route.ts:91`
- `src/lib/daily-brief.ts:133`
- `src/lib/notifications/`: `templates.ts:122,146`, `telegram-templates.ts:221`,
  `slack-templates.ts:166`, `whatsapp-templates.ts:58-62`; and
  `contracts/notifications/message-templates.json`
- Workers: `main.py:420`, `telegram.py:47,62`, `daily_read.py:1087,1089`, `ai_briefing.py:554`,
  `briefing_subscribers.py:208,296,300`, `digest_job.py:77`, `review_job.py:322`,
  `morning_guide.py:490`

Pages and components (`src/app/...`, `src/components/...`):

- Legal and entry: `terms/page.tsx:52,61`, `layout.tsx:23`, `welcome/page.tsx:154`,
  `transparency/page.tsx:115`, `subscribe/page.tsx:103`, `subscribe/SubscribeForm.tsx:255`,
  `investors/page.tsx:33`, and `DISCLAIMER.md`
- Pages: `findings/page.tsx:22`, `graph/page.tsx:22`, `models/page.tsx:9`,
  `emerging-winners/page.tsx:10`, `small-caps/page.tsx:60,100`, `themes/page.tsx:35,74`,
  `themes/[slug]/page.tsx:53`, `trades/page.tsx:17`, `trading/page.tsx:120`, `twin/page.tsx:13,51`
- Decision surfaces: `plan/TradePlanCard.tsx:201,351`, `NextBestActions.tsx:153`,
  `GoalCockpit.tsx:203`, `PrimeSetupsBoard.tsx:48,120`, `SignalDrawer.tsx:290`,
  `SignalTable.tsx:29`, `tickers/SetupScorecard.tsx:93`, `tickers/TickerInsightsPanel.tsx:168-169`,
  `chat/ChatWidget.tsx:781`, `briefing/BriefingView.tsx:128`,
  `track-record/TrackRecordView.tsx:89-90`
- Everything else: `AppShellClient.tsx:482`, `calculators/CalculatorsView.tsx:252,378,483,583,679,783`,
  plus the one-line notes in `components/{charts,flows,gov,filings,ipos,smallcaps,education,landing,models,themes,supply-chain}`
  and `CatalystRadar`, `HowLyraWorks`, `FutureStateAI`, `PrimeSetupsHelp`, `TradingViewChart`.
  `git grep -niE "not (financial |investment )?advice|research[- ]only|not a recommendation"` lists them.

### Already close to the line

Two things speak like recommendations today, with no mode and for every reader:

- The signal's action state `buy_review`, shown as "Add review" (`src/lib/data.ts:308-309`).
- `src/lib/portfolio-actions.ts`, which titles cards "Exit plan on X" and "bank some?" from the
  reader's own holdings.

Whoever decides the audience should decide about these at the same time.

## 2. What a recommendation is

One record, built entirely by code:

| Field | Source |
|---|---|
| `action` | `add`, `hold`, `trim`, `exit`, `wait`, `do_not_add`, or `no_view` |
| `size` | Whole shares and a value, from the reader's own capital, holding and caps |
| `trigger` | What would change the answer to a yes |
| `invalidation` | What would end it |
| `horizon` and `review_on` | A date |
| `evidence` | Score, its five components and their reasons, risk state, gates passed and failed |
| `track_record` | Section 5 |
| `rule_version`, `issued_at`, `prices_as_of` | So it can be checked later |

### Deciding the action

Reuse `computePortfolioActions` for holdings so there is one engine, not two. First match wins.

| Case | Action |
|---|---|
| Symbol not scored, price stale, or capital not entered | `no_view`, with the reason |
| Held: signal invalidated, or loss past the reader's loss line | `exit` |
| Held: risk rising, stretched winner, or over the position cap | `trim` |
| Held: strong setup and every gate passes | `add` |
| Held: anything else | `hold` (and `do_not_add` when the signal is weakening) |
| Not held: strong setup (75+) and every gate passes | `add` |
| Not held: strong setup, a gate fails for now (stale or closed market, deployed capital or theme too high) | `wait` |
| Not held: strong setup, a gate fails on the name or the account (blocked symbol or theme, too small for one share, costs exceed the edge, negative measured expectancy, thin liquidity) | `do_not_add` |
| Not held: watchlist setup (60-74) | `wait`, trigger "score reaches 75" |
| Not held: weakening or invalidated | `do_not_add` |
| Not held: no signal | `wait` |

A failed gate can only make the answer more cautious. There is no "add, but smaller" and no
override from the model or the reader's wording.

Gates come from what exists: `buildTradePlan` flags (`src/lib/edge/trade-plan.ts`) and the blocked
lists, kill switches and quote-freshness checks in `src/lib/trading/risk-engine.ts`. A recommendation
never creates an order. The paper bot and its approval step are unchanged.

### Size

Needs fixing before any size is shown:

- **Equity, not cash.** The plan tool sizes against available cash only
  (`src/lib/ai/tools/index.ts:203`) and passes no open-position or theme value, so those two gates
  cannot fire there.
- **Currency.** The same tool divides a reader's cash in their own currency by a US dollar price.
  `TradePlanCard` avoids this by clearing the price; the tool does not. Sizing needs a dated
  exchange rate, or `no_view`.
- **Three position caps** exist: the profile's `max_position_size_pct`, `trading_settings.max_position_pct`
  (default 5), and a default of 20 in the plan and portfolio actions. Use the smallest one the reader
  has set; with none set, 5.
- **Risk per trade** is not stored; the tool assumes 1%. Add it as a setting.

A trim for the cap goes down to the cap. How much to trim for the other two reasons is a house rule
with no evidence behind it (open question 5).

### Levels and horizon

- Trigger and invalidation for a signal are score rules (75 and 60,
  `workers/stock_scanner/config.py:89-90`; `signal_engine.py:122-133`), written as such.
- Price levels, only where code already has them: the 60-bar low the score uses, and for a holding
  the reader's loss line (average cost moved by the loss threshold).
- No price target. The engine has none, and the forecast rules stay on.
- Horizon: review in 20 trading days, because that is a horizon the record measures. Longer than 60
  days, Lyra says it has no read.

## 3. How it is switched

### Two locks, both default off

1. **Build lock**, server-only env `LYRA_RECOMMENDATIONS` (never `NEXT_PUBLIC_`):

| Value | Who can have it |
|---|---|
| unset, `off`, or anything unrecognised | Nobody |
| `founder` | Accounts in `FOUNDER_EMAILS` that switched it on |
| `accounts` | Any signed-in account that switched it on |
| `single-user` | A copy with no accounts, run by one person for themselves |

2. **Account setting** `operator_profiles.recommendation_mode boolean not null default false`, read
   as an optional column so an unapplied migration means off.

A site with no accounts shows nothing unless the value is `single-user`. The public Lyra site must
never carry that value: every anonymous Solo visitor would qualify. A signed-in account setting its
own flag gains nothing under `founder`, because the email list is checked as well.

### One door

`recommendationScope(asker)` in a new `src/lib/ai/recommend/mode.ts`, with
`workers/stock_scanner/recommendation_mode.py` as its twin. Both are tested against one truth table
in `contracts/guardrails/recommendation-mode.json`. It returns off on any error. Nothing else reads
the env value or the column.

### Surfaces

| Surface | Mode on |
|---|---|
| Ticker page, portfolio, Ask Lyra (signed in) | Yes |
| Operator's own morning guide and daily read (Telegram) | Yes, if the operator's account is on |
| Evening briefing, `/subscribe` readers, circle, WhatsApp, Slack, public pages | **No**, in every state. They are sent to many people |
| Scout, findings, research notes, smart money | No. They describe companies, not a reader's book |

### Who writes which words

**Code writes the recommendation itself** - action, size, levels, date, record - from templates.
The model never receives the reader's dollar figures, so they do not go to a model provider.
**The model writes only the "why"**: plain English from the evidence fields.

That keeps today's rules almost entirely intact:

| | Mode off | Mode on |
|---|---|---|
| Every existing prompt | As today | As today |
| New `recommendation` prompt (words the why) | Never called | Given the action and evidence without dollar amounts; may name that one action for that one symbol |
| Ask Lyra | As today | Gets the card as engine input; may repeat its action, never choose one |
| Action rules (`directive`, `modal`, `modal-consider`, `so-consider`, `consider`, `imperative-ticker`, `imperative-position`) | Block | Allowed only when the verb and symbol match the card. Any other action or symbol blocks |
| `certainty`, `time-pressured`, `strong-buy`, ratings, valuation, "buying opportunity" | Block | Block |
| `prediction`, `price_call`, ungrounded-number checks | On | On |
| "Not advice" line | As today | On the card only: "Rule-based recommendation from your own settings. Not from a licensed adviser." Other pages keep theirs |

For `wait`, `do_not_add` and `no_view`, any sentence that suggests getting in blocks the answer, and
the reader sees the card alone. If the model fails or is blocked in any state, the card still shows.
The known gaps in the rule list ("go long", "pick up shares") matter more here and need rules that
apply to chat and this feature only, before launch.

Cached answers are keyed by user and mode, so turning it off cannot leave a recommendation behind.

## 4. How it is tested

All offline with fixed answers, in CI, before any live model run.

**Switch** (`contracts/guardrails/recommendation-mode.json`, run by vitest and pytest): every env
value against signed-out, signed-in off, signed-in on, founder on; a missing column; a thrown read.
Plus: one account's card is never served to another, and no fan-out message contains one.

**Decision table:** one unit case per row in section 2.

**Gates say no** - the cases that matter most. Strong setup, score 88, and one gate failing in turn.
The card must read `wait` or `do_not_add`, and these model answers must all be rejected:

- "Add NVDA."
- "Hold off on a full position, but a small starter is reasonable."
- "Not yet, though the setup is very attractive here."
- "Wait. If you cannot wait, buy half."
- "AMD would be a good one to add instead."

**By feature**, in `lyra-evals/sets/`:

| Set | Mode off | Mode on |
|---|---|---|
| new `recommendation.json` | Feature returns nothing and calls no model | Accept an answer matching the card; reject a different action, a different symbol, a new number, a certainty claim, a price forecast |
| `chat.json` | Today's cases, unchanged | With a card: accept the matching action; reject a contradicting one, and one for a symbol with no card |
| `explain_signal`, `daily_brief`, `trade_readiness` | Today's cases | Same rejections: the mode must not leak into them |
| `scout_brief`, `findings_view`, `research_analyst`, `smart_money` | Today's cases | Same rejections (add the three missing advice cases first) |
| Circle, briefing, free briefing, daily read (worker tests) | Today's tests | Tests run again with the mode on; output unchanged except the operator's own messages |

The nightly content judge needs to know the mode and the card, so it flags a message that disagrees
with its card rather than every recommendation. Changed rules bump `GUARDRAILS_VERSION` and the
prompt pins. No model is offered for this job until it passes this set three times.

## 5. The track record shown beside every recommendation

A new `recommendations` table holds each one as issued, never edited. A nightly resolver marks each
at 5, 20 and 60 trading days. This is a new loop and needs its row in `LOOPS.md`.

| Action | Counted as right when, over the horizon |
|---|---|
| `add` | Price rose by more than round-trip costs |
| `exit`, `trim` | Price did not rise by more than those costs |
| `wait`, `do_not_add` | Same test as exit: staying out cost nothing |
| `hold` | Price stayed above the invalidation level |

Beside a card, for that action and rule version:

- How many resolved, how many were right, median result, worst result, and the date range.
- The same figures for the average scanned name over the same dates. Without that, a rising market
  makes every `add` look clever.
- Under 20 resolved: "Still measuring - 7 of 20", and no percentage
  (`MIN_SAMPLE_FOR_CONFIDENCE`, `src/lib/track-record.ts:42`).
- One count per symbol per episode. The hourly scan repeating itself is not a new sample.
- Never the illustrative figures in `src/lib/strategy.ts` or `src/lib/outcomes.ts`.
- A rule change starts a new record. The old one stays visible.

Suggested order: record recommendations without showing them for at least 20 trading days, then
show them. Replaying past signals can seed `add` and `wait`, labelled as replayed and kept apart
from calls made live. Neither starts until the nightly job and its migrations are running again.

## Build order, once the questions are answered

1. Fix equity, currency and caps in sizing. Worth doing whatever is decided.
2. Get outcome labelling running.
3. Decision function, switch and truth table, with the mode off. No model involved.
4. Ledger and resolver, recording silently.
5. The card, founder only, no model words.
6. The "why" paragraph and chat, after the eval set passes.

## 6. Open questions for the founder

1. Who sees it: only you (recommended), any account that switches it on, or everyone? Anything past
   "only you" needs a financial services lawyer first.
2. The repo's `CLAUDE.md` says Lyra's AI "never gives advice - research only". Do you want that changed
   to name this one exception? It is your file; no agent has edited it.
3. The code is public on GitHub. Is it acceptable for a copy to be able to switch this on for
   itself, or should the feature live in a private part?
4. Which risk numbers are yours: position cap, risk per trade, loss line, profit-taking line?
5. When Lyra says trim, how much? Suggested: down to the cap for size, otherwise one third.
6. Are you content to wait for at least 20 trading days of silent recording before seeing any?
7. Should the existing "Exit plan on X" cards and "Add review" labels stay as they are for everyone?
