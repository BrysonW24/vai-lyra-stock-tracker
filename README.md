# 📈 Lyra - Stock Momentum Radar

> A tech-stock momentum scanner, run twice an hour, that spots recovery setups before they're obvious - and explains them in plain English. **Research, not advice.**

Lyra watches the market twice an hour and scores each stock on momentum recovery: RSI lift, MACD histogram turning up, price location, trend context, and volume participation. A deterministic engine owns every number; an optional AI layer just phrases it for you. Runs on **built-in demo data with zero setup**, and scales up to a live, alerting, AI-explained console when you want it.

> ### 🌐 Real-universe scan (Emerging Winner engine)
> Beyond the twice-an-hour momentum radar, Lyra's **Emerging Winner engine** is built to scan the **real SEC-listed universe** - every US company that files with the SEC (**~10,400 tickers, small-caps included**), fetched **live so new listings are picked up automatically** - using **free public data** (the SEC's `company_tickers.json` + market data via the same provider the scanner uses). The six-model stack (domain scorecard → classifier → analogue → ranker → risk gates → timing) is written to run over that universe, and is not switched on yet.
>
> It is **coverage-honest**: it populates the domains real market data can support (technical, liquidity, theme) and marks the deep domains it cannot yet source (SEC filings, insider Form-4/13F flow, government contracts, and **delisted history** - the survivorship-safe training gate) as `unavailable` rather than guessing. Enable a live run with `EW_REAL_UNIVERSE=1` (bound the slice with `EW_UNIVERSE_LIMIT`). Full assessment: [`lyra-audits/2026-08-01-model-analysis-harness-audit.md`](./lyra-audits/2026-08-01-model-analysis-harness-audit.md).

```bash
git clone https://github.com/BrysonW24/vai-lyra-stock-tracker.git
cd vai-lyra-stock-tracker
npm install && npm run dev -- -p 3042      # ✨ runs on demo data, no keys needed
```

Open http://localhost:3042 and you're in. 🎉

## 🧭 Make it yours - clone, set up, deploy, all guided

This repo is built to be **shared as a link and replicated end to end**. Four things get you from clone to your own live console:

