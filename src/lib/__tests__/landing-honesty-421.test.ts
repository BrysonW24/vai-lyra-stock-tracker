/** Rows 197/421/435: no invented insider buys, plain words on the landing, a true privacy line. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { listInsiderFlow } from '@/lib/insider-flow';

const read = (p: string) => readFileSync(p, 'utf8');

describe('landing and sample honesty', () => {
  it('the sample insider flow has no open-market BUY on a real ticker', () => {
    expect(listInsiderFlow().filter((t) => t.txType === 'open_market_buy')).toEqual([]);
  });

  it('the landing says worth a closer look, not Buy review', () => {
    expect(read('src/components/FutureStateAI.tsx')).not.toContain('Buy review');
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
