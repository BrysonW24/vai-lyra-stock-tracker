// @vitest-environment jsdom
/** The list is in priority order, so the row's one number is the priority, named; likeness is the opened name's headline; an unassigned type is said once. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
}));

import { EmergingWinnerView, rankedByWords } from '@/components/emerging-winner/EmergingWinnerView';
import { championCautionLine } from '@/lib/models/champion';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import type { EmergingWinnerQueue } from '@/lib/emerging-winner/types';

afterEach(cleanup);

const UNTYPED = 'Unclassified (learned archetype model not yet trained)';
const base = DEMO_QUEUE.queue[0];
const row = (symbol: string, priority: number, similarity: number) => ({ ...base, symbol, priority_score: priority, winner_similarity: similarity, archetype: UNTYPED, surfaced: true, ranking_signals: { catalyst_freshness: "unavailable" as const, portfolio_relevance: "unavailable" as const } });
const queue: EmergingWinnerQueue = {
  ...DEMO_QUEUE, demo: false, generated_at: '2026-12-01T20:00:00Z', engine_version: 'ew-test',
  queue: [row('PNFP', 47.8, 59.5), row('QNT', 37.8, 54.1), row('MAIR', 35.9, 34.9)],
};

describe('Rising names ranking', () => {
  it('shows the priority it is ranked by as the one number, named, in the order given, with likeness left to the opened name', () => {
    const { container } = render(<EmergingWinnerView queue={queue} />);
    const text = container.textContent ?? '';
    expect(text.indexOf('PNFP')).toBeLessThan(text.indexOf('QNT'));
    expect(text).toMatch(/PNFP[\s\S]*?48[\s\S]*?priority/);
    expect(text).toMatch(/MAIR[\s\S]*?36[\s\S]*?priority/);
    expect(text).not.toMatch(/likeness/);
    expect(screen.getByText('Ranked by how close the name is to past winners, how sure the model is and its risk checks.')).toBeTruthy();
  });
  it('says an unassigned type once, not on every row', () => {
    const { container } = render(<EmergingWinnerView queue={queue} />);
    expect(container.textContent).not.toContain('Unclassified');
    expect(screen.getAllByText("Where no type is shown, Lyra's rules didn't find one.")).toHaveLength(1);
  });
  it('names only the signals the run had', () => {
    const withBoth = [{ ...base, ranking_signals: { catalyst_freshness: 60, portfolio_relevance: 40 } }] as never;
    expect(rankedByWords(withBoth)).toBe("Ranked by how close the name is to past winners, how sure the model is, how fresh its catalyst is, its place in your book and its risk checks.");
    const none = [{ ...base, ranking_signals: { catalyst_freshness: 'unavailable', portfolio_relevance: 'unavailable' } }] as never;
    expect(rankedByWords(none)).toBe('Ranked by how close the name is to past winners, how sure the model is and its risk checks.');
  });
  it('puts the model caution above the ranking, in sight', () => {
    const { container } = render(<EmergingWinnerView queue={queue} />);
    const text = container.textContent ?? '';
    // The notice may add its own punctuation, so match the line's opening words, which come from the model's file.
    const opening = championCautionLine().slice(0, 40);
    expect(text).toContain(opening);
    expect(text.indexOf(opening)).toBeLessThan(text.indexOf('Ranked in this run'));
    expect(text).not.toMatch(/real predictions|Modelled outlook/);
  });
});

describe('a held-back name', () => {
  it('says it is held back, never the 0 the engine stores for it', () => {
    const held = { ...row('HELD', 0, 52), surfaced: false };
    render(<EmergingWinnerView queue={{ ...queue, queue: [...queue.queue, held] }} />);
    const item = within(screen.getByRole('list', { name: 'Held back by the risk gates' })).getByText('HELD').closest('li')!;
    expect(item.textContent).toContain('Held back');
    expect(item.textContent).not.toMatch(/priority|not ranked|\b0\b/i);
  });
});

describe('an opened name', () => {
  const opened = (extra: Record<string, unknown> = {}) => {
    render(<EmergingWinnerView queue={{ ...queue, queue: queue.queue.map((r) => ({ ...r, ...extra })) }} />);
    const item = screen.getByText('PNFP').closest('li')!;
    fireEvent.click(within(item).getAllByRole('button')[0]!);
    return item;
  };

  it('leads with its own likeness to past winners, not its priority', () => {
    const figure = within(opened()).getByText('Likeness to past winners, out of 100').parentElement!;
    expect(within(figure).getByText('60')).toBeTruthy();
    expect(figure.textContent).not.toContain('48');
  });

  it('shows no direction for a run that could have them backwards, and says so', () => {
    const text = opened({ explanation_version: undefined }).textContent!;
    expect(text).toContain('What drove the score');
    expect(text).not.toMatch(/adds \d|takes off \d/);
    expect(text).toContain('This run cannot say which way each area moved the score.');
  });

  it('shows each direction once the run works them out in full, and gives the data term no strength', () => {
    const contributions = [{ domain: 'data_coverage', label: 'How much data is in', contribution: -12.4 }, { ...base!.contributions[0]!, contribution: 7.6 }];
    const item = opened({ explanation_version: 2, contributions });
    expect(item.textContent).toMatch(/How much data is in.*takes off 12/);
    expect(item.textContent).toContain('adds 8');
    expect(item.textContent).not.toContain('This run cannot say');
    expect(within(item).getByText('How much data is in').closest('li')!.textContent).not.toContain('not yet assessed');
  });
});
