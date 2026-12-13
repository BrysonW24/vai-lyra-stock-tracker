/** Report newly listed provider models for review before adding them to the free bake-off. */
import { readFileSync, writeFileSync } from 'node:fs';
import { newGroqModels } from './lib/discover-groq-models.mjs';

const catalogUrl = 'https://developers.cloudflare.com/workers-ai/models/index.md';
const pool = JSON.parse(readFileSync('src/lib/ai/model-pool.json', 'utf8'));
const reviewed = new Set([...pool.freePool, ...pool.candidates]);
const result = { catalogUrl, reviewedAt: new Date().toISOString(), candidates: [], cloudflareStatus: 'unavailable', groq: { status: 'no_credentials', candidates: [] } };
try {
  const response = await fetch(catalogUrl, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Cloudflare catalog returned ${response.status}`);
  const catalog = await response.text();
  const listed = [...catalog.matchAll(/<h3>([^<]+)<\/h3>[^\n]*?Text Generation[^\n]*?\]\((https:\/\/developers\.cloudflare\.com\/workers-ai\/models\/[^)]+)\)/g)]
    .map(([, name, url]) => ({ name, url }));
  if (listed.length === 0) throw new Error('No text-generation models found in the Cloudflare catalog');
  result.candidates = listed.filter(({ name }) => ![...reviewed].some((id) => id.endsWith(`/${name}`)));
  result.cloudflareStatus = 'checked';
} catch {
  // Keep the other provider's discovery result; failure is visible in the artifact and summary.
}

const groqKey = process.env.GROQ_API_KEY?.trim();
if (groqKey) {
  result.groq.status = 'unavailable';
  try {
    const response = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${groqKey}` }, signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Groq model list returned ${response.status}`);
    result.groq.candidates = newGroqModels(await response.json(), reviewed);
    result.groq.status = 'checked';
  } catch {
    // Never read or log an error body or the key; keep the unavailable state explicit.
  }
}
writeFileSync('bakeoff-discovery.json', JSON.stringify(result, null, 2));
console.log(`Catalog discovery: Cloudflare ${result.cloudflareStatus}, Groq ${result.groq.status}. ${result.candidates.length + result.groq.candidates.length} model IDs need review`);
