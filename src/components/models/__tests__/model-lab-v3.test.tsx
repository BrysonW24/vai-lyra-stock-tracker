// @vitest-environment jsdom
/**
 * The Model Lab's run, failed states and empty page, as learn-model-lab-v3.html and
 * learn-model-lab-failed-run-v3.html draw them. A run is worked out in the page over data already loaded, so none of this asks a server for anything.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelLab } from '../ModelLab';
import { ConfigurePanel } from '../lab/ConfigurePanel';
import { RunTimeline, STEP_MS } from '../lab/RunTimeline';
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
const changeQuestion = () => fireEvent.click(screen.getByRole('button', { name: /^Change the question/ }));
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

describe('the way in', () => {
  /** Found by its words, since an open sheet covers it. */
  const leaves = () => plain(screen.getByText(/^What this question leaves/).closest('section'));
  const [first] = DEMO_QUEUE.queue;
  const stored = { ...DEMO_QUEUE, demo: false, generated_at: '2026-12-19T10:00:00Z' } as EmergingWinnerQueue;

  it('opens on what the question leaves and one button, with no setting on show', () => {
    render(<ModelLab data={DATA} ew={DEMO_QUEUE} />);
    const { passed, surfaced } = buildRun(RECOMMENDED_CONFIG, { signals: [], tickers: [], ew: DEMO_QUEUE, watchlist: [], portfolio: [], generatedFrom: 'demo' } as unknown as RunData).summary;
    expect(leaves()).toBe(`What this question leaves · sample setCompanies considered3Scores worked out3Passing the risk gates${passed}Surfaced${surfaced}`);
    expect(screen.getByRole('button', { name: 'Run Emerging Winner' })).toBeTruthy();
    for (const name of ['Model', 'Outcome', 'Theme', 'Universe', 'Data sources']) expect(screen.queryByRole('button', { name: new RegExp(`^${name},`) })).toBeNull();
    expect(screen.getByRole('button', { name: 'Change the question, Under $2B' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('names whose figures a stored run’s counts are and their day, and calls them no sample', () => {
    render(<ModelLab data={DATA} ew={stored} />);
    expect(leaves()).toContain('Run on 19 Dec · Prices and market value: Yahoo Finance');
    expect(leaves()).not.toContain('sample');
  });

  it('counts again when the question changes, and draws nothing for one no company fits', () => {
    render(<ModelLab data={DATA} ew={DEMO_QUEUE} />);
    changeQuestion();
    fireEvent.click(screen.getByRole('button', { name: /^Universe,/ }));
    const ticker = screen.getByLabelText('Ticker symbol (optional)');
    fireEvent.change(ticker, { target: { value: first!.symbol } });
    expect(leaves()).toContain('Companies considered1');
    fireEvent.change(ticker, { target: { value: 'ZZZZ' } });
    expect(leaves()).toBe('What this question leaves · sample setNo company fits this question.');
    expect(plain(screen.getByText('Change the question').closest('button'))).toBe('Change the questionZZZZ');
  });

  it('says when no run covers the market yet, and never that no company there fits', () => {
    for (const modelKey of ['emerging', 'oversold']) {
      const config = { ...RECOMMENDED_CONFIG, modelKey, market: 'au' };
      const data = { signals: [], tickers: [], ew: DEMO_QUEUE, watchlist: [], portfolio: [], generatedFrom: 'demo' } as unknown as RunData;
      render(<ConfigurePanel config={config} data={data} onChange={() => {}} onRun={() => {}} changing={false} onChanging={() => {}} />);
      expect(leaves()).toContain('Model Lab does not cover this market yet: Australia');
      expect(leaves()).not.toContain('fits');
      cleanup();
    }
  });

  it('says so when it cannot be counted, and still lets the run say where it stops', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const half = { ...DEMO_QUEUE, queue: DEMO_QUEUE.queue.map((r) => ({ ...r, analogues: undefined })) } as unknown as EmergingWinnerQueue;
    render(<ModelLab data={DATA} ew={half} />);
    expect(leaves()).toBe('What this question leavesThis could not be counted.');
    pressRun();
    expect(plain(screen.getByRole('alert'))).toContain('The run stopped at step 3 of 6');
  });

  it('keeps the rows as they were left after a run, and opens them on a run brought back', async () => {
    vi.useFakeTimers();
    render(<ModelLab data={DATA} ew={DEMO_QUEUE} />);
    const expanded = () => screen.getByRole('button', { name: /^Change the question/ }).getAttribute('aria-expanded');
    pressRun();
    act(() => { vi.advanceTimersByTime(10_000); });
    vi.useRealTimers();
    act(() => window.history.back());
    await waitFor(() => expect(question()).not.toBeNull());
    expect(expanded()).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Previous runs' }));
    fireEvent.click(screen.getByRole('button', { name: /^Emerging Winner · sample set/ }));
    await waitFor(() => expect(question()).not.toBeNull());
    expect(expanded()).toBe('true');
    expect(screen.getByRole('button', { name: 'Model, Emerging Winner' })).toBeTruthy();
  });
});

describe('the question', () => {
  it('counts the data sources in words and in one bar that says the same', () => {
    render(<ModelLab data={DATA} ew={DEMO_QUEUE} />);
    changeQuestion();
    const said = '4 on, 2 limited, 1 not connected';
    expect(plain(screen.getByRole('button', { name: 'Data sources, 7' }))).toContain(said);
    expect(screen.getByRole('img', { name: `Data sources: ${said}` })).toBeTruthy();
  });

  it('says On aloud for each source that is on, where the eye sees a dot', () => {
    render(<ModelLab data={DATA} ew={DEMO_QUEUE} />);
    changeQuestion();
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
  /** The bundled set with one company whose past look-alikes were not stored, so step 3 cannot be worked out. */
  const halfStored = {
    ...DEMO_QUEUE,
    queue: DEMO_QUEUE.queue.map((r, i) => (i === 0 ? { ...r, analogues: undefined } : r)),
  } as unknown as EmergingWinnerQueue;
  const stop = (ew = halfStored) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const page = render(<ModelLab data={DATA} ew={ew} />);
    pressRun();
    return page;
  };
  const row = (name: string) => plain(screen.getByText(name).closest('li'));

  it('a run that stops part way says at which step, how far it got, and shows no name', () => {
    stop();
    const said = plain(screen.getByRole('alert'));
    expect(said).toContain('The run stopped at step 3 of 6');
    expect(said).toContain('Past look-alikes could not be worked out.');
    expect(said).toContain('No company was surfaced.');
    expect(said).toMatch(/Stopped \d/);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('Stopped at 3 of 6');
    expect(row('Winner classifier')).toBe('2 Winner classifierDone');
    expect(row('Past look-alikes')).toBe('3 Past look-alikes Stopped');
    for (const [n, name] of ['Type and ranking', 'Risk gates', 'Timing and network'].entries()) expect(row(name)).toBe(`${n + 4} ${name} Not run`);
    expect(row('Companies considered')).toBe('Companies considered3');
    expect(row('Scores worked out')).toBe('Scores worked out3');
    for (const name of ['Passing the risk gates', 'Surfaced']) expect(row(name)).toBe(`${name}Not reached`);
    expect(row('What is kept')).toContain('Steps 1 and 2, shown here.');
    expect(screen.queryByText(/Ranked names/)).toBeNull();
  });

  it('a step that finished still opens to its log, and one that did not has nothing to press', () => {
    stop();
    fireEvent.click(screen.getByRole('button', { name: /Winner classifier/ }));
    expect(screen.getByText(/^Highest resemblance:/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Past look-alikes|Risk gates/ })).toBeNull();
  });

  it('keeps the stopped run in Previous runs, with the step and no company', async () => {
    stop();
    expect(loadRuns()).toMatchObject([{ stoppedAt: 3, surfaced: 0, reviewed: 3, sample: true }]);
    act(() => window.history.back());
    await waitFor(() => expect(question()).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Previous runs' }));
    const kept = screen.getByRole('button', { name: /^Emerging Winner · sample set/ });
    expect(plain(kept)).toContain('Stopped at 3');
    expect(plain(kept)).not.toContain('surfaced');
  });

  it('runs again from the first step once the failure has gone', () => {
    const page = stop();
    page.rerender(<ModelLab data={DATA} ew={DEMO_QUEUE} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Run again' })[0]!);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('0 of 6 steps');
  });

  it('run again goes through the steps from the first before it says it stopped at the same one', () => {
    vi.useFakeTimers();
    stop();
    fireEvent.click(screen.getAllByRole('button', { name: 'Run again' })[0]!);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Starting again')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Run again' })).toBeNull();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('0 of 6 steps');
    for (const name of ['Domain scores', 'Winner classifier', 'Past look-alikes']) {
      expect(row(name)).toContain('Running');
      act(() => { vi.advanceTimersByTime(STEP_MS); });
    }
    expect(plain(screen.getByRole('alert'))).toContain('The run stopped at step 3 of 6');
  });

  it('a run that cannot even count its companies stops at step 1 and says nothing was reached', () => {
    stop({ ...DEMO_QUEUE, queue: DEMO_QUEUE.queue.map((r, i) => (i === 0 ? r : { ...r, domains: undefined })) } as unknown as EmergingWinnerQueue);
    expect(plain(screen.getByRole('alert'))).toContain('The run stopped at step 1 of 6');
    for (const name of ['Companies considered', 'Scores worked out', 'Passing the risk gates', 'Surfaced']) expect(row(name)).toBe(`${name}Not reached`);
    expect(row('What is kept')).not.toContain('Step');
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
  it('says so, and its button starts a run that one Back leaves for the question', async () => {
    render(<ModelLab data={DATA} ew={DEMO_QUEUE} />);
    fireEvent.click(screen.getByRole('button', { name: 'Previous runs' }));
    expect(plain(screen.getByRole('status'))).toContain('A run shows here when it ends, finished or stopped.');
    pressRun();
    expect(screen.getByRole('progressbar')).toBeTruthy();
    act(() => window.history.back());
    await waitFor(() => expect(question()).not.toBeNull());
  });
});
