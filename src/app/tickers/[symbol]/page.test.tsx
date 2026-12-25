// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TickerPage from './page';

const mocks = vi.hoisted(() => ({ news: vi.fn(), refresh: vi.fn(), dashboard: vi.fn(), detail: vi.fn(), book: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  redirect: (url: string) => { throw Object.assign(new Error('NEXT_REDIRECT'), { url }); },
}));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: mocks.news }));
vi.mock('@/lib/data', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  mocks.dashboard.mockResolvedValue(demoDashboardData);
  return { getDashboardData: mocks.dashboard };
});
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/twin/TwinCaptureBeacon', () => ({ TwinCaptureBeacon: () => null }));
vi.mock('@/components/YourBookOnName', () => ({ YourBookOnName: (props: object) => { mocks.book(props); return null; } }));
vi.mock('@/components/TickerDetail', async () => {
  const { TickerNews } = await import('@/components/tickers/TickerNews');
  type Props = React.ComponentProps<typeof TickerNews>;
  return { TickerDetail: (props: { signal: Props['signal']; intel: Omit<Props, 'signal'> }) => {
    mocks.detail(props);
    return <><h1>{props.signal.symbol}</h1><TickerNews signal={props.signal} {...props.intel} /></>;
  } };
});

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it.each(['news'] as const)('keeps the ticker and other sections available when %s throws', async (failed) => {
  mocks.news.mockResolvedValue({ source: 'live', feed: [] });
  mocks[failed].mockRejectedValue(new Error('Controlled read rejection'));
  const { demoDashboardData } = await import('@/lib/demo-data');
  const symbol = demoDashboardData.signals[0]!.symbol;
  render(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) }));
  expect(screen.getByRole('heading', { name: symbol })).toBeTruthy();
  expect(mocks.dashboard).toHaveBeenCalledExactlyOnceWith({ symbol, receive: expect.any(Function) });
  expect(screen.getByRole('alert').textContent).toContain('News did not load.');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(mocks.refresh).toHaveBeenCalled();
});

it('sends an old full-setup link to More about, with the chart open', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  const symbol = demoDashboardData.signals[0]!.symbol;
  const sent = await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({ view: 'setup' }) }).catch((error: unknown) => error as { url?: string });
  expect((sent as { url?: string }).url).toBe(`/tickers/${symbol}/more?view=setup`);
  expect(mocks.dashboard).not.toHaveBeenCalled();
});

it('hands the price card the year of closes from the same read that scores the name', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  const symbol = demoDashboardData.signals[0]!.symbol;
  const series = { currency: 'USD', points: [{ date: '2026-12-10', value: 100 }, { date: '2026-12-11', value: 101 }] };
  mocks.news.mockResolvedValue({ source: 'live', feed: [] });
  mocks.dashboard.mockImplementationOnce(async (history: { receive: (s: typeof series) => void }) => {
    history.receive(series);
    return demoDashboardData;
  });
  render(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) }));
  expect(mocks.detail.mock.calls.at(-1)?.[0].series).toEqual(series);
  // A live feed with nothing tagged for the name draws no In the news card (ruling 8).
  expect(screen.queryByText('In the news')).toBeNull();
});

it('says what could go wrong with no account too, from the closes alone, and never for a sample row', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  const row = { ...demoDashboardData.signals[0]!, sample: false };
  const series = { currency: 'USD', points: [{ date: '2026-12-09', value: 100 }, { date: '2026-12-10', value: 80 }, { date: '2026-12-11', value: 90 }] };
  mocks.news.mockResolvedValue({ source: 'live', feed: [] });
  const risksFor = async (data: object) => {
    mocks.dashboard.mockImplementationOnce(async (history: { receive: (s: typeof series) => void }) => {
      history.receive(series);
      return { ...demoDashboardData, portfolio: [], watchlist: [], ...data };
    });
    render(await TickerPage({ params: Promise.resolve({ symbol: row.symbol }), searchParams: Promise.resolve({}) }));
    return mocks.detail.mock.calls.at(-1)?.[0].risks as { fact: string }[] | undefined;
  };

  const solo = await risksFor({ mode: 'solo', signals: [row] });
  expect(solo).toHaveLength(1);
  expect(solo![0]!.fact).toContain('20%');
  expect(await risksFor({ mode: 'solo', signals: [{ ...row, sample: true }] })).toBeUndefined();
  expect(await risksFor({ mode: 'demo', signals: [row] })).toBeUndefined();
});

