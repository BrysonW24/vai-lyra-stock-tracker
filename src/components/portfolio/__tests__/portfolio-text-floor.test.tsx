// @vitest-environment jsdom
/**
 * The portfolio screen on a phone has no text under 12px. This reads the rendered screen: the
 * summary, the holdings list and table, the plan card, the import card, the whole-portfolio card and
 * the dividends panel. The Add holding form is checked with its own fields, in its own test.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusBadge } from '@/components/StatusBadge';
import { DividendsPanel } from '@/components/portfolio/DividendsPanel';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/portfolio', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('@/lib/request-holding-actions', () => ({
  holdingsKey: (held: Array<{ symbol: string }>) => held.map((h) => h.symbol).join(','),
  requestHoldingActions: async () => ({ NVDA: { currency: 'USD', splits: [], dividends: [{ date: '2026-11-20', amount: 0.01 }] } }),
}));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', async (url: string) =>
    new Response(
      JSON.stringify(
        String(url).includes('/plans')
          ? { ok: true, account: true, owner: 'u1', plans: [{ symbol: 'NVDA', reason: 'chips', level: 95, reviewDate: '2027-02-01' }] }
          : { ok: false },
      ),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
/** Font size in px on a phone, from the size classes an element carries. The page font is 15px. */
const SIZES: Record<string, number> = { xs: 12, sm: 13.125, base: 15, lg: 16.875, xl: 18.75, '2xl': 22.5 };
function phoneSize(el: Element): number | null {
  const classes = classesOf(el);
  const phone = classes.map((cls) => cls.match(/^max-md:text-(xs|sm|base|lg|xl|2xl)$/)).find(Boolean);
  if (phone) return SIZES[phone[1]];
  for (const cls of classes) {
    const px = cls.match(/^text-\[(\d+(?:\.\d+)?)px\]$/);
    if (px) return Number(px[1]);
    const named = cls.match(/^text-(xs|sm|base|lg|xl|2xl)$/);
    if (named) return SIZES[named[1]];
  }
  return null;
}
/** Not drawn on a phone: `hidden`, with nothing that shows it again below 768px. */
function hiddenOnPhone(el: Element): boolean {
  for (let at: Element | null = el; at; at = at.parentElement) {
    const classes = classesOf(at);
    if (classes.includes('hidden') && !classes.some((cls) => /^sm:(block|flex|grid|inline|inline-flex|inline-block|table-cell)$/.test(cls))) return true;
  }
  return false;
}
/** Every piece of text under `root` that would paint under 12px on a phone, as "words (size)". */
function textUnder12(root: Element): string[] {
  const small: string[] = [];
  for (const el of root.querySelectorAll('*')) {
    const words = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent?.trim() ?? '').join(' ').trim();
    if (!words || hiddenOnPhone(el)) continue;
    let size: number | null = null;
    for (let at: Element | null = el; at && size === null; at = at.parentElement) size = phoneSize(at);
    if (size !== null && size < 12) small.push(`${words} (${size}px)`);
  }
  return small;
}

const holding = (symbol: string, extra: Record<string, unknown> = {}) => ({
  id: symbol, symbol, quantity: 10, averagePrice: 100, currentPrice: 120, marketValue: 1200, unrealisedPnl: 200, unrealisedPnlPercent: 20,
  portfolioWeight: 50, signalScore: 50, scoreDelta: 0, signalStatus: 'watchlist_setup', actionState: 'hold', suggestedAction: 'Hold', rsi: 50,
  macdState: 'Below signal, improving', riskState: 'neutral', currency: 'USD', purchaseDate: '2025-01-10',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] }, ...extra,
});
const book = {
  generatedFrom: 'supabase', mode: 'supabase', signals: [], latestRun: { timeframe: '1h' },
  portfolio: [holding('NVDA'), holding('ZZZZ', { scanned: false, signalStatus: null }), holding('OLD', { retired: true, currentPrice: null, marketValue: null })],
} as unknown as DashboardData;

describe('the portfolio screen on a phone', () => {
  it('has no text under 12px with holdings in the book', async () => {
    const { container } = render(
      <>
        <PortfolioView data={book} />
        <DividendsPanel data={book} />
      </>,
    );
    await screen.findAllByText('Add plan');
    expect(textUnder12(container)).toEqual([]);
    // The screen does carry the small labels this is about, so an empty list is not an empty page.
    expect(container.querySelectorAll('.text-xs').length).toBeGreaterThan(5);
  });

  it('has no text under 12px at any width: no pixel size under 12 and no phone-only size to rely on', async () => {
    const { container } = render(
      <>
        <PortfolioView data={book} />
        <DividendsPanel data={book} />
      </>,
    );
    await screen.findAllByText('Add plan');
    const under = [...container.querySelectorAll('*')].flatMap((el) => classesOf(el).filter((cls) => /^text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]$/.test(cls) || /^max-md:text-\[/.test(cls)));
    expect(under).toEqual([]);
  });

  it('has no text under 12px on an empty book', () => {
    const { container } = render(<PortfolioView data={{ ...book, portfolio: [] } as unknown as DashboardData} />);
    expect(textUnder12(container)).toEqual([]);
  });

  it('paints a status badge at 12px on a phone', () => {
    const { container } = render(<StatusBadge status="strong_setup" />);
    expect(textUnder12(container)).toEqual([]);
    // Main sets the badge at 12px on every width (text-xs); a phone-only floor would also do.
    expect(classesOf(container.firstElementChild as Element).some((cls) => cls === 'text-xs' || cls === 'max-md:text-xs')).toBe(true);
  });
});
