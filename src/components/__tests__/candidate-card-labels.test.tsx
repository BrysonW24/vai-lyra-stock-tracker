// @vitest-environment jsdom
/** On a phone the three long stat labels do not fit side by side, so probability takes its own row. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResultsView } from '@/components/models/lab/ResultsView';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import { buildRun, RECOMMENDED_CONFIG } from '@/lib/models/lab';

vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

afterEach(cleanup);

describe('Emerging Winner candidate card', () => {
  it('stacks the stat cells two wide below sm and keeps three across from sm up', () => {
    const run = buildRun(RECOMMENDED_CONFIG, { signals: [], tickers: [], ew: DEMO_QUEUE, watchlist: [], portfolio: [], generatedFrom: 'demo' });
    render(<ResultsView run={run} />);
    fireEvent.click(screen.getAllByRole('button', { expanded: false })[0]);
    const resemblance = screen.getAllByText('Resemblance (0-100)')[0].parentElement!;
    const grid = resemblance.parentElement!;
    expect(grid.className).toContain('grid-cols-2');
    expect(grid.className).toContain('sm:grid-cols-3');
    expect((grid.firstElementChild as HTMLElement).className).toContain('col-span-2 sm:col-span-1');
  });
});
