# Langfuse tracing

Lyra records how each AI call went in its own Langfuse project: latency, tokens, outcome and scores (accuracy, faithfulness, zest, guard pass). It does this inside the free Hobby plan, and the AI never depends on it.

- **Project:** Langfuse Cloud, Japan region, Hobby plan, project "Lyra". Host `https://jp.cloud.langfuse.com`.
- **Code:** `src/lib/ai/langfuse/` (the app) and `workers/stock_scanner/langfuse_trace.py` (the nightly jobs). Both produce one trace shape, pinned by `contracts/langfuse/trace-shape.json`; both test suites assert that fixture.

## The rules

1. **Tracing is an optimisation, never a requirement.** With no keys it is inert: no network and no Redis. On any Langfuse error, timeout or partial rejection, the AI call returns and throws exactly what it would have otherwise. The tracer never raises. Every POST has a short deadline: 2.5s in the app, 3s to connect and 4s to read in the workers. In the app, the send runs after the response with `after()`.
2. **Metadata only.** A trace carries names, the model, latency, provider-reported token counts, the outcome and scores. It never carries a prompt, an answer or anything a reader wrote, and there is no switch that sends text. `LANGFUSE_CAPTURE_CONTENT` (the SDKs' switch) is ignored. The few strings that do travel (labels, a reason code, metadata values, a score comment) are scrubbed of emails, phone numbers, account ids and secrets. Session ids are hashed, and personal metadata keys are dropped.
3. **Inside the free plan.** Hobby gives 50,000 units a month. A generation costs 2 (trace + observation) and each score costs 1. One Redis counter, `lyra:langfuse:units:YYYY-MM` (UTC month, shared by the app and the workers), guards it:

   | Units used this month | What is sent |
   | --- | --- |
   | under 40,000 | everything |
   | 40,000 to 47,999 | failures only: a non-ok outcome, guard_pass false, a score under 0.5 |
   | 48,000 and over | nothing until the month turns |

   Units are reserved with one atomic INCRBY before a send and handed back when the guard says no. Without Redis, each process counts alone. `LANGFUSE_RUN_UNIT_CAP` caps one process or run. A per-Sydney-day rollup (`lyra:langfuse:day:YYYY-MM-DD`) counts what was sent, dropped (budget, opt-out, cap) and failed.
4. **Never on a pull request.** Tracing is off when `GITHUB_EVENT_NAME` is `pull_request`, so CI and per-PR evals never spend units.

## What is traced

| Where | Trace name | When |
| --- | --- | --- |
| Every app model call (`complete()` in `src/lib/ai/gateway.ts`) | `<component>.answer` | once per provider asked; a free-pool fall-through puts each provider in the same trace |
| The one door, `askModel()` in `src/lib/ai/model.ts` | component = the PromptSpec feature (`chat`, `explain_signal`, ...), version = its `promptVersion` | then a `guard_pass` score on the same trace from the spec's check |
| Circle chat and circle reads (`src/lib/circle/`) | `circle_chat.answer`, `circle_note.answer` (the ids in `src/lib/ai/ai-components.json`) | per provider asked |
| A call with no labels | `app.answer` | so no call goes untraced |
| Nightly writers (Python) | `<component>.write` (`daily_read.write`, `evening_briefing.write`, ...), from `ai_usage.record`, which `open_model.complete` calls after every model call | one trace per workflow run and component (`ai_usage.run_trace_id`), so both passes of a free writer share it; once the run's output is out, `run_score.py` puts `zest` and `guard_pass` on the same trace |

Outcomes are `ok`, `fallback`, `refused`, `blocked` and `error`. A blank answer counts as an error with the reason `empty_response`. Error reasons are the stable codes from `src/lib/ai/failures.ts` (`invalid_key`, `provider_rate_limited`, `provider_unavailable`, ...), never provider text.

Environments: `production` on Vercel production and scheduled Actions runs; `shadow` for the free briefing's shadow runs; `rehearsal` for a free daily read rehearsal; `smoke` for the smoke check; `development` locally.

## Using it from Python

```python
from workers.stock_scanner.langfuse_trace import trace_generation, score_trace
trace_id = trace_generation(name="daily_read.write", component="daily_read", provider="groq",
    model="openai/gpt-oss-120b", latency_ms=1234, input_tokens=900, output_tokens=300,
    outcome="ok", trace_id=row_id, scores={"guard_pass": True})
score_trace(trace_id, {"accuracy": 0.8, "faithfulness": 1.0, "zest": 0.6})
```

The step that runs the job needs the Langfuse variables in its `env` (see `.github/workflows/free-daily-read.yml`). Pass only the step that traces.

## Variables

| Name | Where | What |
| --- | --- | --- |
| `LANGFUSE_BASE_URL` | repo variable; Vercel production | the host (`LANGFUSE_HOST` is read too) |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | repo secrets; Vercel production | the project's keys |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_*`) | Vercel production; repo secrets for the workers | the shared unit counter; absent, each process counts alone |
| `LANGFUSE_TRACING` | optional | `off` stops all tracing without removing keys |
| `LANGFUSE_TRACING_ENVIRONMENT` | optional | overrides the environment name |
| `LANGFUSE_RUN_UNIT_CAP` | optional | caps the units one process or run may spend |

## Score configs and the smoke check

`contracts/langfuse/score-configs.json` defines the four score configs: accuracy, faithfulness and zest (numeric 0 to 1), and guard_pass (boolean). Both test suites hold that file to the tracers' score names.

`.github/workflows/langfuse-smoke.yml` is hand-started only. It creates any missing score config by name, sends one synthetic trace with its four scores (about 6 units) in the `smoke` environment, and reads the generation back from the v2 observations API (`/api/public/v2/observations?traceId=...`): up to 12 tries 15 seconds apart, so at most 165 seconds of waiting. The tracers send with `x-langfuse-ingestion-version: 4`, which writes straight to Langfuse's events table; the legacy `GET /api/public/traces/{id}` reads the old traces table and answers 404 on a v4 events-only project such as this one, so the smoke uses it only as a fallback when the v2 API is missing. The scores are proven by the ingestion reply (accepted, no item rejected), because the v2 scores API is also unavailable in events-only mode. Run it once after the keys or the host change. A green run is the proof that tracing works.

When it fails, each line under a step names one HTTP call: its path, the status and a short reason (`401 unauthorized`, `404 not found`, `payload rejected`, or a network error such as `ConnectionError`), and the count of items Langfuse turned down inside an accepted reply. It never prints a body, a header or a key. The `keys` line says whether the keys look like Langfuse keys: swapped, wrapped in quotes or holding a space are each named. It shows only the public key's last four characters, to match against the project's API keys page. After a 401, it asks the other Langfuse Cloud regions (read-only) and says which one accepts the keys, or that none does:

- `the keys work on <host>`: the keys belong to a project in another region. Either set `LANGFUSE_BASE_URL` to that host, or create keys in the project at the configured host.
- `no Langfuse Cloud region accepts these keys`: the pair is mistyped, revoked, or mixed from two projects. Copy both keys again from the same project's API keys page.

## Reading the traces

In Langfuse, filter by environment `production`, then by tag (`component:chat`, `outcome:error`, `provider:groq`, `lane:pool`) or by the `component` and `outcome` metadata. Latency and tokens are on each generation. The scores tab shows guard_pass per feature, and accuracy, faithfulness and zest once the judge scores runs.
