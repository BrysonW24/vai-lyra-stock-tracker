// @vitest-environment jsdom
/**
 * What leaves the page for the visitor counts. The real Vercel packages run here and queue what their script
 * would send; `sent` then does what that script does with the queue (its address goes through beforeSend, its
 * route does not). The rows are the real screens with made-up holdings, trades and words, and every button and
 * link on them is pressed.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { ChatWidget } from '@/components/chat/ChatWidget';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { TradeLogView } from '@/components/trades/TradeLogView';
import { UsageTracker } from '@/components/UsageTracker';
import { VisitorCounts } from '@/components/VisitorCounts';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData, WatchlistRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const nav = vi.hoisted(() => ({ path: '/', params: {} as Record<string, string> }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => nav.path,
  useParams: () => nav.params,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {} }),
}));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));

type Queued = [string, unknown];
type Cut = (event: { type: string; url: string }) => { url: string; route?: string } | null;
const queues = window as unknown as { va?: unknown; vaq?: Queued[]; si?: unknown; siq?: Queued[] };

/** Every body Vercel's script would post, in order. */
function sent(): Record<string, unknown>[] {
  let cut: Cut = (event) => event;
  let route: string | undefined;
  let path = window.location.href;
  const bodies: Record<string, unknown>[] = [];
  for (const [kind, value] of queues.vaq ?? []) {
    if (kind === 'beforeSend') cut = value as Cut;
    if (kind === 'pageview') {
      const view = value as { route?: string; path?: string };
      route = view.route ?? route;
      path = new URL(view.path ?? '/', window.location.origin).href;
      bodies.push({ kind, address: cut({ type: kind, url: path })?.url, route });
    }
    if (kind === 'event') {
      const { name, data } = value as { name: string; data: unknown };
      bodies.push({ kind, name, data, address: cut({ type: kind, url: path })?.url, route });
    }
  }
  return bodies;
}
const presses = () => sent().filter((body) => body.name === 'ui_click');

function visit(address: string, page: string, params: Record<string, string> = {}) {
  window.history.replaceState(null, '', address);
  nav.path = page;
  nav.params = params;
}
const stayOnPage = (event: Event) => event.preventDefault();

beforeEach(() => {
  installMemoryStorage();
  Element.prototype.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  window.addEventListener('click', stayOnPage);
  window.addEventListener('submit', stayOnPage);
});
afterEach(() => {
  cleanup();
  window.removeEventListener('click', stayOnPage);
  window.removeEventListener('submit', stayOnPage);
  for (const key of ['va', 'vaq', 'si', 'siq'] as const) delete queues[key];
  document.head.querySelectorAll('script').forEach((script) => script.remove());
  vi.unstubAllGlobals();
});

describe('page views and page speeds', () => {
  it.each([
    ['/tickers/QZXW?from=portfolio#plan', '/tickers/QZXW', { symbol: 'QZXW' }, '/tickers/[symbol]'],
    // What the packages can't match themselves, and what no page here is: neither may fall back to the address.
    ['/tickers/QZXW', '/tickers/QZXW', {}, '/tickers/[symbol]'],
    ['/holding-QZXW/1234', '/holding-QZXW/1234', {}, '/other'],
  ])('sends %s as its kind of page', (address, page, params, pattern) => {
    visit(address, page, params as Record<string, string>);
    render(<VisitorCounts />);
    expect(sent()).toEqual([{ kind: 'pageview', address: `${window.location.origin}${pattern}`, route: pattern }]);
    const speed = [...document.head.querySelectorAll('script')].find((script) => script.src.includes('speed-insights'))!;
    expect(speed.dataset.route).toBe(pattern);
    const cut = queues.siq!.find(([kind]) => kind === 'beforeSend')![1] as Cut;
    expect(cut({ type: 'vital', url: `${window.location.origin}${address}` })!.url).toBe(`${window.location.origin}${pattern}`);
    expect(document.head.innerHTML).not.toMatch(/QZXW|1234/);
  });

  it('counts a second stock page as another view of the same kind', () => {
    visit('/tickers/QZXW', '/tickers/QZXW', { symbol: 'QZXW' });
    const view = render(<VisitorCounts />);
    visit('/tickers/QZXY', '/tickers/QZXY', { symbol: 'QZXY' });
    view.rerender(<VisitorCounts />);
    expect(sent().map((body) => body.route)).toEqual(['/tickers/[symbol]', '/tickers/[symbol]']);
    expect(JSON.stringify(sent())).not.toContain('QZX');
  });
});

const holding = {
  id: 'lot-1', symbol: 'QZXW', companyName: 'Quillon Zinc', quantity: 1234, averagePrice: 87.65, currentPrice: 91.43, marketValue: 112824.62, unrealisedPnl: 4664.52,
  unrealisedPnlPercent: 4.31, portfolioWeight: 100, currency: 'USD', signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal', actionState: 'hold', riskState: 'neutral',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
};
const data = { ...demoDashboardData, generatedFrom: 'supabase', mode: 'supabase', portfolio: [holding], signals: [], baseCurrency: 'USD' } as unknown as DashboardData;
const trade = {
  id: 'trade-1', symbol: 'QZXW', currency: 'USD', side: 'buy', status: 'applied', source: null, fill_price: 87.65, notional_value: 108160.1, cash_delta: -108160.1, quantity_delta: 1234,
  created_at: '2026-12-01T03:17:00Z', undone_at: null,
};
const watched = {
  id: 'row-1', symbol: 'QZXW', companyName: 'Quillon Zinc', category: 'Metals', targetBuyZone: 87.65, currentPrice: 91.43, distanceToTarget: 4, signalScore: 50, scoreDelta: 0,
  signalStatus: 'watch', triggerState: 'not_ready', targetSignalScore: 60, rsi: 45, macdHistogram: 0, volumeRatio: 1, alertStatus: '', notes: 'Smelter',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
} as unknown as WatchlistRow;
const REASON = 'Smelter reopens in March';
const QUESTION = 'Should I trim QZXW at 91.43?';
/** Anything a row, a plan or a question could give away. */
const FROM_THE_PAGE = /QZXW|Quillon|1,?234|87\.65|91\.43|108,?160|Smelter|trim|reason|details/i;

