// @vitest-environment jsdom
/**
 * What leaves the page for the visitor counts. The real Vercel packages run here and queue what their script
 * would send; `sent` then does what that script does with the queue (its address goes through beforeSend, its
 * route does not). The rows are the real screens with made-up holdings, trades and words, and every button and
 * link on them is pressed. Sentry runs too, with the options the browser gets, and hands its reports to the test.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Sentry from '@sentry/nextjs';
import { PathnameContext, PathParamsContext, SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { ChatWidget } from '@/components/chat/ChatWidget';
import { PracticeView } from '@/components/education/PracticeView';
import { TradePlanCard } from '@/components/plan/TradePlanCard';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { TradeLogView } from '@/components/trades/TradeLogView';
import { UsageTracker } from '@/components/UsageTracker';
import { VisitorCounts } from '@/components/VisitorCounts';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { demoDashboardData } from '@/lib/demo-data';
import { toggleSavedPrompt } from '@/lib/saved-prompts';
import { browserSentryOptions } from '@/lib/sentry-browser';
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
// Tests run in Node, which would load Sentry's server build. This is the one a browser gets.
vi.mock('@sentry/nextjs', async () => {
  const { createRequire } = await import('node:module');
  return { ...createRequire(`${process.cwd()}/package.json`)(`${process.cwd()}/node_modules/@sentry/nextjs/build/cjs/index.client.js`) };
});
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));

/** The page, as Next.js tells it to Vercel's packages. They read it themselves, so the mock above doesn't reach them. */
function Page({ children }: { children: ReactNode }) {
  return (
    <PathnameContext.Provider value={nav.path}>
      <PathParamsContext.Provider value={nav.params}>
        <SearchParamsContext.Provider value={new URLSearchParams(window.location.search)}>{children}</SearchParamsContext.Provider>
      </PathParamsContext.Provider>
    </PathnameContext.Provider>
  );
}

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

/** What Sentry would post. */
let reports: string[] = [];
const answer = async (input: unknown) =>
  Response.json(String(input).includes('/trades') ? { ok: true, logs: [trade] } : { ok: true, account: false, owner: null, plans: [], freeAvailable: true, authenticated: true, valid: true, price: 91.43, currency: 'USD' });
const realFetch = globalThis.fetch;
beforeAll(() => {
  // Before Sentry starts, so that it notes each request the way it does in a browser.
  // Sentry only follows the browser's own fetch, so this one says it is.
  globalThis.fetch = Object.assign(answer, { toString: () => 'function fetch() { [native code] }' }) as typeof fetch;
  Sentry.init({
    ...browserSentryOptions('https://key@sentry.example/1'),
    tracesSampleRate: 1,
    transport: () => Sentry.createTransport({ recordDroppedEvent: () => {} }, async (request) => {
      reports.push(typeof request.body === 'string' ? request.body : new TextDecoder().decode(request.body));
      return { statusCode: 200 };
    }),
  });
});
afterAll(async () => {
  await Sentry.close();
  globalThis.fetch = realFetch;
});

function visit(address: string, page: string, params: Record<string, string> = {}) {
  window.history.replaceState(null, '', address);
  nav.path = page;
  nav.params = params;
}
const stayOnPage = (event: Event) => event.preventDefault();

