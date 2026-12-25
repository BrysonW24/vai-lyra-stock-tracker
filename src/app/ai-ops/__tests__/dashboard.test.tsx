// @vitest-environment jsdom
/**
 * The AI Ops dashboard as the owner uses it: the figures first, a paused provider said in words before
 * anything else, each row opening a page at the same address that Back returns from, the call lines
 * opening a sheet with their figures, and no control that switches anything on.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiOpsReport } from '@/lib/ai/metrics';
import { AiOpsDashboard, type AiOpsData } from '@/app/ai-ops/AiOpsDashboard';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

const report = (over: Partial<AiOpsReport> = {}): AiOpsReport => ({
  runs: 200,
  since: '2026-11-20T01:00:00Z',
  status: { ok: 180, refused: 10, validation_failed: 4, error: 6 },
  rates: { okRate: 0.9, refusalRate: 0.05, guardBlockRate: 0.02, errorRate: 0.03 },
  latency: { p50: 1800, p95: 4600, max: 9200, mean: 2100 },
  byAgent: [{ agent: 'portfolio_assistant', runs: 150, okRate: 0.92, refusalRate: 0.04, p95: 3900 } as AiOpsReport['byAgent'][number]],
  byProvider: [],
  topRefusalReasons: [{ reason: 'advice_request', count: 7 }],
  guardBlocks: 4,
  cost: { totalUsd: 0.5, avgUsdPerRun: 0.0025, inputTokens: 1_900_000, outputTokens: 410_000, pricedRuns: 200, unpricedRuns: 0, asOf: '2026-12-01' },
  ...over,
});

const data = (over: Partial<AiOpsData> = {}): AiOpsData => ({
  report: report(),
  scope: 'database',
  truncated: false,
  historyDays: 30,
  usage: {
    configured: true,
    days: 7,
    partial: false,
    lines: [{ component: 'chat', provider: 'openrouter', model: 'free-pool', calls: 288, ok: 262, failed: 26, rateLimited: 9, timeouts: 4, fellNext: 17, fellFigures: 2, guardCut: 1, tokensIn: 512_400, tokensOut: 96_100, meanMs: 2000, p50: '3s', p95: '10s' }],
  },
  pool: { shared: true, days: [{ date: '2026-12-17', answered: 40, could_not_answer: 1, over_daily_ceiling: 0, house_fallback: 0 }] },
  breakers: [{ provider: 'anthropic', open: false, failures: 0 }],
  examLines: ['Code only: passes 41 of the 41 cases code writes.', 'No model has sat the exam.'],
  model: { algorithm: 'logistic_regression', oosAuc: 0.61, oosBrier: 0.23, baselineBrier: 0.25, trainedAt: '2026-12-01', provenance: 'Trained on hourly bars.' },
  ...over,
});

const show = (d: AiOpsData = data()) => render(<AiOpsDashboard data={d} record={<p>The record</p>} />);

beforeEach(() => window.history.replaceState(null, '', '/ai-ops'));
afterEach(cleanup);

describe('the AI Ops dashboard', () => {
  it('leads with the answered share and its count, then how the AI did, speed and cost', () => {
    show();
    expect(screen.getByRole('heading', { level: 1, name: 'AI Ops' })).toBeTruthy();
    expect(screen.getByText('200 runs in the last 30 days')).toBeTruthy();
    const did = screen.getByRole('region', { name: 'How the AI did' });
    expect(within(did).getByText('Stopped by a guard')).toBeTruthy();
    expect(within(did).getByText(/An answer broke a rule · 4 runs/)).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Speed' })).getByText('1.8s')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Cost' })).getByText('1.9m in · 410k out')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says a paused provider in words before the figures', () => {
    show(data({ breakers: [{ provider: 'openrouter', open: true, failures: 5 }, { provider: 'anthropic', open: false, failures: 0 }] }));
    const alert = screen.getByRole('alert');
    // The notice keeps its last words together with no-break spaces.
    expect(alert.textContent).toMatch(/One\s+provider\s+is\s+paused\./);
    expect(alert.textContent).toMatch(/openrouter\s+failed\s+5\s+times\s+in\s+a\s+row\./);
    expect(screen.getByRole('button', { name: /Providers.*1 paused · 1 answering/ })).toBeTruthy();
  });

  it('opens a row as a page at the same address, one main heading at a time, and Back returns to the dashboard', () => {
    const back = vi.spyOn(window.history, 'back');
    show();
    fireEvent.click(screen.getByRole('button', { name: /Why it refused/ }));
    expect(window.location.pathname).toBe('/ai-ops');
    expect((window.history.state as { aiOpsView?: string }).aiOpsView).toBe('refusals');
    // On a phone the view's page header is the page's one h1; from 1024px the dashboard keeps it and the view is an h2.
    expect(screen.getByRole('heading', { level: 1, name: 'Why it refused' }).closest('.lg\\:hidden')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Why it refused' }).closest('.lg\\:flex')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to the dashboard' })).toBeTruthy();
    expect(screen.getByText('advice_request')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(back).toHaveBeenCalledOnce();
    // The browser's Back fires popstate with the entry before the sub-page.
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    return vi.waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'AI Ops' })).toBeTruthy());
  });

  it('opens on the dashboard after a reload whose entry still names a sub-page, and clears it', () => {
    window.history.replaceState({ aiOpsView: 'providers', kept: 1 }, '', '/ai-ops');
    show();
    expect(screen.getByRole('heading', { level: 1, name: 'AI Ops' })).toBeTruthy();
    expect(window.history.state).toEqual({ kept: 1 });
  });

  it('opens a call line as a sheet with its figures', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /Every call by feature and model/ }));
    fireEvent.click(screen.getByRole('button', { name: 'chat 288 · 91% openrouter:free-pool' }));
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).getByText('Rate limited (429)')).toBeTruthy();
    expect(within(sheet).getByText('512,400')).toBeTruthy();
  });

  it('says there were no runs, and still offers every row', () => {
    show(data({ report: report({ runs: 0, since: null, latency: null, byAgent: [], topRefusalReasons: [] }) }));
    expect(screen.getByText('No AI runs in the last 30 days.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'How the AI did' })).toBeNull();
    expect(screen.getByRole('link', { name: /Pilot gates/ }).getAttribute('href')).toBe('/ai-ops/pilot-gates');
    expect(screen.getAllByRole('button').length).toBeGreaterThanOrEqual(8);
  });

  it('says the recovery model was tested on made-up examples, on its row and beside its figure', () => {
    show();
    const row = screen.getByRole('button', { name: /Recovery model/ });
    expect(row.textContent).toContain('made-up examples');
    fireEvent.click(row);
    const figure = screen.getByText('Tells which fallen shares recover').closest('li')!;
    expect(figure.textContent).toContain('0.61');
    expect(figure.textContent).toContain('made-up examples');
    // Real prices the model had not seen is what these words claimed, and it never saw any.
    expect(document.body.textContent).not.toMatch(/unseen/i);
  });

  it('offers no control that switches anything on', () => {
    show();
    expect(screen.queryAllByRole('switch')).toEqual([]);
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
  });
});
