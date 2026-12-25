// @vitest-environment jsdom
/**
 * The list is "Ranked names" with every name in it. "Surfaced" means not blocked everywhere: the tiles,
 * the funnel and the weak-names note. A blocked name stays in the list, marked on its own row.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ResultsView } from '../lab/ResultsView';
import { RunTimeline } from '../lab/RunTimeline';
import { ConvictionFunnel } from '../lab/viz/ConvictionFunnel';
import { buildRun, RECOMMENDED_CONFIG, type RunData } from '@/lib/models/lab';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import type { EmergingWinnerResult } from '@/lib/emerging-winner/types';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
afterEach(cleanup);

const block = (r: EmergingWinnerResult, gate: string | null): EmergingWinnerResult => ({
  ...r,
  risk: {
    ...r.risk,
    verdict: 'block',
    blocked: true,
    gates: gate ? [{ key: 'g', label: gate, verdict: 'block', penalty: 50, reasons: [] }] : r.risk.gates.map((g) => ({ ...g, verdict: 'pass' as const })),
  },
});
const clear = (r: EmergingWinnerResult): EmergingWinnerResult => ({ ...r, risk: { ...r.risk, verdict: 'pass', blocked: false, gates: r.risk.gates.map((g) => ({ ...g, verdict: 'pass' as const })) } });

function runWith(blocked: number) {
  const names = DEMO_QUEUE.queue.slice(0, 3).map(clear);
  const queue = names.map((r, i) => (i < blocked ? block(r, i === 0 ? 'Liquidity' : null) : r));
  const data = { signals: [], tickers: [], ew: { ...DEMO_QUEUE, queue }, watchlist: [], portfolio: [], generatedFrom: 'demo' } as unknown as RunData;
  return buildRun(RECOMMENDED_CONFIG, data);
}

describe.each([
  { blocked: 0, surfaced: 3 },
  { blocked: 1, surfaced: 2 },
  { blocked: 3, surfaced: 0 },
])('a run with $blocked blocked of 3', ({ blocked, surfaced }) => {
  it('agrees across the tiles, funnel, list and note', () => {
    const run = runWith(blocked);
    expect(run.results).toHaveLength(3);
    expect(run.summary.surfaced).toBe(surfaced);
    expect(run.summary.passed).toBe(surfaced);
    // the note counts only surfaced names
    const note = run.summary.notes?.find((n) => n.startsWith('Surfaced means'));
    const weak = run.results.filter((r) => !r.ew?.risk.blocked && r.tone === 'weak').length;
    if (weak > 0) expect(note).toContain(`${weak} of the ${surfaced} surfaced rate weak`);
    else expect(note).toBeUndefined();

    render(<><ResultsView run={run} /><ConvictionFunnel summary={run.summary} results={run.results} universeNote="x" /></>);
    // the list is titled by every name in it
    const heading = screen.getByRole('heading', { name: /^Ranked names/ });
    expect(heading.textContent).toContain('3');
    expect(screen.queryByText('Surfaced candidates')).toBeNull();
    // each blocked name is marked on its own row, none hidden
    expect(screen.queryAllByText(/^Blocked/)).toHaveLength(blocked);
    // the funnel says surfaced the same way as the summary
    expect(screen.getByText('Surfaced').parentElement?.textContent).toContain(String(surfaced));
  });
});

describe('the blocked mark', () => {
  it('is one word on every blocked name, with the gate in plain words under it when the result carries one', () => {
    const run = runWith(2);
    render(<ResultsView run={run} />);
    expect(screen.getAllByText('Blocked')).toHaveLength(2);
    expect(screen.getAllByText(/^Did not pass/).map((line) => line.textContent)).toEqual(['Did not pass: Liquidity']);
  });

  it('counts the blocked names on the step that stopped them', () => {
    render(<RunTimeline run={runWith(2)} mode="completed" modelName="Emerging Winner" family="ew" caption="" runId={null} startedAt={null} onDone={() => {}} />);
    expect(screen.getByRole('button', { name: /Risk gates/ }).textContent).toContain('2 blocked');
  });
});
