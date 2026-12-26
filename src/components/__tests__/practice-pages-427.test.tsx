// @vitest-environment jsdom
/**
 * Board rows 427 and 434 (audit V4-043, V4-045, V4-047, V4-065): the practice and research pages a
 * new reader opens from the menu. Each test renders the component and reads the drawn nodes.
 */
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ mode: 'solo' }) }));
vi.mock('@/lib/twin/repo', () => ({ loadTwinReflection: async () => null }));
vi.mock('@/components/Insight', () => ({ Insight: () => null }));

import { PaperBotView } from '@/components/paper-bot/PaperBotView';
import { TradeLogView } from '@/components/trades/TradeLogView';
import { GovAwardsView } from '@/components/gov/GovAwardsView';
import TwinPage from '@/app/twin/page';
import type { GovAward } from '@/lib/gov-awards';

/** A plain in-memory Storage, so the page's tour flag reads the same on every Node version. */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => (m.has(k) ? (m.get(k) as string) : null),
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  Object.defineProperty(window, 'localStorage', { value: globalThis.localStorage, configurable: true });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Paper Bot: the one action first (V4-045)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503, json: async () => ({ ok: false }) })));
  });

  it('puts "Propose a practice trade" above the explainer, the account and the command line', () => {
    const { container } = render(<PaperBotView isTour={false} />);
    const text = container.textContent ?? '';
    const propose = text.indexOf('Propose a practice trade');
    const explainer = text.indexOf('How it works');
    expect(propose).toBeGreaterThan(-1);
    expect(explainer).toBeGreaterThan(propose);
  });

  it('keeps the explainer folded until it is asked for', () => {
    render(<PaperBotView isTour={false} />);
    expect(screen.queryByText(/What is this, and why/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
    const toggle = screen.getByRole('button', { name: /What is this, and why\?/ });
    expect(toggle.textContent).toContain('show');
  });

  it('has no chat teaser and no rotating quotes', () => {
    const { container } = render(<PaperBotView isTour={false} />);
    expect(container.textContent).not.toMatch(/Community chat/i);
    expect(container.textContent).not.toMatch(/coming soon/i);
  });
});

describe('Trade log signed out (V4-043)', () => {
  it('says what the page holds and links to sign in, with no red error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ ok: false, error: 'Sign in to view your trade log.', logs: [] }) })),
    );
    const { container } = render(<TradeLogView />);
    expect(await screen.findByText(/Sign in to see your trade log/)).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Sign in' });
    expect(link.getAttribute('href')).toBe('/auth/login');
    expect(container.querySelector('.text-negative-soft')).toBeNull();
    expect(container.textContent).not.toContain('No trades logged yet');
  });
});

describe('Your trading twin while it learns (V4-047)', () => {
  it('offers one way forward: a button to add a name to watch', async () => {
    render(await TwinPage());
    expect(screen.getByText(/Trading profiles need an account/)).toBeTruthy();
    expect(screen.queryByText(/still learning how you trade/)).toBeNull();
    const link = await waitFor(() => screen.getByRole('link', { name: /Add a name to watch/ }));
    expect(link.getAttribute('href')).toBe('/watchlist');
    expect(link.className).toContain('min-h-[44px]');
  });
});

describe('Government awards (V4-065)', () => {
  const base = { kind: 'contract' as const, recipient: 'R', tickers: [], theme: 'AI', summary: 's', why: 'w', source: { name: 'x', domain: 'x.gov', url: 'https://x.gov/' } };
  const awards: GovAward[] = [
    { ...base, id: 'usa-pltr-1', region: 'US', agency: 'Live agency', amount: '$12M', date: '2026-12-01' },
    { ...base, id: 'au-defence-aukus', region: 'AU', agency: 'AU example agency', amount: 'A$4.6B', date: '2026-06-01' },
    { ...base, id: 'us-chips-fab', region: 'US', agency: 'US example agency', amount: '$5.2B', date: '2026-05-01' },
  ];

  it('lists only the live awards, never the examples (V4-059)', () => {
    const { container } = render(<GovAwardsView awards={awards} source="mixed" fetchedAt="2026-12-10T00:00:00Z" liveAwardCount={1} />);
    const text = container.textContent ?? '';
    expect(text).toContain('On record, small companies');
    expect(text).toContain('United States, active in the last two years');
    expect(text).toContain('Live agency');
    expect(text).not.toContain('AU example agency');
    expect(text).not.toContain('US example agency');
  });

  it('names the currency of every amount', () => {
    render(<GovAwardsView awards={awards} source="mixed" liveAwardCount={1} />);
    expect(screen.getByText('US$12M')).toBeTruthy();
    expect(screen.queryByText('$12M')).toBeNull();
  });

  it('with no live rows shows the empty state instead of examples', () => {
    const { container } = render(<GovAwardsView awards={awards.slice(1)} source="sample" />);
    expect(container.textContent).not.toContain('On record, small companies');
    expect(container.textContent).not.toContain('example agency');
    expect(container.textContent).toContain('No live awards yet');
  });
});
