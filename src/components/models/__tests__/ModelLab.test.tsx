// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';
import { ModelLab } from '../ModelLab';
import type { DashboardData } from '@/types/scanner';
import type { EmergingWinnerQueue } from '@/lib/emerging-winner/types';

/**
 * The Model Lab is the product experience over the honest engine. Pinned: the four runnable models
 * appear with true availability, a Planned outcome can never arm a run, pressing Run transitions
 * into the honest execution view (which states plainly the classifier is trained on real historical
 * outcomes over a survivor-biased corpus and is not switched on), and the technical catalogue is
 * reachable behind the Models and methods row rather than being the front door. The question is
 * five rows that each open a sheet (learn-model-lab.html), behind "Change the question".
 */

// The lab's own Back is a button that asks the router to step back.
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

const DATA: DashboardData = {
  generatedFrom: 'demo',
  mode: 'demo',
  latestRun: {
    jobName: 't',
    timeframe: '1h',
    status: 'success',
    startedAt: '',
    finishedAt: '',
    tickersScanned: 0,
    candlesSaved: 0,
    indicatorsSaved: 0,
    signalsCreated: 0,
    portfolioOverlaysCreated: 0,
    watchlistOverlaysCreated: 0,
    alertsSent: 0,
  },
  signals: [],
  alerts: [],
  tickers: [],
  portfolio: [],
  watchlist: [],
  signalChanges: [],
  scoreHistory: [],
  thresholds: { alert: 70, watchlist: 50, signalChange: 5 },
};

const EW: EmergingWinnerQueue = { queue: [], generated_at: null, engine_version: 'emerging-winner-classifier-real-v1', demo: true, note: '' };

function renderLab() {
  return render(<ModelLab data={DATA} ew={EW} />);
}

