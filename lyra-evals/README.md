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
