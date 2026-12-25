// @vitest-environment jsdom
/**
 * "Why it is one to watch" as ticker-v3.html draws it (frames 1 and 2), for a made-up company. The reasons'
 * own rules are tested in watch-reasons; this checks when the card gives them and what the score row holds.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SourcedWatchTags } from '@/components/tickers/SourcedWatchTags';
import { WatchTags, WhyOneToWatch } from '@/components/tickers/WhyOneToWatch';
import { scanReasons } from '@/components/tickers/scan-reasons';
import type { NewReason } from '@/components/tickers/what-is-new';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';

const mocks = vi.hoisted(() => ({ read: vi.fn(), client: vi.fn() }));
vi.mock('@/lib/ingestion/sourced-reasons', () => ({ readSourcedReasons: mocks.read }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: mocks.client }));

/** A strong setup read on daily bars, as Production returns it: no sample mark, no day change. */
const nwr: SignalRow = {
  ...demoDashboardData.signals[0]!,
  symbol: 'NWR',
  companyName: 'Northwind Robotics',
  score: 82,
  status: 'strong_setup',
  sample: undefined,
  scoredOn: 'daily',
  scoredDay: '2026-12-23',
  priceDay: '2026-12-23',
  priceFinal: true,
  priceChange1d: Number.NaN,
  volumeRatio: 1,
  distanceFromLow: 30,
  priceVsSma50: 4,
  rsi: 44,
};
const AWARD: NewReason = { kind: 'gov_award', symbol: 'NWR', agency: 'Department of Defense', date: '2026-09-11', amountUsd: 48_000_000, sourceUrl: 'https://www.usaspending.gov/award/CONT_AWD_1', readAt: '2026-12-11T02:00:00Z' };
const BUY: NewReason = { kind: 'insider_buy', symbol: 'NWR', role: 'officer', date: '2026-12-10', dateIs: 'traded', valueUsd: 1_000_000, sourceUrl: 'https://www.sec.gov/Archives/edgar/data/1/form4.xml', readAt: '2026-12-11T02:00:00Z' };
const chips = () => within(screen.getByRole('list', { name: 'Reasons' })).getAllByRole('listitem').map((chip) => chip.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.client.mockResolvedValue({ from: () => ({}) });
});
afterEach(cleanup);

