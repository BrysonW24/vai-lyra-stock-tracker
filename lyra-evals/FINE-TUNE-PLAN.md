# Fine-tuning plan: the free writers

**State on 13 Dec 2026 (0.266.0).** The export is built (`workers/stock_scanner/finetune_export.py`, tested in `tests/test_finetune_export.py`). Since 0.269.0 the free writers call `capture()`: the read after the app kept its prose (`free_daily_read.capture_read`), each briefing item as the guard keeps it (`free_evening_briefing.capture_item`). Nothing is captured yet, because no workflow sets `FINETUNE_CAPTURE_PATH`. No model has been trained, and no paid run or rented machine has been used.

## The order

1. **Prompt work first.** This is the team's order for free AI: evals with expected answers, the judge, locked guardrails, then better prompts.
2. **A better open model next.** The weekly bake-off and the free-evals scorecard compare models on the same fixtures.
3. **Tuning last, and only on evidence.** A tuned model is offered for a job only if the held-out test shows a gain that prompting cannot reach. Like any model, it must also pass that job's bar three times in a row (pass^3) before it takes the job.

The SaaS lane's local-model test (30 Nov) found the same thing: writing the house style into the prompt took style checks from 25% to 88% before any training ran.

## Which jobs, and which not

| Job | Module | In the export | Why |
| --- | --- | --- | --- |
| Market read | `free_read.py` (`market_read`) | Yes | Its input is the session's figures, the same for every reader |
| Evening briefing item | `free_briefing.py` (`free_briefing`) | Yes | Its input is one public page |
| App chat, circle chat on Telegram | `src/lib/ai/` | No | A reader's own words |
| Daily read, morning guide | `daily_read.py`, `morning_guide.py` | No | A reader's book |
| Paid briefing | `ai_briefing.py` | No | Written by Claude from web search; the provider's terms forbid training on its output |

## Why the worker captures, not the app

The app cannot give the examples back later:
- it keeps a session's facts for 14 days (`src/lib/updates/store.ts`);
- it serves only the latest read;
- it drops the page text a briefing item was written from before it stores the item (`storedItem` in `src/lib/updates/briefing-check.ts`).

The worker holds everything at the moment it writes: the system prompt, the user message, the answer, the model and the guard's verdict. With `FINETUNE_CAPTURE_PATH` set, `capture()` appends one JSON line for each writing step. Unset, it does nothing. It never raises, so a failed capture never stops a read or a briefing.

## What may train a model

`build` checks every rule again on every line, so an old capture file cannot carry in what the rules now keep out:

- **Shared jobs only:** `market_read` and `free_briefing`. A line from any other job is dropped.
- **Guard passed, nothing cut.** A model is taught what already reaches readers, never what the guard had to repair.
- **Open licences only.**
  - Apache-2.0 models (gpt-oss, Qwen3) are allowed by default.
  - Gemma or Llama output is allowed only with `--allow-licence gemma` (or `llama`), because a model trained on it takes on that licence.
  - A paid provider's output is never allowed.
  - An unknown model is kept out until it is added to `LICENCES`.
- **No personal data.** A prompt or answer that holds an email address is dropped, even though these jobs carry none by design.
- **Worth reading.** The answer's zest (`free_evals.py`) must be at or above the floor.
  - The floor is 60 for now, and it is provisional.
  - Set it from the free-evals scorecards: the 13 Dec before-and-after runs give the first baseline.
- **One copy of each prompt.** An exact repeat keeps its best answer.
- **Split by day.**
  - The newest fifth of the days go to test, the tenth before them to valid, the rest to train.
  - No day is ever in two splits, so a model is never tested on a day it trained on.

The output is `train.jsonl`, `valid.jsonl` and `test.jsonl` in the chat format `mlx-lm` reads (`{"messages": [system, user, assistant]}`). `manifest.json` holds counts, day ranges, models, licences, prompt versions, reasons for dropped lines and each file's sha256; it never holds text. `--out` must be outside the repository: training text is never committed.

```bash
python -m workers.stock_scanner.finetune_export build --out ~/lyra-finetune/2027-03 capture-*.jsonl
```

## How much data, and when

- About one market read for each US session (roughly 21 a month), plus the evening's briefing items.
- The manifest says `ready: true` once the train split holds 200 examples and test holds at least one. At these rates that takes about three to six months of capture, fewer if the guard and zest keep most answers.
- Captures have to outlive the runs:
  - Actions artifacts expire (the bake-off keeps its own for 30 days);
  - the database is at 407 of 500 MB, so it is no home for them.
- **Decision for the founder:** keep each run's capture as an artifact with the longest retention the repository allows, and download a month's worth to a folder on the Mac outside the repository, monthly. A capture holds only public figures and public pages.

## The test, when there is enough

These are the four arms, each scored on the same held-out `test.jsonl` and the free-evals fixtures with the production guards:

1. the base model with today's prompt;
2. the base model with the best prompt found by then;
3. the tuned model with a minimal prompt;
4. the tuned model with the best prompt.

Arm 3 or 4 has to beat arm 2 on accuracy (guard pass rate, figures right, sentences cut) with no rise in guard escapes, and then pass^3. A gain in zest alone is not enough.

**Where training could run.** Each option is a separate founder decision, and none has been tried for Lyra:

- **This Mac with `mlx-lm` (LoRA on a small model).** It needs mains power and free memory. The SaaS lane's notes give the conditions.
- **A rented graphics card for a 20-30B model.** About US$2.40 to US$3.30 for three hours on the SaaS lane's estimate. A paid run is the founder's yes each time.
- **Serving.** Groq serves base models only, so a tuned model needs a host that takes a LoRA adapter, or Lyra's own machine through the local-model action. Check which hosts take adapters at the time; this plan does not assume one.

## Not done

- **Setting `FINETUNE_CAPTURE_PATH` and uploading the file in the free workflows.** That is a workflow change, so Lyra-comms reviews it.
- **A firmer zest floor.** The free-evals scorecards of 13 Dec (runs 49071968795 and 49074614881, on #911 and #912) put every model's average zest between 74 and 97, so the provisional floor of 60 stays: it drops only clearly dull answers. Revisit it on the first real captures.
- **Any training run.**
