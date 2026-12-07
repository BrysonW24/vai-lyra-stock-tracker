# Model scheme: Lyra beside the Vivacity SaaS - 7 December 2026

Lyra read at `main` = `a8446f7` (v0.144.0). SaaS read from `vivacity.ai-saas` `origin/main` =
`9e414b225`. The SaaS sources are `docs/ai/model-calls.md`, `src/lib/ai/model.server.ts`,
`src/lib/ai/whose-words.ts`, `scripts/local-evals/`, `evals/enquiry/` and `scripts/`.

This is the "before" picture. The calls table is kept current as the lane lands its changes; the
gaps list says which are closed.

## Side by side

| Rule | Vivacity SaaS | Lyra before this lane |
| --- | --- | --- |
| One door | `requestStructured` in `src/lib/ai/model.server.ts` | Four: `answerWith`, `complete`, `completeFromPool`, and `run-agent.ts` calling `complete` itself |
| Request | A fixed prompt, one code-built message, an answer in a fixed shape, no tools | A fixed prompt plus a code-built message. Free text for most calls, JSON for three. No model-chosen tools |
| Prompt version | An id per call (`enquiry-reply-v13`) | Workers hash theirs (`generation_record.prompt_version`). The app's calls have none, so `ai_runs.prompt_version` is empty for them |
| Whose words | A `words` label per input; the type check fails without it | None |
| Usage record | A usage feature per call, one ledger row per request | Chat and the two agents write `ai_runs`. Brief, signal explanation, scout read, findings view, smart money and the circle write nothing |
| Provider storage | The provider is told not to store the request | Not said on OpenAI's Responses call, whose default is to store |
| Model choice | `AI_MODEL` and tiers; a model pass list | A caller's own key, then a hosted key for entitled readers, then the free pool of open models (`LYRA_FREE_POOL`) |
| Open models | Scored on the app's own eval sets by `scripts/local-evals/run.mjs` | The bake-off scores two worker tasks. No app feature is scored |
| Offline eval sets | Per feature, with saved reference and known-bad answers | A guardrail golden set (`src/lib/ai/eval/`). No per-feature set |
| Live paid runs | `scripts/founder-live-evals.sh`, run by the founder only | None for the app |
| Output checks | Holds and scorers shared by the app and the evals | `guardProse`, the advice and prediction contracts (`contracts/guardrails/advice.json`), injection screening, schema validation. Stronger than the SaaS on figures |

What Lyra keeps that the SaaS does not have: a deterministic engine that owns every number and a
guard that removes any figure the model was not shown; a free pool open without sign-in, capped per
caller; a figures-only answer when no model can write.

## Every model call in Lyra

"Whose words": `reader` is what the person using Lyra typed or supplied (their book included),
`outlet` is text a news source or other third party wrote, `engine` is what Lyra's deterministic
code computed, `ours` is text Lyra's authors wrote (instructions, curated docs and evidence).

### In the app (TypeScript)

| Call | Prompt version | Inputs and whose words | What starts it | Model pool | Guard |
| --- | --- | --- | --- | --- | --- |
| Chat answer (`/api/ai/chat`) | `chat-answer-v2` | conversation: reader. profile and limits: reader. tone and rules: ours. dashboard context: engine. device book: reader. trade log and alerts sent: reader. docs excerpt: ours | A reader's message | Own key, hosted key (entitled), free pool | Injection screen on every turn, `guardProse`, figures-only fallback |
| Daily brief phrasing (`/api/ai/brief`) | `daily-brief-v1` | brief facts: reader (the browser posts them back). audience: ours | Dashboard load (own or hosted key); a tap (free pool) | Own, hosted, free pool on a tap | Injection screen, `guardProse` |
| Signal explanation (`/api/ai/explain-signal`) | `explain-signal-v1` | symbol: reader. signal facts: engine | Drawer open (own or hosted key); a tap (free pool) | Own, hosted, free pool on a tap | Symbol pattern, `guardProse` |
| Scout card read (`/api/community/ideas/brief`) | `scout-brief-v1` | card title: engine. headlines: outlet | A tap on a scout card | Own, hosted. Cached 24 h when Lyra pays | Injection screen, `guardProse` |
| Findings view layout (`/api/findings/genui`) | `findings-view-v1` | finding: engine. framing: reader | "See what this could look like" | Own, hosted | `validateGenUIView` (no figures in prose), deterministic view fallback |
| Research analyst (`/api/ai/agent`) | `research-analyst-v1` | symbol and question: reader. evidence: ours | **Nothing: the route has no caller** | Own, hosted | Evidence-number check, guardrails engine, strict schema, citations |
| Trade readiness (paper bot) | `trade-readiness-v1` | symbol: reader. signal snapshot: engine. evidence: ours | `/api/trading/paper-bot` and its command route | Own, hosted | Same as research analyst; the schema cannot express an order |
| Smart money extraction (`/smart-money`) | `smart-money-v1` | headlines: outlet | **Every view of the page**, when `ANTHROPIC_API_KEY` and `FINNHUB_API_KEY` are set | Paid Anthropic key only | Injection fencing and row shape. No check that a company is in the headlines |
| Circle chat (`src/lib/circle/converse.ts`) | none | question and history: reader. holdings: reader. board and session read: engine. headlines: outlet | A member's Telegram message | Free pool only | Injection screen, `guardProse` against computed facts |
| Circle read note (`src/lib/circle/reads.ts`) | none | world board: engine. headlines: outlet | The twice-daily read | Free pool only | `guardProse`, no figures at all, no contradiction of the board |

