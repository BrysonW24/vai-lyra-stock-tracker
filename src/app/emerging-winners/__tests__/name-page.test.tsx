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
/** The same run from an engine that works each direction out in full (explanation version 2). */
const worked: EmergingWinnerQueue = { ...live, queue: live.queue.map((r) => ({ ...r, explanation_version: 2 })) };
/** What a reader reads: the kit keeps a sentence's last words together with a non-breaking space. */
const wordsOf = (el: Element) => el.textContent!.replace(/\s+/g, ' ');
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

  it.each(live.queue.map((r) => [r.symbol, r] as const))('leads %s with its likeness and the areas that drove it: how strong each is, and which way it moved the likeness', async (symbol, result) => {
    q.value = worked;
    await open(symbol);
    const head = screen.getByRole('region', { name: 'Likeness to past winners' });
    expect(head.textContent).toContain(String(Math.round(result.winner_similarity)));
    const rows = within(within(head).getByRole('list', { name: 'What drove the score' })).getAllByRole('listitem');
    expect(rows.length).toBe(Math.min(4, result.contributions.length));
    rows.forEach((row, i) => {
      const { contribution } = result.contributions[i]!;
      const points = Math.round(Math.abs(contribution));
      expect(row.textContent).toMatch(/Strong|Medium|Weak|Not assessed/);
      expect(row.textContent).toContain(points === 0 ? 'Barely moves the likeness' : contribution > 0 ? `Adds ${points} to` : `Takes ${points} off`);
      expect(row.textContent).not.toMatch(/ \/ /);
    });
  });

  it.each(live.queue.map((r) => [r.symbol, r] as const))('shows no direction for %s from a run that could have them backwards, and says so', async (symbol, result) => {
    q.value = live;
    const { container } = await open(symbol);
    const head = screen.getByRole('region', { name: 'Likeness to past winners' });
    expect(within(head).getByText(String(Math.round(result.winner_similarity)))).toBeTruthy();
    expect(within(head).getAllByRole('listitem')).toHaveLength(Math.min(4, result.contributions.length));
    // Nowhere on the page, the full scorecard included.
    expect(wordsOf(container)).not.toMatch(/adds \d|takes (?:off )?\d|moves the likeness/i);
    expect(wordsOf(head)).toContain('This run cannot say which way each area moved the score.');
    cleanup();
    q.value = worked;
    await open(symbol);
    expect(document.body.textContent).not.toContain('This run cannot say');
  });

  it('gives how much data is in its direction but no strength: it is not one of the areas', async () => {
    const contributions = [{ domain: 'data_coverage', label: 'How much data is in', contribution: -12.4 }, first.contributions[0]!];
    q.value = { ...worked, queue: [{ ...worked.queue[0]!, contributions }] };
    await open(first.symbol);
    const row = screen.getByText('How much data is in').closest('li')!;
    expect(wordsOf(row)).toBe('How much data is inTakes 12 off the likeness');
  });

  it.each(live.queue.map((r) => [r.symbol] as const))('says what the model lacks for %s in plain words, never the engine\'s label or its data pipelines', async (symbol) => {
    q.value = live;
    const { container } = await open(symbol);
    const trust = screen.getByRole('region', { name: 'How far to trust it' });
    expect(within(trust).getByText('No data yet for this name')).toBeTruthy();
    expect(wordsOf(trust)).not.toMatch(/ \/ |pipeline|EDGAR|sourced|supplied/);
    // The closest matches are their own measure, so a low likeness never claims to be nearer the failures.
    expect(wordsOf(container)).not.toContain('closer to past failures');
    expect(wordsOf(screen.getByRole('region', { name: 'Looks like' }))).toContain('separately from the likeness score');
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

  it('says first that a name was held back, with the gate it failed, and says nothing of it for a name that passed', async () => {
    q.value = live;
    const held = live.queue.find((r) => !r.surfaced)!;
    const gate = held.risk.gates.find((g) => g.verdict === 'block')!;
    const { container } = await open(held.symbol);
    expect(screen.getByText('Held back by the risk gates')).toBeTruthy();
    const text = wordsOf(container);
    expect(text).toContain(`It failed the ${gate.label} gate.`);
    expect(text.indexOf('Held back by the risk gates')).toBeLessThan(text.indexOf('Likeness to past winners'));
    cleanup();
    await open(live.queue.find((r) => r.surfaced)!.symbol);
    expect(screen.queryByText('Held back by the risk gates')).toBeNull();
  });

  it('says data unavailable when the run cannot be read', async () => {
    q.value = { queue: [], generated_at: null, engine_version: '', demo: false, unavailable: true };
    await open(first.symbol);
    expect(screen.getByRole('region', { name: 'Data unavailable' })).toBeTruthy();
  });

  it('says it in the render\'s words on an opened name too, with Try again', async () => {
    q.value = { queue: [], generated_at: null, engine_version: '', demo: false, unavailable: true };
    await open(first.symbol);
    const frame = screen.getByRole('region', { name: 'Data unavailable' });
    expect(frame.textContent!.replace(/\s+/g, ' ')).toContain('Lyra could not read the Emerging Winner run. Nothing is shown in its place.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('never shows a sample name as if it were a run', async () => {
    q.value = { ...DEMO_QUEUE, demo: true };
    const { container } = await open(first.symbol);
    expect(screen.getByText('Not running here')).toBeTruthy();
    expect(container.textContent).not.toContain('Likeness to past winners');
  });

  it('says a name is not in the run of that date, with a way back to the list, when it has left the run', async () => {
    q.value = live;
    const { container } = await open('notinrun');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('NOTINRUN');
    expect(wordsOf(container)).toContain("NOTINRUN is not in the model's run of 2 Dec 2026");
    expect(screen.getByRole('link', { name: 'Back to Rising names' }).getAttribute('href')).toBe('/emerging-winners');
    expect(container.textContent).not.toContain('Likeness to past winners');
  });

  it('is not found for an address that is no ticker', async () => {
    q.value = live;
    await expect(Page({ params: Promise.resolve({ symbol: 'not%20a%20ticker' }) })).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it.each([
    { group: 'nearest_winners', row: 'Closest winners', gone: 'The closest winner had what this lacks', kept: 'Winner-to-failure likeness' },
    { group: 'nearest_failures', row: 'Closest failures', gone: 'Winner-to-failure likeness', kept: 'The closest winner had what this lacks' },
  ] as const)('says None alike, with no company named, when the $row round to 0', async ({ group, row, gone, kept }) => {
    const names = ['Nearest Co (ref)', 'Next Co (ref)'];
    const far = names.map((name) => ({ ...first.analogues[group][0]!, name, similarity: 0.4 }));
    const near = { nearest_winners: [{ ...first.analogues.nearest_winners[0]!, similarity: 60 }], nearest_failures: [{ ...first.analogues.nearest_failures[0]!, similarity: 40 }] };
    q.value = { ...live, queue: [{ ...first, analogues: { ...first.analogues, ...near, missing_vs_top_winner: ['Growth'], [group]: far } }] };
    const { container } = await open(first.symbol);
    const looks = screen.getByRole('region', { name: 'Looks like' });
    expect(wordsOf(within(looks).getByText(row).closest('li')!)).toBe(`${row}None alike`);
    const text = wordsOf(container);
    for (const name of names) expect(text).not.toContain(name);
    expect(text).not.toContain(gone);
    expect(text).toContain(kept);
  });
});
