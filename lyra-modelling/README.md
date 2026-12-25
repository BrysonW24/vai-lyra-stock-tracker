# lyra-modelling

> Lyra's modelling home: the deterministic score's source of truth **and** the research + planning for
> Lyra's predictive models. Founder-facing operating domain in Lyra's `lyra-<domain>` structure - see
> [`../lyra-folder-convention.md`](../lyra-folder-convention.md).

## What lives here

- **The deterministic score model** - the reset-band (RSI 35-50), improving-but-negative MACD histogram,
  and within-~10%-of-60-low logic the engine turns into a score. This is the always-on backbone.
- **Predictive-model research + planning** in [`research/`](./research/).
- **Reference diagrams** (renamed 2026-07-30 from UUID captures), three sets:
  - `deck-1of7 ... 7of7-*.png` - the Emerging Winner Engine 6-model deck (overview + Models 1-6). The authoritative visual spec for `workers/emerging_winner/`.
  - `families-1of5 ... 5of5-*.png` - candidate model families (GBDT, Temporal Fusion Transformer, TCN/GRU/LSTM, Dynamic Graph NN, Stacked Ensemble + Uncertainty).
  - `architecture-*.png` - the end-to-end predictive-modelling and model hosting/inference architecture posters.
  - `architecture-training-dataset.jpg` - how the training dataset is formed: source systems, ingestion and normalisation, the curated per-stock-date feature and label tables, storage, training and evaluation, and how Lyra uses the result (added 2026-12-07).
  - `roadmap-model-generations.png` - the roadmap picture of the stack as layers, from the deterministic scorecard to a final ensemble (renamed 2026-12-07 from `image.png`). Its "Gen 0 to Gen 4" are architecture layers, not the numbered evaluation rounds in [`GENERATIONS.md`](./GENERATIONS.md), and the status chips on it are as drawn: the current status of every model is the in-app `/models` page and [`../lyra-evals/MODEL-REGISTRY.md`](../lyra-evals/MODEL-REGISTRY.md).
  - `roadmap-what-the-model-learns.jpg` - the label choices weighed for the prediction engine and how Model A (timing) and Model B (discovery) share one platform (added 2026-12-07). The targets in force are pre-registered in [`PREDICTION-TARGETS-PREREG.md`](./PREDICTION-TARGETS-PREREG.md); where the picture and that file differ, the file wins.

  The pictures are design and roadmap material. They show where the predictive layer is heading, not a
  claim about what a reader sees today, and none of them is advice.

## Built today, and what comes next

![Lyra predictive modelling: what is built today and what comes next](./architecture-today-and-next.svg)

[`architecture-today-and-next.svg`](./architecture-today-and-next.svg) is the one picture to trust for status. Every box
was checked on 2026-12-07 against the code on main, the repository variables, the workflow run history and
read-only counts on the production database. The older pictures in this folder are design and roadmap
material; where their status chips differ from this one, this one wins. Redraw it when a box changes.

In short: the deterministic score is live and scores about 100 US names twice an hour. Its track record is shown on the
live site but has stopped growing: 3,194 outcomes, newest signal measured 31 Jul 2026, last row added 22 Oct 2026, because
the nightly job that adds to it has not passed since October (checked 2026-12-07). The Emerging Winner Engine is written,
back-tested on 27,420 point-in-time rows and examined three times. Since 10 December 2026 its weeknight job also
scores real US and Australian listed companies, up to 300 a night, and keeps each prediction. These are research
records, not proven picks: a prediction is settled only when the share doubles, falls 80% or reaches 12 months, so
almost none is settled yet. The picture was drawn earlier and still shows the engine as not switched on; on that
point this paragraph wins (checked 2026-12-26 against the nightly job's logs). The event model, every model family on the `families-*` cards and any graph model are designs
with no code.

## The models on the table

Two model classes, one shared platform. Full framing in the research docs.

| Model | What it answers | Status |
| --- | --- | --- |
| **A - Event model** (the `families-*.png` + `architecture-*.png` diagrams) | "Will stock X hit +20% in 21/63/126 days?" - technical momentum on liquid names | Designed (diagrams); substrate mostly exists in-repo |
| **B - Emerging Winner Engine** (flagship) | "Does this small cap resemble the companies that became outsized winners?" - a 10-domain structural archetype classifier | **Built and back-tested; scoring real companies on weeknights since 10 December 2026, for research only (checked 2026-12-26).** The full stack is in [`../workers/emerging_winner/`](../workers/emerging_winner/) and is scheduled in the nightly workflow, and it scores the real universe only while the repository variable `EW_REAL_UNIVERSE` is `1`, which it now is. Each run adds up to 300 predictions to the production ledger (migrations 056 and 057, applied 2026-12-07), and a prediction in it cannot be changed or deleted. Only model 2 is trained (a logistic regression, `real-v1`); models 1, 4, 5 and 6 are rules and model 3 is a stand-in. |

Decision (2026-07-29): **build B first**; A is a fast-follow *timing* tenant on the same rails. The
end-state combines them - archetype says "future winner," event says "timing is turning now."

> **Are we actually improving?** The version timeline + the north star (out-of-sample holdout lift@k)
> live in [`../lyra-evals/MODEL-REGISTRY.md`](../lyra-evals/MODEL-REGISTRY.md), graded in
> [`../lyra-evals/MODEL-REPORT-CARD.md`](../lyra-evals/MODEL-REPORT-CARD.md). This folder holds the
> *research + spec*; that folder holds the *scoreboard*.

## The one law it must never break

The **deterministic engine decides; AI only explains and never invents a number.** This holds for the
predictive models too: winner-similarity / probability / percentile are engine-owned numbers, rendered as
metric-grid keys, never AI prose; the models **inform**, they never **decide** an action; research only,
never advice, never a price target, never "buy."

Any change to the score model here must stay in lockstep with its two executable implementations -
[`src/lib/score-model.ts`](../../src/lib/score-model.ts) (TS) and
[`workers/stock_scanner/signal_engine.py`](../../workers/stock_scanner/signal_engine.py) (Python) -
cross-checked by the golden vectors in [`contracts/score-golden-vectors.json`](../../contracts/score-golden-vectors.json).
Change the model here, then the code, then re-prove parity; never let a doc drift ahead of the tested engine.