it('hands the page How it is doing, then Ahead or behind, for a stored row, and neither for a sample row', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  const symbol = demoDashboardData.signals[0]!.symbol;
  mocks.news.mockResolvedValue({ source: 'live', feed: [] });
  // What Production returns to a visitor: mode 'supabase', a stored row with no day change, an empty portfolio.
  // A stored scan row holds no day change: Production sends NaN for it, never 0 (#1688).
  const stored = { ...demoDashboardData.signals[0]!, sample: false, priceChange1d: Number.NaN };
  mocks.dashboard.mockResolvedValueOnce({ ...demoDashboardData, mode: 'supabase', signals: [stored], portfolio: [], watchlist: [] });
  render(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) }));
  const handed = mocks.detail.mock.calls.at(-1)?.[0].doing as { props: { children: Array<{ props: { children: { type: unknown; props: { symbol: string } } } }> } };
  const { HowItIsDoing } = await import('@/components/tickers/HowItIsDoing');
  const { AheadOrBehind } = await import('@/components/tickers/AheadOrBehind');
  expect(handed.props.children.map(({ props }) => props.children.type)).toEqual([HowItIsDoing, AheadOrBehind]);
  expect(handed.props.children.map(({ props }) => props.children.props.symbol)).toEqual([symbol, symbol]);

  // The built-in sample rows have no real closes, so no card is asked for.
  render(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) }));
  expect(mocks.detail.mock.calls.at(-1)?.[0].doing).toBeUndefined();
});


it('hands the page the What is new card for a stored row, and not for a sample row', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  const symbol = demoDashboardData.signals[0]!.symbol;
  mocks.news.mockResolvedValue({ source: 'live', feed: [] });
  // What Production returns to a visitor: mode 'supabase', a stored row with no day change, an empty portfolio.
  const stored = { ...demoDashboardData.signals[0]!, sample: false, priceChange1d: Number.NaN };
  mocks.dashboard.mockResolvedValueOnce({ ...demoDashboardData, mode: 'supabase', signals: [stored], portfolio: [], watchlist: [] });
  render(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) }));
  const handed = mocks.detail.mock.calls.at(-1)?.[0].whatIsNew as { props: { children: { props: { symbol: string } } } };
  expect(handed.props.children.props.symbol).toBe(symbol);

  // The built-in sample rows are not a real name's read, so no card is asked for.
  render(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) }));
  expect(mocks.detail.mock.calls.at(-1)?.[0].whatIsNew).toBeUndefined();
});

it('names the prices as the source at once, and the rows\u2019 own sources once the stored read is back', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  const stored = { ...demoDashboardData.signals[0]!, sample: false, priceChange1d: Number.NaN };
  mocks.news.mockResolvedValue({ source: 'live', feed: [] });
  mocks.dashboard.mockResolvedValueOnce({ ...demoDashboardData, mode: 'supabase', signals: [stored], portfolio: [] });
  render(await TickerPage({ params: Promise.resolve({ symbol: stored.symbol }), searchParams: Promise.resolve({}) }));
  const line = mocks.detail.mock.calls.at(-1)?.[0].sourceLine as { props: { fallback: React.ReactElement; children: { props: { symbol: string; readAt: string | null; at?: string } } } };
  // A stored scan keeps its bar's time, which is not when anything was read.
  expect(line.props.children.props).toEqual({ symbol: stored.symbol, readAt: null, at: expect.any(String) });
  const { container } = render(line.props.fallback);
  expect(container.textContent).toContain('Prices: Yahoo Finance');
  // A daily read does keep when it was read, and hands that on.
  mocks.dashboard.mockResolvedValueOnce({ ...demoDashboardData, mode: 'supabase', signals: [{ ...stored, scoredOn: 'daily' }], portfolio: [] });
  render(await TickerPage({ params: Promise.resolve({ symbol: stored.symbol }), searchParams: Promise.resolve({}) }));
  expect(mocks.detail.mock.calls.at(-1)?.[0].sourceLine.props.children.props).toEqual({ symbol: stored.symbol, readAt: stored.lastUpdated });
  // A sample row reads no stored rows, so the page keeps its own line.
  mocks.dashboard.mockResolvedValueOnce(demoDashboardData);
  render(await TickerPage({ params: Promise.resolve({ symbol: stored.symbol }), searchParams: Promise.resolve({}) }));
  expect(mocks.detail.mock.calls.at(-1)?.[0].sourceLine).toBeUndefined();
});

