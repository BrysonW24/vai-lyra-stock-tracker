// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ModelLab } from '../ModelLab';
import type { DashboardData } from '@/types/scanner';
import type { EmergingWinnerQueue } from '@/lib/emerging-winner/types';

/**
 * The Model Lab as learn-model-lab-v3.html draws it (24 Dec; first drawn 20 Dec): the page is called Model Lab, the question's
 * heading is a small capitals label, the outcome reads Winner resemblance, the Run button is the kit's
 * 44px button, the off notice is two lines, and the Data sources sheet has second lines only where the
 * render draws them, a grey Not connected and no closing line. What exact matching took off the screen
 * is one tap deeper: the off lines under How it works, which sources a model reads under Why this model?.
 */

// The lab's own Back is a button that asks the router to step back.
const router = vi.hoisted(() => ({ back: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/lib/emerging-winner/load', () => ({ loadEmergingWinnerQueue: async () => ({}), queueForLab: (q: unknown) => q }));

afterEach(cleanup);

const DATA = {
  generatedFrom: 'demo',
  mode: 'demo',
  signals: [],
  alerts: [],
  tickers: [],
  portfolio: [],
  watchlist: [],
  signalChanges: [],
  scoreHistory: [],
  thresholds: { alert: 70, watchlist: 50, signalChange: 5 },
} as unknown as DashboardData;

const OFF: EmergingWinnerQueue = { queue: [], generated_at: null, engine_version: 'emerging-winner-classifier-real-v1', demo: true, note: '' };
const ON: EmergingWinnerQueue = { ...OFF, demo: false, generated_at: '2026-12-19T10:00:00Z' };

/** The question's rows wait behind one. */
const changeQuestion = () => fireEvent.click(screen.getByRole('button', { name: /^Change the question/ }));

describe('Model Lab, as learn-model-lab.html draws it', () => {
  it('is called Model Lab in the heading and the tab', async () => {
    render(<ModelLab data={DATA} ew={OFF} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Model Lab' })).toBeTruthy();
    const { metadata } = await import('@/app/models/page');
    expect(metadata.title).toBe('Model Lab');
  });

  it('has the drawn back arrow in its head: to Learn for a reader who opened the lab from outside Lyra', () => {
    router.push.mockClear();
    router.back.mockClear();
    render(<ModelLab data={DATA} ew={OFF} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(router.push).toHaveBeenCalledWith('/education');
    expect(router.back).not.toHaveBeenCalled();
  });

  it('draws the question rows with words and an arrow, and no icon tile', () => {
    render(<ModelLab data={DATA} ew={OFF} />);
    changeQuestion();
    // After the row that opens them.
    const rows = within(screen.getByRole('region', { name: 'The question' })).getAllByRole('listitem').slice(1);
    expect(rows).toHaveLength(5);
    for (const row of rows) expect([...row.querySelectorAll('svg')].map((icon) => icon.getAttribute('class')?.match(/lucide-[a-z0-9-]+/)?.[0])).toEqual(['lucide-chevron-right']);
  });

  it('heads the question with a small capitals label and reads the outcome as Winner resemblance', () => {
    render(<ModelLab data={DATA} ew={OFF} />);
    changeQuestion();
    const question = screen.getByRole('region', { name: 'The question' });
    const heading = within(question).getByRole('heading', { level: 2, name: 'The question' });
    expect(heading.className).toContain('uppercase');
    expect(heading.className).toContain('text-xs');
    expect(within(question).getByRole('button', { name: 'Outcome, Winner resemblance' })).toBeTruthy();
    expect(document.body.textContent).not.toContain('Composite');
  });

  it('draws Run at the kit button height, 44px', () => {
    render(<ModelLab data={DATA} ew={OFF} />);
    const run = screen.getByRole('button', { name: 'Run Emerging Winner' });
    expect(run.classList.contains('min-h-11')).toBe(true);
    expect(run.classList.contains('min-h-[52px]')).toBe(false);
  });

  it('says only the two drawn lines while off, and the rest under How it works', () => {
    render(<ModelLab data={DATA} ew={OFF} />);
    const notice = screen.getByText(/It has not scored a/).closest('[role="status"]') as HTMLElement;
    expect(notice.textContent?.replace(/\s+/g, ' ')).toBe('Built, not switched on It has not scored a real company.');
    fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
    const how = screen.getByRole('dialog', { name: 'How it works' });
    expect(how.textContent).toContain('It is not scanning the market.');
    expect(how.textContent).toContain('The names shown for it are an illustrative set.');
    expect(how.textContent).toContain('survivor-biased');
  });

  it('keeps the off lines out of How it works once the engine has run', () => {
    render(<ModelLab data={DATA} ew={ON} />);
    expect(screen.getByText('Switched on')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
    const how = screen.getByRole('dialog', { name: 'How it works' });
    expect(how.textContent).not.toContain('not scanning');
    expect(how.textContent).not.toContain('illustrative set');
  });

  it('puts a neutral letter tile beside the SEC, which has no logo here, and a mark beside no other source', () => {
    render(<ModelLab data={DATA} ew={OFF} />);
    changeQuestion();
    fireEvent.click(screen.getByRole('button', { name: 'Data sources, 7' }));
    const boxes = [...screen.getByRole('dialog', { name: 'Data sources' }).querySelectorAll<HTMLElement>('[data-logo]')];
    expect(boxes.map((box) => [box.closest('li')?.textContent?.includes('SEC filings'), box.dataset.letters, box.querySelector('img')])).toEqual([[true, 'S', null]]);
  });

  it('draws the Data sources sheet row for row, with second lines only where the render has them', () => {
    render(<ModelLab data={DATA} ew={OFF} />);
    changeQuestion();
    fireEvent.click(screen.getByRole('button', { name: 'Data sources, 7' }));
    const sheet = screen.getByRole('dialog', { name: 'Data sources' });
    // Each row's name and, where drawn, its second line (the tag sits apart, after them).
    const lines = within(sheet)
      .getAllByRole('listitem')
      .map((li) => li.firstElementChild!.textContent);
    expect(lines).toEqual([
      'Market dataPrices and volume',
      'Lyra signalsThe fixed-rule scores',
      'Theme maps',
      'FundamentalsSEC filings',
      'Government contracts',
      'Insider activity',
      'Hiring history',
    ]);
    const notConnected = within(sheet).getByText('Not connected');
    expect(notConnected.className).toContain('bg-well');
    expect(notConnected.className).toContain('text-ink-2');
    expect(sheet.textContent).not.toMatch(/reads:/);
  });

  it('says which sources the model reads under Why this model?', () => {
    render(<ModelLab data={DATA} ew={OFF} />);
    fireEvent.click(screen.getByRole('button', { name: 'Why this model?' }));
    const why = screen.getByRole('dialog', { name: 'Why Emerging Winner?' });
    const reads = within(why).getByText('Reads').closest('div') as HTMLElement;
    // Sources not fully in yet are marked from DATA_SOURCES, as How it works says them.
    expect(reads.textContent).toBe('ReadsMarket data, Lyra signals, Theme maps, Fundamentals; limited: Government contracts, Insider activity');
  });
});