### In the workers (Python)

| Call | Prompt version | Inputs and whose words | What starts it | Model | Guard |
| --- | --- | --- | --- | --- | --- |
| Daily read (`daily_read.py`) | hash | fact sheet: engine | `daily-read.yml` (paused) | Paid: `claude-opus-5-5` | `ai_read_guard` |
| AI briefing (`ai_briefing.py`) | hash | web pages: outlet. universe and holdings: engine, reader | `ai-briefing.yml` (paused) | Paid: Claude with web search and fetch (the one call with tools) | `briefing_guard`, each item against its page |
| Content review (`content_judge.py`) | hash | sent message: ours. evidence: engine | `content-review.yml` (paused) | Paid: `claude-opus-5-5` | Structured scores |
| Free daily read (`free_read.py`) | hash | fact sheet: engine | `free-daily-read.yml` | `OPEN_MODEL_CHAIN`, default the runner model | `ai_read_guard` |
| Briefing item (`free_briefing.py`) | hash | one page: outlet | The free briefing run | `OPEN_MODEL_CHAIN` | `briefing_guard.check_item` |

The morning guide uses no model.

## Gaps

1. **No single door** for the app's calls, so each caller repeats credentials, budget and audit.
2. **No prompt versions and no word labels** on the app's calls.
3. **Usage is half recorded.** Six of the ten app calls leave no row.
4. **`/ai-ops` and `/api/ai/metrics` read one process's memory.** Production writes to `ai_runs`,
   so both show 0 runs.
5. **No per-feature eval set and no runner** for a candidate open model on the app's features.
6. **The model order is spread** across `DEFAULT_POOL`, `DEFAULT_MODELS`, the workers' environment
   and the bake-off's matrix.
7. **Smart money calls a paid model on every page view** with no cache, cap, record or grounding
   check.
8. **OpenAI may keep requests**, which carry holdings: `store: false` is not sent. The Google
   adapter puts the key in the address, where request logs can catch it.
9. **Three routes have no caller:** `/api/ai/agent`, `/api/ai/insights`, `/api/ai/metrics`.
10. **Chat cannot see the reader's trades or alert history**, so "what did you alert me to?" has no
    grounded answer.
11. **The daily brief's facts come from the browser**, so its guard checks the answer against what
    the client sent. The result only reaches that same client; rebuilding the brief on the server
    would close it.
12. **No model pass list.** Nothing stops `LYRA_FREE_POOL` naming a model that was never scored.

## What Lyra reuses from the SaaS's local-model work (their briefing of 7 December)

Sources: the SaaS lanes' `LOCAL-MODELS-REPORT.md`, `OPEN-MODEL-PLAN-2026-11-29.md` and
`AI-CHOICE-AND-GATEWAY-2026-11-30.md` (read only). Their numbers are theirs, on their sets: small
samples of made-up cases.

