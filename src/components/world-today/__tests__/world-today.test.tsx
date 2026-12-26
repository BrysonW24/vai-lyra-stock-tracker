// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }), usePathname: () => '/world', useSearchParams: () => new URLSearchParams() }));

import { ChartPage } from '@/components/world-today/ChartPage';
import { WhatChanged } from '@/components/world-today/WhatChanged';
import { WorldWall, countTrends } from '@/components/world-today/WorldWall';
import * as reader from '@/lib/world-today/read';
import { factsOf, worldOf } from '@/lib/world-today/world';
import { charts, classes, record, row, run, summary } from '@/lib/world-today/__tests__/fixtures';

const late = summary({}, { not_current: [{ chart: 'Ten year yield', why: 'behind' }] });
const rows = [row('A', { changed_today: [{ event: 'monthly_trend_up', dir: 'up', record: record('no_better_than_usual') }] }), row('B', { trend_w: 'down' }), row('C', { trend_w: 'up' }), row('D', { as_of: '2026-12-16' }), row('E')];
const world = worldOf(run(rows, late), charts, classes);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the wall', () => {
  it('counts each market by the trend chosen, and leaves a late chart out of the count', () => {
    render(<WorldWall world={world} />);
    const shares = () => screen.getByRole('button', { name: /^Shares/ }).textContent;
    expect(shares()).toContain('1 rising, ▲11 flat, ▬11 falling');
    fireEvent.click(screen.getAllByRole('radio', { name: 'Day' })[0]!);
    expect(shares()).toContain('3 rising, ▲30 flat, ▬00 falling');
    expect(countTrends(world.markets[2]!, 'w')).toEqual({ up: 0, flat: 0, down: 0, off: 1 });
  });

  it('says how many charts the arrows count, and why the rest are out', () => {
    const view = render(<WorldWall world={world} />);
    expect(screen.getByText('The arrows count 4 of 5 charts')).toBeTruthy();
    expect(screen.getByText('The other one is late')).toBeTruthy();
    view.rerender(<WorldWall world={worldOf(run(rows.slice(0, 1)), charts, classes)} />);
    expect(screen.getByText('The arrows count 1 of 5 charts')).toBeTruthy();
    expect(screen.getByText('The other 4 are not read yet')).toBeTruthy();
    view.rerender(<WorldWall world={worldOf(run(charts.map(({ id }) => row(id))), charts, classes)} />);
    expect(screen.queryByText(/The arrows count/)).toBeNull();
  });

  it('opens a market’s tiles under its bar, and each tile opens its chart', () => {
    render(<WorldWall world={world} />);
    const bonds = screen.getByRole('button', { name: /^Bonds/ });
    expect(bonds.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(bonds);
    expect(bonds.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /^Shares/ }));
    expect(bonds.getAttribute('aria-expanded')).toBe('false');
    const tile = screen.getByRole('link', { name: 'Ten year yield, late' });
    expect(tile.getAttribute('href')).toBe('/world/D');
    expect(screen.getByRole('link', { name: /^How they connect/ }).getAttribute('href')).toBe('/world/links');
    expect(screen.getByRole('link', { name: 'Alpha index, week trend flat' })).toBeTruthy();
  });
});

