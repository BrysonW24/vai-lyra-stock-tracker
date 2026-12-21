// @vitest-environment jsdom
/**
 * A name from the Emerging Winner list, opened on its own page as explore-emerging-winners.html draws
 * it: Back, the name and what the company does, likeness with the areas that drove it in plain words,
 * Looks like, How far to trust it, one gradient Open, and the rest one tap deeper.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import type { EmergingWinnerQueue } from '@/lib/emerging-winner/types';

const q = vi.hoisted(() => ({ value: {} as unknown, push: vi.fn() }));
vi.mock('@/lib/emerging-winner/load', () => ({ loadEmergingWinnerQueue: async () => q.value }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals: [], tickers: [{ symbol: DEMO_QUEUE.queue[0]!.symbol, companyName: 'Example Co', category: 'Space' }] }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: q.push, back: vi.fn(), refresh: vi.fn() }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('next/link', () => ({ default: ({ href, children, prefetch: _p, ...rest }: { href: string; children: ReactNode; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a> }));

import Page from '@/app/emerging-winners/[symbol]/page';

afterEach(cleanup);

const live: EmergingWinnerQueue = { ...DEMO_QUEUE, demo: false, generated_at: '2026-12-01T20:00:00Z', engine_version: 'ew-test' };
const first = live.queue[0]!;
const open = async (symbol: string) => render(await Page({ params: Promise.resolve({ symbol }) }));

describe('/emerging-winners/[symbol], a name opened', () => {
  it('heads the page with Back, the name and what the company does, and Back goes to the list when there is no history', async () => {
    q.value = live;
    await open(first.symbol.toLowerCase());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(first.symbol);
    expect(screen.getByText(/Example Co/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(q.push).toHaveBeenCalledWith('/emerging-winners');
  });

  it('leads with likeness to past winners and the areas that drove it, in plain words with how strong each is', async () => {
    q.value = live;
    await open(first.symbol);
    const head = screen.getByRole('region', { name: 'Likeness to past winners' });
    expect(head.textContent).toContain(String(Math.round(first.winner_similarity)));
    const drivers = within(head).getByRole('list', { name: 'What drove the score' });
    const rows = within(drivers).getAllByRole('listitem');
    expect(rows.length).toBe(Math.min(4, first.contributions.length));
    for (const row of rows) {
      expect(row.textContent).toMatch(/(Strong|Medium|Weak|Not assessed)$/);
      expect(row.textContent).not.toMatch(/ \/ /);
    }
  });

  it('says what it looks like and how far to trust it, then one gradient Open to the ticker', async () => {
    q.value = live;
    const { container } = await open(first.symbol);
    const looks = screen.getByRole('region', { name: 'Looks like' });
    expect(within(looks).getByText('Closest winners')).toBeTruthy();
    expect(looks.textContent).toContain(`${Math.round(first.analogues.nearest_winners[0]!.similarity)} alike`);
    const trust = screen.getByRole('region', { name: 'How far to trust it' });
    for (const name of ['Names like this, later', 'How sure the model is', 'Data the model reads']) expect(within(trust).getByText(name)).toBeTruthy();
    const gradients = container.querySelectorAll('[class*="lyra-brand-gradient"]');
    expect(gradients).toHaveLength(1);
    expect(gradients[0]!.textContent).toBe(`Open ${first.symbol}`);
    expect(gradients[0]!.getAttribute('href')).toBe(`/tickers/${first.symbol}`);
  });

  it('keeps the risks, the full scorecard and the rough scenarios one tap deeper, after Open', async () => {
    q.value = live;
    const { container } = await open(first.symbol);
    const more = screen.getByRole('region', { name: 'More about this name' });
    const summaries = [...more.querySelectorAll('summary')].map((s) => s.textContent ?? '');
    expect(summaries.map((s) => s.split(/(?=Risk |\d+ areas|Worked out)/)[0])).toEqual(['Risks and the risk gates', 'Full scorecard', 'Rough scenarios']);
    for (const details of more.querySelectorAll('details')) expect((details as HTMLDetailsElement).open).toBe(false);
    const text = container.textContent!;
    expect(text.indexOf(`Open ${first.symbol}`)).toBeLessThan(text.indexOf('Risks and the risk gates'));
  });

  it('says data unavailable when the run cannot be read', async () => {
    q.value = { queue: [], generated_at: null, engine_version: '', demo: false, unavailable: true };
    await open(first.symbol);
    expect(screen.getByRole('region', { name: 'Data unavailable' })).toBeTruthy();
  });

  it('never shows a sample name as if it were a run', async () => {
    q.value = { ...DEMO_QUEUE, demo: true };
    const { container } = await open(first.symbol);
    expect(screen.getByText('Not running here')).toBeTruthy();
    expect(container.textContent).not.toContain('Likeness to past winners');
  });

  it('is not found for a name the run did not rank', async () => {
    q.value = live;
    await expect(Page({ params: Promise.resolve({ symbol: 'NOTINRUN' }) })).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