beforeEach(() => {
  reports = [];
  Sentry.getIsolationScope().clear();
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
    // The two addresses in use that carry a share's name after the page.
    ['/holdings?date=QZXW', '/holdings', {}, '/holdings'],
    ['/portfolio#check-buy-QZXW', '/portfolio', {}, '/portfolio'],
  ])('sends %s as its kind of page', (address, page, params, pattern) => {
    visit(address, page, params as Record<string, string>);
    render(<VisitorCounts />, { wrapper: Page });
    expect(sent()).toEqual([{ kind: 'pageview', address: `${window.location.origin}${pattern}`, route: pattern }]);
    const speed = [...document.head.querySelectorAll('script')].find((script) => script.src.includes('speed-insights'))!;
    expect(speed.dataset.route).toBe(pattern);
    const cut = queues.siq!.find(([kind]) => kind === 'beforeSend')![1] as Cut;
    expect(cut({ type: 'vital', url: `${window.location.origin}${address}` })!.url).toBe(`${window.location.origin}${pattern}`);
    expect(document.head.innerHTML).not.toMatch(/QZXW|1234/);
  });

  it('counts a second stock page as another view of the same kind', () => {
    visit('/tickers/QZXW', '/tickers/QZXW', { symbol: 'QZXW' });
    const view = render(<VisitorCounts />, { wrapper: Page });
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
const PLAN = (
  <TradePlanCard
    key="l"
    symbols={['QZXW', 'QZYW'].map((symbol) => ({ symbol, name: 'Quillon Zinc', close: 91.43, status: 'strong_setup' as const, outcome: { winRatePct: 55, avgWinPct: 9, avgLossPct: 5 }, provenance: 'illustrative' as const }))}
    defaultAccountSize={43210}
    baseCurrency="USD"
    defaultMaxPositionPct={17}
    hasCapitalOnFile
  />
);
const REASON = 'Smelter reopens in March';
const QUESTION = 'Should I trim QZXW at 91.43?';
/** Anything a row, a plan or a question could give away. */
const FROM_THE_PAGE = /43,?210|changed it|Rushed|QZXW|Quillon|1,?234|87\.65|91\.43|108,?160|Smelter|trim|reason|details/i;

const shown = () => [...document.querySelectorAll<HTMLElement>('button, a[href]')];
const words = (el: HTMLElement) => `${el.getAttribute('aria-label') ?? ''} ${el.textContent ?? ''} ${el.getAttribute('href') ?? ''}`;

/** What the row, the plan or the question holds, as it could be found in a report full of times and ids. */
const PRIVATE = /43,?210|changed it|Rushed|QZXW|Quillon|(?<![\d.])(?:1,?234\b(?!\.)|87\.65|91\.43|108,?160)|Smelter|Should I trim/;

let breaks = 0;
/** Something breaks after the presses, with a timing named as Sentry names them, and everything it would post is read. */
async function breakAndReport(pressed: HTMLElement) {
  const label = `button[aria-label="${words(pressed)}"]`;
  const here = window.location.href;
  Sentry.startSpan({ name: here, op: 'pageload', forceTransaction: true, attributes: { 'lcp.element': label, 'cls.source.1': label, 'url.full': here } }, () => {
    Sentry.startInactiveSpan({ name: label, op: 'ui.webvital.lcp' }).end();
    Sentry.startInactiveSpan({ name: here, op: 'browser.request' }).end();
    Sentry.startInactiveSpan({ name: `GET /api/signals/QZXW?shares=1234`, op: 'http.client', attributes: { 'http.url': '/api/signals/QZXW', 'http.query': '?shares=1234' } }).end();
  });
  Sentry.startInactiveSpan({ name: label, op: 'ui.interaction.click', experimental: { standalone: true } }).end();
  // A page's own trace, whose name goes in the envelope's header.
  Sentry.startNewTrace(() => Sentry.startSpan({ name: here, op: 'navigation' }, () => {}));
  // A press's own, named after the pressed element.
  Sentry.startNewTrace(() => Sentry.startInactiveSpan({ name: label, op: 'ui.interaction.click', experimental: { standalone: true } }).end());
  // Sentry drops an error that repeats the last one, so each has its own words.
  const broke = `it broke ${(breaks += 1)}`;
  window.onerror!(`Uncaught Error: ${broke}`, here, 1, 1, new Error(`${broke} [${here}]`));
  await Sentry.flush(2000);
  const all = reports.join('\n');
  // The error, the page's timing and the press's own timing all came through.
  expect(all).toContain(broke);
  expect(all).toContain('"type":"transaction"');
  expect(all).toContain('ui.interaction.click');
  expect(all).not.toMatch(PRIVATE);
  expect(all).not.toContain('"category":"ui.');
  expect(all).toContain('"infer_ip":"never"');
  return all;
}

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
    { wrapper: Page },
  );
  await waitFor(ready);
}