describe('when the card gives reasons', () => {
  it('a strong setup with a true reason: the title, the tags, then the score row with its number', () => {
    render(<WhyOneToWatch signal={nwr} mode="supabase" />);
    expect(screen.getByRole('heading', { name: 'Why it is one to watch' })).toBeTruthy();
    expect(chips()).toHaveLength(1);
    expect(chips()[0]).toContain('Above its 50-day line');
    const row = screen.getByText("Lyra's score").closest('summary')!;
    expect(row.textContent).toContain('What the model reads');
    expect(row.textContent).toContain('82');
  });

  it.each([
    ['a watchlist setup', { status: 'watchlist_setup', score: 64 }],
    ['a strong setup with no true reason', { priceVsSma50: -4 }],
    ['a row kept from the hourly scan', { scoredOn: undefined }],
  ] as const)('%s is not one to watch: the score row alone, with no claim over it', (_name, change) => {
    render(<WhyOneToWatch signal={{ ...nwr, ...change } as SignalRow} mode="supabase" />);
    expect(screen.queryByText('Why it is one to watch')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Reasons' })).toBeNull();
    expect(screen.getByRole('region', { name: "Lyra's score" })).toBeTruthy();
  });

  it('a contract or a purchase never makes a name one to watch: the page asks for tags only where the scan gives a reason', () => {
    expect(scanReasons(nwr, false)).toHaveLength(1);
    expect(scanReasons({ ...nwr, status: 'no_signal' }, false)).toEqual([]);
    render(<WhyOneToWatch signal={{ ...nwr, status: 'no_signal', score: 30 }} mode="supabase" tags={<WatchTags scan={[]} sourced={[{ short: 'An officer bought US$1.0m', long: 'x' }]} />} />);
    expect(screen.queryByText('An officer bought US$1.0m')).toBeNull();
  });
});

describe('the score row, opened', () => {
  it('opens to the band, the line it is judged against, the read and the four rows that move it', () => {
    render(<WhyOneToWatch signal={nwr} mode="supabase" />);
    const box = screen.getByText("Lyra's score").closest('details')!;
    expect(box.open).toBe(false);
    fireEvent.click(screen.getByText("Lyra's score").closest('summary')!);
    expect(box.open).toBe(true);
    expect(within(box).getByText('Strong')).toBeTruthy();
    expect(within(box).getByText('Strong setups start at 75')).toBeTruthy();
    expect(screen.getByTestId('ticker-score-read').textContent).not.toBe('');
    expect(within(screen.getByTestId('ticker-drivers')).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      expect.stringContaining('RSI44'),
      expect.stringContaining('MACD'),
      expect.stringContaining('Against its 60-day low'),
      expect.stringContaining('Trend'),
    ]);
  });

  it('says the score is from daily prices, that messages use hourly, and which was tested; a stored row makes no daily claim', () => {
    const { container, rerender } = render(<WhyOneToWatch signal={{ ...nwr, scoredOn: 'daily', sample: false }} mode="supabase" />);
    const said = () => [...container.querySelectorAll('[data-score-prices] p')].map((line) => line.textContent);
    expect(said()).toEqual([
      'The score on screen is worked out from daily prices.',
      'Alerts and daily messages use hourly prices, so the two can differ.',
      'Track Record tests the hourly one.',
    ]);
    rerender(<WhyOneToWatch signal={{ ...nwr, scoredOn: 'daily', sample: false }} mode="solo" />);
    expect(said()).toEqual(['The score on screen is worked out from daily prices.']);
    rerender(<WhyOneToWatch signal={{ ...nwr, scoredOn: undefined, sample: false }} mode="supabase" />);
    expect(said()).toEqual([]);
  });

  it('a missing score is a dash, never a zero', () => {
    render(<WhyOneToWatch signal={{ ...nwr, score: Number.NaN }} mode="supabase" />);
    const row = screen.getByText("Lyra's score").closest('summary')!;
    expect(row.textContent).toMatch(/-$/);
    expect(row.textContent).not.toContain('0');
  });

  it('an example row standing in for a failed read shows no figure, no band and no reason', () => {
    render(<WhyOneToWatch signal={{ ...nwr, sample: true }} mode="supabase" />);
    expect(document.body.textContent).not.toContain('82');
    expect(document.body.textContent).not.toContain('What moves the score');
    expect(screen.queryByText('Strong')).toBeNull();
    expect(screen.queryByText('Why it is one to watch')).toBeNull();
  });
});

describe('the reasons a stored filing or award adds', () => {
  const scan = scanReasons(nwr, false);

  it('puts the contract, then the purchase, before the scan\'s own, three in all', async () => {
    mocks.read.mockResolvedValue({ NWR: [BUY, AWARD] });
    render(await SourcedWatchTags({ symbol: 'NWR', scan }));
    expect(chips().map((chip) => chip!.split('Department of Defense contract, signed')[0]!.split('An officer bought US$1.0m of')[0])).toEqual([
      'Department of Defense contract, US$48m so far (read 11 Dec), signed 11 Sep',
      'An officer bought US$1.0m on 10 Dec',
      expect.stringContaining('Above its 50-day line'),
    ]);
  });

  it('nothing stored, and a read that fails, leave the scan\'s own reasons', async () => {
    mocks.read.mockResolvedValue({});
    render(await SourcedWatchTags({ symbol: 'NWR', scan }));
    expect(chips()).toHaveLength(1);
    cleanup();
    mocks.read.mockRejectedValue(new Error('read failed'));
    render(await SourcedWatchTags({ symbol: 'NWR', scan }));
    expect(chips()).toHaveLength(1);
  });
});
