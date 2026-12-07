# Scoring one Lyra job on a local model (row 42)

**Status: ready to run, never run.** No model has been started, downloaded or called. Running one on
the founder's Mac needs the founder's yes first.

## The job to score first: the messaging exam

`messaging/exam/cases.json` - the writing Lyra sends on a schedule (read, briefing, guide, circle note).

- Every reader, company and figure in it is made up, so nothing private reaches the model.
- Code marks it (`src/lib/messaging/exam.ts`); no second model judges.
- The code-only message sits beside the model, type by type, so the question is not "is it good" but
  "is it ever better than no model at all".
- Nobody waits for these messages, so a slow local model is still usable.

A type is only worth offering a model for when it passes every case three times over.

## After it, and why not first

| Job | Why later |
| --- | --- |
| Signal explanation (`explain_signal`) | Short and all engine figures, but one eval case is too thin to decide on. Widen the set first |
| Free daily read | Already scored by the Model bake-off on GitHub's runner, which costs nothing and uses no Mac |
| Live chat | A reader waits; needs seconds |

## The run, once the founder says yes

Start any OpenAI-compatible server on this machine, then:

```bash
LYRA_LOCAL_URL=http://127.0.0.1:8080/v1 LYRA_LOCAL_MODEL=<model> node lyra-evals/run.mjs --label <name> --local yes --sets messaging_exam --repeats 3
```

The scorecard is written to `lyra-evals/results/<name>/`. Record the machine, the model, its licence
and the seconds per answer with the result: "free" means the licence, not the power or the upkeep.

A score here does not put a model into service. Nothing in production can reach this Mac.
