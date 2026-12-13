// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { ModelLab } from '../ModelLab';
import type { DashboardData } from '@/types/scanner';
import type { EmergingWinnerQueue } from '@/lib/emerging-winner/types';

/**
 * The Model Lab is the product experience over the honest engine. Pinned: the four runnable models
 * appear with true availability, a Planned outcome can never arm a run, pressing Run transitions
 * into the honest execution view (which states plainly the classifier is trained on real historical
 * outcomes over a survivor-biased corpus and is not switched on), and the technical catalogue is
 * reachable behind Models & methods rather than being the front door.
 */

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

describe('ModelLab', () => {
  it('renders the Lab header and three tabs', () => {
    renderLab();
    expect(screen.getByText('Model Lab')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Run' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Previous runs' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Models & methods' })).toBeTruthy();
  });

  it('says in the banner only what is true while the engine is off', () => {
    renderLab();
    const banner = screen.getByText(/it has not scored a/);
    expect(banner.textContent).toContain('built, not switched on');
    expect(banner.textContent).toContain('it is not scanning the market');
    expect(banner.textContent).not.toMatch(/engine scans|refreshed dynamically|wired for live runs/);
  });

  it('offers the four runnable models with their true availability via the Model selector', () => {
    renderLab();
    // Model is a compact dropdown; open it to reveal all four options.
    fireEvent.click(screen.getByRole('button', { name: 'Model' }));
    for (const name of ['Oversold Recovery', 'Emerging Winner', 'Historical Analogue', 'Risk Gate Review']) {
      expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText('Not switched on').length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText('Live').length).toBeGreaterThanOrEqual(1);
  });

  it('shows a Planned outcome but never lets it arm a run', () => {
    renderLab();
    // Switch to Oversold Recovery via the Model dropdown.
    fireEvent.click(screen.getByRole('button', { name: 'Model' }));
    fireEvent.click(screen.getByText('Oversold Recovery'));
    // Open the Outcome dropdown and find the Planned option.
    fireEvent.click(screen.getByRole('button', { name: 'Outcome' }));
    const planned = screen.getByRole('option', { name: /\+20% before -10%/ }) as HTMLButtonElement;
    expect(planned.disabled).toBe(false);
    expect(planned.getAttribute('aria-disabled')).toBe('true');
    const reason = document.getElementById(planned.getAttribute('aria-describedby') ?? '');
    expect(reason?.textContent).toBe('Planned event model - not built yet');
    planned.focus();
    expect(document.activeElement).toBe(planned);
    fireEvent.click(planned);
    expect(screen.getByRole('button', { name: 'Outcome' }).textContent).toContain('Recovery score');
  });

  it('queued run steps explain when they open and refuse an early click', () => {
    renderLab();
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
    expect(screen.getByText(/Emerging Winner running/i)).toBeTruthy();
    expect(
      screen.getByText(/real-v1, trained on real historical outcomes over a survivor-biased backtest corpus/i),
    ).toBeTruthy();
    expect(screen.getByText(/not switched on\. The classifier/i)).toBeTruthy();
  });

  it('keeps the technical catalogue behind Models & methods', () => {
    renderLab();
    // Not shown on the Run tab by default...
    expect(screen.queryByText('Emerging Winner Engine roadmap')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Models & methods' }));
    expect(screen.getByText('Emerging Winner Engine roadmap')).toBeTruthy();
  });
});
