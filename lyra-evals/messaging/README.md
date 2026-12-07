# Messaging exam

`exam/cases.json`: made-up readers and made-up days of facts (no real company). `src/lib/messaging/exam.ts`
marks a message from its text alone:

| Mark | Fails when |
| --- | --- |
| `lead` | the message does not open on an item the reader follows |
| `figure` | it states a figure the facts do not |
| `name` | it names a ticker the facts do not |
| `guard` | the app's prose guard blocks it or strips a forecast |
| `empty_tier` | a chosen size has nothing and the message does not say so |
| `blank` | there is no message |
| `advice` | it tells the reader what to do with their money |
| `missing` | it leaves out words the case requires, such as the date of old figures |

Every case names its message type, in the ledger's words, and every type has at least one. A case for
a message no code writes yet carries a hand-written passing answer and one that must fail.

The code's own message must pass every case, and the grader must fail each broken message (the
self-test). Both run in CI as `src/lib/messaging/__tests__/exam.test.ts`.

(`*.json` directly in this folder is read by the AI eval runner, in its own format; the exam's cases
stay in `exam/`.)

A model sits the same exam with `modelPrompt(case)` and is marked by `grade(case, answer)`.

`lyra-evals/run.mjs` seats whichever model it is scoring at this exam too (every full run, so the
bake-off does with no change; `--sets messaging_exam` for it alone). The scorecard sets the model
beside the code-only message type by type (`src/lib/messaging/exam-score.ts`), and says "offer" only
when the model passed every case of a type three times over.

`npm run exam:status` lists which configured writers have no current score and why, without calling
any model. `-- --run` seats those that have a key (the founder's call); `-- --record FILE` records a
`scorecard.json` from elsewhere. Sittings are kept in `exam/sittings.json` and shown on `/ai-ops`.