const shown = () => [...document.querySelectorAll<HTMLElement>('button, a[href]')];
const words = (el: HTMLElement) => `${el.getAttribute('aria-label') ?? ''} ${el.textContent ?? ''} ${el.getAttribute('href') ?? ''}`;

/** Press everything, and everything those presses open, once each. */
async function pressAll() {
  const pressed = new Set<HTMLElement>();
  for (let round = 0; round < 3; round += 1) {
    for (const el of shown()) {
      if (pressed.has(el) || !el.isConnected) continue;
      pressed.add(el);
      await act(async () => {
        fireEvent.click(el);
      });
    }
  }
  return pressed;
}

async function open(page: string, screenShown: ReactElement, ready: () => unknown) {
  visit(`${page}?symbol=QZXW`, page);
  render(
    <>
      <UsageTracker />
      <VisitorCounts />
      {screenShown}
    </>,
  );
  await waitFor(ready);
}

describe('a press', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      Response.json(String(url).includes('/trades') ? { ok: true, logs: [trade] } : { ok: true, account: false, owner: null, plans: [], freeAvailable: true, authenticated: true, valid: true, price: 91.43, currency: 'USD' })));
  });

  it.each([
    ['a Trade log row', '/trades', <TradeLogView key="t" />, () => expect(shown().some((el) => /BUY QZXW 1,234 shares/.test(words(el)))).toBe(true)],
    ['a holding', '/portfolio', <PortfolioView key="p" data={data} />, () => expect(shown().some((el) => /QZXW details/.test(words(el)))).toBe(true)],
    ['a watchlist row', '/watchlist', <WatchTriggers key="w" rows={[watched]} signals={[]} soloMode={false} />, () => expect(shown().some((el) => /QZXW/.test(words(el)))).toBe(true)],
  ])('on %s sends nothing', async (_name, page, screenShown, ready) => {
    await open(page, screenShown, ready);
    const pressed = await pressAll();
    // The presses did reach controls that name the holding, so a label sent would show below.
    expect([...pressed].some((el) => FROM_THE_PAGE.test(words(el)))).toBe(true);
    expect(presses()).toEqual([]);
    expect(JSON.stringify(sent())).not.toMatch(FROM_THE_PAGE);
  });

  it('on Plan, with a reason written, sends nothing', async () => {
    await open('/portfolio', <PortfolioView data={data} />, () => screen.getAllByRole('button', { name: 'Add plan for QZXW', hidden: true }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Add plan for QZXW', hidden: true })[0]!);
    const reason = await screen.findByLabelText('Why you own it');
    fireEvent.change(reason, { target: { value: REASON } });
    // Page speeds name an element by its id, so an id may not name the holding either.
    expect([...document.querySelectorAll('[id]')].map((el) => el.id).filter((id) => id.includes('QZXW'))).toEqual([]);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    });
    expect(presses()).toEqual([]);
    expect(JSON.stringify(sent())).not.toMatch(FROM_THE_PAGE);
  });

  it('on Ask, with a question written, sends nothing', async () => {
    await open('/portfolio', <ChatWidget open question={QUESTION} onClose={() => {}} />, () => screen.getByDisplayValue(QUESTION));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^send/i }));
    });
    expect(presses()).toEqual([]);
    expect(JSON.stringify(sent())).not.toMatch(FROM_THE_PAGE);
  });

  it('is counted only under a name from the fixed list, with the kind of page', async () => {
    visit('/tickers/QZXW', '/tickers/QZXW', { symbol: 'QZXW' });
    render(
      <>
        <UsageTracker />
        <VisitorCounts />
        <button type="button" data-count="ask-open" aria-label="Ask about QZXW"><span>Ask QZXW</span></button>
        <button type="button" data-count="QZXW">A name that isn’t on the list</button>
      </>,
    );
    fireEvent.click(screen.getByText('Ask QZXW'));
    fireEvent.click(screen.getByText('A name that isn’t on the list'));
    expect(presses()).toEqual([{ kind: 'event', name: 'ui_click', data: { name: 'ask-open', path: '/tickers/[symbol]' }, address: `${window.location.origin}/tickers/[symbol]`, route: '/tickers/[symbol]' }]);
  });
});

describe('time on a page', () => {
  it('is sent with the kind of page', () => {
    vi.useFakeTimers();
    visit('/tickers/QZXW', '/tickers/QZXW', { symbol: 'QZXW' });
    render(
      <>
        <UsageTracker />
        <VisitorCounts />
      </>,
    );
    fireEvent.pointerDown(window);
    vi.advanceTimersByTime(20_000);
    fireEvent(window, new Event('pagehide'));
    vi.useRealTimers();
    expect(sent().find((body) => body.name === 'page_time')).toMatchObject({ data: { path: '/tickers/[symbol]', seconds: 20 }, address: `${window.location.origin}/tickers/[symbol]` });
  });
});
