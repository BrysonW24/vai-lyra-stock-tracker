import { readdirSync } from 'node:fs';
import path from 'node:path';

/** Real values for the dynamic segments. A new dynamic route must be added here or the suite fails. */
export const DYNAMIC: Record<string, string> = {
  // A material of the written catalogue, which needs no database.
  '/commodities/[slug]': '/commodities/copper',
  // One economy figure as its own page: inflation is always in the read, fetched or not available.
  '/economy/[figure]': '/economy/cpi',
  // A name of the sample run: CI has no database, so the page says the model is not running here.
  '/emerging-winners/[symbol]': '/emerging-winners/QBIT',
  '/education/topics/[id]': '/education/topics/rsi',
  '/education/lesson/[track]/[n]': '/education/lesson/lyra-itself/1',
  '/education/tracks/[track]': '/education/tracks/lyra-itself',
  '/filings/[accession]': '/filings/0000000000-26-000000',
  // The first story of the sample news read, which CI serves with no database.
  '/intelligence/[story]': '/intelligence/intel-001',
  '/ipos/[symbol]': '/ipos/MRDC9',
  // A sector's page says there is no map here without a database.
  '/market/[sector]': '/market/technology',
  '/small-caps/[symbol]': '/small-caps/POWL',
  // A link of the written supply-chain research, which CI serves with no database.
  '/supply-chain/[link]': '/supply-chain/agi-transformers-switchgear',
  // A part, and a thing it can do, from the written map of how the AI works.
  '/transparency/can-do/[group]': '/transparency/can-do/answer',
  '/transparency/can-do/[group]/[item]': '/transparency/can-do/answer/in-ask',
  '/transparency/parts/[group]': '/transparency/parts/reads',
  '/transparency/parts/[group]/[item]': '/transparency/parts/reads/prices-scores',
  '/transparency/routes/[route]': '/transparency/routes/ask',
  '/transparency/models/[job]': '/transparency/models/chat',
  '/transparency/tests/[item]': '/transparency/tests/useful',
  '/transparency/limits/[item]': '/transparency/limits/trade',
  // A chart of the registry: CI has no database, so the page says it has no figure.
  '/world/[chart]': '/world/EQ01',
  '/world/then/[route]': '/world/then/oil_up',
  '/themes/[slug]': '/themes/fusion-energy',
  // The one theme with approved facts: only it has parts, a longer list and a longer idea.
  '/themes/[slug]/[part]': '/themes/cybersecurity/what-they-sell',
  '/themes/[slug]/[part]/all': '/themes/cybersecurity/funds/all',
  '/themes/[slug]/idea': '/themes/cybersecurity/idea',
  // One pretend trade's own page. CI has no accounts, so the page says a pretend trade is kept on an account.
  '/track-record/trade/[id]': '/track-record/trade/3f6f2a51-6a0e-4a4f-9f6d-0d1c6c1f0a01',
  '/tickers/[symbol]': '/tickers/NVDA',
  '/tickers/[symbol]/events': '/tickers/NVDA/events',
  '/tickers/[symbol]/more': '/tickers/NVDA/more',
};

/** Read the page list from the app itself, so a new page is covered the day it lands. */
export function appRoutes(dir = path.join(process.cwd(), 'src', 'app'), prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      if (entry.name === 'api') return [];
      const segment = entry.name.startsWith('(') ? '' : `/${entry.name}`;
      return appRoutes(path.join(dir, entry.name), prefix + segment);
    }
    return entry.name === 'page.tsx' ? [prefix || '/'] : [];
  });
}
