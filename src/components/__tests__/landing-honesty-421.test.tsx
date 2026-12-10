// @vitest-environment jsdom
/** Rows 197/421/435 and audit v4: what the landing page, the footers and the sample pages say. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WelcomePage from '@/app/welcome/page';
import DisclaimerPage from '@/app/disclaimer/page';
import { LegalLinks } from '@/components/LegalLinks';
import { listInsiderFlow } from '@/lib/insider-flow';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, prefetch: () => {} }),
  usePathname: () => '/welcome',
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

describe('the landing page', () => {
  it('says the true thing about your book, drops the stack list and the co-pilot block, never says daily or demo-first', async () => {
    const text = render(await WelcomePage()).container.textContent ?? '';
    expect(text).toContain('Your book stays in this browser. It goes to our server only when you use the AI chat or the daily brief.');
    expect(text).not.toContain('trade log stay in this browser');
    expect(text).not.toMatch(/Every technology in the build/);
    expect(text).not.toContain('Ranks the trades');
    expect(text).not.toContain('Coming soon');
    expect(text).not.toContain('Explore the demo first');
    expect(text).not.toContain('every morning');
  });

  it('labels its example cards and links Disclaimer and Support in the footer', async () => {
    const { container } = render(await WelcomePage());
    expect(container.textContent).toContain('Example brief');
    expect((container.textContent ?? '').match(/Example/g)?.length).toBeGreaterThanOrEqual(3);
    const links = Array.from(container.querySelectorAll('a')).map((a) => [a.textContent?.trim(), a.getAttribute('href')]);
    expect(links).toContainEqual(['Disclaimer', '/disclaimer']);
    expect(links.find(([text]) => text === 'Support')?.[1]).toMatch(/^mailto:/);
    expect(links.some(([text]) => text === 'Terms')).toBe(false);
  });
});

describe('legal links and the disclaimer page', () => {
  it('LegalLinks is Disclaimer plus Support, no Terms', () => {
    render(<LegalLinks className="x" />);
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Disclaimer', 'Support']);
  });

  it('the disclaimer page says research, not advice', () => {
    render(<DisclaimerPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('research, not advice');
  });
});

describe('sample honesty', () => {
  it('the sample insider flow has no open-market BUY on a real ticker', () => {
    expect(listInsiderFlow().filter((t) => t.txType === 'open_market_buy')).toEqual([]);
  });
});