1. **Setup instructions** - agent-paced or human-paced, your pick:
   - **Have [Claude Code](https://claude.com/claude-code)?** Open it in the clone and run **`/setup`** - the repo ships an agent playbook ([`.claude/commands/setup.md`](./.claude/commands/setup.md)) that sets everything up for you, stage by stage, with a verification gate at every step.
   - **Prefer to drive?** Follow the [walkthroughs](./docs/walkthroughs/README.md): [what Lyra is](./docs/walkthroughs/01-what-is-lyra.md) -> [run it in 5 minutes](./docs/walkthroughs/02-run-it-yourself.md) -> [go live with your own Supabase](./docs/walkthroughs/03-go-live-supabase.md) -> [put it online](./docs/walkthroughs/04-deploy-your-own.md) -> [understand the score](./docs/walkthroughs/05-understand-the-score.md).
2. **An AI key (optional)** - set `OPENAI_API_KEY` server-side for hosted explanations, or paste any provider's key in **Settings -> AI** (BYOK, stays in your browser). The console is fully usable with no AI key at all.
3. **Hosting (optional)** - free on Vercel, or your own server with **Coolify** using the included [`Dockerfile`](./Dockerfile): [deploy walkthrough](./docs/walkthroughs/04-deploy-your-own.md) + [Coolify runbook](./docs/runbooks/coolify-deploy.md).
4. **Alerts where you live** - urgent setups and hourly summaries pushed to you: web push with zero accounts, Telegram in ~10 minutes, Slack via your own incoming webhook (paste it in Settings -> Notifications), WhatsApp honestly scoped: [alerts walkthrough](./docs/walkthroughs/06-alerts-on-your-phone.md).
5. **Costs, fully itemised** - every service in the stack priced in [`COSTS.md`](./COSTS.md). Demo mode is $0; a fully live, always-on setup can run on free tiers - and [`DATA-ECONOMICS.md`](./DATA-ECONOMICS.md) shows the measured usage + how long the free tiers actually last.

## 0 - How to Access Lyra

**Two live links, depending on whether you want an account:**

- **Solo** - [solo.lyra.vivacityai.com.au](https://solo.lyra.vivacityai.com.au) - no sign-up, everything on your device, live signals recomputed on the spot for a curated list, bring-your-own AI key. Nothing is stored on our servers. When Solo hits something it cannot do without an account (background notifications, hosted AI) it offers a one-tap path to create a Full account.
- **Full account** - [lyra.vivacityai.com.au](https://lyra.vivacityai.com.au) - the full universe, scanned twice an hour, portfolio and watchlist saved and synced across devices, notifications (push, Telegram, Slack), and hosted AI free for your first 2 weeks then bring-your-own-key. Everything except the AI chat works forever regardless.

Where each side's numbers actually come from is documented, with a file-and-line citation behind every step, in [`DATA-FLOW.md`](./DATA-FLOW.md). A ready-to-send two-link blurb lives in [`SHARE.md`](./SHARE.md).

<p align="center">
  <img src="assets/how-lyra-works.png" width="80%" alt="How Lyra Works - Solo vs Full account, both powered by the same research engine" />
</p>

**The best way to share Lyra depends on who you are sharing with - and it is almost never "clone it".**

- **Anyone you want to _show_** (friends, prospects, "look what I built") - send the live link: **[vai-lyra-stock-tracker.vercel.app](https://vai-lyra-stock-tracker.vercel.app)** and tap **Explore the demo first** for the read-only tour, no account needed. (This link used to land straight in an open console; production now runs with accounts, so the tour is the honest no-signup path.) On mobile they can Add to Home Screen (below) for an app-like icon.
- **Anyone who wants to _use_ it without an account** - **Lyra Solo**: the `solo` branch deploys the same app with no Supabase and no server AI keys, so there is nothing to sign into, your watchlist/holdings/trade log live in your own browser, and AI runs on a key you bring in Settings -> AI. Install it to your home screen and it behaves like an app.
- **Developers who want their _own_ copy** - point them at this repo to **fork** (not clone-to-browse) and run the guided setup: Claude Code users run **`/setup`**, everyone else follows the [walkthroughs](./docs/walkthroughs/README.md). The path from demo to deployed is fully gated.
- **AI coding agents** (in case they do clone) - the front door is **[AGENT-ONBOARDING.md](./AGENT-ONBOARDING.md)**: it hands them the `/setup` contract and the verification gates, and if they change code, the enforcement map ([HARNESS.md](./HARNESS.md)), the skill-chain coverage map ([SKILL-CHAIN.md](./SKILL-CHAIN.md)), and the system motion map ([LOOPS.md](./LOOPS.md) - every loop end to end) that keep the repo honest.

_Rule of thumb: **link** for humans, **fork** for builders, **AGENT-ONBOARDING.md** for agents. The clone is for people who want to run their own Lyra, not for people who just want to see it._

---

## 1 - Landing Page

<p align="center">
  <img src="assets/landing-hero-see-the-setup.png" width="30%" alt="Landing - hero: see the setup before everyone else" />
  <img src="assets/landing-why-lyra-market-made-readable.png" width="30%" alt="Landing - why Lyra: the market, made readable" />
  <img src="assets/landing-ai-copilot-future-state.png" width="30%" alt="Landing - AI co-pilot future state" />
</p>

## 2 - Onboarding

<p align="center">
  <img src="assets/onboarding-splash-screen.png" width="30%" alt="Onboarding - splash, tap to continue" />
  <img src="assets/onboarding-path-selection.png" width="30%" alt="Onboarding - choose your path" />
  <img src="assets/onboarding-primer-command-centre-preview.png" width="30%" alt="Onboarding - primer, act from the console" />
</p>
<p align="center">
  <img src="assets/onboarding-market-universe-sectors.png" width="30%" alt="Onboarding - your market universe and sectors" />
  <img src="assets/onboarding-capital-add-holdings.png" width="30%" alt="Onboarding - add your holdings" />
  <img src="assets/onboarding-watchlist-targets.png" width="30%" alt="Onboarding - add your watchlist and targets" />
</p>

## 3 - Command Centre

<p align="center">
  <img src="assets/command-centre-kpi-tiles-market-context.png" width="30%" alt="Command centre - KPI tiles and market context" />
  <img src="assets/command-centre-daily-brief.png" width="30%" alt="Command centre - daily brief" />
  <img src="assets/command-centre-your-book-tiles.png" width="30%" alt="Command centre - your book tiles" />
</p>
<p align="center">
  <img src="assets/radar-signal-scores.png" width="30%" alt="Signal radar - ranked scores" />
  <img src="assets/intelligence-news-feed.png" width="30%" alt="Intelligence - ticker-tagged news feed" />
  <img src="assets/event-calendar-agenda.png" width="30%" alt="Calendar - event agenda" />
</p>
<p align="center">
  <img src="assets/ticker-universe-list.png" width="30%" alt="Ticker universe - tracked names by sector" />
  <img src="assets/explore-navigation-hub.png" width="30%" alt="Explore - navigation hub" />
  <img src="assets/account-settings-profile.png" width="30%" alt="Account and settings - profile" />
</p>

## 4 - Lyra AI

The AI explains; the deterministic engine decides. Bring your own key or use the hosted
beta - the model only ever answers from what is already on your dashboard.

<p align="center">
  <img src="assets/ai-chat-connect-model-prompt.png" width="30%" alt="Ask Lyra - connect a model to chat" />
  <img src="assets/ai-chat-watchlist-topic-prompts.png" width="30%" alt="Ask Lyra - grounded topic prompts" />
  <img src="assets/account-ai-settings-openai-model.png" width="30%" alt="AI settings - choose the model that powers Lyra" />
</p>

## 5 - Lyra Notifications

Strong setups and risk flags, delivered on the channels you pick - with quiet hours and
per-scope control so alerts stay worth the buzz. Every alert carries the engine's own
grain: the trigger reason, the symbol, a relevance score, and a link back into Lyra.

<p align="center">
  <img src="assets/notification-pwa-push-ios.jpg" width="30%" alt="Web push - an alert on the iOS lock screen, no app store needed" />
  <img src="assets/notification-slack-signal.png" width="30%" alt="Slack - a live signal alert delivered to a channel" />
  <img src="assets/notification-telegram-signal.png" width="30%" alt="Telegram - a signal with a relevance meter and the engine's trigger reason" />
</p>

## 6 - The Modelling Stack

Lyra's predictive layer: the **Emerging Winner Engine**, a six-model pipeline that scores small caps
against the structural shape of history's winners - then risk-gates every finding before it reaches
the research queue. It is **built, not switched on**: the nightly job has not scored a real company, so the prediction ledger
is empty and the queue in the app is an illustrative set. One part is a trained model (the classifier),
one is a stand-in with invented reference profiles (the analogues) and four are rules.
Research only - the engine never says what to trade, never prints a price target, and what's missing
is always on the card. The honest catalogue of every model (its stage and where its numbers come from)
lives in-app at **/models**; the code lives in [`workers/emerging_winner/`](./workers/emerging_winner/)
and the full design docs in [`lyra-modelling/`](./lyra-modelling/).

### What the six parts do

| Part | Implementation |
| --- | --- |
| Domain Score Engine | Deterministic rules score the domains with available data and mark gaps as unassessed. |
| Emerging Winner Classifier | Calibrated logistic regression trained on real historical outcomes. Its backtest excludes delisted companies. |
| Historical Analogue Model | Cosine similarity over an illustrative reference library while point-in-time comparison data is built. |
| Archetype and Research Queue Ranker | Rules group companies by archetype and rank them for further research. |
| Risk Gate Stack | Five deterministic gates assess whether a finding belongs in the research queue. |
| Timing and Network Intelligence | Rules combine timing and relationship signals. |

The [model catalogue](https://lyra.vivacityai.com.au/models) lists the data available to each part and its operating stage.

---

## ✨ What you get

- 🛰️ **Momentum radar** - every tracked stock scored 0-100 with a clear signal state (strong setup / building / near trigger / invalidated)
- 🧮 **Deterministic engine** - RSI, MACD, trend, volume and score are computed in code, never guessed by an AI
- 📊 **Dense command center** - overview, signal radar, per-ticker detail, alerts, and settings
- 💼 **Portfolio + watchlist overlays** - on-the-spot valuation and price-alert thresholds (-10 / -5 / +5 / +10%)
- 🔔 **Alerts on your channels** - strong setups and invalidations pushed to Telegram, Slack (your own webhook), WhatsApp, or web push (all opt-in)
- 🤖 **Optional AI co-pilot** - plain-English briefs and explanations, grounded strictly in the engine's numbers
- 🧪 **Demo-safe everywhere** - no backend? It runs on realistic sample data so you can explore instantly

<p align="center">
  <em>Alerts, where you live:</em><br /><br />
  <a href="./docs/walkthroughs/06-alerts-on-your-phone.md#step-3---telegram-works-today-the-recommended-phone-channel"><img src="https://img.shields.io/badge/Telegram-26A5E4?logo=telegram&logoColor=white" alt="Set up Telegram alerts" /></a>
  <a href="./docs/walkthroughs/06-alerts-on-your-phone.md#step-4---slack-your-own-webhook-2-minutes"><img src="https://img.shields.io/badge/Slack-4A154B?logo=slack&logoColor=white" alt="Set up Slack alerts" /></a>
  <a href="./docs/walkthroughs/06-alerts-on-your-phone.md#step-5---whatsapp-architecture-only---read-before-spending-time-here"><img src="https://img.shields.io/badge/WhatsApp-25D366?logo=whatsapp&logoColor=white" alt="WhatsApp alerts (architecture)" /></a>
  <a href="./docs/walkthroughs/06-alerts-on-your-phone.md#step-2---web-push-zero-phone-number-needed"><img src="https://img.shields.io/badge/Web_Push-1E63FF" alt="Set up Web Push alerts" /></a>
</p>

---

## 🔑 Hosted OpenAI beta. Optional BYOK.

The beta AI layer is wired for a server-side hosted OpenAI key so friends can test Lyra without pasting provider credentials. User keys are still supported and override the hosted key.

- **Hosted default** - set server-side `OPENAI_API_KEY` and new users default to OpenAI (`gpt-5.5`, configurable with `LYRA_HOSTED_OPENAI_MODEL`).
- **Bring your own key (BYOK)** - paste your own API key in **Settings -> AI**. It stays in this browser and is never stored by Lyra.
- **Bring your own model (BYOM)** - pick the exact model you want. Leave it blank for the provider default, or name any model your key can access.
- **Provider-agnostic gateway** - OpenAI, Anthropic, OpenRouter, Gemini, and xAI all route through one server-side gateway.

> The AI **explains**; the deterministic engine **decides**. The model is only ever given facts the engine already computed - it never invents a number and never gives buy/sell advice.

Every brief and explanation has a deterministic fallback, so the app still works if a model call fails.

---

## 🛠️ Three modes - use as much as you want

| Mode | What you need | What you get |
|------|---------------|--------------|
| 🎮 **Demo** | nothing | The full console on built-in sample data. Just `npm run dev`. |
| 📡 **Live** | Supabase + a market-data source | Real scanning twice an hour, your own tickers, portfolio + watchlist overlays. |
| 🤖 **AI** | `OPENAI_API_KEY` server-side, or a user's BYOK | Hosted beta chat/briefs plus optional user-selected models. |

Run **`npm run doctor`** anytime to see exactly what's configured, what's missing, and which mode you're in. 🩺

Copy [`.env.example`](./.env.example) to `.env.local` and fill in only what you need. See [`QUICKSTART.md`](./QUICKSTART.md) for the friendly walkthrough and [`SECURITY.md`](./SECURITY.md) for key-handling rules (never put a secret in a `NEXT_PUBLIC_*` variable).

---

## ⏱️ How long setup takes

Lyra installs in tiers - stop wherever you want. Times assume you already have Node 22.22+ (24 is what production runs), npm 10+, and git on the machine.

| Tier | You end up with | Fresh time |
|------|-----------------|------------|
| 🎮 **Demo** | The full console on built-in sample data, zero keys | **5-10 min** |
| 📡 **Live (local)** | Your own Supabase + real scanning twice an hour, still $0 | **+45-90 min** |
| ☁️ **Deployed** | Cloud always-on: Vercel/Coolify host + GitHub Actions scanner (twice an hour) | **+30-90 min** |

**In short:** seeing it run is about **5-10 minutes**; a real personal live instance is about **1 to 1.5 hours**; fully deployed and always-on is about **1.5 to 3 hours** (Vercel path - longer for a self-hosted Coolify box).

What tends to eat the time, and how the repo softens it:

- **Supabase schema is the biggest manual step** - apply the migrations in [`supabase/migrations/`](./supabase/migrations/) in numeric order in the SQL editor. This is most of the "live" time.
- **Silent auth trap:** a new Supabase project defaults its Site URL to `:3000`; Lyra runs on `:3042`, so the email-confirmation link fails until you set it to match.
- **The Python worker does not read `.env.local`** - run `set -a; source .env.local; set +a` before `npm run worker:scan`, or the scan runs green but writes nothing.
- **The first scan is slow** - yfinance pulls 180 days of hourly candles per symbol and occasionally rate-limits. A few minutes is normal.
- **`NEXT_PUBLIC_*` are build-time on Vercel/Coolify** - set them as build variables, not runtime, or the deploy silently runs in demo mode.

The [walkthroughs](./docs/walkthroughs/README.md) give a "you know it worked when" checkpoint plus a symptom-to-fix table after every step, and Claude Code users can run **`/setup`** to have an agent drive the whole thing. Full itemised costs: [`COSTS.md`](./COSTS.md).

---

## 🧰 Commands - the full set

Everything is an npm script; you never need to remember a raw command.

### Day to day

| Command | What it does |
|---|---|
| `npm install` | Install dependencies (also wires the git hooks) |
| `npm run dev -- -p 3042` | Run the dashboard locally at http://localhost:3042 (demo data if no keys) |
| `npm run doctor` | Diagnose your setup: which mode you're in, what's configured, what's missing |
| `npm run build` | Production build of the frontend |
| `npm run type-check` | TypeScript strict check (run before committing) |
| `npm run test` | Frontend unit tests (Vitest) |

### Scanner (live mode)

| Command | What it does |
|---|---|
| `npm run worker:scan` | Run the Python scanner once, right now (needs worker deps: `pip install -r requirements.txt`) |
| `npm run worker:test` | Run the Python worker test suite (pytest) |

### Content + releases (contributors)

| Command | What it does |
|---|---|
| `npm run content:build` | Compile `content/*.jsonl` into importable JSON (runs automatically before dev/build) |
| `npm run release` | Cut a release: syncs `package.json` + `CHANGELOG.md` from `src/lib/version.ts` |
| `npm run check:version` | The pre-push version guard, runnable by hand |

Step-by-step instructions for every stage - from first clone to your own deployed, alerting Lyra - live in the [walkthroughs](./docs/walkthroughs/README.md), and Claude Code users can just run **`/setup`**.

---

## 📡 Going live (optional)

1. **Supabase** - apply the migrations in [`supabase/migrations/`](./supabase/migrations/) in numeric order (the canonical schema - auth, RLS, scanner, trades), then run [`sql/_apply_all_scanner_schema.sql`](./sql/_apply_all_scanner_schema.sql) once (idempotent worker-schema reconciliation). Set `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` (read-only, frontend) and `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (worker only). Full guide: [go live with your own Supabase](./docs/walkthroughs/03-go-live-supabase.md).
2. **Scan** - `npm run worker:scan` runs the Python scanner once. The included GitHub Actions workflow at [`.github/workflows/hourly-stock-scanner.yml`](./.github/workflows/hourly-stock-scanner.yml) runs it twice an hour, at 17 and 47 past (add your secrets in the repo settings).
3. **Alerts** - add `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` to receive pushes, and/or paste your own Slack incoming-webhook URL in **Settings -> Notifications** (no server env needed - it persists per user).
4. **Host it** - free on Vercel, or self-host with Docker/Coolify: [deploy walkthrough](./docs/walkthroughs/04-deploy-your-own.md) + [Coolify runbook](./docs/runbooks/coolify-deploy.md). Verify any deploy with `/api/health` (returns the running version + mode). Costs: [`COSTS.md`](./COSTS.md).

---

## 🧱 Tech stack

- **Frontend:** Next.js 15, React 19, TypeScript, Tailwind CSS
- **Worker:** Python (pandas, yfinance, `ta`, Supabase client) + pytest
- **Data:** Supabase (Postgres) with row-level security; read-only on the frontend
- **Cache:** Upstash Redis over REST (optional) - a shared read-through cache across serverless instances; falls back to an in-process map when unset, so it is never required
- **AI:** provider/model-agnostic gateway in [`src/lib/ai/gateway.ts`](./src/lib/ai/gateway.ts)
- **Scheduler:** GitHub Actions (twice an hour, about every 30 minutes)
- **Alerts:** Telegram Bot API, Slack incoming webhooks, WhatsApp Cloud API, Web Push

## 🏗️ Architecture - what runs where

Lyra runs across three hosts, each doing what it is best at. **Vercel is not just the frontend** - it also runs the entire per-request API layer as serverless functions. The heavy, scheduled compute lives on GitHub Actions, and all shared state lives in Supabase.

```
┌──────────────────────────────────────────────────────────────────┐
│ You   ·   browser / installable PWA                              │
└────────────────────────────────┬─────────────────────────────────┘
                                 │ HTTPS
                                 ▼
┌──────────────────────────────────────────────────────────────────┐
│ VERCEL   ·   region iad1                 the per-request backend │
│                                                                  │
│   Next.js 15 frontend  ─►  37 serverless API routes              │
│       src/app/api/**/route.ts : auth, Supabase reads,            │
│       AI gateway, notifications, twin capture,                   │
│       per-symbol signal refresh                                  │
│                                                                  │
│   calls out  ─►  AI: OpenAI / Anthropic / OpenRouter / Gemini    │
│       notify: Telegram / Slack / WhatsApp / Web Push             │
│                                                                  │
│   Vercel cron  ─►  /api/ingestion/gov-awards  (daily 13:00)      │
└────────────────────────────────┬─────────────────────────────────┘
                                 │ reads state (anon)  ·  writes via API (service)
                                 ▼
┌──────────────────────────────────────────────────────────────────┐
│ SUPABASE   ·   Postgres + row-level security    the shared state │
│                                                                  │
│   Every table RLS-owned. The frontend reads with the anon        │
│   key; the scanner writes with the service key. Demo: none.      │
└────────────────────────────────┴─────────────────────────────────┘
                                 │ writes scan results
                                 │
┌────────────────────────────────┴─────────────────────────────────┐
│ GITHUB ACTIONS   ·   scheduled Python workers      the always-on │
│                                                                  │
│   hourly-stock-scanner.yml  ─►  Python scanner                   │
│       workers/stock_scanner/ : indicators, scoring,              │
│       overlays, alerts                                           │
│                                                                  │
│   nightly-maintenance.yml  ─►  horizon-2 workers,                │
│       outcomes, digests, notification sweep                      │
└────────────────────────────────┬─────────────────────────────────┘
                                 │ pulls OHLCV
                                 ▼
┌──────────────────────────────────────────────────────────────────┐
│ Market data   ·   yfinance / Finnhub                             │
└──────────────────────────────────────────────────────────────────┘
```

**In short:** Vercel serves the console and runs the 37 serverless API routes plus one light daily cron; GitHub Actions runs the always-on Python scanner and the nightly jobs; Supabase (Postgres + row-level security) is the shared state both tiers read and write. Demo mode needs none of it - it runs entirely on built-in sample data.

---

## 🧮 Deterministic engine vs AI - a hard boundary

Lyra is deterministic-first by design. **Every number, score, and decision is computed in code** - the same inputs always produce the same output, with no model in the loop. The AI layer is **optional and additive**: it phrases what the engine already decided in plain English. It is never allowed to compute, override, or invent.

| The deterministic engine (always on) | The AI layer (optional) |
|---|---|
| RSI, MACD, moving averages, volume ratios | Plain-English explanation of a signal |
| The 0-100 score and every component | Daily briefs and chat answers |
| Signal lifecycle and action state | Layout choice for GenUI views |
| Portfolio, watchlist, and alert thresholds | Framing tuned to your risk posture |
| Runs with zero keys (demo and live) | Needs a hosted key or your BYOK |
| The source of every fact | Given those facts, never the market |

**How they work together:** the engine runs first and owns the truth. When you ask for an explanation, the AI is handed *only the facts the engine already computed* - never raw market data, never a blank prompt - and its output passes a fabrication-and-advice guard (`guardProse`) before you see it. If the model is unconfigured, fails, or returns something the guard rejects, the console falls back to a deterministic view built from the same numbers. **The app is fully usable with no AI at all.**

```mermaid
flowchart TD
    U(["You ask in plain English"]) --> R["AI routes on Vercel<br/>src/app/api/ai/*"]
    ENG["Deterministic engine<br/>RSI · MACD · score · lifecycle"] -->|"computed facts, never guesses"| R
    R --> GW{"Provider-agnostic<br/>AI gateway"}
    KEY["Hosted OPENAI_API_KEY<br/>or your BYOK"] -. credentials .-> GW
    GW -->|"prompt = engine facts only"| M["Model<br/>OpenAI / Anthropic / OpenRouter / Gemini / xAI"]
    M --> GRD{"guardProse<br/>fabrication + advice guard"}
    GRD -->|"passes"| OUT(["Grounded explanation in the console"])
    GRD -->|"blocked, or model error"| FB["Deterministic fallback<br/>engine numbers, no AI"]
    FB --> OUT
```

> **AI explains; the engine decides.** The model never invents a number and never tells you what to buy or sell - that is what keeps Lyra research, not advice.

---

## 🛡️ How this repo stays honest

Lyra is maintained largely by AI agents, so the repo carries its own enforcement layer: deterministic gates that fail loudly ([HARNESS.md](./HARNESS.md)), a skill-chain ownership map ([SKILL-CHAIN.md](./SKILL-CHAIN.md)), and CI + pre-push hooks that make the rules non-optional. A few hard-won principles shape all of it:

- **A green must be able to go red.** Every gate exists because a green build once concealed a real failure - workers that failed nightly for months under `|| echo "(non-fatal)"`, migrations unapplied since 018 while a playbook politely said to check. Best-effort never means invisible, and a check that silently skips is the same lie as a check that always passes.
- **Every surface without a deterministic check is probably hiding rot.** Each new gate found real bugs on its first run: migrations-from-zero found nine schema fossils, deploy-smoke was born from six live-only bugs behind green CI.
- **One pipeline, whatever the mode.** Demo mode runs the whole product keyless, which means every forked demo/live code path is a bug waiting for a refactor. Paths stay shared; mode only changes inputs and sinks.
- **No silent caps.** Any limit over growing data must announce when it fills, and unbounded tables get retention - a cap nothing can notice is a green that cannot go red.
- **The version counter is shared state.** Multiple agent sessions can ship from one tree, so the version gate enforces that a moved version moves _up_ vs origin/main - a release can never regress the app version on a green push.

The full gate table, the layer map, and the incident-by-incident lessons live in [HARNESS.md](./HARNESS.md) - also rendered interactively at [`/harness-map.html`](https://vai-lyra-stock-tracker.vercel.app/harness-map.html).

---

## 📁 Project structure

```
src/app/                  Next.js pages (overview, radar, ticker, alerts, settings)
src/components/           Dashboard + analytics components
src/lib/                  Fetch helpers, demo data, env validation, AI gateway, Pine export
contracts/notifications/  JSON contracts for the AI notification layer
workers/stock_scanner/    Python scanner (indicators, scoring, overlays, alerts)
sql/                      Supabase schema + seed
tests/                    Worker tests
docs/walkthroughs/        Clone-to-live walkthroughs (start here to replicate)
docs/runbooks/            Deploy + operations runbooks (Coolify, kill switch, ...)
docs/                     Architecture, AI engine plan, production hardening
.claude/commands/         /setup - agent playbook for Claude Code users
Dockerfile                Self-hosting image (Coolify/Docker); Vercel ignores it
COSTS.md                  Every service in the stack, priced
```

---

## 🧬 On the roadmap - your Digital Trading Twin

A **digital trading twin** is a private, per-user model of *what you pay attention to, how you weigh risk, and which setups you actually act on* - learned quietly from how you use Lyra. It does two things: it **reflects your own habits back to you** (are you catching names early or chasing them late? do you size up right after a loss?), and it lets Lyra **compose the screen for you** instead of for everyone. Down the line, a twin becomes portable - a new user could be *onboarded into* an existing twin (your own across devices, or a mentor's) as a starting posture rather than a blank slate.

It stays strictly inside Lyra's contract: the twin is a **preference and attention model, never a decision model.** It learns *where you look*, never "what to buy"; it never places an order and never gives advice. The deterministic engine still owns every number and every decision - the twin only decides what to show you first and how to frame it for your risk posture, and it ships with an **anti-bubble guarantee** (personalisation may raise attention but may never lower the visibility of risk or disconfirming evidence).

📄 **Full pitch:** [`docs/strategy/2026-07-16-digital-trading-twin.md`](docs/strategy/2026-07-16-digital-trading-twin.md) - concept, what it learns, the onboarding-into-a-twin future, the architecture that keeps the contract, a phased roadmap, and an honest "what would make us not build this."

---

## 🗂️ Build history - features per build

Every shipped build and its headline feature, newest first. This table is **generated straight from [`src/lib/version.ts`](src/lib/version.ts)** (the single version source of truth) on every build, so it can never drift from what actually shipped. The full highlights for each build live in [`CHANGELOG.md`](CHANGELOG.md) and in-app at `/whats-new`.

<!-- BUILD-HISTORY:START (generated from src/lib/version.ts by scripts/build-content.mjs - do not edit by hand) -->
```text
BUILD    DATE        FEATURE THEME
-------  ----------  ----------------------------------------------------------------------
0.321.0  2026-12-14  Reliable touch targets for switches
0.317.0  2026-12-14  Move alerts reach 20%
0.310.0  2026-12-13  More building blocks: switches, fields and sheets
0.309.0  2026-12-13  The building blocks for simpler screens
0.303.0  2026-12-13  Next steps under each answer, chosen for you
0.302.0  2026-12-13  Chat answers stay inside their box
0.300.0  2026-12-13  New sentences start new lines, beginning with four notices
0.296.0  2026-12-13  Company logos are back
0.295.0  2026-12-13  No Simple and Full switch in Explore
0.290.0  2026-12-13  No AI trial: AI stays free for every account
0.281.0  2026-12-13  Fewer wrong names and counts
0.280.0  2026-12-13  The read-only demo opens the app, and a week of small faults is fixed
0.279.0  2026-12-13  Solo's Ask Lyra names the same strong setups as Updates
0.278.0  2026-12-13  The second AI judge is checked too
0.277.0  2026-12-13  Every app AI call counted: which model, how fast, what happened
0.275.0  2026-12-13  The paid AI workers run only when the switch says paid
0.274.0  2026-12-13  The briefing check catches a share-price forecast with a number in it
0.273.0  2026-12-13  Plain answers on buy or sell, and ASX buys from chat
0.272.0  2026-12-13  The Langfuse check says why it failed
0.270.0  2026-12-13  Every screen says the same about your holdings
0.269.0  2026-12-13  The free writers report every model call to Langfuse
0.267.0  2026-12-13  The free read and briefing ask Groq first, and every evening is scored
0.266.0  2026-12-13  Groundwork for a tuned free writer
0.265.0  2026-12-13  IPOs: no profit figures is not zero
0.264.0  2026-12-13  Every AI answer in the app is now on the record in Langfuse
0.263.0  2026-12-13  The nightly AI writers can report how each call went
0.261.0  2026-12-13  One switch for who answers each AI feature, open models by default
0.260.0  2026-12-13  The AI checks run on every change, and the guardrails are locked
0.259.0  2026-12-13  The free AI models are now graded on what a reader needs
0.258.0  2026-12-13  Mutes on your message log, and a digest that says who it reached
0.257.0  2026-12-13  Currencies, price dates and counts read true
0.256.0  2026-12-13  The weekly stock list writes again, and worker reads count every row
0.255.0  2026-12-13  The Apple system typeface, and light by default
0.254.0  2026-12-13  Real filings, insider trades and news that names the right company
0.253.0  2026-12-13  Every free-model call is on the record
0.252.0  2026-12-13  A calmer phone bar and Simple screens that show what moved
0.251.0  2026-12-13  The chat guard stops plain trade instructions and lets refusals through
0.250.0  2026-12-13  Plainer pages for someone new
0.249.0  2026-12-13  The content review runs on free models
0.248.0  2026-12-13  Livelier free reads and briefing items
0.245.0  2026-12-13  A weekly test of the free AI models on every app prompt
0.244.0  2026-12-13  More of the AI writing on free open models
0.243.0  2026-12-13  Clearer score dates and fewer duplicate actions
0.242.0  2026-12-13  Bounded world-event source discovery
0.241.0  2026-12-13  Consistent held shares and grouped research sources
0.240.0  2026-12-13  Readable, sortable tables across research and account screens
0.239.0  2026-12-13  Persist the signed ASX listing directory
0.238.0  2026-12-13  Sourced signal figures and sortable tables
0.237.0  2026-12-13  Steady, readable setup actions
0.236.0  2026-12-13  Corroborated world events and clearer Trade Plan inputs
0.235.0  2026-12-13  Touchable Briefing sources and a sourced ticker MACD
0.234.0  2026-12-13  Same-run scan coverage and one plain glossary
0.233.0  2026-12-13  Solo setup skips unavailable alerts and phone forms read clearly
0.232.0  2026-12-13  Your names first, sourced RSI, and clearer Watchlist and Today
0.231.0  2026-12-13  Price chart first and clearer Radar action words
0.230.0  2026-12-13  Steadier setup questions on desktop
0.229.0  2026-12-13  Clearer Radar filters and safer holding plan ranges
0.228.0  2026-12-13  Readable trade log, sourced Market Story and honest first views
0.227.0  2026-12-13  Price session dates follow the price bar
0.226.0  2026-12-13  Clearer source notes and tables that keep actions visible
0.225.0  2026-12-13  Keep provenance on derived research figures
0.224.0  2026-12-13  Confirmed trade fills and clearer currency amounts
0.223.0  2026-12-13  Clearer briefing, sample marks and navigation
0.222.0  2026-12-13  Clearer research, setup and calculation readings
0.221.0  2026-12-13  Clearer controls and valid calculation inputs
0.220.0  2026-12-13  Clearer first visits, guidance and account controls
0.219.0  2026-12-13  Keep the latest news and its ticker tags together
0.218.0  2026-12-13  Reliable numeric drafts and clearer source coverage
0.217.0  2026-12-13  Clearer saved figures, sessions and source context
0.216.0  2026-12-13  Alert and trade input validation and scan schedule guidance
0.215.0  2026-12-12  Ticker price history and card recovery
0.214.0  2026-12-12  Clearer watch alerts and ticker bar units
0.213.0  2026-12-12  Watchlist edits, holding validation and setup counts
0.212.0  2026-12-12  Watchlist reads, reader days, book recovery and clearer setup
0.211.0  2026-12-11  Saved Briefing choices and clearer Trade log answers
0.210.0  2026-12-11  Today totals agree, workers read every page, and explanations are clearer
0.209.0  2026-12-11  Prices with sources, tables that fit, and clearer account pages
0.208.0  2026-12-11  Train 52: 44px touch targets, plainer onboarding and welcome, company figures with sources, RSI boxes that refuse bad numbers, and more
0.207.0  2026-12-11  Train 51: the price tile says which session, replay for Strategy and Markets, dividends read stored rows first, and more
0.206.0  2026-12-11  Train 50: one data-source wording, honest scan cadence, a calmer Home, and small fixes
0.205.0  2026-12-11  Train 49: source lines on the radar pages, 12px chart labels, dark-mode subscribe page
0.204.0  2026-12-11  Train 48: one book total on every surface, 44px links, honest live-trading wording
0.203.0  2026-12-11  Train 47: undo for a removed holding, quiet logo 404s, 44px links, small honesty fixes
0.202.0  2026-12-11  Train 46: a plain portfolio first view, one-step setup links, story counts, contrast and wording fixes
0.201.0  2026-12-11  Train 45: prices say when they were read, a plain radar first view, charts and Home fixes
0.200.0  2026-12-11  Train 44: Welcome follows dark mode, plain watchlist columns, plan any ticker
0.199.0  2026-12-11  Train 43: self-hosted logos, an empty book said once, themed learning path, a CI gate for conflict markers
0.198.0  2026-12-11  Train 42: awards show live rows only, readable buttons and contrast, company-size radar order, a quick search on unscored names
0.197.0  2026-12-11  Train 41: the nightly digest runs again, a shorter tour, one Solo chip
0.196.0  2026-12-11  Train 40: prices say when they were read, a running scan is flagged, a shorter tour
0.195.0  2026-12-11  Train 39: all seven Change my setup rows, watchlist and nav fixes, honest wording, three-item Home lists
0.194.0  2026-12-11  Train 38: a true privacy line, honest provenance, stored-scan wording, open models first
0.193.0  2026-12-11  Train 37: one total across currencies, a Today page, readable buttons and tips, data honesty
0.192.0  2026-12-11  Train 36: setup that only adds, labelled sign-in, honest figures, GMT days, phone and theme fixes
0.191.0  2026-12-11  Train 35: setup that never replaces what you saved, a truthful privacy page, readable examples, phone fixes
0.190.0  2026-12-11  Train 34: tables that fit, a simpler Radar and Portfolio on a phone, split-day levels, honest Ask Lyra
0.189.0  2026-12-11  Train 33: one write per exchange day, honest Solo charts, plain words, a market story, chat trades
0.188.0  2026-12-11  Train 32: your own today, phone fixes, a shared Source link
0.187.0  2026-12-11  Train 31: setup you can change, keyboard access, a simpler Explore menu, clearer trade screens
0.186.0  2026-12-11  Train 30: filings in the right units, a link to every news source, honest signed-out screens, phone screens you can read
0.185.0  2026-12-11  Train 29: a source on every row, a stricter market story, your own yesterday
0.184.0  2026-12-11  Train 28: your own day everywhere, honest chat, typed calculators, safer Solo
0.183.0  2026-12-10  Train 27: your own day, a reference stock list, marked samples, honest reads
0.182.0  2026-12-10  Train 26: SEC 13F filings, stock-only regime, level alert switch, one-a-day reads
0.181.27  2026-12-10  Investor Radar now reads the SEC filings
0.181.0  2026-12-10  Train 25: ticker pages lead with the score, honest alert and scan wording
0.180.0  2026-12-10  Train 24: honest simulation, split and price figures, readable chips
0.179.0  2026-12-10  Train 23: honest messages, send results, phone sizes and paper figures
0.178.49  2026-12-10  Setup steps show one idea at a readable size on a phone
0.178.0  2026-12-10  Train 22: RBA alert, share-split levels, safer Telegram connect, honest load states
0.177.0  2026-12-10  Share splits reach your price levels; no setup events without an account; tiles fit a phone
0.176.0  2026-12-07  Share splits counted in chat and marked where unchecked
0.175.6  2026-12-07  Without an account, a save stays on your device
0.175.5  2026-12-07  No position size notice from an unchecked share count
0.175.4  2026-12-07  No false loss while share splits are loading
0.175.3  2026-12-07  A trade has to start the sentence
0.175.2  2026-12-07  A question or a price is no longer logged as a trade
0.175.1  2026-12-07  The Solo trade log says what it sends
0.175.0  2026-12-07  Setup and tour name real coverage
0.174.4  2026-12-07  Two small readability fixes on a phone
0.174.3  2026-12-07  Chat keeps your logged trades from the AI unless you choose
0.174.2  2026-12-07  Editing a holding with no cost no longer fills in a zero
0.174.1  2026-12-07  Messages no longer show a gain for a holding with no cost saved
0.174.0  2026-12-07  A holding with no cost saved shows no gain
0.173.3  2026-12-07  One Solo sentence across setup
0.173.2  2026-12-07  Solo setup lists no sectors
0.173.1  2026-12-07  Setup names sectors only once read
0.173.0  2026-12-07  The home tiles no longer say you have no holdings when none has a price
0.172.9  2026-12-07  The scanned dot follows the real scan
0.172.8  2026-12-07  Solo setup no longer mentions scanning
0.172.7  2026-12-07  Setup welcome says what is scanned
0.172.6  2026-12-07  Setup names the sectors it scans
0.172.5  2026-12-07  The Live Bot summary labels show in full on a phone
0.172.4  2026-12-07  Warnings on the Live Bot page are easier to read
0.172.3  2026-12-07  The Signals list says ago once
0.172.2  2026-12-07  Times that read as ago no longer break the first load
0.172.1  2026-12-07  /forget says all that it does
0.172.0  2026-12-07  /forget deletes an ended briefing sign-up
0.171.8  2026-12-07  Long market names show in full
0.171.7  2026-12-07  Clearer rank numbers on the Models page
0.171.6  2026-12-07  The setup summary states real coverage
0.171.5  2026-12-07  STOP says what stays in the circle
0.171.4  2026-12-07  A failed STOP only says what was saved
0.171.3  2026-12-07  No price for a name Lyra no longer covers
0.171.2  2026-12-07  Your own lists no longer load ticker pages in advance
0.171.1  2026-12-07  The trade journal keeps tickers out of web addresses
0.171.0  2026-12-07  Dividends for your holdings, and splits no longer read as losses
0.170.5  2026-12-07  Your thumbs on circle reads are in the download
0.170.4  2026-12-07  What Lyra knows lists your Telegram circle and signed-out sign-ups
0.170.3  2026-12-07  Red, violet and the sign-in button are easier to read
0.170.2  2026-12-07  The linked record can be downloaded, and ends when a subscription does
0.170.1  2026-12-07  Lyra is in pilot beside every count of names
0.170.0  2026-12-07  Telegram connects with the Connect Telegram button only
0.169.8  2026-12-07  Setup sector figures are clearer in the dark theme
0.169.7  2026-12-07  The Solo updates page says Lyra is in pilot
0.169.6  2026-12-07  Alerts say what was measured
0.169.2  2026-12-07  Setup sector tiles can be read in the light theme
0.169.1  2026-12-07  The news wire says when part of it could not be read
0.169.0  2026-12-07  Main buttons are easier to read in the dark theme
0.168.15  2026-12-07  Your download and account deletion use confirmed details only
0.168.14  2026-12-07  Setup sector tiles add up to the names scanned
0.168.13  2026-12-07  An empty wire no longer says Live
0.168.12  2026-12-07  The empty wire in Solo says what is true
0.168.11  2026-12-07  Buttons you tap are the full size
0.168.10  2026-12-07  Long theme names show in full
0.168.9  2026-12-07  By theme says what Solo can show
0.168.8  2026-12-07  Fewer made-up counts get past the read check
0.168.7  2026-12-07  STOP from an operator chat says what still arrives
0.168.6  2026-12-07  A setting STOP could not save is now recorded
0.168.5  2026-12-07  The circle database copy keeps your choices
0.168.4  2026-12-07  A failed circle delete now says so
0.168.3  2026-12-07  The account menu keeps your snooze too
0.168.2  2026-12-07  The Models page is readable in the light theme
0.168.1  2026-12-07  No instructions to trade outside your own account
0.168.0  2026-12-07  Action cards state facts
0.167.10  2026-12-07  What Lyra knows now lists everything kept
0.167.9  2026-12-07  The privacy page describes the linked record
0.167.8  2026-12-07  A made-up count written in words is dropped too
0.167.7  2026-12-07  The portfolio page no longer scrolls sideways
0.167.6  2026-12-07  Choosing an alert mode keeps your snooze
0.167.4  2026-12-07  STOP tells the truth, and quiet hours cover the last direct alert
0.167.3  2026-12-07  Telegram commands say when your account could not be read
0.167.2  2026-12-07  A read that fails is said to have failed
0.167.1  2026-12-07  Muting a name keeps your earlier mutes
0.167.0  2026-12-07  Quiet hours and message buttons, tidied
0.166.32  2026-12-07  A tidier message schedule screen
0.166.31  2026-12-07  Chat says when a price was read
0.166.30  2026-12-07  No stored Quality score when a figure is missing
0.166.29  2026-12-07  The written reads state no fixed number of names
0.166.28  2026-12-07  Setup examples say they are examples
0.166.27  2026-12-07  Screens stop promising a nightly job, and weights show again
0.166.26  2026-12-07  The privacy page says who can read your notes
0.166.25  2026-12-07  The phone browser bar matches the theme
0.166.24  2026-12-07  One failed lookup no longer stops other notices
0.166.23  2026-12-07  Setup states the live number of names
0.166.22  2026-12-07  The same buttons under every scheduled message
0.166.21  2026-12-07  Your messages know your book
0.166.20  2026-12-07  A snooze stays a snooze
0.166.19  2026-12-07  Chat never calls your buy price a current price
0.166.18  2026-12-07  Chat no longer adds Australian and US dollars together
0.166.17  2026-12-07  Sign-up no longer saves everyday words as holdings
0.166.16  2026-12-07  Signals link to how past ones turned out
0.166.15  2026-12-07  A short navigation you can turn on
0.166.14  2026-12-07  The stored Quality score matches the one on screen
0.166.13  2026-12-07  The Quality figure states its real range
0.166.12  2026-12-07  Portfolio cost and the track record fit a phone
0.166.11  2026-12-07  Watch rule fields stay on screen
0.166.10  2026-12-07  A level alert says when you set the level
0.166.9  2026-12-07  Setup moves on to the next question
0.166.8  2026-12-07  Take a look: what happened to your names
0.166.7  2026-12-07  One check-in about what is useful
0.166.6  2026-12-07  Your reads pick up what you keep asking about
0.166.5  2026-12-07  Screens that state coverage say Lyra is in pilot
0.166.4  2026-12-07  Names you add yourself are now scored
0.166.3  2026-12-07  WhatsApp templates made ready, not switched on
0.166.1  2026-12-07  Your data export holds everything again
0.166.0  2026-12-07  A broker file with no dates still imports
0.165.21  2026-12-07  Fundamentals no longer calls a slow read a failed one
0.165.20  2026-12-07  Your morning days, on what Lyra knows about you
0.165.19  2026-12-07  Messages: what Lyra sent you, and why
0.165.18  2026-12-07  See what Lyra knows about you, and correct or clear it
0.165.17  2026-12-07  Quiet hours are read the way you set them
0.165.16  2026-12-07  The index comparison names its source and date
0.165.15  2026-12-07  Edit your holdings on a phone, one question at a time
0.165.14  2026-12-07  Earnings notices stay when the evening update is off
0.165.13  2026-12-07  Small labels at 12px
0.165.12  2026-12-07  Holdings open on your plan
0.165.11  2026-12-07  The morning slot covers Saturday
0.165.10  2026-12-07  A stock split no longer reads as a fall
0.165.9  2026-12-07  Groundwork for a record of what Lyra sent you and why
0.165.8  2026-12-07  Choose your alert mode where you set up messages
0.165.7  2026-12-07  Groundwork: circle members can live in the database
0.165.6  2026-12-07  Groundwork: one record for each person
0.165.4  2026-12-07  The privacy page shows when it really changed
0.165.3  2026-12-07  The privacy page names your holding and trade notes
0.165.1  2026-12-07  The feedback question no longer covers the phone menu
0.165.0  2026-12-07  Subscribe says what is true today
0.164.9  2026-12-07  Two notes that now say what is true
0.164.8  2026-12-07  Who has sat the messaging exam
0.164.7  2026-12-07  A send queue so a scheduled message goes once, and a missed one shows
0.164.6  2026-12-07  A test account that checks scheduled messages arrive
0.164.5  2026-12-07  A short update morning and evening, with one fact about how markets work
0.164.4  2026-12-07  A morning guide for your own holdings, and tonight's events for your names
0.164.3  2026-12-07  Appearance text matches the themes
0.164.2  2026-12-07  Memory you control
0.164.1  2026-12-07  The prediction engine says it is not switched on
0.164.0  2026-12-07  Levels: no promise Lyra cannot keep
0.163.9  2026-12-07  A decision journal on the Trade Log
0.163.8  2026-12-07  Deleting your account now reaches every store
0.163.7  2026-12-07  Harder examples for anything that writes your messages
0.163.6  2026-12-07  Telegram /when says your own quiet hours
0.163.5  2026-12-07  Lyra asks before it assumes
0.163.4  2026-12-07  Ready to score a local model
0.163.3  2026-12-07  Fundamentals are real company filings
0.163.2  2026-12-07  The first two steps of recommendations
0.163.1  2026-12-07  A day change figure for the portfolio
0.163.0  2026-12-07  Groundwork for market-move warnings (switched off)
0.162.8  2026-12-07  Chat shows your money in your currency
0.162.7  2026-12-07  Finish signing up inside Telegram
0.162.6  2026-12-07  Where you stand against your goal, in the weekly and monthly review
0.162.5  2026-12-07  Solo has its own market read
0.162.4  2026-12-07  The world board groups names by theme
0.162.2  2026-12-07  Groundwork: your account summary for messages
0.162.1  2026-12-07  A weekend move says which days it covers
0.162.0  2026-12-07  One loop report a Friday
0.161.4  2026-12-07  The weekly message report is off until switched on
0.161.3  2026-12-07  Your portfolio total comes first
0.161.2  2026-12-07  Emerging winners loads without a page error
0.161.1  2026-12-07  The track record says how old it is
0.161.0  2026-12-07  Your portfolio as a whole
0.160.9  2026-12-07  Readable chart labels and a taller switch on phones
0.160.8  2026-12-07  Settings and trade log read as cards on a phone
0.160.6  2026-12-07  Lyra opens in light, with dark one tap away
0.160.5  2026-12-07  On a phone, your five daily screens are one tap away
0.160.4  2026-12-07  Adding a name or a holding is shorter on a phone
0.160.3  2026-12-07  A plan for each holding
0.160.2  2026-12-07  Synced pages stop promising a nightly job
0.160.1  2026-12-07  Bigger reading text and buttons on phones, on every page
0.160.0  2026-12-07  Wider world feed
0.159.7  2026-12-07  Ask Lyra in Telegram about your levels, your goal and your week
0.159.6  2026-12-07  Pick when you hear from Lyra
0.159.4  2026-12-07  Chat answers from your own account summary
0.159.3  2026-12-07  Fewer messages, and your own levels reported in your words
0.159.2  2026-12-07  A weekly report on how messages are doing
0.159.1  2026-12-07  Every writer sits the same message exam
0.159.0  2026-12-07  Lyra counts what it sends, and its messaging exam covers every kind of message
0.158.0  2026-12-07  A command menu in Telegram, and the same buttons under every circle read
0.157.0  2026-12-07  Tick the company sizes you care about when you set up
0.156.0  2026-12-07  Set up what you follow inside Telegram, and ask Lyra to cover more
0.155.0  2026-12-07  A free evening briefing: news pages Lyra opens itself, written by an open model, your names first
0.154.1  2026-12-07  Import your holdings from a broker file
0.154.0  2026-12-07  Groundwork for importing your holdings from a broker file
0.153.13  2026-12-07  Solo shows only what it knows
0.153.12  2026-12-07  Easier to tap on a phone: small caps, themes and the radar
0.153.11  2026-12-07  A link from an update takes you to that screen, even if you have to sign in first
0.153.10  2026-12-07  Solo ticker pages say what they know
0.153.9  2026-12-07  A page left open through an update reloads itself
0.153.8  2026-12-07  Telegram updates open the right screen in Lyra
0.153.7  2026-12-07  When news, market or economy figures cannot be loaded, Lyra says so instead of showing examples
0.153.6  2026-12-07  Hand-written research says so at the top
0.153.5  2026-12-07  Solo setup ticks off, and says what its buttons do
0.153.4  2026-12-07  Setup no longer answers questions for you
0.153.3  2026-12-07  Groundwork: one summary of each reader
0.153.2  2026-12-07  A safe way to clear old scan data
0.153.1  2026-12-07  Robotics, quantum, AI, cybersecurity and chips, worldwide
0.153.0  2026-12-07  More of Europe and Asia on the world board
0.149.13  2026-12-07  Plan sizes in your currency, no advice to rebalance, no prices for retired tickers
0.149.9  2026-12-07  Retired companies show no price, and Solo says when prices were read
0.149.8  2026-12-07  The track record measures every setup, not just the oldest thousand
0.149.7  2026-12-07  Answering one setup question no longer overwrites the rest of your setup
0.149.6  2026-12-07  No alert offers without an account, old records say how old they are, and two phone pages fit
0.149.4  2026-12-07  The free AI pool says when it runs out
0.149.3  2026-12-07  Money totals that add up, live prices for every name you hold without an account, and no demo listings
0.149.2  2026-12-07  Ask Lyra what it alerted you to, and see real AI usage
0.149.1  2026-12-07  Every AI feature now has a test of its answers, and open models can be scored against it
0.149.0  2026-12-07  One door for every AI call: each one versioned, checked before you see it and recorded
0.148.1  2026-12-07  A backend you can rely on: a scan that sees nothing says so, your alerts only ever go to you, and the rate-decision dates run into 2028
0.148.0  2026-12-07  Honest states: no sample data passed off as yours, saves that say when they failed, and prices for names outside the scan
0.146.0  2026-12-07  Easier to read on every screen, and the calculators now show the right answer
0.144.0  2026-11-19  Lyra on Telegram for a few invited friends: ask anything privately, a world read twice a day, feedback straight to the owners
0.143.0  2026-11-18  Australia's economy, read as a whole: what growth, living standards, jobs and inflation mean together
0.142.0  2026-11-18  Free market updates with no account and no paid key, and Fusion Energy joins the themes
0.141.0  2026-11-07  The market read is checked for what its figures mean, and the bake-off finds the small model that got them right
0.140.0  2026-11-07  Ask Lyra is free for everyone: open-source models answer, no key and no sign-in needed
0.139.0  2026-11-06  Groundwork for free AI: an open-source writer, a bake-off to choose it, and stricter checks on what any model writes
0.138.2  2026-10-13  The morning guide tells a closing quote from a preliminary one by the session's own close
0.138.1  2026-10-13  Quotes taken right after the US close are dated to the right session and marked preliminary
0.138.0  2026-10-13  A morning guide before the market opens, and an evening briefing in short bites with a fun fact
0.137.0  2026-10-13  Every message on the record, a 👍 / 👎 under each one, and a nightly review of what was sent
0.136.0  2026-10-09  The AI briefing gets a spine: the app's themes, four standing desks, and topics to match
0.135.0  2026-10-09  The daily read calls out groups, threads them to your book, and drops the scoreboard
0.134.1  2026-10-08  The subscribe page footer no longer puts a gap before its full stop
0.134.0  2026-10-08  Subscribe to the evening AI briefing with one link - Telegram or email, no account
0.133.1  2026-10-08  A night the AI briefing could not run no longer counts as done
0.133.0  2026-10-07  The AI briefing: what moved in AI for investors, every evening, checked against its sources
0.132.3  2026-10-07  The read is now daily, at 8pm, and laid out to be scanned on a phone
0.132.2  2026-10-06  The hourly read: every completed hour of the US tech session, explained on your phone
0.132.1  2026-10-05  Hotfix: the dashboard was showing sample data to everyone for about half an hour
0.132.0  2026-10-05  The plumbing audit: faster pages, a scanner that cannot starve the database, and alarms that actually ring
0.131.0  2026-09-09  Simple view - a calm front door, and setup that waits until you have looked around
0.130.0  2026-08-14  The final sweep: all 35 remaining audit findings closed
0.129.1  2026-08-14  Sample headlines no longer ship in the live page source at all
0.129.0  2026-08-14  The re-audit verdict: every fix verified holding, and the three leaks it found are dead
0.128.0  2026-08-14  Honesty audit closed out: the last 12 findings patched, none deferred
0.127.0  2026-08-11  The honesty audit: every fabricated visual in the app, found and removed
0.126.0  2026-08-11  The ticker page stops faking history and shows the real decision
0.125.0  2026-08-05  A light theme, app-wide - dark stays the default
0.124.1  2026-08-03  Bulk insider ingestion passes its acceptance gate
0.124.0  2026-08-03  The build path, and the ingestion that makes it possible
0.123.1  2026-08-03  The audit corrects the release: "first ever" was false
0.123.0  2026-08-03  Generation 3: the system refuses its best-ever number
0.122.0  2026-08-03  The verdict comes into the app: run a model, see whether it actually predicts success
0.121.0  2026-08-03  The government domain lights up: federal contract flow, point-in-time honest
0.120.1  2026-08-03  The threshold sweep lands: the model knows quality, not touches
0.120.0  2026-08-02  The convergence completes: one visual language across the entire app
0.119.0  2026-08-02  The convergence, round one: most of the app now speaks the Model Lab language
0.118.0  2026-08-02  The Model Lab becomes the design north star, and the design system becomes law
0.117.0  2026-08-02  The volatility null: the right chance bar arrives, and Accuracy is regraded under it
0.116.0  2026-08-02  The cross-generation paired test exists before generation 3 needs it
0.115.1  2026-08-02  Backfill at the ceiling
0.115.0  2026-08-02  Tuning under discipline: a pre-committed sweep picks the gen-3 challenger config
0.114.0  2026-08-02  The evidence sprint: first estimator bake-off, calibration measured to its edges
0.113.0  2026-08-02  Valid statistics for the fight: paired tests, weak calibration, an attempt ledger
0.112.0  2026-08-02  Model evaluation operationalized: generation vs generation, forever
0.111.0  2026-08-01  The estimator seam is real: a nonlinear challenger family joins the lifecycle
0.110.0  2026-08-01  Evidence in the product, three dark domains lit, and the live loop finally closes
0.109.0  2026-08-01  The models face real history - and the one trained on real outcomes takes the champion seat
0.108.0  2026-08-01  Plain English: the "Shadow-live" badge is now "Beta"
0.107.0  2026-08-01  Global ingestion - the dynamic pool goes multi-market, small caps to mega caps, still $0/mo
0.106.0  2026-08-01  Coverage-honesty fixes from an adversarial audit - a data gap never reads as a low value
0.105.0  2026-08-01  Real SEC EDGAR fundamentals - the first deep-data domain, built without faking it
0.104.0  2026-08-01  Model Lab depth - more outcomes, inspectable step logs, a fuller board, and the small-cap universe made real
0.103.0  2026-08-01  Model Lab gains its visual half - see the data go in, read the results come out
0.102.0  2026-08-01  The Emerging Winner engine now scans the real SEC-listed universe with real fundamentals
0.101.0  2026-08-01  Model Lab made minimal - clean selectors, a collapsed catalogue, and every vertical on
0.100.0  2026-08-01  The Models page is now Model Lab - choose the question, watch it run, inspect why
0.99.0   2026-08-01  Run a model - pick an outcome, narrow the market, and rank your tracked universe
0.98.0   2026-07-31  Emerging Winners is now list-first, plain-English, and honest about what it is
0.97.0   2026-07-31  The signal detail view now has the chart in it - inspect a setup without leaving the drawer
0.96.0   2026-07-31  AI-written answers are now labelled as AI-generated, everywhere the AI writes
0.95.0   2026-07-31  The winner label learns from the evidence: durable-emergence definition, honest domain provenance
0.94.0   2026-07-31  The Emerging Winner model gets honest: leak-proof validation, per-cohort scoring, a floor gate, and a truthful headline
0.93.0   2026-07-31  The Emerging Winner model earns its way: a full training + deployment + monitoring lifecycle
0.92.0   2026-07-31  The modelling stack steps into the light: intro scene, landing section, README gallery
0.91.0   2026-07-30  A Models page: every model in Lyra, with its honest status, in one place
0.90.0   2026-07-29  The Emerging Winner Engine goes shadow-live: a research queue for small caps that resemble past winners
0.89.0   2026-07-28  Audit remediation wave 7: the last three verticals cleared - save safety, gate self-checks, and a fully accessible landing
0.88.0   2026-07-28  Audit remediation wave 6: the onboarding flow logic is pinned, and the quality gates now guard themselves
0.87.0   2026-07-28  Audit remediation wave 5: the radar is honest about its timeframe, and the numbers behind it are finally pinned
0.86.0   2026-07-28  Audit remediation wave 4: your data fence is now provably closed, and the AI can't dress a score up as a return
0.85.0   2026-07-28  Bigger tap targets on mobile + a hardened, tested nav bar
0.84.0   2026-07-28  Second remediation wave: more truthful defaults, hardened layout, deeper test coverage
0.83.0   2026-07-28  Honesty + polish pass: real search, truthful data labels, and controls that actually work
0.82.0   2026-07-27  A clear heads-up when you land: your first 2 weeks of AI are on us
0.81.1   2026-07-26  An always-there way back: keep your demo setup with a free account
0.81.0   2026-07-26  Explore the demo, then keep it - your whole setup now follows you into an account
0.80.1   2026-07-26  A one-image "How Lyra Works" explainer, for sharing at a glance
0.80.0   2026-07-26  Two ways to try Lyra, made official - Solo now points you to a Full account when you need one
0.79.0   2026-07-26  AI is now free for your first two weeks, then it is your own key - and the whole app works either way
0.78.0   2026-07-26  A "How Lyra Works" page in Settings - see the decision process for yourself
0.77.0   2026-07-26  The Ideas board now records where each idea came from - Solo or Community
0.76.0   2026-07-26  AI Settings tell the truth about hosted vs your-own-key on every deployment
0.75.0   2026-07-26  A Solo-to-account upgrade path, built behind a control and held dark
0.74.1   2026-07-26  A features-per-build table in the README, generated so it can never drift
0.74.0   2026-07-26  One codebase again - the Ideas board reaches Solo, and Solo's device-local polish reaches everyone
0.73.2   2026-07-24  Solo now behaves like one truthful device-local product from first run onward
0.73.1   2026-07-24  Solo BYOK credentials can be removed without wiping the console
0.73.0   2026-07-24  Solo first-run, install and BYOK grounding now tell one consistent truth
0.72.0   2026-07-20  Lyra Solo - the no-account, bring-your-own-key mode is now first-class
0.71.0   2026-07-20  Support and Terms pages, reachable without signing in
0.70.2   2026-07-18  Notch fix, without double-padding the ears
0.70.1   2026-07-18  Welcome screen clears the notch
0.70.0   2026-07-18  First-class inside the iOS app
0.69.1   2026-07-18  Home-Screen walkthrough polish
0.69.0   2026-07-18  Your phone stops buzzing: a real rate cap, and Quiet mode that means it
0.68.1   2026-07-18  A replay switch for the onboarding journey
0.68.0   2026-07-18  Onboarding now teaches you to put Lyra on your Home Screen
0.67.1   2026-07-18  Demo journey unblocked for everyone who tried the demo before
0.67.0   2026-07-18  The demo now takes you through the full onboarding journey
0.66.0   2026-07-18  Paper Bot page rebuilt from panels - same surface, half the moving parts
0.65.0   2026-07-18  The motion map - every loop, mapped and measured
0.64.0   2026-07-18  Thumb-sized tap targets everywhere, and the alert API contract is pinned
0.63.0   2026-07-18  Mute genuinely mutes, alerts never double-send, and reviews read right on WhatsApp
0.62.0   2026-07-18  Every AI call now shows its token cost
0.61.0   2026-07-18  Paper-bot approvals are tamper-proof, and your bot feed is private
0.60.0   2026-07-18  Retrieval quality: the right doc wins again
0.59.0   2026-07-18  The accumulator wave: five loops that store learnings and compound
0.58.0   2026-07-18  Prompt-injection fence on live news, resilient middleware pinned, honest copy
0.57.0   2026-07-18  The copilot can finally answer the macro questions it suggests
0.56.0   2026-07-18  Fabricated demo data can no longer masquerade as real
0.55.0   2026-07-17  The middleware can no longer take down the whole site
0.54.0   2026-07-17  The news intelligence layer can finally save, and the macro tapes stop showing frozen numbers
0.53.0   2026-07-17  AI spend controls that actually hold on serverless
0.52.0   2026-07-17  The scout loop closes: accepted cards queue a build, and your verdicts teach the machine
0.51.0   2026-07-17  Track Record: the real numbers, and one score that cannot silently drift
0.50.0   2026-07-17  Scout gets its own tab - perception and proposals, cleanly separated
0.49.0   2026-07-17  One doctrine for the copilot: research that checks your fit, never a trade to place
0.48.0   2026-07-17  See what the scout sees - the live feed, self-verifying evidence, and an AI read
0.47.0   2026-07-17  Honesty hardening: workers that store nothing now go red, and two privacy holes closed
0.46.0   2026-07-17  The macro fleet: RBA decisions in your channels, a live calendar, CGT radar, and your return in AUD
0.45.0   2026-07-17  The harness learns from its own gaps
0.44.1   2026-07-17  Scout demo-mode fix, proven by its first production run
0.44.0   2026-07-17  Your reviews now actually arrive - monthly, quarterly and yearly, with your real return
0.43.0   2026-07-17  Deploys verify themselves now - and a fresh clone is proven to build, on every push
0.42.0   2026-07-17  A background job that stores nothing now says so, instead of reporting success
0.41.0   2026-07-17  The calendar and fundamentals are storing real data for the first time
0.40.0   2026-07-17  The new reviews could never have been delivered - the API was rejecting them
0.39.0   2026-07-17  The AI scout: Lyra now reads the wide world nightly and files evidence-linked ideas on the board
0.38.0   2026-07-17  Weekly, monthly, quarterly and yearly reviews - see how you are actually doing
0.37.0   2026-07-17  Telegram alerts are readable now: colour-coded relevance, real formatting, no more wall of text
0.36.0   2026-07-17  The Ideas board can actually save your ideas now - four migrations had never reached production
0.35.0   2026-07-17  The chain explorer: every vertical traced end to end, and the chains are finally deep
0.34.0   2026-07-17  The nightly jobs were failing silently every night - your digest, calendar and fundamentals are fixed
0.33.0   2026-07-17  Product updates and Ideas get the premium glass treatment
0.32.0   2026-07-17  Settings split into three focused pages instead of one long scroll
0.31.0   2026-07-17  Lyra listens to your onboarding: the copilot now tailors itself to how YOU answered
0.30.0   2026-07-17  The floating button gently nudges Feedback into view now and then
0.29.0   2026-07-17  Product Updates gets an Ideas board: suggest features and upvote what we build next
0.28.0   2026-07-17  Clearer notifications: an honest per-device push badge, real Telegram and WhatsApp logos, and sharper alert copy
0.27.0   2026-07-17  Make it yours: a customisable bottom bar, a colourful Explore, cleaner type - and an honest goal bar
0.26.0   2026-07-17  Error monitoring verified live in production - and the setup scaffolding is removed
0.25.0   2026-07-17  Error monitoring: Sentry now catches crashes and server errors in production - optional and off by default
0.24.0   2026-07-17  Your Activity: a private, on-device dashboard of how you use Lyra - time, sessions, AI questions, and a surface heatmap
0.23.0   2026-07-17  Global rate limits: the abuse guard now counts across every serverless instance, not per-instance
0.22.0   2026-07-17  One clean rail and an Explore drawer: the daily-drivers up front, the deep research one tap away
0.21.0   2026-07-17  True orientation: both sides of every name you hold and watch, and a goal target that is your own number
0.20.0   2026-07-17  The goal cockpit: your target, your progress, and the exact moves your money needs - exits first
0.19.1   2026-07-17  Landing polish: the alert-channel pills get their own line
0.19.0   2026-07-17  Quantified upside and honest freshness: the high-upside shortlist finally puts a number on the payoff, the live scanner covers the small caps, and stale boards say so
0.18.0   2026-07-17  Portfolio-aware, honest about capital: no more fantasy $100k account, real small-account costs, and win rates that never masquerade as a track record
0.17.0   2026-07-17  Honest edge and a real trade plan: sizing to your own capital, netting costs against the signal, and never dressing up a guess as history
0.16.0   2026-07-16  The calendar tells the truth and every dialog behaves: live events, a real clock, and one shared focus system
0.15.0   2026-07-16  On the move: fresh IPO data, live-refreshing drawers, and a console that respects your thumb
0.14.0   2026-07-16  Signature onboarding: a branded terminal splash, gate micro-delight, a private commissioning card, and a live nervous-system map
0.13.0   2026-07-16  Your digital trading twin: Lyra now learns your interests, habits, and risk posture - and reflects them back
0.12.0   2026-07-16  The agent harness: every section of the codebase now has an owning maintenance chain, enforced in CI
0.11.2   2026-07-16  Onboarding stays honest: a parity gate + skill chain across the human, in-app, and agent surfaces
0.11.1   2026-07-16  The loop closes: measured outcomes, real digests, follow-up coaching + a console that cannot silently fail
0.11.0   2026-07-16  Security hardening: SSRF fences, tenant isolation, founder-gating
0.10.0   2026-07-16  AI you can measure: quality evals, a learned recovery model, hybrid retrieval, AI-ops
0.9.1    2026-07-16  Review hardening: honest copy, fresh fill prices, smarter doc answers
0.9.0    2026-07-16  Continuous intelligence + a robust agent harness
0.8.0    2026-07-16  Setup Companion, agent onboarding, Redis cache + a knowledge layer
0.7.0    2026-07-16  Replicate it: walkthroughs, /setup agent, Docker/Coolify, full costs
0.6.0    2026-06-27  TradingView Copilot + Pine strategy export
0.5.1    2026-06-20  Brand + UI polish, Find/Graph fixes
0.5.0    2026-06-20  Dogfooding gap-closers
0.4.0    2026-06-18  Currency-safe trades + the Investigation System
0.3.0    2026-06-18  Dogfooding-readiness pass
0.2.0    2026-06-12  Thematic intelligence + research platform
0.1.0    2026-06-08  Initial release

(491 builds - full per-build highlights in CHANGELOG.md and in-app /whats-new)
```
<!-- BUILD-HISTORY:END -->

---

## ⚠️ Disclaimer

Lyra is **research software, not financial advice**. It surfaces and explains technical signals; it does not tell you what to buy or sell. Markets are risky - do your own research and never invest more than you can afford to lose.

## 📄 License

[MIT](./LICENSE) - free to use, fork, and learn from. Built with ❤️ by [Vivacity.ai](https://vivacity.ai).
