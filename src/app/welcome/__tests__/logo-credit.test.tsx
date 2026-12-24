// @vitest-environment jsdom
/** The landing page links to Logo.dev from the first logo it supplies, and not before. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { showsLogoDevMarks } from '@/lib/ticker-logos';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
// The account site asks its stored runs whether the rising names engine has run: no network in a test.
vi.mock('@/lib/emerging-winner/load', async (original) => ({ ...(await original<typeof import('@/lib/emerging-winner/load')>()), engineRunState: async () => 'ran' as const }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, prefetch: () => {} }),
  usePathname: () => '/welcome',
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  vi.resetModules();
  vi.doUnmock('@/lib/generated/ticker-logo-sources.json');
});

async function logoDevLinks(sources: Record<string, { source: string }>) {
  vi.doMock('@/lib/generated/ticker-logo-sources.json', () => ({ default: sources }));
  const { default: WelcomePage } = await import('@/app/welcome/page');
  const { container } = render(await WelcomePage());
  return [...container.querySelectorAll('a[href="https://logo.dev"]')];
}

describe('the Logo.dev link on the landing page', () => {
  it('is not shown while no stored logo came from Logo.dev', async () => {
    expect(await logoDevLinks({})).toEqual([]);
    expect(showsLogoDevMarks({})).toBe(false);
    expect(showsLogoDevMarks({ NVDA: { source: 'an earlier source' } })).toBe(false);
  });

  it('is shown in the footer, on the page that needs no sign-in, once one did', async () => {
    const links = await logoDevLinks({ NVDA: { source: 'logo.dev' } });
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe('Logos provided by Logo.dev');
    expect(links[0].closest('footer')).not.toBeNull();
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(links[0].getAttribute('rel')).toContain('noreferrer');
    expect(showsLogoDevMarks({ NVDA: { source: 'logo.dev' } })).toBe(true);
  });
});
