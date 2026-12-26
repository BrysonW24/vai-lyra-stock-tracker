// @vitest-environment jsdom
/** Did stronger flags pay: every count shows, a bar is drawn only from enough flags, and no sentence says more than its counts. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HowSureIsThis, NotYetStrongCard, StrongerFlagsCard, flagsWhen } from '@/components/track-record/StrongerFlags';
import { TrackRecordView } from '@/components/track-record/TrackRecordView';
import { flagCalibration, flagsBehindBands, type FlagRow } from '@/lib/flag-calibration';
import { testScore } from '@/lib/score-test';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, back: () => {} }), usePathname: () => '/track-record', useSearchParams: () => new URLSearchParams() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NOW = new Date('2026-12-24T12:00:00Z');
const START = Date.UTC(2026, 5, 15, 14, 30);
/** Made-up names: `beat` of them ahead of the average name after costs. */
const flags = (score: number, beat: number, of: number, more: Partial<FlagRow> = {}): FlagRow[] =>
  Array.from({ length: of }, (_, i) => ({
    symbol: `S${score}N${i}`, signal_status: score >= 75 ? 'strong_setup' : 'watchlist_setup', signal_score: score,
    signal_candle_time: new Date(START + ((i % 5) * 28 + (i % 20)) * 86_400_000).toISOString(),
    return_1d: null, return_5d: null, return_20d: i < beat ? 6 : -3, return_60d: null, scan_return_20d: 1, index_return_20d: 1, entry_price: i % 2 ? 40 : null, ...more,
  }));
const read = (rows: FlagRow[]) => flagCalibration(rows, NOW)!;
const LIVE = [...flags(92, 46, 96), ...flags(87, 37, 95), ...flags(82, 47, 112), ...flags(77, 126, 254), ...flags(66, 254, 586)];
const chart = () => screen.getByRole('region', { name: 'Did stronger flags pay?' });

describe('The chart', () => {
  it('shows the total, each band with its count and its bar, and the sentence they come to', () => {
    render(<StrongerFlagsCard calibration={read(LIVE)} passed={false} />);
    for (const words of ['Beat the average name', '256 of 557', 'after 20 trading days', 'Strong flags · half is 278.5', 'By score that day', '46 of the 96 times', '126 of the 254 times', 'No clear difference between the bands yet.']) expect(chart().textContent).toContain(words);
    const bars = chart().querySelectorAll('[data-band-bar]');
    expect(bars).toHaveLength(4);
    // The dot sits at the count, not at half and not at the range's middle.
    expect((bars[1].lastElementChild as HTMLElement).style.left).toBe(`${(100 * 37) / 95}%`);
  });

  it('says in the same line when the strongest flags still lost money', () => {
    const { rerender } = render(<StrongerFlagsCard calibration={read([...flags(92, 70, 80, { return_20d: -4, scan_return_20d: -10 }), ...flags(77, 0, 80, { return_20d: -14, scan_return_20d: -10 })])} passed={false} />);
    expect(chart().textContent).toContain('Stronger flags beat the average more often, but still lost 4.3% on average. Not proven yet.');
    rerender(<StrongerFlagsCard calibration={read(LIVE)} passed={false} />);
    expect(chart().textContent).not.toContain('still lost');
  });

  it('draws no bar for a band with too few flags, says so, and still gives its count', () => {
    render(<StrongerFlagsCard calibration={read([...flags(92, 11, 19), ...flags(77, 45, 88)])} passed={false} />);
    const small = screen.getByRole('button', { name: /^90 and over/ });
    expect(small.textContent).toBe('90 and over11 of the 19 timesToo few for a bar yet');
    expect(small.querySelector('[data-band-bar]')).toBeNull();
    expect(chart().querySelectorAll('[data-band-bar]')).toHaveLength(1);
    expect(chart().textContent).toContain('Too few to compare the bands.');
  });

  it('has no bar and no key to one when every band is small, and says what is waiting', () => {
    const waiting = flags(82, 0, 9, { return_20d: null, scan_return_20d: null, signal_candle_time: '2026-12-10T14:30:00Z' });
    render(<StrongerFlagsCard calibration={read([...flags(82, 1, 1), ...flags(77, 1, 2), ...waiting.map((row, i) => ({ ...row, symbol: `W${i}` }))])} passed={false} />);
    for (const words of ['2 of 3', '9 more are waiting for their 20 days', '1 of the 1 times', 'Too few to compare the bands.']) expect(chart().textContent).toContain(words);
    expect(screen.queryByRole('list', { name: 'What the bars show' })).toBeNull();
  });

  it('says when no flag is old enough, and draws nothing from a reply that lacks the comparison', () => {
    const { rerender } = render(<StrongerFlagsCard calibration={read(flags(82, 0, 4, { return_20d: null, scan_return_20d: null, signal_candle_time: '2026-12-10T14:30:00Z' }))} passed={false} />);
    expect(chart().textContent).toContain('No flag is 20 trading days old yet.');
    expect(within(chart()).getByRole('link', { name: "See today's scan" }).getAttribute('href')).toBe('/radar');
    rerender(<StrongerFlagsCard calibration={{ ...read(LIVE), against: undefined }} passed={false} />);
    expect(screen.queryByRole('region')).toBeNull();
  });
});

