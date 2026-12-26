// @vitest-environment jsdom
/** Every Strong idea against the fund: every idea is somewhere, and no word claims a lead the market test has not given. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BARS_SHOWN, ProofCard } from '@/components/track-record/ProofCard';
import { ProofIdeas } from '@/components/track-record/ProofIdeas';
import { TrackRecordView } from '@/components/track-record/TrackRecordView';
import { picksProof, type PicksProof, type RaisedFlag } from '@/lib/picks-proof';
import { testScore, type PassMark, type ScoreTestRow } from '@/lib/score-test';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, back: () => {} }), usePathname: () => '/track-record', useSearchParams: () => new URLSearchParams() }));

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {});
  window.history.replaceState(null, '', '/track-record');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NOW = new Date('2026-12-26T01:00:00Z');
const at = (day: string) => `${day}T15:30:00+00:00`;
const flagged = (symbol: string, day: string, result: number | null, fund: number | null): ScoreTestRow => ({
  symbol, signal_status: 'strong_setup', signal_candle_time: at(day), return_1d: null, return_5d: null, return_20d: result, return_60d: null,
  index_return_20d: fund, scan_return_20d: 1,
}) as ScoreTestRow;

/** 12 ideas at +10.3% (+10.0% after costs) with the fund at +2.0%, and 12 at -3.7% (-4.0%) with the fund at +1.0%. */
const HAND = [
  ...Array.from({ length: 12 }, (_, i) => flagged(`UP${i}`, '2026-08-24', 10.3, 2)),
  ...Array.from({ length: 12 }, (_, i) => flagged(`DN${i}`, '2026-09-08', -3.7, 1)),
];
const OPEN = [flagged('RUNS', '2026-12-14', null, null), flagged('GONE', '2026-08-26', null, null), flagged('SPLT', '2026-09-10', 5, null)];
const sums = (rows: ScoreTestRow[], never: string[] = [], raisedRead = true) => {
  const raised: RaisedFlag[] = [...rows, ...never.map((symbol) => flagged(symbol, '2026-09-03', null, null))];
  return picksProof(rows, { now: NOW, raised: raisedRead ? raised : null, restartedOn: null });
};
const PROOF = sums([...HAND, ...OPEN], ['LOST']);
const words = () => document.body.textContent ?? '';
const card = (proof: PicksProof, onOpen = () => {}) => render(<ProofCard proof={proof} now={NOW} onOpen={onOpen} />);
const row = (name: string | RegExp) => screen.getByText(name).closest('li')?.textContent;