/** A row of the question: its button is named by the row's name, then what is chosen ("Model, Emerging Winner"). */
const row = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name},`) });

/** The five rows wait behind one. */
const changeQuestion = () => fireEvent.click(screen.getByRole('button', { name: /^Change the question/ }));

describe('ModelLab', () => {
  it('renders the page, the question as five rows and the menu rows', () => {
    renderLab();
    changeQuestion();
    expect(screen.getByRole('heading', { level: 1, name: 'Model Lab' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'The question' })).toBeTruthy();
    for (const name of ['Model', 'Outcome', 'Theme', 'Universe', 'Data sources']) expect(row(name)).toBeTruthy();
    for (const name of ['Previous runs', 'Models and methods', 'Why this model?']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: /Run Emerging Winner/ })).toBeTruthy();
  });

  it('says in the notice only what is true while the engine is off, with nothing opened', () => {
    renderLab();
    expect(screen.queryByRole('dialog')).toBeNull();
    const notice = screen.getByText(/It has not scored a/).closest('[role="status"]') as HTMLElement;
    // The notice keeps each sentence's words together with no-break spaces.
    expect(notice.textContent).toMatch(/Built,\s+not\s+switched\s+on/);
    expect(notice.textContent).not.toMatch(/engine scans|refreshed dynamically|wired for live runs/);
    // The render's two lines: the rest of what is true while it is off opens under How it works.
    expect(notice.textContent).not.toMatch(/scanning|illustrative/);
    fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
    const how = screen.getByRole('dialog', { name: 'How it works' });
    expect(how.textContent).toContain('It is not scanning the market.');
    expect(how.textContent).toContain('The names shown for it are an illustrative set.');
  });

  it('shows no empty result panels before a run', () => {
    renderLab();
    expect(screen.queryByText('No run yet.')).toBeNull();
    expect(screen.queryByText(/Results land here/)).toBeNull();
    expect(screen.queryByText('No candidates yet.')).toBeNull();
  });

  it('offers the four runnable models with their true availability in the Model sheet', () => {
    renderLab();
    changeQuestion();
    fireEvent.click(row('Model'));
    const list = screen.getByRole('listbox', { name: 'Model' });
    for (const name of ['Oversold Recovery', 'Emerging Winner', 'Historical Analogue', 'Risk Gate Review']) {
      expect(list.textContent).toContain(name);
    }
    expect(screen.getAllByText('Not switched on').length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText('Live').length).toBeGreaterThanOrEqual(1);
  });

  it('shows a Planned outcome but never lets it arm a run', () => {
    renderLab();
    changeQuestion();
    fireEvent.click(row('Model'));
    fireEvent.click(screen.getByRole('option', { name: /Oversold Recovery/ }));
    fireEvent.click(row('Outcome'));
    const planned = screen.getByRole('option', { name: /\+20% before -10%/ }) as HTMLButtonElement;
    expect(planned.disabled).toBe(false);
    expect(planned.getAttribute('aria-disabled')).toBe('true');
    const reason = document.getElementById(planned.getAttribute('aria-describedby') ?? '');
    expect(reason?.textContent).toBe('Planned event model - not built yet');
    planned.focus();
    expect(document.activeElement).toBe(planned);
    fireEvent.click(planned);
    // Still open on the same choice: the planned outcome was not taken.
    expect(screen.getByRole('option', { name: /Recovery score/ }).getAttribute('aria-selected')).toBe('true');
    expect(planned.getAttribute('aria-selected')).toBe('false');
  });

  it('keeps every control behind its row: theme chips, universe, ticker, refine and the sources', () => {
    renderLab();
    changeQuestion();
    fireEvent.click(row('Universe'));
    expect(screen.getByRole('listbox', { name: 'Universe' })).toBeTruthy();
    expect(screen.getByLabelText('Ticker symbol (optional)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'What does the ticker list do?' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Market' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Market-cap band' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Focus domains' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(row('Data sources'));
    const sheet = screen.getByRole('dialog', { name: 'Data sources' });
    expect(sheet.textContent).toContain('Hiring history');
    expect(sheet.textContent).toContain('Not connected');
    expect(sheet.textContent).toContain('Limited');
  });

  it('queued run steps explain when they open and refuse an early click', () => {
    renderLab();
    // Before a run there are no steps at all, so none can be clicked early: the mockup removes the idle preview.
    const isQueued = (button: HTMLElement) => button.textContent?.includes('Queued - starts when the run reaches this step');
    expect(screen.getAllByRole('button').some(isQueued)).toBe(false);
    expect(screen.queryByText('What this step did')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Run Emerging Winner/ }));
    const queued = screen.getAllByRole('button').find((button) => button.textContent?.includes('Queued - starts when the run reaches this step')) as HTMLButtonElement;
    expect(queued).toBeTruthy();
    expect(queued.disabled).toBe(false);
    expect(queued.getAttribute('aria-disabled')).toBe('true');
    const reason = document.getElementById(queued.getAttribute('aria-describedby') ?? '');
    expect(reason?.textContent).toBe('Queued - starts when the run reaches this step');
    queued.focus();
    expect(document.activeElement).toBe(queued);
    fireEvent.click(queued);
    expect(screen.queryByText('What this step did')).toBeNull();
  });

  it('pressing Run enters the honest execution view', () => {
    renderLab();
    // Default model is Emerging Winner (recommended first run).
    fireEvent.click(screen.getByRole('button', { name: /Run Emerging Winner/ }));
    expect(screen.getByText(/Emerging Winner example run - stepping through stages/i)).toBeTruthy();
    expect(
      screen.getByText(/real-v1, trained on real historical outcomes over a survivor-biased backtest corpus/i),
    ).toBeTruthy();
    expect(screen.getByText(/not switched on\. The classifier/i)).toBeTruthy();
  });

  it('keeps the training-data caveats whole behind How it works', () => {
    renderLab();
    fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
    const sheet = screen.getByRole('dialog', { name: 'How it works' });
    expect(sheet.textContent).toContain('survivor-biased');
    expect(sheet.textContent).toContain('delisted companies are still missing');
  });

  it('keeps the technical catalogue behind Models and methods, with a way back', async () => {
    renderLab();
    expect(screen.queryByText('Emerging Winner Engine roadmap')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Models and methods' }));
    expect(screen.getByText('Emerging Winner Engine roadmap')).toBeTruthy();
    // Back is a history step now (model-lab-history.test.tsx), so the question returns on popstate.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'The question' })).toBeTruthy());
  });
});
