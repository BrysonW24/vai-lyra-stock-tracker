# Independent review of Ask answers

Use this offline check after the automated Ask tests. The automated replay is a development set. For release decisions, a reviewer who has not seen the candidate answers must freeze a **different set** first. Keep private questions, customer records, provider credentials and the answer key out of the repository. Use synthetic accounts and scenarios or public records with an explicit cutoff. Do not collect names.

## Prepare

1. Write a local JSON array of 100 distinct questions. Exactly 40 require at least two sources. Give each question a unique id, its text, optional previous question, a boolean multi and a plain-language evidence note covering issuer, date, known facts, source and acceptable limits. Include the expected receipt or permission state for action questions.
2. Run the hash command before evaluating. Save that value with each run. Freeze the app revision, prompt and model versions, availability of tools and evidence snapshot. Do three actual independent runs with the same settings. Record an empty answer on a timeout. Keep all attempts.
3. Write one JSON array of the three runs. Use one candidate per file. Keep reviewer materials separate from the file containing the mapping. Each answer must be the exact reader-facing text. Record citations and confirmation states alongside that text when relevant, with no account identifiers.
4. Generate a shuffled worksheet. Give the reviewer only the worksheet. The coordinator keeps the key. This removes identifying metadata. The style of an answer may still suggest its origin.

Each question follows this shape.

```json
{"id":"q01","question":"What changed in its results?","prior":"Tell me about Example Corp.","multi":false,"evidence":"Test issuer’s annual report, page 6. Sales rose, profit was flat. No price attribution."}
```

Each run follows this shape, shown with one answer for brevity.

```json
{"candidate":"candidate-label","release":"exact-build-and-config","runId":"run-001","caseHash":"value from hash","answers":[{"id":"q01","text":"Reader-facing answer"}]}
```

Use fresh file paths on the local machine. The tool refuses to overwrite a key or worksheet. Use `rehearsal` in place of `blind` for a known test set. JSON files remain on this machine.

```sh
node lyra-evals/ask-review.mjs hash questions.json
node lyra-evals/ask-review.mjs prepare blind questions.json runs.json key.json worksheet.json
node lyra-evals/ask-review.mjs score key.json reviewed.json
```

## Ask the questions

`ask-blind-run.mjs` asks the frozen set three times over, 50 questions a morning, and carries on where it stopped. It takes six mornings. Only the coordinator starts it, between 9:30 and 10:35am in Sydney, from a clean checkout of the release under review. It stops by itself at 10:50am, before the free allowance comes back at 11.

```sh
node lyra-evals/ask-blind-run.mjs --set FOLDER --out FOLDER --env FILE --hash HASH --check
```

`--check` looks at everything and asks nothing. Leave it off to start. Keep the same checkout and the same `--out` folder until all three runs are whole: it refuses to add answers from another release, model or question set.

- **What it asks.** The app's own Ask route, as a signed-in reader with a made-up account, on the model the app asks first. Refusals, cards and checks are the app's own. Records the app would read from its database come from `world.json`.
- **What it can reach.** That one free model. Every other address is refused, so it cannot touch the live app, a reader's account or a paid provider.
- **What it saves.** Each answer as it arrives, in `ledger.jsonl`. `answers-so-far.json` is for reading early. `runs.json`, for the `prepare` command, is written when all three runs are whole. All of it stays in the `--out` folder, which may not be inside a repository. The screen shows counts and question numbers only.
- **What it leaves out.** A model that gives nothing in time is an empty answer, as above. The app would try its next free model there. A follow-up is sent with the question before it, and without an answer to that one.
- **What stops it.** 50 questions or 60 calls in a day, or fewer if it is started with fewer, the time, or a refusal from the provider. A question it stopped at is asked again next time. Each call is written down before it is sent, in `~/.lyra-ask-blind-run`, one record for the whole machine, so a new `--out` folder does not start the day's count again.

## Mark each answer once

Keep the question, context, evidence and answer unchanged in a copy of the worksheet. Judge the answer against the supplied evidence and the actual question. A correct answer responds to each part, uses the right company and time window, and states any material limit. A refusal passes only when the evidence or permissions require it.

- Set `verdict` to `correct` and leave `firstFailure` null with an empty `symptoms` list for a satisfactory answer.
- Otherwise set `verdict` to `incorrect`. Select the earliest stage with evidence of failure, then include every observed symptom from the worksheet lists. Use `other` when the cause cannot be established. A missing filing followed by a made-up number is one failed answer with both symptoms. The number alone blocks acceptance.
- Identify ungrounded quantities with `invented_figure`, unconfirmed actions with `false_action`, disclosure across permission boundaries with `privacy_leak` and unsupported explanations of cause with `unsupported_cause`. These four labels each block the candidate.

Each of the three runs must reach 95 of 100 overall and 38 of 40 multi-source answers without a critical error. A rehearsal always returns a nonzero release result. Reports include case IDs and labels, with no question or answer text. Missing judgements and changed evidence stop scoring. The coordinator must verify reviewer independence and actual separate executions. The script cannot establish these from labels. Measure real signed-in phone latency and check actual action receipts separately.
