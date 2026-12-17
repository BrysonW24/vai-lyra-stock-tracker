/** Sample listings are all invented and marked demo, and nothing the AI reads comes from them. */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { effectiveIpoStatus, getIpos } from '@/lib/ipos';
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

describe('sample dates never go stale', () => {
  it.each(['2026-12-17', '2027-06-01', '2029-01-15'])('on %s: some listed lately, some to come, at most one not confirmed', (day) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${day}T03:00:00Z`));
    const now = new Date();
    const all = getIpos().map((i) => ({ ...i, status: effectiveIpoStatus(i, now) }));
    const days = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
    expect(all.filter((i) => i.status === 'recent' && days(i.ipoDate) >= -90).length).toBeGreaterThanOrEqual(3);
    expect(all.filter((i) => i.status === 'upcoming' && days(i.ipoDate) >= 0).length).toBeGreaterThanOrEqual(4);
    expect(all.filter((i) => i.status === 'unconfirmed').length).toBeLessThanOrEqual(1);
    vi.useRealTimers();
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
