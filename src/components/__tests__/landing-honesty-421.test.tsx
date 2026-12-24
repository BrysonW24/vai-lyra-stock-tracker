// @vitest-environment jsdom
/** Rows 197/421/435 and audit v4: what the landing page, the footers and the sample pages say. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WelcomePage from '@/app/welcome/page';
import DisclaimerPage from '@/app/disclaimer/page';
import { LegalLinks } from '@/components/LegalLinks';
import { listInsiderFlow } from '@/lib/insider-flow';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
// The account site asks its stored runs whether the rising names engine has run: no network in a test.
vi.mock('@/lib/emerging-winner/load', async (original) => ({ ...(await original<typeof import('@/lib/emerging-winner/load')>()), engineRunState: async () => 'ran' as const }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, prefetch: () => {} }),
  usePathname: () => '/welcome',
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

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

  it('keeps account and guest actions visible before optional detail', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.invalid');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test');
    vi.stubEnv('SUBSCRIBER_BRIEFING_ENABLED', '0');
    const { container } = render(await WelcomePage());
    const intro = container.querySelector('section')!;
    const account = screen.getAllByText('Create account', { selector: 'a' })[0];
    expect(intro.contains(account)).toBe(true);
    expect(account.getAttribute('href')).toBe('/auth/signup');
    expect(screen.getByText('Sign in', { selector: 'a' }).getAttribute('href')).toBe('/auth/login');
    expect(screen.getByText('Look around', { selector: 'a' }).getAttribute('href')).toBe('/api/demo');
    expect(screen.getByText('Connect Telegram', { selector: 'a' }).getAttribute('href')).toBe('/telegram');
    expect(screen.getByText('Briefing waitlist', { selector: 'a' }).getAttribute('href')).toBe('/subscribe');
    expect(intro.textContent).toContain('Research only. Not financial advice.');
    // The example tiles and the two closed rows left the page with the 21 Dec drawing.
    expect(container.querySelector('details#why, details#goal')).toBeNull();
  });

  it('labels its example cards and links Disclaimer and Support in the footer', async () => {
    const { container } = render(await WelcomePage());
    expect((container.textContent ?? '').match(/Example/g)?.length).toBeGreaterThanOrEqual(3);
    expect(container.textContent).toContain('Logos belong to their owners.');
    // The AI makers and Telegram are not sources, so the footer does not call every logo one.
    expect(container.textContent).toContain('They name the sources Lyra reads and the services it works with.');
    expect(container.textContent).not.toContain('shown here as sources');
    const links = Array.from(container.querySelectorAll('a')).map((a) => [a.textContent?.trim(), a.getAttribute('href')]);
    expect(links).toContainEqual(['Disclaimer', '/disclaimer']);
    expect(links.find(([text]) => text === 'Support')?.[1]).toMatch(/^mailto:/);
    expect(links.some(([text]) => text === 'Terms')).toBe(false);
  });
});

describe('legal links and the disclaimer page', () => {
  it('sends Support to the one support address, the same one the Support page gives', async () => {
    const { SUPPORT_EMAIL } = await import('@/app/support/rows');
    render(<LegalLinks className="x" />);
    expect(screen.getByRole('link', { name: 'Support' }).getAttribute('href')).toBe(`mailto:${SUPPORT_EMAIL}`);
    expect(SUPPORT_EMAIL).toBe('support@vivacityai.com.au');
    cleanup();
    render(<DisclaimerPage />);
    expect(screen.getByRole('link', { name: 'Email support' }).getAttribute('href')).toBe('mailto:support@vivacityai.com.au');
  });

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
