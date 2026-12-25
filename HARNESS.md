# HARNESS.md - the agent harness

This repo is built to be worked on by AI agents without losing correctness, honesty, or
explainability. The **harness** is the system that makes that true: deterministic gates
that fail loudly, skill chains that encode how each vertical is maintained, runtime
guards inside the product itself, and a scheduler that keeps the loops running. An agent
that follows this page cannot silently ship drift.

> An interactive version of this whole map - the chains, the coverage map, the gates, and
> these layers - is generated from this file plus [SKILL-CHAIN.md](SKILL-CHAIN.md) and served
> at `/harness-map.html` (built by `scripts/build-harness-map.mjs` on the content pipeline).

Two conventions carry the whole design:

- **`.claude/commands/*.md` are the skill chains** - staged, gate-checked playbooks for
  maintaining each vertical. Registry + coverage map: [SKILL-CHAIN.md](SKILL-CHAIN.md).
- **`scripts/check-*.mjs` are the deterministic gates** - plain Node scripts that exit
  non-zero on drift. No AI judgement, no flakiness; a red gate is a fact.

## Layer 1 - Deterministic gates (`scripts/check-*.mjs`)

| Gate | Command | Enforces | Runs in |
|---|---|---|---|
| Release record | `npm run check:version` | shippable change => a release note (`release-notes/<branch>.json`) or a `RELEASES` entry from `npm run release:stamp`; a waiting note is valid and is never dropped unreleased; a Production build refuses while one waits (`prebuild`); `package.json`/`version.ts`/`CHANGELOG.md` lockstep; **a moved version must move UP vs origin/main** (two agent sessions share one tree - the version counter has no lock). Judges the version in the COMMITS BEING PUSHED, not the working tree. Test files are exempt (they ship nothing). | pre-push hook + CI `version-guard` |
| Onboarding parity | `npm run check:onboarding` | human + companion + agent onboarding surfaces match the codebase (stack, costs, env, routes, version) | CI |
| Onboarding contract | `npm run check:onboarding-contract` | every onboarding answer is persisted, read back, and reaches the AI prompt; the core profile read never references a column newer than the baseline migration | CI |
| Migration integrity | `npm run check:migrations` | unique version prefixes; no table created twice with different shapes (`create table if not exists` silently NO-OPs the second) | CI |
| **Schema drift** | `npm run check:schema-drift` | **the LIVE database matches the migrations in this repo.** Needs a DB URL; `--require-db` makes a missing one a failure | nightly `schema-drift` job |
| Migrations from zero | `scripts/migrate-from-zero.sh` | **the whole schema BUILDS on an empty database** - every migration in order plus the sql/ reconcile, against throwaway Postgres. Kills the fresh-clone-cannot-build class (0.36.0). First run found one fossil seed + 8 fossil indexes | CI `migrations-from-zero` job |
| Restore drill | `scripts/restore-drill.sh` | **a copy of the database can be brought back whole.** Made-up rows in every table, backed up (`scripts/db-backup.sh`), restored into an empty database as a role that is not a superuser (`scripts/db-restore.sh`), then compared: contents, constraints, policies, grants, functions, triggers, and the rights a new table is given. Both databases open whatever is created next to the API roles, as Supabase does. It also damages the copy eleven ways and fails if the comparison misses one. A new table that no made-up row fits fails it by name. It never connects to the real database, so it does not say a backup of it exists | `restore-drill` workflow, when a migration or a backup script changes |
| Deploy smoke | `npm run check:deploy` | **the LIVE SITE serves the version just pushed** and its surfaces respond (health + content + middleware liveness), then **a real browser opens Home, Updates, Portfolio and a stock page**, signed out and in Look around, and fails on an error page or an error boundary (`npm run check:deploy-pages`); a deploy still pending is waited for, and fails once main has been 45 minutes ahead. CI proves the build; this proves the deployment - six live-only bugs once shipped behind green CI | `deploy-smoke` workflow on every push to main |
| Learning ledgers | `npm run check:ledgers` | `harness-incidents.jsonl` + `.claude/content-rules.jsonl` parse clean (valid JSONL, required fields, unique ids) - a ledger that stops parsing stops teaching, silently | CI |
| Guard lock | `npm run check:guard-lock` | **no guardrail changes by accident**: the sha256 of every guard file (advice and level contracts, the app's guardrails, the worker's read and briefing guards, the app's briefing check) matches `lyra-evals/guard-lock.json`. A deliberate change comes with `node scripts/check-guard-lock.mjs --write` in the same pull request; a tuning loop never writes the lock | CI `evals` job (+ `gates-go-red.test.mjs`) |
| AI map | `npm run check:ai-map` | **the public page on how Lyra's AI works says nothing the code does not** - every entry is proved by a file, a part marked not built fails once it exists, and every job a model does has an entry | CI |
| Loop map | `npm run check:loops` | every table and scheduled job has a row in the `LOOPS.md` register, and every row still exists | CI (through `gates-go-red.test.mjs`) |
| Data economics | `npm run check:data-economics` | **the database stays on course to remain FREE** - DB size vs the DATA-ECONOMICS.md tripwires (warn 250 MB / fail 300 MB of the 500 MB free tier), each table vs its budget, sunk rows past each benefit horizon (reporting only - a check never deletes). Needs a DB URL; `--require-db` in the nightly | nightly `schema-drift` job |

Adding a gate: name it `scripts/check-<thing>.mjs`, give it a `check:<thing>` npm
script, wire it into CI, and register it in this table. A gate that only runs when
someone remembers it is not a gate.

### The rule these gates exist to enforce: a green must be able to go red

Every gate above was earned by a failure that a green build actively concealed. The full
incident history is machine-readable in [`harness-incidents.jsonl`](harness-incidents.jsonl)
(gate-checked by `check:ledgers`) - **grep it before debugging a familiar failure**, and
append a row whenever an incident earns a new gate. The highlights, before you add a
`|| true`, a silent skip, or a "non-fatal" catch:

- **`|| echo "(non-fatal)"` in the nightly** swallowed the exit code, so the events and fundamentals
  workers failed EVERY night for months under a green tick. Best-effort must never mean invisible:
  record the failure, keep going, fail the run at the end.
- **A scanner that scored nothing finished "success".** A run now fails when under half the
  universe was scored, and when any account or alert errored (`tests/test_scanner_safety.py`).
- **A hand-kept calendar runs out quietly.** `tests/test_macro_calendar_runway.py` goes red
  while there are still 60 days of FOMC and RBA dates to replace.
- **A check that silently skips is the same lie as a check that always passes.** `check:schema-drift`
  takes `--require-db` so a missing secret fails instead of skipping quietly.
- **The version guard read `version.ts` off disk**, so an unrelated uncommitted bump satisfied the
  hook while CI, which only sees the commit, failed. A gate that disagrees with CI is worse than no
  gate.
- **Tests must not depend on the machine.** Quiet-hours tests built clocks in the runner's timezone
  while the router evaluates in `Australia/Sydney`; they passed in Sydney and failed on UTC runners,
  making CI red ~9 hours of every day - and left the safety-critical bypass tests passing for the
  wrong reason. `npm test` pins `TZ=UTC` so a local run is byte-identical to CI.
- **Prose in a playbook does not hold a line.** `/data-integrity` Stage 1 already instructed agents to
  diff migrations against the live project and call any unapplied one "finding #1". It said the right
  thing and still seven migrations went unapplied back to 018. That instruction is now a script.
- **Two sessions in one tree share the version counter, and it had no lock.** The guard checked that a
  version entry EXISTED but never which DIRECTION it moved, so a session prepended 0.43.1 while
  origin/main already carried 0.44.0 - APP_VERSION went backwards on a green push (landing badge,
  `/whats-new`, and the deploy-smoke floor all regressed). The gate now requires a moved version to
  move UP vs origin/main. Before cutting any release, `git fetch origin` and number ABOVE the remote
  head - a concurrent session may have shipped while you worked.
- **A `limit(N)` over growing data is a future silent truncation.** The scout's 14-day drumbeat window
  read `limit(2000)` unordered: once nightly volume crossed it, clustering would have quietly weakened
  with no error anywhere. The read is now ordered newest-first with a sized-for-3x limit, and FILLING
  it flags `window_saturated` + an ERROR in the nightly log. Any cap you add must be observable when
  it is hit - if nothing can notice the limit, the limit is a lie waiting to happen. (Same family:
  unbounded tables need retention - `scout_items` prunes past 90 days.)

`npm run doctor` (`scripts/doctor.mjs`) is the advisory layer on top: reports mode
(demo/live/AI), missing wiring, hook integrity, and the Python interpreter - run it
first in every session.

## Layer 2 - Git hooks + CI

- **Pre-push hook** (`.githooks/pre-push`, wired by `npm install` via the `prepare`
  script): blocks any push that changes shippable code (`src`/`supabase`/`workers`/
  `public`/`content`/`sql`/`contracts`) without a release note or a version bump. Emergency bypass
  `VD_SKIP_VERSION=1` exists; normal flow never uses it.
- **CI** (`.github/workflows/ci.yml`) on every push/PR: version-guard (server-side, so
  the local hook cannot be dodged), type-check (strict TS, no `any`), lint, Vitest,
  production build, pytest, and the parity/coverage gates. A change that touches only notes
  folders (the `paths-ignore` list in that file) skips the run; root docs and `docs/` do not.
- **Actions are pinned to commit SHAs** with the release in a comment (Dependabot moves
  both). `circle-reads.yml`, `free-daily-read.yml` and `model-bakeoff.yml` still use tags.

## Layer 3 - The test harness

- **Fixture provenance (row 559):** For a test that claims compatibility with an external
  producer, use a sanitised real export, an official example, or output captured from the
  real producer. Record the source beside the fixture and preserve the shape when redacting.
  Label hand-written inputs as synthetic and use them to exercise parser cases without
  claiming producer compatibility. The broker import inventory in
  `src/lib/portfolio-import/__tests__/fixture-shapes.test.ts` tracks which CSV headers
  have been checked against a real export.

- **Frontend/unit:** Vitest - `npm run test` (`tests/*.test.ts` + colocated
  `src/**/__tests__/`). Route handlers get direct-invocation tests; Supabase is faked
  with thenable query fakes (see `dispatch-sweep.test.ts` for the pattern).
- **Local runs share one slot:** lanes share one Mac, and several full suites at once pushed its load to 40. `npm run test:slot` (`scripts/test-slot.mjs`) takes a machine-wide slot at `~/.cache/lyra/test-slot` (a fixed path under the home folder, NOT the temp dir, so sandboxed lanes with their own TMPDIR still share it; `LYRA_SLOT_DIR` overrides), queues if another lane has it, caps vitest at 2 workers, and the holder beats every 20 s, a dead holder is cleared once its recorded command group has exited, and a silent (5 min) one only after two looks a few seconds apart (a Mac waking from sleep cannot make a live run look dead), while a long legitimate run keeps its slot. Clearing a dead holder is serialised, so two waiters can never both take the slot. Who holds it: `cat ~/.cache/lyra/test-slot/info.json` (pid, folder, command). Every run ends itself, because a hung vitest keeps the slot's heartbeat alive and the cap is the only thing that ends it: 5 minutes when the arguments name only test files, 15 for a directory or the whole suite, 30 for `--cmd` (`--max-minutes <n>` overrides, `--max-minutes 0` lifts it). The run prints its cap when it starts and, when the cap fires, which command it ended (a hang, not slowness, is the likely cause). A waiting run prints its queue position and the holder's folder, age and command every 30 seconds. If the wrapper is killed or crashes, a separate watcher sends TERM to the command group and escalates to KILL after 5 seconds. Waiters keep the slot occupied until that group exits. **Known limit:** the command runs in its own process group, so if the wrapper and watcher are both killed, a closed terminal's hangup no longer reaches the command group. A recorded live group keeps the slot occupied. Find it with `ps -eo pid,ppid,etime,command | grep -E 'vitest|tsc|pytest|next'` and the lane's folder (`lsof -a -d cwd -p <pid>` prints a process's working folder), and `kill` that process group. Before starting a suite on a loaded machine, check `ps aux | grep -E 'vitest|tsc|pytest' | grep -v grep`. The default vitest path sets `TZ=UTC` itself. `--max-minutes <n>` (before `--cmd`) ends a held command and frees the slot (use 10 for a dev server); SIGINT/SIGTERM/SIGHUP end the command's whole process group, so a closed terminal does not leave a child running. Use `-- --cmd <command>` for tsc, pytest or a build. CI on the pull request remains the evidence for the full suite.
- **Type-check in a lane worktree:** `npm run test:slot -- --cmd npm run type-check:app` checks the app, scripts and unit tests with `tsconfig.app.json` (the main tsconfig minus `tests/e2e` and `playwright.config.ts`). Lane worktrees do not install `@playwright/test`, so the plain `tsc --noEmit` reports about 40 errors there, all in the e2e files, and a real error in `src` is easy to read past. CI still runs the full `npm run type-check` (everything, including e2e, with Playwright installed), so e2e typing is gated there. No installs in lane worktrees. `type-check:app` deliberately has NO content-build pre-step, so it writes nothing tracked (it reads the committed `src/lib/generated/*`); it leaves `git status` clean. The plain `npm run type-check` (and `dev`/`build`) DO run the content build first, which rewrites the tracked generated files (`src/lib/generated/*`, `public/harness-map.html`) whenever a reference doc changed: do not `git add -A` after them, commit those files only with a shippable change that carries a version.
- **No dead ends:** `tests/walk` follows every link and presses every button, as a Look around visitor
  and as the made-up signed-in reader of `tests/signed-in`, at phone and laptop widths (`no-dead-ends.yml`, every
  night on the code that is live; the run's page holds the report). It is red on a page that errors or is not found, a button that does nothing, a link whose
  value the page ignores, a page that sends the reader away, and a page or sheet with no way back. A red is a fault on a screen and goes to the lane that
  owns it. `tests/walk/rules.ts` is for what is unsafe to press, never for what is broken; the one
  exception is the named buttons of `/visual-library`, and it ends the day a page of the app leads there. `catches.walk.ts` walks
  a made-up page with one fault of each kind on every run, so a walk that has stopped seeing faults is red too.
- **Measured fit checks (labels and targets on a phone):** `tests/e2e/label-fit.ts` measures in the
  page, inside `<main>`, every visible label and every button and link at 320 and 375px. Two measures,
  chosen by the box, so neither can hide a real cut: where the box hides what does not fit (`truncate`,
  `text-overflow: ellipsis`, a line clamp, or `overflow` other than visible) it compares `scrollWidth`
  with `clientWidth` (and a clamp's height), because the hidden text is the cut; where the box hides
  nothing it compares the text's own rectangle (a `Range` over its contents) with the box, because there
  `scrollWidth` also counts things that are not text, such as the 44px transparent hit area that
  `globals.css` adds to a narrow button under `pointer: coarse`. Targets are at least 44px high.
  CI runs these on Linux Chromium, whose fallback fonts are about 10 to 15 percent wider than a phone's
  or a Mac's, so a label that only just fits on a phone fails in CI: fix by layout (wrap, fewer columns),
  never by shrinking text. **To see CI's result before pushing** without Playwright: render the page with
  its real components in vitest and write the HTML out, compile the stylesheet (`npx tailwindcss -i
  src/app/globals.css -o app.css`) in the same slot job, then in that CSS replace `@media (pointer:
  coarse)` with `@media all` and put `Verdana` at the head of the sans stack and `Menlo` at the head of
  the mono stack; open it in headless Chrome at 320 and 375 and run `measureFit` from `label-fit.ts`
  (transpiled with `typescript`) in the page. On #445 this read 98px in 88px where CI read 99 in 90.
- **Worker:** pytest - `npm run worker:test` (via `scripts/py.mjs`, venv-aware). Engine
  logic is tested against fixed candle fixtures; repos are faked (`FakeRepo` pattern in
  `test_outcome_job.py`).
- **Evals as tests:** AI groundedness/quality gates and knowledge retrieval evals run
  inside the Vitest suite - eval regressions fail CI like any other red test.
- **Contracts as tests:** `contracts/notifications/` is pinned by a test, so a template
  or type added without its counterparts fails immediately.

### Rules the harness holds itself to

- **Every gate has a red-proof.** version, migrations and schema-drift are pinned on their logic
  (`scripts/lib/__tests__/gate-logic.test.mjs`); onboarding parity, onboarding contract, skill chains,
  ledgers and data economics are run for real on a clone of the repo, clean and with a defect planted
  (`gates-go-red.test.mjs`). A new gate lands with its red case.
- **A new check does not cover pull requests that are already open** until they take in `main`. When a
  check lands, bring `main` into each open pull request before merging it (the browser smoke suite
  landed mid-queue and the next merge broke it unseen).
- **No new test that only matches source text.** It can pass while the product is wrong.
  `scripts/source-text-tests.mjs` finds them; the ones that exist are listed in
  `tests/source-text-tests.json` and a new one fails CI. A deliberate structural guard is added with
  `node scripts/source-text-tests.mjs --write`, which makes it a visible line in the diff.
- **No test touches a hosted database.** `tests/setup/local-database-only.ts` runs before every vitest
  file and refuses to start if a database or Redis address in the environment is not this machine.
- **No way round the model door.** The app asks a model only through `askModel()`
  (`src/lib/ai/model.ts`); `model-door.test.ts` and `policy-invariants.test.ts` fail otherwise.
- **A prompt cannot change silently.** Each AI feature has saved good and bad answers in
  `lyra-evals/sets/` and a pinned fingerprint in `lyra-evals/prompt-pins.json`.

## Layer 4 - Runtime guards (the product protects itself)

- **Fabrication guard** - `guardProse` (`src/lib/ai/guardrails/prose.ts`) + the
  guardrails engine gate every AI completion; GenUI layouts are validated and fall back
  to deterministic views. The AI never invents a number and never gives advice.
- **Spend guard** - hosted-key token budget (`src/lib/ai/budget-tracker.ts`) and a
  circuit breaker in the gateway; hosted 429s never retry.
- **Access guards** - RLS on every table, fail-closed founder gating, timing-safe secret
  checks, SSRF-fenced webhooks, rate limits on open routes.
- **Delivery guards** - quiet-hours hold/release, idempotency keys, retry-once sweep.

## Layer 5 - Scheduled loops (GitHub Actions)

- `hourly-stock-scanner.yml` - the scan, plus failure alerts (Telegram/Slack) and a cron
  keepalive (GitHub disables idle schedules after 60 days).
- `nightly-maintenance.yml` - horizon-2 workers, outcome labeling + coaching follow-ups,
  digest/weekly report, notification sweep. Its schema-drift job first asks whether the
  database is reachable, so a stale `SUPABASE_POOLER_URL` or a paused project says so in words.

A worker or job that exists but is not scheduled here is "built-but-not-wired" - the
top systemic failure of the 2026-07-16 audit. Do not add one without wiring it.

## The agent operating contract

1. **Start:** `npm run doctor`, `git status --short` (another agent may share this live
   tree - never sweep files you did not author into your commit; re-read any file you
   are about to edit if mtimes look concurrent).
2. **Work through the owning chain:** find your section in
   [SKILL-CHAIN.md](SKILL-CHAIN.md)'s coverage map and follow that chain's stages and
   gates. New section => claim it in the map (the gate enforces this).
3. **Execute, don't advise:** chains end with shipped, verified work. Placeholder copy,
   TODO scaffolds, and "recommendations" endings are failures.
4. **Explain:** every ship carries a release note a user can understand, and a
   session report stating what changed and the evidence why - with engine-owned numbers.
5. **Never bypass:** no `VD_SKIP_VERSION`, no `--no-verify`, no deleted eval case to go
   green, no suppressed error. Read the actual failure; fix the root cause.
6. **Finish:** all gates green, release note written (`release-notes/<branch>.json`;
   versions are stamped on main before a deploy, then announced), no uncommitted shippable code, remaining known
   issues filed - not tribal memory.

New here? [AGENT-ONBOARDING.md](AGENT-ONBOARDING.md) is the front door;
[CLAUDE.md](CLAUDE.md) holds the full conventions; `/setup` runs the guided setup.

## Merge-conflict markers (row 611)

`npm run check:conflicts` (CI frontend job) fails on any tracked text file with a committed conflict marker: a line starting with seven `<` or `>`, or a line of exactly seven `=` between them. #565 once passed every check with them left in SKILL-CHAIN.md. A Markdown heading underline of `=` outside a conflict is left alone. Logic and tests: `scripts/lib/conflict-markers.mjs`.
