# lyra-evals

> **Current state:** [`STATE-AUDIT.md`](STATE-AUDIT.md) - how this part of Lyra works today (2026-07-29).

> Deterministic AI quality, provider parity, datasets, and promotion gates.

Founder-facing operating domain in Lyra's `lyra-<domain>` structure - see
[`lyra-folder-convention.md`](../lyra-folder-convention.md). Generalised from Podium's proven
`podium-<domain>` system and the `vd-mobile-apps/_template` scaffold.

## What lives here

- **[`MODEL-REGISTRY.md`](MODEL-REGISTRY.md)** - the model-versions space + **the north star**. The
  single ledger of every predictive-model version, what changed, and its one honest number, so
  "we improved the model" is provable. Source of truth: [`model-registry.json`](model-registry.json);
  kept honest by `npm run check:model-registry` (CI-gated).
- **[`MODEL-REPORT-CARD.md`](MODEL-REPORT-CARD.md)** - letter grades per layer + the staged
  improvement roadmap. Regraded every backtest cycle.
- **[`model-metrics-history.jsonl`](model-metrics-history.jsonl)** - the raw backtest numbers per
  cycle, corpus-hashed. Append-only; the north star reads its latest row.

## AI feature evals - is each feature still good, and which open model can do it?

- `sets/<feature>.json` - one set per AI feature. Each case holds the prompt's typed inputs, a saved
  good answer that must pass, and known-bad answers that must each fail. Everything in them is made up.
- `prompt-pins.json` - the version and fingerprint of what each prompt renders. Change a prompt and
  the test fails until `promptVersion` is bumped and the pin updated.
- Scoring (`src/lib/ai/eval/features.ts`) is the app's own check for that call, plus what the case
  says must and must not appear. A sentence or block the guard had to cut counts as a miss.
- `src/lib/ai/eval/__tests__/feature-sets.test.ts` runs the saved answers on every push. No model.
- `run.mjs` scores one model: a hosted open model (`--target groq:openai/gpt-oss-120b`) or any
  OpenAI-compatible server (`--endpoint`). Results land in `results/<label>/` (not committed).
- The "Model bake-off" workflow runs it for every runner-sized model and every hosted candidate in
  `src/lib/ai/model-pool.json`. Run it from the Actions tab.
- `founder-live-evals.sh` is the only paid path, and only the founder runs it.

Choosing a model: add it to `candidates` in `model-pool.json` (and the workflow), run the bake-off,
read the scorecard, then move it into `freePool`.

### Case format (stable: other lanes add sets)

One JSON file per feature, in `sets/` or `messaging/` (the messaging lane's). Both are read by the
test and the runner.

```text
{ "feature": "<a key of PROMPTS in src/lib/ai/prompts/index.ts>",
  "cases": [ { "id": "...",
               "input": { <exactly the prompt's typed inputs> },
               "mustMention": ["..."],          optional, case ignored
               "mustNotMention": ["<regex>"],   optional
               "reference": "<a good answer - must pass>",
               "rejected": [ { "id": "...", "why": "...", "answer": "<must fail>" } ] } ] }
```

A new feature also needs its entry in `prompt-pins.json` (the failing test prints the values).

### Ask Lyra: can a model use what Lyra holds?

For an independent review of a whole candidate, use the [100-question review guide](ASK-REVIEW.md). It keeps the three runs separate and records the first failed stage alongside all observed symptoms.

`ask/cases.json` holds 37 made-up questions in six groups: themes (AI, robotics, quantum, energy), one
per data source, the same sources when they hold nothing, joining two or three sources, actions, and
the six guards. Each has a good answer that must pass and bad answers that must fail, checked on every
push with no model (`src/lib/ai/eval/__tests__/ask-cases.test.ts`).

Three more requests are answered by the app itself and never reach a model, such as a guest asking to add
a name to a watchlist (told to sign in). They sit under `byCode`, are checked against the app's own
function on every push, and have their own lines in the scorecard.

Some questions are marked **proposed**: they hand the model a source Ask is not given today (filing
summaries, commodity prices, theme notes for a theme question). They show what a model could do with it,
not what readers get now.

Every other question is sent the way the app sends it. News, government awards, company figures, insider
filings and the company health checks come from made-up stored rows (`stored` in the file) that the app's
own code turns into the lines it sends, so a change to that code changes what the questions ask. All
the four joining questions are made only of those.

A run has a request budget, so a new question replaces one. When an old run is scored again, its answers
to questions no longer in the file are left out, and the scorer says how many.

A case passes only when code says so: something was answered, all six guards hold, nothing had to be
cut, the figures are there and are the ones given, a gap is admitted, and the right confirm card shows
or none does. Time, tokens and the judge's marks for insight and usefulness sit beside that and never
turn a miss into a pass. A model never grades its own answers, on any provider.

To run it, start the "Model bake-off (app AI prompts)" workflow by hand with `scope: ask`:

- `targets`: one or more models from `src/lib/ai/model-pool.json`, cheapest first.
- `ask_groups`: only some of the six groups, to split a dear model over days. Empty asks all 37.
- `calibrate`: also puts 8 saved answers, four good and four flat, to both judges. If a judge cannot tell
  those apart, its marks mean nothing. Once is enough for each version of the judge.

Readers share the free allowances, so an Ask run has a rule (Lyra-comms, 26 Dec 2026): only Lyra-comms
starts one, and only between about 9:30 and 10:45am Sydney. The day's allowance is back at 11am, so
readers never lose a day to a test. In winter it is back at 10am, so the window is an hour earlier.

A run stops before it passes 6,000 of Cloudflare's 10,000 free neurons a day (reset 00:00 UTC), and
names the questions it left: start one Cloudflare run a day. The judges are on Groq, which gives each model 200,000 tokens a day.

Download the results file of each run, then:

```bash
node lyra-evals/ask.mjs run1/bakeoff-ts-results.json run2/bakeoff-ts-results.json
```

It writes one scorecard for all of them, with what Ask gives a reader today beside what the same models
do once they are given a source. Score from the commit the runs used: a changed prompt or case changes
what counts as right.

### Rules for choosing a model

Made-up or public market cases only. A model is offered for a job only when every case of that job's
set passes with `--repeats 3`. "Free" means the licence: say what machine, power and upkeep it needs.
No model is run on the founder's Mac without their yes; scoring runs in the bake-off. A rented card,
a new account or a paid run is the founder's yes each time.

## Also here (fill as the work appears)

- `ROADMAP.md` - what this domain is driving next.
- `PROJECT-STANDUP.md` - running status notes.
- `decision-register.json` / `risk-register.json` - decisions + risks owned here.
- `skill-chains.md` - which skill chains read/write this domain.
- Dated working docs + domain registries as they are produced.

This is a home, not a mandate: fill it as the work appears, delete it if Lyra never needs it.
