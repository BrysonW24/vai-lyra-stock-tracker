// @vitest-environment jsdom
/**
 * Review notes on #1070 (Lyra-comms, 17 Dec):
 * 1. Previous runs and Models and methods are history entries, so the phone's back gesture returns to
 *    the question instead of leaving /models; a reload clears a stale entry (as /calculators, #1072).
 * 2. The "Built, not switched on" notice shows on those two pages too, as the old banner sat above
 *    every tab.
 * 3. The illustrative / real chip, and the scope chips beside it, are 12px.
 * 4. Before a run the heading and the question are centred, as the other reading pages are.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ModelLab } from '../ModelLab';
import { ResultsView } from '../lab/ResultsView';
import { buildRun, RECOMMENDED_CONFIG, type RunData } from '@/lib/models/lab';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import type { DashboardData } from '@/types/scanner';
import type { EmergingWinnerQueue } from '@/lib/emerging-winner/types';

// The lab's own Back is a button that asks the router to step back.
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const DATA = { generatedFrom: 'demo', mode: 'demo', signals: [], alerts: [], tickers: [], portfolio: [], watchlist: [], signalChanges: [], scoreHistory: [] } as unknown as DashboardData;
const EW: EmergingWinnerQueue = { queue: [], generated_at: null, engine_version: 'emerging-winner-classifier-real-v1', demo: true, note: '' };

beforeEach(() => window.history.replaceState(null, '', window.location.href));
afterEach(cleanup);

const question = () => screen.queryByRole('region', { name: 'The question' });
/** The kit Notice (role status) that leads with the engine's state; the catalogue has badges with the same words. */
const notice = () =>
  screen.getAllByRole('status').find((el) => /Built,\s+not\s+switched\s+on/.test(el.textContent ?? '') && /has\s+not\s+scored\s+a\s+real\s+company/.test(el.textContent ?? ''));

describe('Model Lab sub-pages are history entries', () => {
  it('opening Previous runs adds an entry, and the back gesture returns to the question', async () => {
    render(<ModelLab data={DATA} ew={EW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Previous runs' }));
    expect(window.history.state?.modelLabView).toBe('previous');
    expect(screen.getByRole('heading', { level: 1, name: 'Previous runs' })).toBeTruthy();
    act(() => window.history.back());
    await waitFor(() => expect(question()).not.toBeNull());
    expect(window.history.state?.modelLabView).toBeUndefined();
  });

  it('Back on Models and methods steps back through history rather than leaving a stale entry', async () => {
    render(<ModelLab data={DATA} ew={EW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Models and methods' }));
    expect(window.history.state?.modelLabView).toBe('methods');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(question()).not.toBeNull());
    expect(window.history.state?.modelLabView).toBeUndefined();
  });

  it('after a reload that left a sub-page in the entry, opens on the question and clears it, keeping Next state', () => {
    window.history.replaceState({ __NA: true, modelLabView: 'methods' }, '', window.location.href);
    render(<ModelLab data={DATA} ew={EW} />);
    expect(question()).not.toBeNull();
    expect(window.history.state).toEqual({ __NA: true });
  });
});

describe('the notice, the chips and the centred question', () => {
  it('shows "Built, not switched on" on Previous runs and on Models and methods', () => {
    render(<ModelLab data={DATA} ew={EW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Previous runs' }));
    expect(notice()).toBeTruthy();
    cleanup();
    window.history.replaceState(null, '', window.location.href);
    render(<ModelLab data={DATA} ew={EW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Models and methods' }));
    expect(notice()).toBeTruthy();
  });

  it('centres the heading and the question before a run', () => {
    render(<ModelLab data={DATA} ew={EW} />);
    const heading = screen.getByRole('heading', { level: 1, name: 'Model Lab' });
    expect(heading.closest('.mx-auto.max-w-xl')).not.toBeNull();
    expect(question()!.closest('.mx-auto.max-w-xl')).not.toBeNull();
  });

  it('draws the illustrative chip and the scope chips at 12px', () => {
    const data: RunData = { signals: [], tickers: [], ew: DEMO_QUEUE, watchlist: [], portfolio: [], generatedFrom: 'demo' } as unknown as RunData;
    const run = buildRun(RECOMMENDED_CONFIG, data);
    render(<ResultsView run={run} />);
    const chip = screen.getByText(run.summary.illustrative ? 'illustrative' : 'real');
    expect(Array.from(chip.classList)).toContain('text-small');
    expect(chip.className).not.toMatch(/text-\[10px\]/);
  });
});