| From the SaaS | In Lyra |
| --- | --- |
| The harness shape: the app's own cases, prompts, checks and scorer against any OpenAI-compatible endpoint, a scorecard per label | Reused: `lyra-evals/run.mjs` |
| The rules: made-up or public cases only; "free" means the licence, so state machine, power and upkeep; a model is offered for a job only after passing that job's bar three times; a rented card, a new account or a paid run is the founder's yes each time | Adopted as written (`lyra-evals/README.md`). Lyra's bar for an app feature: every case passes, with `--repeats 3` |
| "No model run on this Mac" | Followed: nothing was run. Real scoring happens in the Model bake-off on GitHub's runner |
| Their cost table (per 1,000 drafts: cheapest cloud about US$0.33-0.37, a local machine about A$0.04 of power plus A$2,699) | Usable as a guide only: Lyra's prompts differ in size. Lyra's runner floor costs nothing in money (a public repository's free runner) and one to four minutes a read |
| `claude-shim.mjs` (a Claude baseline through the signed-in CLI) | Not ported. It should work with `--endpoint` unchanged; not tried |
| The two models on this Mac | Not used. Qwen3.5-9B is already in Lyra's bake-off matrix, downloaded on the runner |
| A level per business, a money cap, tuning per customer | Not applicable yet: Lyra has no per-customer model setting |

### The first Lyra job worth scoring on a local model

The principal's suggestion was the free daily read and the circle's note, because nobody waits on
them. Checked against the code:

- **Free daily read: already there.** It is written by Gemma 4 E4B on the runner today
  (`free-daily-read.yml`), and the bake-off scores it on three real sessions through the production
  guard. Its first runs found factual slips in most models' reads, Qwen3.5-9B included (4 of 6 with
  thinking off). So the next step is not a new run but the three-passes bar on the writer in use.
- **"Fails safe" is only partly true.** Code removes a figure that was not given and removes advice.
  A true figure given the wrong meaning is caught only by the specific checks in `read_meaning.py`,
  and a wrong claim in words with no figure can pass. A weaker model needs scoring even here.
- **Circle note: second, and it needs a change first.** It is written inside the app on Vercel from
  the free pool, which cannot reach a model on a runner. It would have to be written in
  `circle-reads.yml` and posted in, as the free read is, and it has no eval set (lane F).
- **Live chat: last.** It needs seconds, and the runner models take minutes.
- **Best candidate inside the app, for a hosted open model:** the signal explanation. Short, its
  facts are all engine figures, and a failure only means no commentary.

## Landed

**0.149.0 - one door.** `askModel()` in `src/lib/ai/model.ts` is the only way the app asks a model.
A call is a `PromptSpec`: prompt version, usage feature, a label for every input
(`src/lib/ai/whose-words.ts`), a `render` and a `check`. The specs are in `src/lib/ai/prompts/`
(the two agents in `run-agent.ts`), listed in `prompts/index.ts`. `model-door.test.ts` fails if
anything else reaches a provider. Closes gaps 1, 2 and 3 for the app's eight calls (the circle's two
are listed below), 7 and 8. The agent route's own budget charge moved into the door, and an agent run
that fails now says which kind of failure rather than repeating the provider's message.

**0.149.1 - open models and eval sets.** `src/lib/ai/model-pool.json` names the free pool's order,
the candidates and who may use a paid key. `lyra-evals/` holds a set per feature with saved good and
known-bad answers, a runner and the founder's paid script; the bake-off runs the runner. The first
run of the sets found one advice form the contract let through ("so consider buying"), now a rule.
Closes gaps 5 and 6 for the app (the workers' chain stays in their environment). Gap 12 stays until
a bake-off has produced scorecards to build a pass list from.

**0.149.2 - usage you can see.** `/ai-ops`, `/api/ai/metrics` and `/api/ai/insights` read the last
30 days of `ai_runs` (`src/lib/ai/run-history.ts`), founders only. Chat answers "what did you alert
me to?" and "show my trades" from the reader's own rows, read with their session
(`src/lib/ai/reader-history.ts`, `chat-answer-v2`). Closes gaps 4 and 10.

### The three routes with no caller (gap 9)

| Route | Recommendation |
| --- | --- |
| `/api/ai/agent` | **Wire** (lane B): a "What is the evidence?" button on the ticker page. It is already guarded, cited, budgeted and recorded, and it is the one AI feature a reader cannot reach |
| `/api/ai/metrics` | **Remove**: `/ai-ops` draws the same report on the server |
| `/api/ai/insights` | **Remove or wire into `/ai-ops`**: its question themes still come from one server's memory, so on Vercel they are almost always empty. Keeping it means giving the questions a durable store first |

## Outside this lane

- `src/lib/circle/converse.ts` and `reads.ts` (principal): move both calls to the door so they get
  a prompt version, labels and a usage row.
- `workers/` (lane A): the paid Python calls have their own versions and ledger and are left as
  they are. Their prompts are scored only by the bake-off's two tasks.
- `src/app/api/trading/paper-bot/route.ts` (lane C): the propose path runs trade readiness on a
  hosted key with no budget charge. Passing `creds` whole (with its `source`) to `proposeBotRun`
  charges it in the door; the command route must then drop its own charge or it is counted twice.
