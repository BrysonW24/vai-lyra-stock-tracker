// @vitest-environment jsdom
/**
 * The Model Lab's run, failed states and empty page, as learn-model-lab-v3.html draws them. A run is
 * worked out in the page over data already loaded, so none of this asks a server for anything.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelLab } from '../ModelLab';
import { RunTimeline } from '../lab/RunTimeline';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import { buildRun, RECOMMENDED_CONFIG, type RunData } from '@/lib/models/lab';
import { loadRuns } from '@/lib/models/lab-history';
import type { DashboardData } from '@/types/scanner';
import type { EmergingWinnerQueue } from '@/lib/emerging-winner/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/models' }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

const DATA = { generatedFrom: 'demo', mode: 'demo', signals: [], alerts: [], tickers: [], portfolio: [], watchlist: [], signalChanges: [], scoreHistory: [] } as unknown as DashboardData;
const plain = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const question = () => screen.queryByRole('region', { name: 'The question' });
const pressRun = () => fireEvent.click(screen.getByRole('button', { name: 'Run Emerging Winner' }));
const asked = vi.fn();

beforeEach(() => {
  window.history.replaceState(null, '', window.location.href);
  window.localStorage.clear();
  asked.mockClear();
  vi.stubGlobal('fetch', asked);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the question', () => {
  it('counts the data sources in words and in one bar that says the same', () => {
    render(<ModelLab data={DATA} ew={DEMO_QUEUE} />);
    const said = '4 on, 2 limited, 1 not connected';
    expect(plain(screen.getByRole('button', { name: 'Data sources, 7' }))).toContain(said);
    expect(screen.getByRole('img', { name: `Data sources: ${said}` })).toBeTruthy();
  });

  it('says On aloud for each source that is on, where the eye sees a dot', () => {
    render(<ModelLab data={DATA} ew={DEMO_QUEUE} />);
    fireEvent.click(screen.getByRole('button', { name: 'Data sources, 7' }));
    const rows = within(screen.getByRole('dialog', { name: 'Data sources' })).getAllByRole('listitem');
    expect(rows.filter((row) => within(row).queryByText('On'))).toHaveLength(4);
  });
});

describe('a run', () => {
  it('takes the question’s place, finishes, is saved on this device, and asks no server for anything', () => {
    vi.useFakeTimers();
    render(<ModelLab data={DATA} ew={DEMO_QUEUE} />);
    pressRun();
    expect(question()).toBeNull();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('0 of 6 steps');
    expect(loadRuns()).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('6 of 6 steps');
    expect(screen.getByRole('heading', { name: /^Ranked names \(3\) · sample/ })).toBeTruthy();
    expect(loadRuns()).toHaveLength(1);
    expect(asked).not.toHaveBeenCalled();
  });

  it('is left with the phone’s back gesture, to the question, and can be run again', async () => {
    render(<ModelLab data={DATA} ew={DEMO_QUEUE} />);
    pressRun();
    expect(window.history.state?.modelLabView).toBe('run');
    act(() => window.history.back());
    await waitFor(() => expect(question()).not.toBeNull());
    expect((screen.getByRole('button', { name: 'Run Emerging Winner' }) as HTMLButtonElement).disabled).toBe(false);
    pressRun();
    expect(question()).toBeNull();
  });

  it('gives a count only once the step that makes it is done', () => {
    vi.useFakeTimers();
    const run = buildRun(RECOMMENDED_CONFIG, { signals: [], tickers: [], ew: DEMO_QUEUE, watchlist: [], portfolio: [], generatedFrom: 'demo' } as unknown as RunData);
    render(<RunTimeline run={run} mode="live" modelName="Emerging Winner" family="ew" caption="" runId={null} startedAt={null} onDone={() => {}} />);
    const count = (name: string) => plain(screen.getByText(name).closest('li'));
    expect(count('Companies considered')).toBe('Companies considered3');
    for (const name of ['Scores worked out', 'Passing the risk gates', 'Surfaced']) expect(count(name)).toBe(`${name}-not yet`);
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(count('Scores worked out')).toBe('Scores worked out3');
    expect(count('Passing the risk gates')).toBe(`Passing the risk gates${run.summary.passed}`);
    expect(count('Surfaced')).toBe(`Surfaced${run.summary.surfaced}`);
  });
});

describe('when something fails', () => {
  it('a run that cannot be worked out says so, shows no name, saves nothing, and runs again', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = vi.spyOn(Number.prototype, 'toLocaleString').mockImplementation(() => { throw new Error('made-up failure'); });
    render(<ModelLab data={DATA} ew={DEMO_QUEUE} />);
    pressRun();
    const said = plain(screen.getByRole('alert'));
    expect(said).toContain('The run could not be worked out.');
    expect(said).toContain('No company was surfaced.');
    expect(said).toMatch(/Stopped \d/);
    expect(screen.queryByText(/Ranked names/)).toBeNull();
    expect(loadRuns()).toHaveLength(0);
    broken.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: 'Run again' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });

  it('a page whose runs could not be read asks no question and offers one button to try again', () => {
    const lost: EmergingWinnerQueue = { ...DEMO_QUEUE, queue: [], demo: false, unavailable: true, generated_at: null };
    render(<ModelLab data={DATA} ew={lost} readAt="2026-12-24T10:41:00Z" />);
    const said = plain(screen.getByRole('alert'));
    expect(said).toContain('The Model Lab could not be read just now.');
    expect(said).toContain('Nothing has been run or changed.');
    // 9:41 pm in Sydney, whatever zone this runs in.
    expect(said).toContain('Tried 24 Dec 2026, 9:41 pm');
    expect(question()).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    for (const name of ['Previous runs', 'Models and methods', 'Why this model?']) expect(screen.getByRole('button', { name })).toBeTruthy();
  });
});

describe('Previous runs with none yet', () => {
  it('says so, and its button goes back to the question', async () => {
    render(<ModelLab data={DATA} ew={DEMO_QUEUE} />);
    fireEvent.click(screen.getByRole('button', { name: 'Previous runs' }));
    expect(screen.getByText('No runs yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Set up a run' }));
    await waitFor(() => expect(question()).not.toBeNull());
  });
});
