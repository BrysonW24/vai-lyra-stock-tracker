// @vitest-environment jsdom
/**
 * The Model Lab's run frame, results and verdict keep the kit's floor: nothing under 12px, and every
 * button and link a person taps at least 44px. Looks only: every number, step and state is unchanged.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RunTimeline } from '@/components/models/lab/RunTimeline';
import { ResultsView } from '@/components/models/lab/ResultsView';
import { ModelVerdict } from '@/components/models/ModelVerdict';
import { buildRun, RECOMMENDED_CONFIG, type RunData } from '@/lib/models/lab';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

afterEach(cleanup);

const UNDER_FLOOR = /\btext-\[(8|9|10|11)(\.5)?px\]|\btext-2xs\b/;
const under = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('[class]'))
    .filter((el) => UNDER_FLOOR.test(String(el.getAttribute('class'))))
    .map((el) => el.textContent);
/** Buttons and links not 44px tall. The shared LabSelect box (aria-haspopup) is drawn by its own component. */
const shortControls = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('button, a[href]'))
    .filter((el) => !el.hasAttribute('aria-haspopup'))
    .filter((el) => !/(^|\s)(min-h-11|h-11|min-h-\[44px\]|min-h-\[52px\])(\s|$)/.test(String(el.getAttribute('class'))))
    .map((el) => el.getAttribute('aria-label') ?? el.textContent);

const sampleRun = () => {
  const data = { signals: [], tickers: [], ew: DEMO_QUEUE, watchlist: [], portfolio: [], generatedFrom: 'demo' } as unknown as RunData;
  return buildRun(RECOMMENDED_CONFIG, data);
};

describe('the run frame', () => {
  it('draws every step, status and count at 12px or more, with 44px step rows and run-log button', () => {
    const run = sampleRun();
    const { container } = render(
      <RunTimeline run={run} mode="completed" modelName="Emerging Winner" family="ew" caption="Replay of the sample set." runId="abcdef123456" startedAt={new Date().toISOString()} onDone={() => {}} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'View run log' }));
    // The log is open: every step's "What this step did" and sources are drawn.
    expect(screen.getAllByText('Sources used').length).toBe(run.stages.length);
    expect(under(container)).toEqual([]);
    expect(shortControls(container)).toEqual([]);
    // The counts are still the run's own.
    expect(container.textContent).toContain(`${run.summary.reviewed.toLocaleString('en-US')} ${run.summary.reviewed === 1 ? 'company' : 'companies'}`);
  });
});

describe('the results', () => {
  it('draws the ranked names and an open finding at 12px or more, with 44px buttons and links', () => {
    const run = sampleRun();
    expect(run.results.length).toBeGreaterThan(0);
    const { container } = render(<ResultsView run={run} />);
    const all = screen.queryByRole('button', { name: /View all ranked names/ });
    if (all) fireEvent.click(all);
    // A name's card opens from its row.
    fireEvent.click(screen.getAllByRole('button', { expanded: false })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Open finding' }));
    expect(screen.getByRole('button', { name: 'Close finding' })).toBeTruthy();
    expect(under(container)).toEqual([]);
    expect(shortControls(container)).toEqual([]);
  });
});

describe('the verdict', () => {
  it('draws the evidence at 12px or more, and the promotion toggle at 44px', () => {
    const { container } = render(<ModelVerdict />);
    expect(under(container)).toEqual([]);
    expect(shortControls(container)).toEqual([]);
  });
});