describe('a press', () => {
  it.each([
    ['a Trade log row', '/trades', <TradeLogView key="t" />, () => expect(shown().some((el) => /BUY QZXW 1,234 shares/.test(words(el)))).toBe(true)],
    ['a holding', '/portfolio', <PortfolioView key="p" data={data} />, () => expect(shown().some((el) => /QZXW details/.test(words(el)))).toBe(true)],
    ['a watchlist row', '/watchlist', <WatchTriggers key="w" rows={[watched]} signals={[]} soloMode={false} />, () => expect(shown().some((el) => /QZXW/.test(words(el)))).toBe(true)],
  ])('on %s sends nothing', async (_name, page, screenShown, ready) => {
    await open(page, screenShown, ready);
    const pressed = await pressAll();
    // Page speeds name an element by its id, so no id may name the holding, in an opened row either.
    expect([...document.querySelectorAll('[id]')].map((el) => el.id).filter((id) => id.includes('QZXW'))).toEqual([]);
    // The presses did reach controls that name the holding, so a label sent would show below.
    expect([...pressed].some((el) => FROM_THE_PAGE.test(words(el)))).toBe(true);
    expect(presses()).toEqual([]);
    expect(JSON.stringify(sent())).not.toMatch(FROM_THE_PAGE);
    await breakAndReport([...pressed].find((el) => el.isConnected && FROM_THE_PAGE.test(words(el))) ?? [...pressed].find((el) => FROM_THE_PAGE.test(words(el)))!);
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
    await breakAndReport(screen.getAllByRole('button', { name: /plan for QZXW/, hidden: true })[0]!);
    expect(presses()).toEqual([]);
    expect(JSON.stringify(sent())).not.toMatch(FROM_THE_PAGE);
  });

  it('on Ask, with a question written, sends nothing', async () => {
    await open('/portfolio', <ChatWidget open onClose={() => {}} />, () => screen.getByRole('textbox'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: QUESTION } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^send/i }));
    });
    await breakAndReport(screen.getByText(QUESTION));
    expect(presses()).toEqual([]);
    expect(JSON.stringify(sent())).not.toMatch(FROM_THE_PAGE);
  });

  it.each<[string, string, ReactElement, RegExp[]]>([
    ['a card\'s question, asked by the tap, then saved', '/ask', <ChatWidget key="a" open ask={{ question: QUESTION, card: 'QZXW', about: 'QZXW' }} onClose={() => {}} />, [/You asked: Should I trim QZXW/, /Save question/]],
    ['a saved question', '/ask', <ChatWidget key="s" open onClose={() => {}} />, [/^\s*Should I trim QZXW/]],
    ['Plan, on the stock chosen and the limits', '/plan', PLAN, [/QZXW/, /Change ticker, currently QZXW/, /QZXW/, /Your limits, US\$43,210 account/]],
    ['Practice, on a trade, its plan and its mood', '/education/practice', <PracticeView key="r" read={{ state: 'none' }} solo={false} />, [/Your QZXW trade/, /Yes, but I changed it/, /Rushed/, /^\s*Save\s*$/]],
    ['a watchlist row, then Edit level', '/watchlist', <WatchTriggers key="e" rows={[watched]} signals={[]} soloMode={false} />, [/^Show .*Edit level/, /Edit watch rule for QZXW/]],
  ])('on %s sends nothing', async (name, page, screenShown, steps) => {
    if (name === 'a saved question') toggleSavedPrompt(QUESTION);
    await open(page, screenShown, () => expect(shown().length).toBeGreaterThan(0));
    for (const step of steps) {
      const el = await waitFor(() => {
        const found = shown().find((one) => step.test(words(one)) && !(one as HTMLButtonElement).disabled);
        if (!found) throw new Error(`No button says ${step}`);
        return found;
      });
      const label = el.cloneNode(true) as HTMLElement;
      await act(async () => {
        fireEvent.click(el);
      });
      await breakAndReport(label);
    }
    expect(presses()).toEqual([]);
    expect(JSON.stringify(sent())).not.toMatch(FROM_THE_PAGE);
  });

  it('leaves a request in the report as its method, route and status', async () => {
    visit('/portfolio', '/portfolio');
    await fetch('/api/signals/QZXW?shares=1234', { method: 'POST', body: 'Smelter' });
    const button = document.createElement('button');
    button.setAttribute('aria-label', 'BUY QZXW');
    const all = await breakAndReport(button);
    expect(all).toContain('"data":{"method":"POST","url":"/api/signals/[symbol]","status_code":200}');
    expect(Sentry.getClient()!.getIntegrationByName('Replay')).toBeUndefined();
    expect(Sentry.getClient()!.getIntegrationByName('Feedback')).toBeUndefined();
  });

  it.each([
    ['/holdings?date=QZXW', '/holdings'],
    ['/portfolio#check-buy-QZXW', '/portfolio'],
  ])('at %s, on a label, words or a link that name a trade, sends only the page', async (address, page) => {
    visit(address, page);
    render(
      <>
        <UsageTracker />
        <VisitorCounts />
        <button type="button" aria-label="BUY QZXW 1,234 shares at $87.65">Open</button>
        <button type="button">Worth $108,160</button>
        <a href="/holdings?date=QZXW#lot-1234">Add the date</a>
      </>,
      { wrapper: Page },
    );
    const pressed = await pressAll();
    expect(pressed.size).toBe(3);
    expect(presses()).toEqual([]);
    expect(JSON.stringify(sent())).not.toMatch(FROM_THE_PAGE);
    const all = await breakAndReport(screen.getByText('Open'));
    expect(all).toContain(`"url":"${window.location.origin}${page}"`);
    expect(all).not.toMatch(/date=|check-buy|#lot/);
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
      { wrapper: Page },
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
      { wrapper: Page },
    );
    fireEvent.pointerDown(window);
    vi.advanceTimersByTime(20_000);
    fireEvent(window, new Event('pagehide'));
    vi.useRealTimers();
    expect(sent().find((body) => body.name === 'page_time')).toMatchObject({ data: { path: '/tickers/[symbol]', seconds: 20 }, address: `${window.location.origin}/tickers/[symbol]` });
  });
});