describe('what changed', () => {
  it('lists the turns, and says so when there were none', () => {
    const view = render(<WhatChanged world={world} page />);
    expect(within(screen.getByRole('list', { name: 'Trend turned, Month' })).getByRole('link', { name: 'Alpha index, rising' })).toBeTruthy();
    view.rerender(<WhatChanged world={worldOf(run([row('A')]), charts, classes)} page />);
    expect(screen.getByText('Nothing turned today')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See all 5' }).getAttribute('href')).toBe('/world');
  });
});

describe('the page of what changed', () => {
  it('counts out of the charts read that day, as the wall does, not every chart followed', async () => {
    const day = run([row('EQ01', { changed_today: [{ event: 'weekly_trend_up', dir: 'up', record: null }] }), row('EQ02')]);
    vi.spyOn(reader, 'readWorldToday').mockResolvedValue({ status: 'ok', latest: day, full: day });
    const { default: Page } = await import('@/app/world/changed/page');
    const view = render(await Page());
    expect(view.container.textContent).toContain('1 changed of 2 charts read · to Thu 24 Dec');
  });
});

describe('one chart', () => {
  const show = (id: string, ...given: Parameters<typeof run>) => render(<ChartPage facts={factsOf(id, run(...given), charts)!} />);

  it('asks whether a fall carried on lower, and gives the cases beside the usual', () => {
    show('A', [row('A', { changed_today: [{ event: 'weekly_trend_down', dir: 'down', record: record('no_better_than_usual') }] })]);
    expect(screen.getByText('Was it lower 20 trading days later?')).toBeTruthy();
    expect(screen.getByText('30 of 44 times, 68%')).toBeTruthy();
    expect(screen.getByText('Usual, 60%')).toBeTruthy();
  });

  it('gives no rate under 30 cases', () => {
    show('A', [row('A', { changed_today: [{ event: 'weekly_trend_up', dir: 'up', record: record('too_few_cases', 17, 12, 71) }] })]);
    expect(screen.getByText('Too few to say')).toBeTruthy();
    expect(screen.queryByText(/71%/)).toBeNull();
  });

  it('shows a late chart as its last figure and its day, with no trend', () => {
    const view = show('D', rows, late);
    expect(screen.getByRole('status').textContent).toContain('Waiting on the RBA');
    expect(view.container.textContent).toContain('Wed 16 Dec');
    expect(view.container.textContent).not.toMatch(/rising|falling|flat/);
  });

  it('names the Bank of Canada in full, as a sentence says it and as a source', () => {
    const canada = factsOf('BD21', null)!;
    expect(canada.source).toBe('The Bank of Canada');
    render(<ChartPage facts={{ ...canada, state: 'late', day: '2026-12-16', level: '3.10%' }} />);
    expect(screen.getByRole('status').textContent).toContain('Waiting on the Bank of Canada');
  });
});

describe('the page', () => {
  const page = async (read: reader.WorldRead) => {
    vi.spyOn(reader, 'readWorldToday').mockResolvedValue(read);
    const { default: Page } = await import('@/app/world/page');
    return render(await Page());
  };

  it('says a failed read failed, and shows no count', async () => {
    const view = await page({ status: 'failed' });
    expect(screen.getByRole('alert').textContent).toContain('The charts did not load');
    expect(view.container.textContent).not.toMatch(/[▲▬▼]\d/);
    expect(screen.queryByText(/Closes to/)).toBeNull();
  });

  it('shows the last good read with its day and a way to ask again, when the newest did not load', async () => {
    const day = run([row('EQ01')]);
    await page({ status: 'ok', latest: day, full: day, old: true });
    expect(screen.getByText('The newest charts did not load')).toBeTruthy();
    expect(screen.getByText('These are the last ones read, to Thu 24 Dec.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('Waiting on a newer read')).toBeNull();
  });

  it('says too few arrived, and shows the last full read under its own day', async () => {
    const few = summary({ as_of: '2026-12-25', charts: 100, current: 72 }, { enough_for_a_read: false });
    await page({ status: 'ok', latest: run([], few), full: run([], summary({ charts: 100, current: 97 })) });
    expect(screen.getByText('Only 72 of 100 charts arrived')).toBeTruthy();
    expect(screen.getByText('Thu 24 Dec · 97 of 100 charts')).toBeTruthy();
  });

  it('says how many charts changed beside the closing day, for a laptop, and nothing about it on a day none did', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T01:00:00Z') });
    try {
      const day = (rows: Parameters<typeof run>[0]) => page({ status: 'ok', latest: run(rows), full: run(rows) });
      await day([row('EQ01', { changed_today: [{ event: 'weekly_trend_up', dir: 'up', record: null }] })]);
      expect(screen.getByText('1 chart changed · closes to Thu 24 Dec').className).toContain('xl:inline');
      expect(screen.getByText('Closes to Thu 24 Dec').className).toContain('xl:hidden');
      cleanup();
      await day([row('EQ01')]);
      expect(screen.queryByText(/changed ·/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('names a source that was shut, and is silent about it on a normal day', async () => {
    const shut = summary({}, { sources_down: [{ source: 'European Central Bank', charts: 20 }] });
    await page({ status: 'ok', latest: run([], shut), full: run([], shut) });
    expect(screen.getByText('Could not be read: European Central Bank (20 charts).')).toBeTruthy();
    cleanup();
    await page({ status: 'ok', latest: run([]), full: run([]) });
    expect(screen.queryByText(/Could not be read/)).toBeNull();
  });
});
