# Deploy runbook - one repo, a pull request, then a command

> **Purpose:** How a change reaches the live site today: a pull request into `main`, a stamp that numbers the release, a deploy command a person runs, and the checks that prove it. Also the content:build pipeline, env vars per mode, and the post-deploy checklist. | **Audience:** Anyone shipping Lyra changes to the live site. | **Status:** Active | **Owner:** Bryson Walter | **Last updated:** 2026-12-26

## 1. One repo, and nothing deploys by itself

Lyra is one repository. All work happens in it and the live site is built from it. An older version of
this runbook described a second "monorepo" copied across by hand; that flow is gone.

Two facts shape everything below:

1. **`main` is protected.** A ruleset on GitHub (`main-protection`) guards it, so code reaches `main`
   through a pull request, never a direct push. GitHub does not require the checks to be green; that
   is our own rule.
2. **A merge deploys nothing.** The Vercel project is deliberately not connected to git
   (`scripts/deploy-solo.mjs`, `.github/workflows/sync-solo-branch.yml`). The live site moves only when
   a person runs the deploy command in section 3.

```mermaid
flowchart LR
    A[Branch with a release note] --> B[Pull request into main<br/>checks green, a second reader's MERGE]
    B --> C[Stamp on main<br/>npm run release:stamp]
    C --> D[Deploy, by hand<br/>npx vercel --prod --yes]
    D --> E[Solo, by hand<br/>npm run deploy:solo]
    E --> F[Deploy Smoke and the<br/>post-deploy checklist]
```

## 2. Before the deploy: checks, then the stamp

A pull request into `main` runs CI (`.github/workflows/ci.yml`: the version guard, the frontend tests,
checks and build, the worker tests, the evals, and the database built from zero) and the browser smoke
test (`.github/workflows/e2e-smoke.yml`). CI on the pull request is the evidence for the full suite; it
is not re-run by hand before a deploy.

A branch carries a release note and leaves the version files alone. Before a Production deploy the
waiting notes are numbered on `main`: see "Releases: notes on the branch, numbers on main" below. A
Production build refuses to run while a note is still waiting (`scripts/check-stamped.mjs`, which runs
before every build), so the live version can never lag the code.

## 3. The deploy: a command a person runs

On a clean checkout of `main`, at the commit the stamp produced:

```bash
npx vercel --prod --yes && npm run deploy:solo
```

- `npx vercel --prod --yes` builds and serves Production. `vercel.json` pins: framework `nextjs`,
  `installCommand: npm install`, `buildCommand: npm run build`, `outputDirectory: .next`, region
  `syd1` (Sydney). `.vercelignore` keeps the Python worker caches, test artefacts and local env files
  out of the upload.
- `npm run deploy:solo` builds Lyra Solo (the no-account site) from the same code as a preview
  deployment, points the Solo domain at it, and fails unless it came up with no database and at the
  version just released. Pushing the `solo` branch deploys nothing; this command is the only way Solo
  moves. Run it after every Production deploy, or Solo falls a release behind.
- The command needs a person signed in to the hosting project. Nothing in the repository runs it.

After the deploy, and never before it: `npm run announce -- --since <previous version>` (`--dry-run`
to preview).

## 4. The content:build pipeline (runs on every build)

`scripts/build-content.mjs` compiles every `content/*.jsonl` file into importable JSON at `src/lib/generated/<domain>.json` plus `manifest.json`. It is wired into npm lifecycle hooks in `package.json`:

- `predev` -> runs before `npm run dev`
- `prebuild` -> runs before `npm run build` (including the Production build)
- `pretype-check` -> runs before `npm run type-check`

Failure mode that WILL break a deploy: a single invalid JSON line in any `content/*.jsonl` makes the script `process.exit(1)`, which fails `npm run build`, which fails the Vercel deploy. The error names the file and line (`content: ipos.jsonl:12 invalid JSON -> ...`). Fix the one line, re-run `npm run content:build`, re-verify. Blank lines and lines starting with `//` are allowed. See `content/README.md` for editing rules.

## 5. What proves the deploy

- **Deploy Smoke** (`.github/workflows/deploy-smoke.yml`) starts on every push of shippable code to
  `main`. It waits for the live site to serve that commit's version, probes the public addresses, then
  opens the pages a reader lands on in a real browser. It compares version numbers.
  A merge whose note is not stamped yet passes at once, because the number has not moved: that green
  does not mean the code is live. After the stamp it waits for the deploy, and goes red once `main`
  has been ahead for 45 minutes.
- **No Dead Ends** (`.github/workflows/no-dead-ends.yml`) walks the live version every night and
  reports any dead end.
- The post-deploy checklist in section 7.

## 6. Env vars per mode

Reference: `.env.example`. Three modes, additive.

### Demo mode (default - zero keys)

| Var | Where | Value |
|---|---|---|
| (no demo-mode flag) | n/a | Demo fallback is automatic - the dashboard stays on built-in demo data whenever the Supabase env vars are unset. Nothing to set. |

With nothing else set, the app deploys and runs entirely on demo data. This is by design - see `SECURITY.md` ("Demo mode is the safe default").

### Live mode (Supabase + scanner + alerts)

