/** A small, safe Actions summary. Raw model responses stay in the private run artifact. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const safe = (value) => String(value ?? '').replace(/[^A-Za-z0-9@/.:_+ -]/g, '').slice(0, 120);
const readJson = (path) => existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;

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
