// @vitest-environment jsdom
/**
 * Row 597: Solo tap targets from the walk. Each control the walk measured under 44px is 44px on touch:
 * the help "?" buttons are 44px boxes always (the space given back by a negative margin); the header
 * controls and the links inside sentences reach 44px on a coarse pointer (TAP / TAP_INLINE); the skip
 * link is 44px when it shows; the CSV input on /portfolio is no longer a 1px box.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import tailwindConfig from '../../../tailwind.config';
import { TAP, TAP_INLINE } from '@/lib/tap';
import { MetricHelp } from '@/components/education/MetricHelp';
import { ConfigurePanel } from '@/components/models/lab/ConfigurePanel';
import { TickerQuickSearch } from '@/components/TickerQuickSearch';
import { ViewModeToggle } from '@/components/simple/ViewModeToggle';
import { AccountMenu } from '@/components/AccountMenu';
import { AppShellClient } from '@/components/AppShellClient';
import { GoalCockpit } from '@/components/GoalCockpit';
import { StackSection } from '@/components/landing/StackSection';
import { ImportHoldings } from '@/components/portfolio/ImportHoldings';
import { computeGoalProgress } from '@/lib/goal';
import { RECOMMENDED_CONFIG } from '@/lib/models/lab';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/GoalTargetEditor', () => ({ GoalTargetEditor: () => null }));

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const classesOf = (el: Element | null | undefined) => (el?.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
const hasAll = (el: Element | null | undefined, set: string) => expect(classesOf(el)).toEqual(expect.arrayContaining(set.split(' ')));
// A plain lookup: a role query asks jsdom for computed styles these full pages trip it on.
const link = (name: string) => [...document.querySelectorAll('a')].find((a) => a.textContent?.trim() === name) as HTMLElement;
const data = { generatedFrom: 'demo', latestRun: { finishedAt: null, status: 'success', timeframe: '1h' } } as unknown as DashboardData;

describe('the touch sizes (row 597)', () => {
  it('pins h-11 and w-11 to 44px, and TAP gives a control a 44px box only on a coarse pointer', () => {
    const extend = tailwindConfig.theme?.extend as Record<string, Record<string, string>>;
    expect([extend.height['11'], extend.width['11'], extend.minHeight['11'], extend.minWidth['11']]).toEqual(['44px', '44px', '44px', '44px']);
    expect(TAP.split(' ')).toEqual(['[@media(pointer:coarse)]:min-h-11', '[@media(pointer:coarse)]:min-w-11']);
    expect(TAP_INLINE).toContain('[@media(pointer:coarse)]:py-[calc((44px-1lh)/2)]');
    expect(TAP_INLINE).toContain('[@media(pointer:coarse)]:-my-[calc((44px-1lh)/2)]');
  });
});

describe('help buttons are 44px boxes', () => {
  it('NVDA: What is RSI / MACD Histogram / Volume Confirmation', () => {
    for (const label of ['RSI', 'MACD Histogram', 'Volume Confirmation']) {
      render(<MetricHelp moduleId="rsi" text="A definition." label={label} />);
      const button = screen.getByRole('button', { name: `What is ${label}` });
      hasAll(button, 'h-11 w-11 -m-[14.5px]');
      expect(classesOf(button)).not.toContain('p-3.5');
      cleanup();
    }
  });

  it('/models: What does the ticker list do?', () => {
    const data = { signals: [], tickers: [], ew: DEMO_QUEUE, watchlist: [], portfolio: [], generatedFrom: 'demo' } as unknown as Parameters<typeof ConfigurePanel>[0]['data'];
    render(<ConfigurePanel config={RECOMMENDED_CONFIG} data={data} onChange={() => {}} onRun={() => {}} changing onChanging={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /^Universe/ }));
    hasAll(screen.getByRole('button', { name: 'What does the ticker list do?' }), 'h-11 w-11 -m-[15.5px]');
  });
});

describe('the header at 768 reaches 44px on touch', () => {
  it('Search a ticker', () => {
    render(<TickerQuickSearch />);
    hasAll(screen.getByLabelText('Search a ticker'), TAP);
  });

  // Simple and Full keep main's classes (train 45). Below 640px (where the Explore drawer carries
  // the switch) the button itself is 44px tall; from 640px on a touch screen the coarse-pointer rule in
  // globals.css gives it a 44px hit area, measured by tests/e2e/tablet-header-641.e2e.ts.
  it('Simple and Full are 44px tall on a phone', () => {
    render(<ViewModeToggle mode="simple" />);
    const pair = screen.getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'));
    expect(pair.map((button) => button.textContent?.trim())).toEqual(['Simple', 'Full']);
    for (const button of pair) expect(Array.from(button.classList)).toContain('min-h-11');
  });

  it('the account button', () => {
    render(<AccountMenu />);
    hasAll(screen.getAllByRole('button')[0], TAP);
  });

  it('the Lyra home link, and the skip link when it shows', () => {
    render(
      <AppShellClient data={data} viewMode="full" shortNav={false}>
        <p>page</p>
      </AppShellClient>,
    );
    const homes = [...document.querySelectorAll('header a[aria-label="Lyra home"]')];
    hasAll(homes.find((a) => classesOf(a).includes('lg:flex')), TAP);
    hasAll(homes.find((a) => classesOf(a).includes('lg:hidden')), 'min-h-11 min-w-11');
    hasAll(link('Skip to content'), 'focus:min-h-11 focus:min-w-11 focus:inline-flex');
  });
});

describe('links inside a sentence reach 44px on touch without moving the line', () => {
  it('guided setup on /', () => {
    const goal = computeGoalProgress({ equity: 0, investedBasis: 0, cashAvailable: 0, monthlyContribution: 0 });
    render(<GoalCockpit goal={goal} actions={[]} canSetTarget isEmptyState />);
    hasAll(link('guided setup'), TAP_INLINE);
  });

  it('See the app on /subscribe', async () => {
    // Since /subscribe moved to the kit, See the app is a full-width button on each link result, not a
    // link inside a sentence: the kit's block button is 52px tall at every pointer.
    const page = (await import('@/app/subscribe/page')) as unknown as { default: (props: object) => ReactNode | Promise<ReactNode> };
    render(<>{await page.default({ searchParams: Promise.resolve({ confirmed: '1' }) })}</>);
    hasAll(link('See the app'), 'flex w-full min-h-[52px]');
  });

  it('Open Community on /welcome', async () => {
    const page = (await import('@/app/welcome/page')) as unknown as { default: () => ReactNode | Promise<ReactNode> };
    render(<>{await page.default()}</>);
    hasAll(link('Open Community'), TAP_INLINE);
  });

  it('COSTS.md on /welcome', () => {
    render(<StackSection soloMode />);
    hasAll(link('COSTS.md'), TAP_INLINE);
  });
});

describe('/portfolio has no 1px control', () => {
  it('the CSV input covers its 44px label instead of a 1px sr-only box', () => {
    const { container } = render(<ImportHoldings held={[]} />);
    const input = container.querySelector('input[type="file"]');
    expect(classesOf(input)).not.toContain('sr-only');
    hasAll(input, 'absolute inset-0 h-full w-full opacity-0');
    hasAll(input?.closest('label'), 'relative min-h-[44px]');
  });
});
