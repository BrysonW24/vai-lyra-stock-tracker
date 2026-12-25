// @vitest-environment jsdom
/**
 * The Models page's opened finding shows which areas raised the resemblance only when the run worked the
 * directions out in full. An older run could have every direction backwards, so it names the areas and says so.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ResultsView } from '../lab/ResultsView';
import { buildRun, RECOMMENDED_CONFIG, type RunData } from '@/lib/models/lab';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
afterEach(cleanup);

const contributions = [
  { domain: 'one', label: 'Area that raised it', contribution: 12 },
  { domain: 'two', label: 'Area that lowered it', contribution: -7 },
];

/** Opens the only name of a run and returns the section on what drove its resemblance. */
function drivers(explanation_version: number | undefined, moved = contributions) {
  const only = { ...DEMO_QUEUE.queue[0]!, contributions: moved, explanation_version };
  const data = { signals: [], tickers: [], ew: { ...DEMO_QUEUE, queue: [only] }, watchlist: [], portfolio: [], generatedFrom: 'demo' } as unknown as RunData;
  render(<ResultsView run={buildRun(RECOMMENDED_CONFIG, data)} />);
  fireEvent.click(screen.getAllByRole('button', { expanded: false })[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Open finding' }));
  return screen.getByText(/^What drove the resemblance/).parentElement!.textContent!;
}

describe('what drove the resemblance on the Models page', () => {
  it.each([undefined, 1])('names the areas with no direction and no figure when the run could have them backwards (version %s)', (version) => {
    const text = drivers(version);
    expect(text).toContain('This run cannot say which way each area moved the score.');
    expect(text).toContain('Area that raised it');
    expect(text).toContain('Area that lowered it');
    expect(text).not.toMatch(/positive|\d/);
  });

  it('shows what raised it, with its figure, once the run works the directions out', () => {
    const text = drivers(2);
    expect(text).toContain('positive drivers');
    expect(text).toContain('Area that raised it12');
    expect(text).not.toContain('Area that lowered it');
    expect(text).not.toContain('cannot say');
  });

  it('sizes each bar against the largest area that raised the score, even when the biggest mover lowered it', () => {
    // The engine lists areas by the size of their move, either way, so one that lowered the score can come first.
    drivers(2, [
      { domain: 'drag', label: 'Area that lowered it most', contribution: -20 },
      { domain: 'large', label: 'Larger driver', contribution: 8 },
      { domain: 'small', label: 'Smaller driver', contribution: 2 },
    ]);
    const width = (label: string) => screen.getByText(label).parentElement!.parentElement!.querySelector<HTMLElement>('[style]')!.style.width;
    expect(width('Larger driver')).toBe('100%');
    expect(width('Smaller driver')).toBe('25%');
  });
});