it('hands an account holder the Your position card with their figures, and a visitor with no holding none', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  const symbol = demoDashboardData.signals[0]!.symbol;
  mocks.news.mockResolvedValue({ source: 'live', feed: [] });
  // What Production returns: mode 'supabase', a stored row with no day change. 40 shares bought at 50, now 61.
  const stored = { ...demoDashboardData.signals[0]!, sample: false, close: 61, priceChange1d: Number.NaN };
  const lot = { ...demoDashboardData.portfolio[0]!, symbol, currency: 'USD', quantity: 40, averagePrice: 50, currentPrice: 61, marketValue: 2440, unrealisedPnl: 440, unrealisedPnlPercent: 22, splitCheck: undefined, splitUnclear: undefined, brokerageFee: null };
  mocks.dashboard.mockResolvedValueOnce({ ...demoDashboardData, mode: 'supabase', signals: [stored], portfolio: [lot], watchlist: [] });
  render(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) }));
  const held = render(mocks.detail.mock.calls.at(-1)?.[0].book);
  const box = held.getByTestId('your-position');
  expect(box.textContent).toContain('US$2,440');
  expect(box.textContent).toContain('40 shares');
  expect(box.textContent).toContain('+22%');
  expect(box.textContent).toContain('since bought');
  // The stored row has no day change, so there is no Today row: never a zero.
  expect(box.textContent).not.toContain('Today');
  held.unmount();

  // A visitor's book is empty: no card.
  mocks.dashboard.mockResolvedValueOnce({ ...demoDashboardData, mode: 'supabase', signals: [stored], portfolio: [], watchlist: [] });
  render(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) }));
  const none = render(mocks.detail.mock.calls.at(-1)?.[0].book);
  expect(none.queryByTestId('your-position')).toBeNull();
});

it.each([
  ['a real US company', { mode: 'supabase' }, {}, true, true],
  ['an ASX company, which files nothing with the SEC', { mode: 'supabase' }, { symbol: 'HGD.AX' }, true, false],
  ['a sample row', { mode: 'supabase' }, { sample: true }, false, false],
  ['a copy with no database', { mode: 'solo' }, {}, false, false],
] as const)('reads what it does, who runs it and how it makes money for %s', async (_name, data, row, does, filings) => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  const signal = { ...demoDashboardData.signals[0]!, sample: false, ...row };
  mocks.news.mockResolvedValue({ source: 'live', feed: [] });
  mocks.dashboard.mockResolvedValueOnce({ ...demoDashboardData, ...data, portfolio: [], watchlist: [], signals: [signal] });
  await TickerPage({ params: Promise.resolve({ symbol: signal.symbol }), searchParams: Promise.resolve({}) }).then((page) => render(page));
  const slots = mocks.detail.mock.calls.at(-1)![0] as { whatItDoes?: unknown; whoRunsIt?: unknown; whereItSits?: unknown; money?: unknown };
  expect(Boolean(slots.whatItDoes)).toBe(does);
  expect(Boolean(slots.whoRunsIt)).toBe(filings);
  expect(Boolean(slots.whereItSits)).toBe(filings);
  expect(Boolean(slots.money)).toBe(filings);
});

it('tells the holding line when the reader is a visitor, whose book is on this device, and not when they are signed in', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  const symbol = demoDashboardData.signals[0]!.symbol;
  mocks.news.mockResolvedValue({ source: 'live', feed: [] });
  const stored = { ...demoDashboardData.signals[0]!, sample: false, priceChange1d: Number.NaN };
  const read = { ...demoDashboardData, mode: 'supabase' as const, signals: [stored], portfolio: [], watchlist: [] };
  const passed = async (data: object) => {
    mocks.dashboard.mockResolvedValueOnce(data);
    render(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) }));
    render(mocks.detail.mock.calls.at(-1)?.[0].book);
    return mocks.book.mock.calls.at(-1)?.[0];
  };
  expect(await passed({ ...read, lookAround: true })).toMatchObject({ mode: 'supabase', lookAround: true, heldLots: 0 });
  expect(await passed(read)).toMatchObject({ mode: 'supabase', lookAround: false });
});