describe('Flags with nothing to count them against', () => {
  const none = (rows: FlagRow[]) => {
    render(<StrongerFlagsCard calibration={read(rows)} passed={false} />);
    return chart().textContent;
  };

  it('does not call measured flags too young when it is the average that is missing', () => {
    expect(none(flags(82, 30, 60, { scan_return_20d: null }))).toBe("The average isn't saved for these days yet.");
  });

  it('does not call an old flag young when it has no price to measure by', () => {
    const old = flags(82, 0, 3, { return_20d: null, scan_return_20d: null, signal_candle_time: '2026-08-03T14:30:00Z' });
    expect(none(old)).toBe('No flag has been measured yet.');
  });

  it('says it of one band while the others are counted', () => {
    expect(none([...flags(92, 30, 60), ...flags(82, 10, 30, { scan_return_20d: null })])).toContain('80 to 84Average not saved yet');
  });
});

describe('A band pressed', () => {
  it('reads the flags behind that count, four first and then the rest', async () => {
    const asked = vi.fn(async () => Response.json({ ok: true, flags: flagsBehindBands(LIVE)['90 and over'] }));
    vi.stubGlobal('fetch', asked);
    render(<StrongerFlagsCard calibration={read(LIVE)} passed={false} />);
    expect(asked).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^90 and over/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Scored 90 and over, after 20 days' });
    expect(asked).toHaveBeenCalledWith('/api/track-record?band=90%20and%20over');
    expect(sheet.textContent).toContain('46 beat it, 50 did not.');
    fireEvent.click(await within(sheet).findByRole('button', { name: '92 more' }));
    const rows = within(within(sheet).getByRole('list', { name: 'Flags scored 90 and over' })).getAllByRole('listitem');
    expect(rows).toHaveLength(96);
    expect(rows.some((row) => /average \+1\.0%No price kept/.test(row.textContent ?? ''))).toBe(true);
    expect(sheet.textContent).toContain('When it beat it+4.7 pointsMiddle of 256When it did not-4.3 pointsMiddle of 301');
  });

  it('opens the stock from its row, an Australian one too', async () => {
    const [first] = flagsBehindBands(LIVE)['90 and over'];
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, flags: [{ ...first, symbol: 'NVDA' }, { ...first, symbol: 'BHP.AX' }] })));
    render(<StrongerFlagsCard calibration={read(LIVE)} passed={false} />);
    fireEvent.click(screen.getByRole('button', { name: /^90 and over/ }));
    const list = await screen.findByRole('list', { name: 'Flags scored 90 and over' });
    expect(within(list).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/tickers/NVDA', '/tickers/BHP.AX']);
  });

  it('says its returns are before costs, and lists a name that is there twice on one day', async () => {
    const twice = flagsBehindBands(LIVE)['90 and over'].slice(0, 1);
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, flags: [...twice, ...twice] })));
    const complaint = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<StrongerFlagsCard calibration={read(LIVE)} passed={false} />);
    fireEvent.click(screen.getByRole('button', { name: /^90 and over/ }));
    const list = await screen.findByRole('list', { name: 'Flags scored 90 and over' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('dialog').textContent).toContain('its change after 20 trading days, before costs.');
    expect(complaint).not.toHaveBeenCalled();
    complaint.mockRestore();
  });

  it('says when the flags did not load, and tries again', async () => {
    const asked = vi.fn(async () => new Response('{}', { status: 500 }));
    vi.stubGlobal('fetch', asked);
    render(<StrongerFlagsCard calibration={read(LIVE)} passed={false} />);
    fireEvent.click(screen.getByRole('button', { name: /^85 to 89/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(2));
  });
});

