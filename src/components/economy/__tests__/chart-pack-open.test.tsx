// @vitest-environment jsdom
/**
 * A section of the RBA Chart Pack while the ABS and the RBA are asked, and when they do not answer. The source
 * really hangs here, behind the real snapshot and store.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SectionCharts } from '@/components/economy/SectionCharts';
import { cacheSet, resetCacheForTests } from '@/lib/cache';
import { absSeriesUrl } from '@/lib/economy/abs';
import { CHART_PACK } from '@/lib/economy/chart-pack-map';
import { ECONOMY_WAIT_MS, economyReadWithin, heldEconomyRead } from '@/lib/economy/held';
import { ECONOMY_SERIES } from '@/lib/economy/series';

const inflation = CHART_PACK.find((s) => s.slug === 'australian-inflation')!;
const words = () => document.body.textContent!.replace(/\s+/g, ' ');
const asked = vi.fn((_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
  init?.signal?.addEventListener('abort', () => reject(new Error('This operation was aborted')));
}));

/** The last inflation figure read, as the snapshot keeps it. */
async function keepInflation() {
  const source = ECONOMY_SERIES.find((s) => s.id === 'cpi')!.source;
  if (source.agency !== 'ABS') throw new Error('inflation is an ABS series');
  const url = absSeriesUrl(source);
  const observations = [{ period: '2026-10', value: 4.6 }, { period: '2026-11', value: 4.9 }];
  await cacheSet(`economy:au:kept:v1:${url}`, { source: url, period: '2026-11', readAt: '2026-12-23T01:00:00.000Z', observations }, 86_400);
}

beforeEach(() => {
  resetCacheForTests();
  asked.mockClear();
  vi.stubGlobal('fetch', asked);
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-24T01:00:00Z'));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('a section of the chart pack', () => {
  it('opens with every chart named and grey bars where the figures go', () => {
    const { container } = render(<SectionCharts section={inflation} reading />);
    expect(screen.getByText('Consumer Price Inflation')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Reading the latest ABS and RBA figures');
    expect(container.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(2);
    expect(words()).not.toContain('Not available');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('shows a figure held already with its day while the agency is asked, and asks nobody for it', async () => {
    await keepInflation();
    const read = await heldEconomyRead();
    expect(asked).not.toHaveBeenCalled();
    const { container } = render(<SectionCharts section={inflation} read={read} reading />);
    expect(words()).toContain('4.9%');
    expect(words()).toContain('Last read 23 Dec.');
    // Nothing has failed yet, and the figure not held is still grey.
    expect(words()).not.toContain("Couldn't be refreshed");
    expect(container.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(0);
  });

  it('gives up on a silent source after a short wait: the held figure stays, the other says who did not answer', async () => {
    await keepInflation();
    let settled = false;
    const asking = economyReadWithin().then((result) => { settled = true; return result; });
    await vi.advanceTimersByTimeAsync(ECONOMY_WAIT_MS - 100);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(settled).toBe(true);
    const { read, rest } = await asking;
    expect(rest).toBeDefined();
    render(<SectionCharts section={inflation} read={read} />);
    expect(words()).toContain('4.9%');
    expect(words()).toContain("Couldn't be refreshed. Last read 23 Dec.");
    expect(words()).toContain('The ABS did not answer just now.');
    expect(screen.getByRole('button', { name: 'Try again' }).className).toContain('w-full');
    expect(document.querySelector('[data-skeleton]')).toBeNull();
    await vi.advanceTimersByTimeAsync(20_000);
    await rest;
  });
});
