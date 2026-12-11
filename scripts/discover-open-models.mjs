/** Report newly listed Cloudflare text models for review before adding them to the free bake-off. */
import { readFileSync, writeFileSync } from 'node:fs';

const catalogUrl = 'https://developers.cloudflare.com/workers-ai/models/index.md';
const response = await fetch(catalogUrl, { signal: AbortSignal.timeout(10_000) });
if (!response.ok) throw new Error(`Cloudflare catalog returned ${response.status}`);
const catalog = await response.text();
const pool = JSON.parse(readFileSync('src/lib/ai/model-pool.json', 'utf8'));
const reviewed = new Set([...pool.freePool, ...pool.candidates]);
const listed = [...catalog.matchAll(/<h3>([^<]+)<\/h3>[^\n]*?Text Generation[^\n]*?\]\((https:\/\/developers\.cloudflare\.com\/workers-ai\/models\/[^)]+)\)/g)]
  .map(([, name, url]) => ({ name, url }));
if (listed.length === 0) throw new Error('No text-generation models found in the Cloudflare catalog');
const candidates = listed.filter(({ name }) => ![...reviewed].some((id) => id.endsWith(`/${name}`)));
writeFileSync('bakeoff-discovery.json', JSON.stringify({ catalogUrl, reviewedAt: new Date().toISOString(), candidates }, null, 2));
console.log(`${candidates.length} Cloudflare catalog model IDs need free-tier and task-fit review`);
