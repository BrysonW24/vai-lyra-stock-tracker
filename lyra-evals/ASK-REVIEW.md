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

## Mark each answer once

Keep the question, context, evidence and answer unchanged in a copy of the worksheet. Judge the answer against the supplied evidence and the actual question. A correct answer responds to each part, uses the right company and time window, and states any material limit. A refusal passes only when the evidence or permissions require it.

- Set `verdict` to `correct` and leave `firstFailure` null with an empty `symptoms` list for a satisfactory answer.
- Otherwise set `verdict` to `incorrect`. Select the earliest stage with evidence of failure, then include every observed symptom from the worksheet lists. Use `other` when the cause cannot be established. A missing filing followed by a made-up number is one failed answer with both symptoms. The number alone blocks acceptance.
- Identify ungrounded quantities with `invented_figure`, unconfirmed actions with `false_action`, disclosure across permission boundaries with `privacy_leak` and unsupported explanations of cause with `unsupported_cause`. These four labels each block the candidate.

Each of the three runs must reach 95 of 100 overall and 38 of 40 multi-source answers without a critical error. A rehearsal always returns a nonzero release result. Reports include case IDs and labels, with no question or answer text. Missing judgements and changed evidence stop scoring. The coordinator must verify reviewer independence and actual separate executions. The script cannot establish these from labels. Measure real signed-in phone latency and check actual action receipts separately.
