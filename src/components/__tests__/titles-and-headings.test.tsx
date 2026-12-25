// @vitest-environment jsdom
/**
 * Rows 490 and 512 (V5B-053, V5-053): tabs carried three product names ("Lyra - Market Momentum
 * Console", "What's New · Stock Momentum Radar · Lyra", "Privacy Policy - Lyra · Lyra"), some pages
 * had no title of their own, and a dozen screens had no main heading. One pattern now: the page
 * sets its own words, the layout adds " · Lyra", and each screen has one h1 saying the same words.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', async (importOriginal) => ({
  // The real one: the calendar read checks the request's host for Solo, and passes Next's own signals through this.
  unstable_rethrow: (await importOriginal<typeof import('next/navigation')>()).unstable_rethrow,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('not found');
  },
  redirect: vi.fn(),
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('next/font/google', () => new Proxy({}, { get: () => () => ({ className: '', variable: '' }) }));
// Heading coverage should not wait on the live USAspending retry path under CI load.
vi.mock('@/lib/ingestion/usaspending', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ingestion/usaspending')>()),
  resolveGovAwards: async () => ({
    awards: [], source: 'none', fetchedAt: '', liveAwardCount: 0,
    recipientsQueried: 0, recipientsSucceeded: 0, recipientsWithAwards: 0, readStatus: 'complete',
  }),
}));
// The shell is the menu and top bar; a page's own heading is what is read here.
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

import { AuthForm } from '@/components/auth/AuthForm';
import { PageHeading } from '@/components/PageHeading';

afterEach(cleanup);

type Meta = { title?: unknown };
const titleOf = (meta: Meta) => meta.title;
const OLD_NAMES = /Momentum Console|Momentum Radar|Lyra/;

describe('tab titles', () => {
  it('the layout adds the one product name, and its default is that name alone', async () => {
    const { metadata } = await import('@/app/layout');
    expect(metadata.title).toEqual({ default: 'Lyra', template: '%s · Lyra' });
    expect(metadata.openGraph?.title).toBe('Lyra');
    expect(JSON.stringify([metadata.title, metadata.openGraph?.title, metadata.twitter])).not.toMatch(/Momentum/);
  });

  it.each([
    ['/whats-new', () => import('@/app/whats-new/page'), "What's New"],
    ['/auth/signup', () => import('@/app/auth/signup/page'), 'Create account'],
    ['/auth/login', () => import('@/app/auth/login/page'), 'Sign in'],
    ['/privacy', () => import('@/app/privacy/page'), 'Privacy Policy'],
    ['/support', () => import('@/app/support/page'), 'Support'],
    ['/terms', () => import('@/app/terms/page'), 'Terms of Service'],
    ['/subscribe', () => import('@/app/subscribe/page'), 'The evening AI briefing'],
    ['/ai-ops', () => import('@/app/ai-ops/page'), 'AI Ops'],
  ] as const)('%s sets its own words and leaves the product name to the layout', async (_route, load, words) => {
    const page = (await load()) as { metadata: Meta };
    expect(titleOf(page.metadata)).toBe(words);
    expect(String(titleOf(page.metadata))).not.toMatch(OLD_NAMES);
  });

  it('names a stock, a theme and a listing page for what it shows', async () => {
    const ticker = await import('@/app/tickers/[symbol]/page');
    expect(await ticker.generateMetadata({ params: Promise.resolve({ symbol: 'nvda' }), searchParams: Promise.resolve({}) })).toEqual({ title: 'NVDA' });
    const theme = await import('@/app/themes/[slug]/page');
    expect(await theme.generateMetadata({ params: Promise.resolve({ slug: 'power-grid' }) })).toEqual({ title: 'Power Grid' });
    expect(await theme.generateMetadata({ params: Promise.resolve({ slug: 'no-such-theme' }) })).toEqual({ title: 'Theme' });
    const ipo = await import('@/app/ipos/[symbol]/page');
    expect(await ipo.generateMetadata({ params: Promise.resolve({ symbol: 'helx' }) })).toEqual({ title: 'HELX IPO' });
  });
});

describe('one main heading a screen', () => {
  it('sign in and create account each have one, in the words under the logo', () => {
    const login = render(<AuthForm mode="login" />);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Sign in']);
    login.unmount();
    render(<AuthForm mode="signup" />);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Create your account']);
  });

  it('a screen with no visible title gets a heading that takes no space', () => {
    render(<PageHeading>Capital Flows</PageHeading>);
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toBe('Capital Flows');
    expect(heading.className).toBe('sr-only');
  });

  it.each([
    ['/account/appearance', () => import('@/app/account/appearance/page')],
    ['/account/how-it-works', () => import('@/app/account/how-it-works/page')],
    ['/awards', () => import('@/app/awards/page')],
    ['/calendar', () => import('@/app/calendar/page')],
    ['/intelligence', () => import('@/app/intelligence/page')],
    ['/radar', () => import('@/app/radar/page')],
    ['/settings', () => import('@/app/settings/page')],
    ['/story', () => import('@/app/story/page')],
    ['/calculators', () => import('@/app/calculators/page')],
    ['/charts', () => import('@/app/charts/page')],
    ['/comparison', () => import('@/app/comparison/page')],
    ['/education', () => import('@/app/education/page')],
    ['/filings', () => import('@/app/filings/page')],
    ['/flows', () => import('@/app/flows/page')],
    ['/saved', () => import('@/app/saved/page')],
    ['/simulation', () => import('@/app/simulation/page')],
    ['/supply-chain', () => import('@/app/supply-chain/page')],
    ['/wire', () => import('@/app/wire/page')],
    ['/world', () => import('@/app/world/page')],
    ['/world/changed', () => import('@/app/world/changed/page')],
    ['/world/links', () => import('@/app/world/links/page')],
    ['/world/mood', () => import('@/app/world/mood/page')],
    ['/world/then', () => import('@/app/world/then/page')],
  ] as const)('%s has exactly one, and it says what the tab says', async (_route, load) => {
    const page = (await load()) as unknown as { metadata: Meta; default: (props: object) => ReactNode | Promise<ReactNode> };
    const view = render(<>{await page.default({ searchParams: Promise.resolve({}) })}</>);
    expect(within(view.container).getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([titleOf(page.metadata)]);
  });

  it('Your learning path (/education/path) still has one main heading after the beginner walkthrough opens', async () => {
    // The walkthrough sat on Learn until Learn took learn-home.html's shape; it is on Your learning path now.
    const page = (await import('@/app/education/path/page')) as unknown as { metadata: Meta; default: (props: object) => ReactNode | Promise<ReactNode> };
    render(<>{await page.default({})}</>);
    fireEvent.click(screen.getByRole('button', { name: /Start the beginner walkthrough/ }));
    // The walkthrough's own title is a section heading under the page's.
    expect(screen.getByRole('heading', { level: 2, name: 'Learn the basics' })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([titleOf(page.metadata)]);
  });
});

describe('rows 599, 603, 604 and 606', () => {
  it('/radar does not say its own name twice: the table under the heading has a different label', async () => {
    const page = (await import('@/app/radar/page')) as unknown as { default: (props: object) => ReactNode | Promise<ReactNode> };
    const { container } = render(<>{await page.default({ searchParams: Promise.resolve({}) })}</>);
    const said = [...container.querySelectorAll('h1, h2, h3, p')].map((el) => (el.textContent ?? '').trim()).filter((t) => t.toLowerCase() === "today's scan");
    expect(said).toEqual(["Today's scan"]);
  });

  it('the first page is Home in its tab, its heading, the menu and the visit log, never Command', async () => {
    const home = await import('@/app/page');
    expect(titleOf(home.metadata)).toEqual({ absolute: 'Home · Lyra' });
    const { surfaceLabelFor, SURFACE_LABELS } = await import('@/lib/surfaces');
    expect(surfaceLabelFor('/')).toBe('Home');
    expect(Object.values(SURFACE_LABELS)).not.toContain('Command');
  });

  it('the privacy page and the terms show one Last updated date; support, as support.html draws it, shows none', async () => {
    const { LEGAL_UPDATED, POLICY } = await import('@/app/privacy/policy-date');
    expect(POLICY.updated).toBe(LEGAL_UPDATED);
    const shown: string[] = [];
    for (const load of [() => import('@/app/privacy/page'), () => import('@/app/terms/page'), () => import('@/app/support/page')]) {
      const page = (await load()) as unknown as { default: () => ReactNode | Promise<ReactNode> };
      const view = render(<>{await page.default()}</>);
      shown.push(/Last updated ([^\n]*?\d{4})/.exec(view.container.textContent ?? '')?.[1] ?? 'none');
      view.unmount();
    }
    expect(shown).toEqual([LEGAL_UPDATED, LEGAL_UPDATED, 'none']);
  });
});
