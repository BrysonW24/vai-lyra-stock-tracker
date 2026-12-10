/** Rows 197/421/435: no invented insider buys, plain words on the landing, a true privacy line. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { listInsiderFlow } from '@/lib/insider-flow';

const read = (p: string) => readFileSync(p, 'utf8');

describe('landing and sample honesty', () => {
  it('the sample insider flow has no open-market BUY on a real ticker', () => {
    expect(listInsiderFlow().filter((t) => t.txType === 'open_market_buy')).toEqual([]);
  });

  it('V4-001/002/005/053: three doors, no co-pilot block, every card an example, not daily', () => {
    const page = read('src/app/welcome/page.tsx');
    expect(page).not.toContain('Explore the demo first');
    expect(page).not.toContain('FutureStateAI');
    expect(page).not.toContain('every morning');
    const tiles = read('src/components/FeatureTiles.tsx');
    expect(tiles.match(/>Example</g)?.length).toBe(2);
    expect(tiles).toContain('Example brief');
  });

  it('V4-060: the demo Emerging Winners card makes no trained-on-real-outcomes claim', () => {
    const v = read('src/components/emerging-winner/EmergingWinnerView.tsx');
    expect(v).not.toContain('trained on real outcomes');
    expect(v).toContain('{demo ? null : (');
  });

  it('the Solo privacy line matches the privacy page, and the stack/costs list is gone', () => {
    const page = read('src/app/welcome/page.tsx');
    expect(page).toContain('Your book stays in this browser. It goes to our server only when you use the AI chat or the daily brief.');
    expect(page).not.toContain('trade log stay in this browser');
    expect(page).not.toContain('StackSection');
    expect(page).not.toContain('id="stack"');
  });

  it('the landing footer links Disclaimer and Support, and the disclaimer page is public', () => {
    expect(read('src/app/welcome/page.tsx')).toContain('<LegalLinks');
    expect(read('src/components/AppShellClient.tsx')).toContain('<LegalLinks');
    expect(read('src/middleware.ts')).toContain("'/disclaimer'");
    const links = read('src/components/LegalLinks.tsx');
    expect(links).toContain('href="/disclaimer"');
    expect(links).toContain('mailto:');
    expect(links).not.toContain("/terms");
  });
});