describe('The words beside the chart', () => {
  const forming = (beat: number, of: number) => {
    cleanup();
    render(<NotYetStrongCard band={read(flags(66, beat, of)).forming!} />);
    return screen.getByRole('region', { name: 'Not yet strong' }).textContent;
  };
  it('says about half only when the range takes half in', () => {
    expect(forming(254, 586)).toContain('Fewer than half of them did.');
    expect(forming(158, 330)).toContain('About half of them did.');
    expect(forming(400, 586)).toContain('More than half of them did.');
    expect(forming(4, 9)).toMatch(/4 of the 9 timesToo few for a bar yet$/);
  });

  it('gives each likely range in flags, and says which leave half out', () => {
    const { rerender } = render(<HowSureIsThis bands={read(LIVE).bands} />);
    expect(screen.getByText('85 to 89').closest('li')?.textContent).toBe('85 to 8928 to 4737 of the 95 times');
    expect(document.body.textContent).toContain('1 of the 4 ranges is below half.');
    rerender(<HowSureIsThis bands={read([...flags(92, 30, 60), ...flags(77, 3, 5)]).bands} />);
    expect(document.body.textContent).toContain('Too few yet');
    expect(document.body.textContent).toContain('Every range takes in half.');
  });

  it('names the months the flags are from', () => {
    expect(flagsWhen({ from: '2026-06-15', to: '2026-12-14' })).toBe('Flags from Jun to Dec 2026');
    expect(flagsWhen({ from: '2026-11-02', to: '2026-11-20' })).toBe('Flags in Nov 2026');
    expect(flagsWhen({ from: '2026-06-15', to: '2027-01-14' })).toBe('Flags from Jun 2026 to Jan 2027');
  });
});

describe('On the page', () => {
  const reply = (more = {}) => ({
    ok: true, provenance: 'measured', totalOutcomes: 1143, signalTypes: ['x'], window: { from: '2026-06-15', to: new Date().toISOString().slice(0, 10) },
    groups: [{ signalStatus: 'strong_setup', totalRows: 557, horizons: [] }], scoreTest: testScore(LIVE), calibration: read(LIVE), ...more,
  });
  const show = async (body: unknown) => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(body)));
    render(<TrackRecordView />);
    await screen.findByText('By score band');
  };

  it('stands under the verdict, which it does not change', async () => {
    await show(reply());
    const verdict = screen.getByRole('region', { name: 'Does the score beat simply holding?' });
    expect(verdict.textContent).toMatch(/Too early to say|Not passed/);
    expect(verdict.compareDocumentPosition(chart()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Flags from Jun to Oct 2026')).toBeTruthy();
  });

  it('is not drawn from a sample or from a reply kept from before it', async () => {
    await show(reply({ demo: true }));
    expect(screen.queryByRole('region', { name: 'Did stronger flags pay?' })).toBeNull();
    cleanup();
    await show(reply({ calibration: undefined }));
    expect(screen.queryByRole('region', { name: 'Did stronger flags pay?' })).toBeNull();
  });
});
