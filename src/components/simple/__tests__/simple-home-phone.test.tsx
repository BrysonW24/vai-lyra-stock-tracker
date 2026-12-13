// @vitest-environment jsdom
/**
 * Simple home on a phone (board row 423; audit V4-013, V4-014, V4-015, V4-127; phone standard 1, 3,
 * 3a, 3b, 5, 7, 8). Renders Home's frame and its widgets and reads the rendered nodes.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRICE_WAIT_MS, SimpleBook } from '@/components/simple/SimpleBook';
import { AllWidgets, HomeFrame, customiseSheet, sheetButton, type SimpleHomeProps } from './home-widgets';
import { SimpleSetup } from '@/components/simple/SimpleSetup';
import { awardAmount, awardDate, nameCase, sentenceCase } from '@/components/simple/award-text';
import { demoDashboardData } from '@/lib/demo-data';
import type { GovAward } from '@/lib/gov-awards';
import type { LocalQuotes } from '@/lib/local-dashboard';
import type { DashboardData } from '@/types/scanner';
import { PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';

const quotes: { current: LocalQuotes } = { current: {} };
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => quotes.current }));
vi.mock('next/link', () => ({
  default: ({ href, children, className, prefetch }: { href: string; children: ReactNode; className?: string; prefetch?: boolean }) => (
    <a href={href} className={className} data-prefetch={String(prefetch)}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));

const status = { signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false };
const solo: DashboardData = { ...demoDashboardData, mode: 'solo', generatedFrom: 'demo', portfolio: [], watchlist: [] };

const award: GovAward = {
  id: 'a1',
  region: 'US',
  kind: 'contract',
  agency: 'Department of Defense',
  recipient: 'UNUSUAL MACHINES INC',
  tickers: ['UMAC'],
  theme: 'drones',
  amount: '$6K',
  date: '2026-09-03',
  summary: 'SUAS BUILD COMPONENTS SUPPORTING TRAINING. INCLUDES FPV GOGGLES AND MORE.',
  why: 'x',
  source: { name: 'USAspending', domain: 'usaspending.gov', url: 'https://www.usaspending.gov/' },
};

const props: SimpleHomeProps = {
  data: solo,
  awards: [award],
  awardsSource: 'mixed',
  govBackedCaps: [],
  themes: [],
  themeCount: 0,
  setupStatus: status,
};

function store(holdings: unknown[] = []) {
  const map = new Map<string, string>([['lyra.portfolio.holdings', JSON.stringify(holdings)]]);
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) },
  });
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
  quotes.current = {};
  store();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('Simple home leads with the reader’s names', () => {
  it('orders the book, watched names, setups and coming up before broader discovery, which waits in Customise', () => {
    const { container } = render(<HomeFrame {...props} />);
    const headings = [...container.querySelectorAll('h2')].map((h) => h.textContent);
    expect(headings.slice(0, 4)).toEqual(['Your book', 'Names you watch', 'Setups turning up', 'Coming up']);
    // Broader discovery and the setup list are off Home until the reader adds them in Customise.
    expect(container.textContent).not.toContain('Where government money went');
    expect(container.textContent).not.toContain('Make Lyra yours');
    const customise = within(container).getByRole('button', { name: /Customise/ });
    expect(customise.className).toContain('min-h-11');
    fireEvent.click(customise);
    expect(customiseSheet()).toBeTruthy();
    expect(sheetButton('Add Finish setting up').className).toContain('h-11');
    fireEvent.click(sheetButton('Add Finish setting up'));
    expect(within(container).getByText('Make Lyra yours')).toBeTruthy();
  });

  it('shows up to three names that are setting up, with the facts behind the status, a signed change, and no prefetch', () => {
    const { container } = render(<AllWidgets {...props} />);
    const section = screen.getByRole('heading', { name: 'Setups turning up' }).closest('section') as HTMLElement;
    const rows = within(section).getAllByRole('listitem');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(3);
    expect(section.textContent).not.toContain('No Signal');
    for (const row of rows) {
      expect(row.textContent).toMatch(/score \d+, RSI \d+/);
      // The facts behind the status word wrap on a narrow phone; they are never cut.
      const facts = [...row.querySelectorAll('span')].find((el) => /score \d+, RSI \d+/.test(el.textContent ?? '') && el.children.length === 0);
      expect(facts?.className).not.toContain('truncate');
      const link = row.querySelector('a');
      expect(link?.className).toContain('min-h-11');
      expect(link?.getAttribute('data-prefetch')).toBe('false');
      expect(row.querySelector('[data-figure]')).toBeTruthy();
    }
    expect(container.querySelector('table')).toBeNull();
  });

  it('has no text under 12px, no cut figure, and 44px section links', () => {
    const { container } = render(<><HomeFrame {...props} /><AllWidgets {...props} /></>);
    const classes = [...container.querySelectorAll('[class]')].map((el) => el.getAttribute('class') ?? '').join(' ');
    expect(classes.match(/text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]/g) ?? []).toEqual([]);
    for (const figure of container.querySelectorAll('[data-figure]')) expect(figure.className).not.toMatch(/truncate|overflow-hidden/);
    for (const name of [/Open radar/, /Open portfolio/, /Open calendar/, /All awards/, /Explore everything/]) {
      for (const link of screen.getAllByRole('link', { name })) expect(link.className).toContain('min-h-11');
    }
  });
});

describe('the page has one main heading (V4-154)', () => {
  it('is "Home", read out and not drawn', () => {
    const { container } = render(<HomeFrame {...props} />);
    const headings = [...container.querySelectorAll('h1')];
    expect(headings.map((h) => h.textContent)).toEqual(['Home']);
    expect(headings[0].className).toContain('sr-only');
  });
});

describe('awards read as sentences, with a date and whose dollars', () => {
  it('renders the recipient and summary in sentence case, the amount as US$, and one plain label', () => {
    render(<AllWidgets {...props} />);
    expect(screen.getByText('Unusual Machines Inc')).toBeTruthy();
    expect(screen.getByText('SUAS build components supporting training. Includes FPV goggles and more.')).toBeTruthy();
    expect(screen.getByText('US$6K')).toBeTruthy();
    expect(screen.getByText(/^3 Sept? 2026$/)).toBeTruthy();
    expect(screen.getByText('Some of this is example data')).toBeTruthy();
    expect(screen.queryByText(/part sample/i)).toBeNull();
  });

  it('leaves mixed-case text and non-US amounts alone', () => {
    expect(sentenceCase('Thin-film chips for NASA')).toBe('Thin-film chips for NASA');
    expect(sentenceCase('OU77-25-NEW-001 - THIN-FILM LITHIUM NIOBATE (TFLN) PHOTONIC CHIPS')).toBe('OU77-25-NEW-001 - thin-film lithium niobate (TFLN) photonic chips');
    expect(sentenceCase('HTS MOTOR PHASE I, II & III')).toBe('HTS motor phase I, II & III');
    expect(nameCase('INTUITIVE MACHINES, LLC')).toBe('Intuitive Machines, LLC');
    expect(awardAmount({ amount: 'A$4.6B', region: 'AU' })).toBe('A$4.6B');
    expect(awardDate('not a date')).toBeNull();
  });
});

describe('an empty live news feed on first Home', () => {
  it('does not draw an empty What moved card', () => {
    render(<AllWidgets {...props} />);
    expect(screen.queryByRole('heading', { name: 'What moved' })).toBeNull();
    expect(screen.queryByText(/No headlines yet/)).toBeNull();
  });
});

describe('nothing is stated before it is known (V4-127)', () => {
  it('Solo: before this device has been read, the book and the checklist are skeletons', () => {
    const html = renderToStaticMarkup(
      <>
        <SimpleSetup status={status} />
        <SimpleBook data={solo} />
      </>,
    );
    expect(html).toContain('data-skeleton');
    expect(html).toContain('Loading your book');
    expect(html).toContain('role="status"');
    expect(html).not.toContain('No holdings yet');
    expect(html).not.toContain('of 3 done');
    expect(html).not.toContain('$0.00');
  });

  it('Solo: an empty book, once read, is one sentence and one 44px action', () => {
    render(<SimpleBook data={solo} />);
    expect(screen.getByText(/No holdings yet/)).toBeTruthy();
    const action = screen.getByRole('link', { name: 'Add what you own' });
    expect(action.className).toContain('min-h-11');
    expect(action.getAttribute('href')).toBe('/onboarding?beat=holdings&only=1');
  });

  it('Solo: a saved holding shows a skeleton until its price read has ended, never $0.00 or "not priced"', () => {
    store([{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5 }]);
    const { container, rerender } = render(<SimpleBook data={solo} />);
    expect(container.querySelector('[data-skeleton]')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Reading prices for your book');
    expect(container.textContent).not.toMatch(/\$0\.00|not priced|No holdings/i);

    quotes.current = { 'BHP.AX': { price: 77.3, currency: 'AUD', splitsRead: 'ok' } };
    rerender(<SimpleBook data={solo} />);
    expect(container.querySelector('[data-skeleton]')).toBeNull();
    expect(container.textContent).toContain('A$773.00');
    expect(container.textContent).toContain('BHP.AX');
  });
});

describe('a dated prior Solo quote during refresh (V5-064)', () => {
  const BHP = { symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5 };

  it('shows a same-symbol prior price and date separately, then clears it on a successful read', () => {
    store([BHP]);
    quotes.current = { 'BHP.AX': { price: 77.3, currency: 'AUD', asOf: '2026-12-10T05:00:00Z', splitsRead: 'ok' } };
    const { rerender } = render(<SimpleBook data={solo} />);
    expect(screen.getAllByText('A$773.00').length).toBeGreaterThan(0);

    act(() => window.dispatchEvent(new Event(PORTFOLIO_CHANGED_EVENT)));
    expect(screen.getByText(/BHP.AX: last known A\$77.30 per share; refreshing/)).toBeTruthy();
    expect(screen.getByTestId('price-as-of').textContent).toContain('as of');
    expect(screen.queryByText('A$773.00')).toBeNull();
    expect(screen.getByText('Prior prices are not in the current book total.')).toBeTruthy();

    quotes.current = { 'BHP.AX': { price: 80, currency: 'AUD', asOf: '2026-12-11T05:00:00Z', splitsRead: 'ok' } };
    rerender(<SimpleBook data={solo} />);
    expect(screen.getAllByText('A$800.00').length).toBeGreaterThan(0);
    expect(screen.queryByText(/last known A\$77.30/)).toBeNull();
  });

  it('keeps the dated prior price on failure and never lends it to a different symbol', () => {
    store([BHP]);
    quotes.current = { 'BHP.AX': { price: 77.3, currency: 'AUD', asOf: '2026-12-10T05:00:00Z', splitsRead: 'ok' } };
    const { rerender } = render(<SimpleBook data={solo} />);
    act(() => window.dispatchEvent(new Event(PORTFOLIO_CHANGED_EVENT)));
    quotes.current = { 'BHP.AX': { currency: 'AUD', splitsRead: 'failed' } };
    rerender(<SimpleBook data={solo} />);
    expect(screen.getByText(/BHP.AX: last known A\$77.30 per share; latest read failed/)).toBeTruthy();
    expect(screen.getByTestId('price-as-of').textContent).toContain('as of');
    expect(screen.queryByText('A$773.00')).toBeNull();

    store([{ symbol: 'CBA.AX', quantity: 1, averageBuyPrice: 100 }]);
    act(() => window.dispatchEvent(new Event(PORTFOLIO_CHANGED_EVENT)));
    expect(screen.queryByText(/BHP.AX: last known/)).toBeNull();
  });
});

describe('a slow or failed Solo price read (follow-up to #336)', () => {
  const BHP = { symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5 };

  /** Every piece of text that was on screen at any commit, not only the last one. */
  function everythingDrawn(container: HTMLElement) {
    const seen: string[] = [];
    const observer = new MutationObserver(() => {});
    observer.observe(container, { childList: true, subtree: true, characterData: true, characterDataOldValue: true });
    return () => {
      for (const record of observer.takeRecords()) {
        for (const node of [...record.addedNodes, ...record.removedNodes]) seen.push(node.textContent ?? '');
        if (record.oldValue) seen.push(record.oldValue);
      }
      observer.disconnect();
      return [...seen, container.textContent ?? ''].join(' | ');
    };
  }

  it('when a slow price arrives, no frame says the holding is not priced', () => {
    store([BHP]);
    const { container, rerender } = render(<SimpleBook data={solo} />);
    const drawn = everythingDrawn(container);

    quotes.current = { 'BHP.AX': { price: 77.3, currency: 'AUD', splitsRead: 'ok' } };
    rerender(<SimpleBook data={solo} />);

    const text = drawn();
    expect(text).toContain('A$773.00');
    expect(text).not.toMatch(/not priced|not in (this|the) total|\$0\.00/i);
  });

  it('after the wait, a read still running says it is reading, and never "not priced"', () => {
    vi.useFakeTimers();
    try {
      store([BHP]);
      const { container } = render(<SimpleBook data={solo} />);
      expect(container.querySelector('[data-skeleton]')).toBeTruthy();
      act(() => void vi.advanceTimersByTime(PRICE_WAIT_MS));

      expect(container.querySelector('[data-skeleton]')).toBeNull();
      expect(screen.getByRole('status').textContent).toBe("Reading BHP.AX's price. It is not in the total above yet.");
      expect(container.textContent).not.toMatch(/not priced|could not read|\$0\.00/i);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a read that ended with no price says so in those words, and shows no total of zero', () => {
    store([BHP]);
    quotes.current = { 'BHP.AX': { currency: null, splitsRead: 'failed' } };
    const { container } = render(<SimpleBook data={solo} />);

    expect(screen.getByText("Could not read BHP.AX's price just now. It is not in the total above.")).toBeTruthy();
    expect(container.textContent).not.toMatch(/holding not priced|Reading|\$0\.00/);
    expect(container.textContent).toContain('Not priced yet');
  });

  it('names each holding by why it has no price, and totals the rest', () => {
    store([BHP, { symbol: 'CBA.AX', quantity: 2, averageBuyPrice: 100 }, { symbol: 'WES.AX', quantity: 1, averageBuyPrice: 50 }, { symbol: 'OLD', quantity: 1, averageBuyPrice: 5 }]);
    quotes.current = {
      'BHP.AX': { price: 77.3, currency: 'AUD', splitsRead: 'ok' },
      'CBA.AX': { currency: null, splitsRead: 'failed' },
      OLD: { currency: null, retired: true },
    };
    vi.useFakeTimers();
    try {
      const { container } = render(<SimpleBook data={solo} />);
      act(() => void vi.advanceTimersByTime(PRICE_WAIT_MS));
      expect(container.textContent).toContain('A$773.00');
      expect(container.textContent).toContain("Reading WES.AX's price.");
      expect(container.textContent).toContain("Could not read CBA.AX's price just now.");
      expect(container.textContent).toContain('No longer covered, so not priced: OLD.');
      expect(container.textContent).not.toMatch(/holdings? not priced:/);
    } finally {
      vi.useRealTimers();
    }
  });
});