describe('The card', () => {
  it('gives what US$1,000 came to on average, worked by hand, and never the total', () => {
    card(PROOF);
    // Ideas: (12 x 1,100 + 12 x 960) / 24 = 1,030. Fund: (12 x 1,020 + 12 x 1,010) / 24 = 1,015.
    expect(row('US$1,000 in each idea')).toContain('US$1,030');
    expect(row('In the Nasdaq-100 fund')).toContain('US$1,015');
    expect(words()).not.toMatch(/24,\d{3}/);
  });

  it('says beside the average that what it leaves out could move it either way, and only when something is left out', () => {
    const { rerender } = card(PROOF);
    const line = 'could make this average look better or worse.';
    expect(words()).toContain(`Leaving out the 3 not comparable ${line}`);
    rerender(<ProofCard proof={sums(HAND, [], false)} now={NOW} onOpen={() => {}} />);
    expect(words()).toContain(`Leaving out ideas with no saved result ${line}`);
    rerender(<ProofCard proof={sums(HAND)} now={NOW} onOpen={() => {}} />);
    expect(words()).not.toContain('Leaving out');
  });

  it('draws a bar for every finished idea, oldest first, and counts each side', () => {
    const { container } = card(PROOF);
    const bars = [...container.querySelectorAll('[data-idea]')].map((bar) => bar.getAttribute('data-idea'));
    expect(bars).toEqual([...Array(12).fill('ahead'), ...Array(12).fill('behind')]);
    expect(screen.getByRole('img', { name: '24 ideas in date order. 12 finished ahead of the fund, 12 behind.' })).toBeTruthy();
    expect(container.querySelector('[data-idea-days]')?.textContent).toBe('24 Aug to 8 Sep');
  });

  it('accounts for every idea on the row that opens them', () => {
    const onOpen = vi.fn();
    card(PROOF, onOpen);
    const all = screen.getByRole('button', { name: /All 28 ideas/ });
    expect(all.textContent).toContain('24 finished, 1 waiting, 3 not comparable');
    fireEvent.click(all);
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('does not say "all" or "every" when the flags themselves were not read', () => {
    card(sums([...HAND, ...OPEN], [], false));
    expect(words()).not.toMatch(/\b(All|Every)\b/);
    expect(words()).toContain('ideas with no saved result are missing');
  });

  it('names a pressed bar with its own figure and the fund\'s', () => {
    const { container } = card(PROOF);
    const plot = screen.getByRole('img');
    plot.getBoundingClientRect = () => ({ left: 0, top: 0, width: 280, height: 168, right: 280, bottom: 168, x: 0, y: 0, toJSON: () => ({}) });
    // 24 ideas keep a twenty-eighth of the width each: 10px here.
    fireEvent.click(plot, { clientX: 5 });
    expect(container.querySelector('[data-idea-label]')?.textContent).toMatch(/^UP\d+, 24 Aug\+10\.0%, fund \+2\.0%$/);
    fireEvent.click(plot, { clientX: 235 });
    expect(container.querySelector('[data-idea-label]')?.textContent).toMatch(/^DN\d+, 8 Sep-4\.0%, fund \+1\.0%$/);
    fireEvent.click(plot, { clientX: 270 });
    expect(container.querySelector('[data-idea-label]')).toBeNull();
  });

  it('caps a bar at 30 points and keeps its true figure', () => {
    const { container } = card(sums([...HAND, flagged('MOON', '2026-10-06', 90.3, 0), flagged('CAPT', '2026-10-07', 40.3, 0)]));
    const [moon, capped] = [...container.querySelectorAll('[data-idea]')].slice(-2);
    expect(moon.getAttribute('height')).toBe(capped.getAttribute('height'));
  });

  it('draws the latest bars past the most a phone can hold, and says so', () => {
    const many = Array.from({ length: BARS_SHOWN + 12 }, (_, i) => ({ symbol: `N${i}`, day: '2026-08-24', pickPct: 1, fundPct: 0 }));
    const { container } = card({ ...PROOF, finished: many, compared: many.length, beatFund: many.length });
    expect(container.querySelectorAll('[data-idea]')).toHaveLength(400);
    expect(words()).toContain('Latest 400 of 412 ideas');
  });

  it('gives bars and counts and no money on too few ideas', () => {
    const { container } = card(sums(HAND.slice(0, 9)));
    expect(container.querySelectorAll('[data-idea]')).toHaveLength(9);
    expect(words()).toContain('Too few ideas to average.');
    expect(words()).not.toContain('US$');
  });

  it('says what is running when nothing has finished, and draws no picture', () => {
    card(sums([OPEN[0]]));
    expect(words()).toContain('No idea has finished yet');
    expect(words()).toContain('1 is running, and the first ends 13 Jan');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('What it may claim', () => {
  const marked = (mark: PassMark, more: Partial<PicksProof> = {}): PicksProof => ({ ...PROOF, mark, firstMark: mark, mayClaim: false, ...more });

  it.each(['too_early', 'not_passed', 'passed'] as const)('never says the picks beat the fund while it may not (%s), even when every bar is ahead', (mark) => {
    const allAhead = sums(HAND.slice(0, 12).concat(HAND.slice(0, 12).map((one, i) => ({ ...one, symbol: `A${i}` }))));
    expect(allAhead.beatFund).toBe(24);
    card({ ...allAhead, mark, firstMark: 'passed', mayClaim: false });
    expect(words()).toMatch(/Not proven/);
    expect(words()).not.toMatch(/\bbeat|better|outperform|Passed so far|\bwins?\b/i);
  });

  it('says how far they are behind the average scanned stock beside a lead over the fund, and only when they are behind', () => {
    // Each idea made 3.0% on average after costs. The average scanned stock made 5%, then 1%.
    const against = (average: number, rows = HAND) => testScore(rows.map((one) => ({ ...one, scan_return_20d: average })), null);
    const line = 'points behind the average scanned stock.';
    const { rerender } = card(PROOF);
    expect(words()).not.toContain(line);
    rerender(<ProofCard proof={PROOF} test={against(5)} now={NOW} onOpen={() => {}} />);
    expect(row('US$1,000 in each idea')).toContain('US$1,030');
    expect(words()).toContain(`They are 2.0 ${line}`);
    rerender(<ProofCard proof={PROOF} test={against(1)} now={NOW} onOpen={() => {}} />);
    expect(words()).not.toContain(line);
    rerender(<ProofCard proof={PROOF} test={against(3)} now={NOW} onOpen={() => {}} />);
    expect(words()).not.toContain(line);
    rerender(<ProofCard proof={sums(HAND.slice(0, 9))} test={against(50, HAND.slice(0, 9))} now={NOW} onOpen={() => {}} />);
    expect(words()).not.toContain(line);
  });

  it('says a pass as a record and not a promise', () => {
    card(marked('passed', { mayClaim: true }));
    expect(words()).toContain('Passed so far');
    expect(words()).toContain('A pass is a record of the past, not a promise.');
  });

  it('says so in the same place when the first counting gave another verdict, and only then', () => {
    const { rerender } = card(marked('passed', { mayClaim: true, firstMark: 'not_passed' }));
    expect(words()).toContain('As setups were first counted, it did not pass.');
    rerender(<ProofCard proof={marked('not_passed', { firstMark: 'passed' })} now={NOW} onOpen={() => {}} />);
    expect(words()).toContain('As setups were first counted, it passed.');
    rerender(<ProofCard proof={marked('too_early')} now={NOW} onOpen={() => {}} />);
    expect(words()).not.toContain('first counted');
  });
});

describe('Every idea', () => {
  const list = (proof: PicksProof) => render(<ProofIdeas proof={proof} now={NOW} onBack={() => {}} />);

  it('puts the waiting ones first, with the day each ends or that its result is due', () => {
    list({ ...PROOF, running: [{ symbol: 'NODAY', day: '2026-12-23', endsOn: null }, { symbol: 'RUNS', day: '2026-12-14', endsOn: '2027-01-13' }, { symbol: 'LAST', day: '2026-11-25', endsOn: '2026-12-24' }, { symbol: 'DUES', day: '2026-11-24', endsOn: '2026-12-25' }] });
    const first = within(screen.getAllByRole('list')[0]).getAllByRole('listitem').slice(0, 4).map((item) => item.textContent);
    expect(first[0]).toContain('RunningEnd day not known yet');
    expect(first[1]).toContain('RunningEnds 13 Jan 2027');
    expect(first[2]).toContain('Result dueEnded 24 Dec');
    // It is still 25 Dec in New York, so that idea's last day is not over.
    expect(first[3]).toContain('RunningEnds 25 Dec');
  });

  it('shows only one side when asked, and its heading counts that side', () => {
    list(PROOF);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('All 28 ideas');
    fireEvent.click(screen.getByRole('radio', { name: 'Behind' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('12 behind the fund');
    const shown = screen.getAllByRole('listitem').map((item) => item.textContent ?? '');
    expect(shown).toHaveLength(12);
    for (const one of shown) expect(one).toMatch(/-4\.0%Fund \+1\.0%, behind$/);
  });

  it('gives each idea with nothing to compare its own reason', () => {
    list(PROOF);
    const why = within(screen.getByRole('region', { name: 'Not comparable, and why' }));
    expect(why.getByText('GONE, 26 Aug').closest('li')?.textContent).toContain('No price after 20 days');
    expect(why.getByText('LOST, 3 Sep').closest('li')?.textContent).toContain('No result kept');
    expect(why.getByText('SPLT, 10 Sep').closest('li')?.textContent).toContain('No fund figure for its days');
  });

  it('says what happened to a stock that was bought inside its 20 days, saved row or none, and keeps it out of the average', () => {
    const bought = 'Bought by Skyworks on 5 Oct 2026, so it has no price after 20 days';
    // Flagged 14 Sep: its 20th trading day is 12 Oct, a week after the sale closed.
    const saved = sums([...HAND, flagged('QRVO', '2026-09-14', null, null)]);
    expect([saved.compared, saved.ideas, saved.noPrice.length]).toEqual([24, 25, 1]);
    list(saved);
    expect(screen.getByText('QRVO, 14 Sep').closest('li')?.textContent).toContain(bought);
    cleanup();
    list({ ...PROOF, noPrice: [], noResult: [{ symbol: 'QRVO', day: '2026-09-14' }] });
    expect(screen.getByText('QRVO, 14 Sep').closest('li')?.textContent).toContain(bought);
  });

  it('names a flag raised after the letters had passed on, counts it as left out and never as ahead', () => {
    const proof = sums([...HAND, flagged('QRVO', '2026-10-06', 40, 1)]);
    expect([proof.compared, proof.beatFund, proof.ideas]).toEqual([24, 12, 25]);
    list(proof);
    expect(screen.getByText('QRVO, 6 Oct').closest('li')?.textContent).toMatch(/Bought by Skyworks on 5 Oct 2026, before this flag$/);
    cleanup();
    card(proof);
    expect(words()).toContain('Leaving out the 1 not comparable');
  });

  it('keeps the plain words when the 20 days were over before the stock was bought', () => {
    list({ ...PROOF, noPrice: [{ symbol: 'QRVO', day: '2026-08-03' }] });
    expect(screen.getByText('QRVO, 3 Aug').closest('li')?.textContent).toMatch(/No price after 20 days$/);
    expect(words()).not.toContain('Skyworks');
  });

  it('says that ideas with no result could not be counted when the flags were not read', () => {
    list(sums(HAND, [], false));
    expect(screen.getByRole('region', { name: 'Not comparable, and why' }).textContent).toContain('Could not be counted just now');
  });

  it('reaches every idea with Show more', () => {
    list(PROOF);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.getAllByText(/^Fund /)).toHaveLength(24);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });
});

describe('On the page', () => {
  const horizons = ['1d', '5d', '20d', '60d'].map((horizon) => ({ horizon, n: 24, winRatePct: 50, avgReturnPct: 3, medianReturnPct: 1 }));
  const reply = (more: object) => ({
    ok: true, provenance: 'measured', totalOutcomes: 28, signalTypes: [], window: { from: '2026-08-24', to: '2026-12-14' }, measuredAt: NOW.toISOString(),
    groups: [{ signalStatus: 'strong_setup', totalRows: 28, oldest: '2026-08-24', newest: '2026-12-14', horizons }], scoreTest: testScore(HAND, null), ...more,
  });
  const page = async (...bodies: Array<object | null>) => {
    const read = vi.fn();
    for (const body of bodies) read.mockResolvedValueOnce(body ? { ok: true, json: async () => body } : { ok: false, status: 500 });
    vi.stubGlobal('fetch', read);
    render(<TrackRecordView />);
    await screen.findByText('How often Strong setups rose');
    return read;
  };
  const proofCard = () => screen.queryByRole('region', { name: 'Every Strong idea, against the fund' });

  it('says nothing about the ideas on a reply from before they were sent', async () => {
    await page(reply({}));
    expect(proofCard()).toBeNull();
    expect(words()).not.toContain('Could not load the ideas');
    expect(words()).not.toContain("from today's list");
  });

  it('says on the page that they are behind the average scanned stock, by the gap its own row prints', async () => {
    await page(reply({ proof: PROOF, scoreTest: testScore(HAND.map((one) => ({ ...one, scan_return_20d: 5 })), null) }));
    expect(proofCard()!.textContent).toContain('They are 2.0 points behind the average scanned stock.');
    const verdict = within(screen.getByRole('region', { name: 'Does the score beat simply holding?' }));
    expect(verdict.getByText('Average scanned stock').closest('li')?.textContent).toContain('-2.0');
  });

  it('opens the list from the card, and Back returns to the page', async () => {
    await page(reply({ proof: PROOF }));
    expect(proofCard()).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /All 28 ideas/ }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('All 28 ideas');
    act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: null })); });
    expect(proofCard()).not.toBeNull();
  });

  it('keeps the verdict and the rows when the ideas fail, and tries again without clearing them', async () => {
    const read = await page(reply({ proof: null }), null, reply({ proof: PROOF }));
    expect(words()).toContain('Could not load the ideas');
    expect(screen.getByRole('region', { name: 'Does the score beat simply holding?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    // That second read failed whole: the page keeps what it had.
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(proofCard()).not.toBeNull());
    expect(words()).toContain('How often Strong setups rose');
  });
});
