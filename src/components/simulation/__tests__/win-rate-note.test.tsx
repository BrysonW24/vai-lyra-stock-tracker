// @vitest-environment jsdom
/**
 * Row 433 (V4-063): the lab says its numbers are an example, and sets an assumed win rate beside the measured one.
 * The measured one is Track Record's own figure. It was a 50 written in the code until 25 Dec 2026.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { demoDashboardData } from '@/lib/demo-data';
import { aggregateTrackRecord, type OutcomeRow } from '@/lib/track-record';

const outcome = (signal_status: string, return_20d: number | null): OutcomeRow => ({
  signal_type: 'momentum_recovery', signal_status, return_1d: null, return_5d: null, return_20d, return_60d: null, signal_candle_time: '2026-08-03T20:00:00Z',
});
/** `won` of `of` strong setups above costs after 20 days, among watchlist ones that nearly all won. */
const record = (won: number, of: number) => ({
  ok: true, window: null, scoreTest: null,
  ...aggregateTrackRecord([
    ...Array.from({ length: of }, (_, i) => outcome('strong_setup', i < won ? 4 : -4)),
    ...Array.from({ length: 60 }, () => outcome('watchlist_setup', 9)),
  ]),
});

const answer = (body: unknown, ok = true) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => body })));

beforeEach(() => {
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function openLab() {
  render(<SimulationLab signals={demoDashboardData.signals} portfolio={demoDashboardData.portfolio} />);
  fireEvent.click(screen.getByRole('button', { name: 'More' }));
}
const note = async () => (await screen.findByRole('note')).textContent;

describe('Simulation lab honesty', () => {
  it('says the starting numbers are an example', () => {
    answer(record(0, 0));
    openLab();
    expect(screen.getByText('Example numbers')).toBeTruthy();
    expect(screen.getByText('Change them to your own.')).toBeTruthy();
  });

  it('sets the assumption beside the count Track Record holds, whatever it is', async () => {
    answer(record(411, 1200));
    openLab();
    const words = await note();
    expect(words).toContain('55% is your assumption.');
    expect(words).toContain('34% of 1,200 strong setups were above costs after 20 days');
    expect(words).not.toContain('50%');
  });

  it('flags a guess above the measured rate only', async () => {
    answer(record(60, 100));
    openLab();
    const input = screen.getByDisplayValue('55');
    fireEvent.change(input, { target: { value: '61' } });
    fireEvent.blur(input);
    expect(await note()).toContain('60% of 100 strong setups');
    fireEvent.change(input, { target: { value: '60' } });
    fireEvent.blur(input);
    await waitFor(() => expect(screen.queryByRole('note')).toBeNull());
  });

  it('says there is no measured rate yet, for an empty record and for too few results', async () => {
    answer({ ok: true, provenance: 'empty', totalOutcomes: 0, signalTypes: [], groups: [], window: null, scoreTest: null });
    openLab();
    expect(await note()).toContain('Track Record has no measured rate yet, so');
    cleanup();
    answer(record(3, 19));
    openLab();
    const words = await note();
    expect(words).toContain('no measured rate yet (19 so far, too few to read)');
    expect(words).not.toMatch(/16%|50%/);
  });

  it('says the record could not be read, which is not none yet', async () => {
    answer({ ok: false, error: 'The track record could not be read in full.' }, false);
    openLab();
    const words = await note();
    expect(words).toContain('Track Record could not be read');
    expect(words).not.toMatch(/no measured rate|50%/);
  });
});
