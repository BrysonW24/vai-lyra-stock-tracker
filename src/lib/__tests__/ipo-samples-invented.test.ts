/** Sample listings are all invented and marked demo, and nothing the AI reads comes from them. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getIpos } from '@/lib/ipos';
import { searchEvidence } from '@/lib/ai/tools';
import { buildGrounding } from '@/lib/ai/chat-context';
import { demoDashboardData } from '@/lib/demo-data';

const REAL = ['Stripe', 'Anthropic', 'Databricks', 'Canva', 'Revolut', 'Plaid', 'Discord', 'Chime', 'Cerebras', 'Wiz', 'Cohere', 'Genesys', 'Netskope', 'SpaceX',
  'Arm Holdings', 'CoreWeave', 'Reddit', 'Nebius', 'Astera Labs', 'Tempus', 'Rubrik', 'Instacart', 'Klaviyo', 'ServiceTitan', 'Samsara', 'Cellebrite', 'Oddity', 'NextNav', 'Symbotic', 'Ibotta', 'Waystar', 'LandBridge', 'StandardAero', 'Lineage', 'Figma', 'SailPoint', 'OneStream', 'Bowhead', 'Amer Sports', 'Zeekr', 'Sable Offshore'];

describe('sample IPO listings', () => {
  it('every one is marked demo and none names a real company', () => {
    const all = getIpos();
    expect(all.length).toBeGreaterThanOrEqual(12);
    for (const ipo of all) {
      expect(ipo.companyName, ipo.symbol).toMatch(/\(demo\)$/);
      for (const name of REAL) expect(ipo.companyName.toLowerCase(), ipo.symbol).not.toContain(name.toLowerCase());
    }
  });
  it('every ticker ends in a digit, so it cannot be a real listed ticker', () => {
    for (const ipo of getIpos()) expect(ipo.symbol, ipo.symbol).toMatch(/\d$/);
  });
  it('still has listed names so Recent, returns and the drawer have something to show', () => {
    expect(getIpos().filter((i) => i.status === 'recent').length).toBeGreaterThanOrEqual(8);
    expect(getIpos().filter((i) => i.status === 'upcoming').length).toBeGreaterThanOrEqual(5);
  });
});

describe('the AI never reads the sample listings', () => {
  it('the search tool returns no ipo: item for any sample name or symbol', () => {
    for (const ipo of getIpos()) {
      const hits = searchEvidence(`${ipo.companyName} ${ipo.symbol} IPO now since IPO`, 20);
      expect(hits.some((h) => h.id.startsWith('ipo:')), ipo.symbol).toBe(false);
      expect(hits.some((h) => h.text.includes(ipo.companyName)), ipo.symbol).toBe(false);
    }
  });
  it('the chat grounding never says "since IPO"', () => {
    const text = buildGrounding(demoDashboardData, new Date('2026-12-17T00:00:00Z'));
    expect(text).not.toMatch(/since IPO/);
    expect(text).not.toMatch(/\(demo\)/);
  });
  it('neither AI file imports the bundled IPO sample', () => {
    for (const file of ['src/lib/ai/chat-context.ts', 'src/lib/ai/tools/index.ts']) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/generated\/ipos/);
    }
  });
});