| Var | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel | Read-only anon access, RLS enforced. The ONLY Supabase values allowed in the browser. |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | GitHub Actions secrets | Worker-only. NEVER in Vercel client env, never `NEXT_PUBLIC_*`. |
| `DEFAULT_USER_ID` | GitHub Actions secrets | Single-operator mode: stamps worker overlays with your auth user id. |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` / `ENABLE_TELEGRAM_ALERTS` | GitHub Actions secrets | Worker outbound alerts. |
| `TELEGRAM_BOT_TOKEN` + `TELEGRAM_WEBHOOK_SECRET` | Vercel (server-side) | Inbound webhook + web-layer replies. Unset secret = webhook 401s everything (fail closed). |
| `WHATSAPP_VERIFY_TOKEN` / `WHATSAPP_APP_SECRET` / `WHATSAPP_ACCESS_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_BUSINESS_ACCOUNT_ID` / `WHATSAPP_API_VERSION` | Vercel (server-side) | All optional; unset = fail closed (webhook) / `demo_logged` (sends). See `docs/integrations/whatsapp.md`. |
| `FINNHUB_API_KEY` | GitHub Actions secrets | Optional Horizon-2 live data. |
| Scanner thresholds (`ALERT_SCORE_THRESHOLD` etc.) | GitHub Actions secrets/vars | See `.env.example` for the full list. |

The hourly scanner runs from this repo's workflow: `.github/workflows/hourly-stock-scanner.yml` (at :17 and :47 of every hour, UTC; the worker's market-hours guard in `workers/stock_scanner/scheduler_guard.py` decides whether to actually scan). With no Actions secrets set, the worker no-ops safely.

### AI mode

| Var | Where | Notes |
|---|---|---|
| `OPENAI_API_KEY` | Vercel server-side | Hosted beta default for keyless users. Never prefix with `NEXT_PUBLIC_`. |
| `LYRA_HOSTED_OPENAI_MODEL` | Vercel server-side | Optional override; defaults to `gpt-5.5`. |
| `LYRA_OPENAI_REASONING_EFFORT` | Vercel server-side | Optional `none`, `low`, `medium`, `high`, or `xhigh`; defaults to `low`. |
| `GOOGLE_AI_KEY` | Vercel server-side | Optional older shared Gemini fallback. |
| User BYOK | Browser localStorage | Optional. A user's key in Settings -> AI overrides the hosted key for that user's request. |
| `ANTHROPIC_API_KEY` / `ENABLE_AI_EXPLANATIONS` | Vercel/GitHub server-side | Optional legacy worker-side explanations/smart-money paths. |

## Releases: notes on the branch, numbers on main

A pull request adds `release-notes/<branch>.json` and leaves the version files alone. Before a
Production deploy, on a clean checkout:

```bash
npm run release:stamp
```

That pushes a `release/stamp-*` branch with the release files only and opens a pull request, because
main only takes changes through one. Merge it, fetch main, check out the new commit, then deploy. A
Production build fails while any note is still waiting, so it refuses until that pull request is
merged; if another note merged in the meantime, stamp again. After the deploy,
`npm run announce -- --since <previous version>`.

`npm run release:stamp -- --push` pushes the commit straight to main instead, for a repo without that
rule. `-- --help` prints the usage and does nothing.

## 7. Post-deploy verification checklist

Run against the production URL within minutes of the deploy:

- [ ] `/` (Command) loads; with no Supabase env the demo data renders and nothing errors
- [ ] `/radar`, `/paper`, `/trading` load; `/trading` shows the pre-trade engine genuinely REFUSING the demo intent (that refusal is correct behaviour, not a bug)
- [ ] Mobile bottom nav scrolls horizontally and the active item is visible (test at 390px width)
- [ ] `POST /api/webhooks/telegram` WITHOUT the secret header returns 401
- [ ] `GET /api/webhooks/whatsapp` without valid `hub.verify_token` returns 403
- [ ] No secret leaked to the client: `grep -r "NEXT_PUBLIC" .env.example` shows only the app URL, demo flag, and Supabase anon pair
- [ ] Vercel function logs clean (no repeated errors on `/api/*`)
- [ ] If live mode: GitHub Actions `Hourly Stock Scanner` latest run green (or skipped by the market-hours guard outside 13:00-23:59 UTC weekdays)
- [ ] If content changed: spot-check one updated fact on its page (e.g. an IPO reference price on `/ipos`)
- [ ] `npm run doctor` locally if anything looks off (`scripts/doctor.mjs`)

## 8. Rollback

Two options, fastest first:

1. **Vercel instant rollback** - Vercel dashboard -> Deployments -> promote the previous good deployment. No git change needed.
2. **Git revert** - a pull request that reverts the bad commit, merged into `main`, then the stamp and the deploy command again (sections 2 and 3). A revert on `main` changes nothing live until it is deployed.

## 9. Failure modes

| Failure | Symptom | Fix |
|---|---|---|
| Invalid JSONL line in `content/` | The build fails in `prebuild` with `content: <file>:<line> invalid JSON` | Fix the named line in a pull request, then deploy again |
| A release note still waiting | The Production build stops in `prebuild` with `release note(s) not yet stamped` | `npm run release:stamp`, merge the pull request it opens, deploy again |
| Stamped but not deployed | After the stamp, Deploy Smoke waits, then goes red after 45 minutes; the live site is healthy on the older version | Run the deploy command (section 3) |
| Solo left behind | The Solo site serves an older version than Production | `npm run deploy:solo` |
| Forgot Vercel env after rotation | Webhooks 401 everything / sends become `demo_logged` | Both are fail-safe defaults; set the env vars and redeploy |
| Worker scans nothing | Actions run green but no new rows | Expected outside market hours (guard) or with no secrets; check `FORCE_SCAN` and `ENABLE_MARKET_HOURS_GUARD` |
