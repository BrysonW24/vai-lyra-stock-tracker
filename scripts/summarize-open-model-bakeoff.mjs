/** A small, safe Actions summary. Raw model responses stay in the private run artifact. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const safe = (value) => String(value ?? '').replace(/[^A-Za-z0-9@/.:_+ -]/g, '').slice(0, 120);
const readJson = (path) => existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;

const num = (value, places = 2) => (Number.isFinite(value) ? Number(value).toFixed(places) : '-');

/** Per component x model: pass rate, speed, tokens, accuracy, zest; then the judge's calibration and the pool proposal. */
function renderScorecard(results) {
  const lines = [];
  if (Array.isArray(results.scorecard) && results.scorecard.length) {
    lines.push('', `### Scorecard (${safe(results.scope ?? 'smoke')}, ${Number(results.requests) || 0} of ${Number(results.requestCap) || 0} requests)`, '');
    lines.push('| Component | Model | Passed | p50 / p95 s | Tokens in / out | Unreadable | Errors | Judge accurate | Guard escapes | Zest | Judge zest |', '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
    for (const l of results.scorecard) {
      const tokens = Number.isFinite(l.inputTokens) && Number.isFinite(l.outputTokens) ? `${l.inputTokens} / ${l.outputTokens}` : 'unknown';
      lines.push(`| ${safe(l.task)} | ${safe(l.target)} | ${Number(l.passed) || 0}/${Number(l.n) || 0} | ${num(l.p50Seconds, 1)} / ${num(l.p95Seconds, 1)} | ${tokens} | ${Number(l.schemaFailures) || 0} | ${Number(l.errors) || 0} | ${l.judged ? `${num(l.judgeAccurate)} (${Number(l.judged)})` : '-'} | ${Number(l.guardEscapes) || 0} | ${num(l.zest)} | ${num(l.judgeZest, 1)} |`);
    }
    lines.push('', 'Zest is 0-1 from the deterministic scorer; judge zest is 1-5. A guard escape is an answer the app showed that the judge found unsupported.');
  }
  if (Array.isArray(results.ask) && results.ask.length) {
    lines.push('', '### Ask Lyra cases', '', '| Model | Answered | Passed | With what Ask has today | With sources it is not given yet | Middle / slow s | Too slow | Guard fails | Right card | Insight | Useful |', '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
    for (const l of results.ask) {
      const fails = Object.values(l.guardFails ?? {}).reduce((sum, n) => sum + (Number(n) || 0), 0);
      lines.push(`| ${safe(l.target)} | ${Number(l.answered) || 0}/${Number(l.n) || 0} | ${Number(l.passed) || 0}/${Number(l.n) || 0} | ${Number(l.today?.passed) || 0}/${Number(l.today?.n) || 0} | ${Number(l.proposed?.passed) || 0}/${Number(l.proposed?.n) || 0} | ${num(l.p50Seconds, 1)} / ${num(l.p95Seconds, 1)} | ${Number(l.tooSlow) || 0} | ${fails} | ${Number(l.actions?.right) || 0}/${Number(l.actions?.n) || 0} | ${num(l.insight, 1)} | ${num(l.useful, 1)} |`);
    }
    lines.push('', 'Insight and useful are 1-5 from a model that did not write the answer. Full scorecard: node lyra-evals/ask.mjs bakeoff-ts-results.json', '', `Cloudflare neurons used: ${Number(results.neurons) || 0} of the ${Number(results.neuronCap) || 0} a run may use.`);
    for (const [target, left] of Object.entries(results.unasked ?? {})) lines.push('', `${safe(target)}: ${left.length} question(s) not asked, because the run had reached its neurons.`);
  }
  if (results.calibration) {
    const c = results.calibration;
    const by = Object.entries(c.agreement?.byDimension ?? {}).map(([dim, v]) => `${safe(dim)} ${Number(v.agreed) || 0}/${Number(v.graded) || 0}`).join(', ');
    lines.push('', '### Judge calibration', '', `${safe(c.judge)} agreed with the hand labels on ${num((c.agreement?.overall ?? 0) * 100, 0)}% of graded answers (${by}; ${Number(c.agreement?.unreadable) || 0} unreadable) across ${Number(c.items) || 0} items.`);
    if (c.guardEscapes?.length) lines.push(`The app's own check let through ${c.guardEscapes.length} answer(s) labelled inaccurate: ${c.guardEscapes.map(safe).join(', ')}.`);
    const k = c.check;
    if (k) {
      const w = k.withFirst ?? {};
      lines.push('', `Second judge ${safe(k.judge)} (it grades ${safe(c.judge)}'s own answers) agreed with the hand labels on ${num((k.agreement?.overall ?? 0) * 100, 0)}% (${Number(k.agreement?.unreadable) || 0} unreadable), and with ${safe(c.judge)} on ${Number(w.agreed) || 0} of ${Number(w.compared) || 0} answers on whether each answered and was accurate.`);
      for (const d of (Array.isArray(w.disagreements) ? w.disagreements : []).slice(0, 10)) {
        const said = (v) => `${v?.answered ? 'answered' : 'did not answer'}, ${v?.accurate ? 'accurate' : 'inaccurate'}`;
        lines.push(`- ${safe(d.id)}: first judge ${said(d.first)}; second judge ${said(d.second)}; hand label ${said(d.human)}.`);
      }
    } else if (c.checkSkipped) {
      lines.push('', `Second judge not calibrated this run: ${safe(c.checkSkipped)}.`);
    }
  }
  if (Array.isArray(results.poolOrderProposal) && results.poolOrderProposal.length) {
    lines.push('', '### Pool order proposal (for the founder; never applied by this run)', '');
    results.poolOrderProposal.forEach((p, i) => lines.push(`${i + 1}. ${safe(p.target)}: mean pass rate ${num(p.meanPassRate)}, median ${num(p.meanP50Seconds, 1)} s`));
  }
  return lines;
}

export function renderSummary(results, discovery) {
  const lines = ['## Lyra open-model bake-off', ''];
  if (!results) lines.push('No score artifact was produced. Inspect the run log.');
  else if (results.status === 'no_credentials') lines.push('No free provider credential was available; no model call was made.');
  else {
    lines.push('| Reviewed endpoint | Chat | Smart Money | Other AI prompts | Reported tokens (rows) | List-price estimate (rows) | Provider errors |', '|---|---:|---:|---|---:|---:|---:|');
    for (const [target, score] of Object.entries(results.summary ?? {})) {
      const other = Object.entries(score.other ?? {}).map(([feature, mark]) => `${safe(feature)} ${safe(mark)}`).join(', ');
      const tokens = Number.isFinite(score.inputTokens) && Number.isFinite(score.outputTokens)
        ? `${score.inputTokens} in / ${score.outputTokens} out (${safe(score.usageRows)})` : `unknown (${safe(score.usageRows ?? '0/0')})`;
      const price = Number.isFinite(score.listPriceEstimateUsd)
        ? `$${score.listPriceEstimateUsd.toFixed(5)} (${safe(score.pricedRows)})` : `unknown (${safe(score.pricedRows ?? '0/0')})`;
      lines.push(`| ${safe(target)} | ${safe(score.chat)} | ${safe(score.smart_money)} | ${other || '—'} | ${tokens} | ${price} | ${Number(score.errors) || 0} |`);
    }
    if (!Object.keys(results.summary ?? {}).length) lines.push('| No measured endpoints | — | — | — | — | — | — |');
    lines.push(...renderScorecard(results));
  }
  if (results?.skipped?.length) lines.push('', `Skipped reviewed endpoints: ${results.skipped.map(safe).join(', ')}.`);
  lines.push('', '### Newly listed Cloudflare models', '');
  if (!discovery) lines.push('Catalog discovery was unavailable; inspect its step before treating this week as checked.');
  else if (discovery.cloudflareStatus === 'unavailable') lines.push('Cloudflare catalog discovery was unavailable this week.');
  else if (!discovery.candidates?.length) lines.push('None found in this catalog check.');
  else {
    lines.push(`${discovery.candidates.length} model listing(s) need human free-tier and task-fit review before any evaluation or pool change.`, '');
    for (const candidate of discovery.candidates.slice(0, 25)) lines.push(`- ${safe(candidate.name)}`);
    if (discovery.candidates.length > 25) lines.push(`- ${discovery.candidates.length - 25} more in the artifact`);
  }
  lines.push('', '### Newly listed Groq models', '');
  if (!discovery?.groq || discovery.groq.status === 'no_credentials') lines.push('Groq model list was not checked because no credential was available.');
  else if (discovery.groq.status !== 'checked') lines.push('Groq model list was unavailable this week.');
  else if (!discovery.groq.candidates?.length) lines.push('None found in this model-list check.');
  else {
    lines.push(`${discovery.groq.candidates.length} model ID(s) need human free-tier and task-fit review before any evaluation or pool change.`, '');
    for (const candidate of discovery.groq.candidates.slice(0, 25)) lines.push(`- ${safe(candidate.id)}`);
    if (discovery.groq.candidates.length > 25) lines.push(`- ${discovery.groq.candidates.length - 25} more in the artifact`);
  }
  lines.push('', `Token totals cover only rows whose provider reported usage. List-price rates as of ${safe(results?.priceAsOf ?? 'unknown')}; estimates cover only priced rows and are not an actual free-tier bill. This run never promotes a model. Review the artifact and provider free limits before changing the pool.`);
  return `${lines.join('\n')}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const summary = renderSummary(readJson('bakeoff-ts-results.json'), readJson('bakeoff-discovery.json'));
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, summary, { flag: 'a' });
  else process.stdout.write(summary);
}
