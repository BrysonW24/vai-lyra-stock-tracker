// @vitest-environment jsdom
/**
 * The Explore: Emerging Winners mockup: the test-run notice first, "Ranked in this run", compact rows
 * with one figure, the priority they are ranked by, each opening the name's own page: what drove it,
 * what it looks like and how far to trust it, with the risks one row away.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
}));

import { EmergingWinnerView, OpenedName } from '@/components/emerging-winner/EmergingWinnerView';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import { championCautionLine } from '@/lib/models/champion';
import type { EmergingWinnerQueue } from '@/lib/emerging-winner/types';

afterEach(cleanup);

const live = (overrides: Partial<EmergingWinnerQueue> = {}): EmergingWinnerQueue => ({
  ...DEMO_QUEUE,
  demo: false,
  generated_at: '2026-12-01T20:00:00Z',
  engine_version: 'ew-test',
  ...overrides,
});

describe('Emerging Winners, as drawn', () => {
  it('puts the test-run notice first, dated, says runs are on weekday nights, and never says the model is off', () => {
    const { container } = render(<EmergingWinnerView queue={live()} />);
    const notice = (screen.getByText('A test run').closest('[role="status"]')!.textContent ?? '').replace(/\s+/g, ' ');
    expect(notice).toContain('The model scores small companies on weekday nights while it is still being tested.');
    expect(notice).not.toMatch(/each night/);
    expect(notice).toMatch(/This list is its run of 2 Dec 2026.{1,6}7:00.am Sydney\./);
    expect(container.textContent).not.toMatch(/not switched on/);
    expect(container.textContent!.indexOf('A test run')).toBeLessThan(container.textContent!.indexOf('Ranked in this run'));
  });

  it('says when a newer run had no complete result and this is the one before it', () => {
    render(<EmergingWinnerView queue={live({ passedOver: { runAt: '2026-12-02T20:00:00Z' } })} />);
    const notice = (screen.getByText('A test run').closest('[role="status"]')!.textContent ?? '').replace(/\s+/g, ' ');
    expect(notice).toMatch(/A newer run, started 3 Dec 2026.{1,6}7:00.am Sydney, has no complete result yet\./);
    expect(notice).toContain('This is the one before it.');
    cleanup();
    render(<EmergingWinnerView queue={live()} />);
    expect(screen.queryByText(/A newer run/)).toBeNull();
  });

  it('counts every ranked name, and says how many passed the gates', () => {
    const queue = live();
    const passed = queue.queue.filter((r) => r.surfaced).length;
    render(<EmergingWinnerView queue={queue} />);
    const figure = screen.getByText('Ranked in this run').parentElement!;
    expect(figure.textContent).toContain(String(queue.queue.length));
    expect(figure.textContent).toContain(`${passed} past the risk gates, ${queue.queue.length - passed} held back`);
  });

  it('draws each name as a compact row with its company or archetype and one figure, its priority', () => {
    const queue = live();
    const first = queue.queue.filter((r) => r.surfaced)[0]!;
    render(<EmergingWinnerView queue={queue} names={{ [first.symbol]: 'Example Co · Space' }} />);
    const row = within(screen.getByRole('list', { name: 'Ranked names' })).getAllByRole('link')[0]!;
    expect(row.getAttribute('href')).toBe(`/emerging-winners/${first.symbol}`);
    expect(row.textContent).toContain(first.symbol);
    expect(row.textContent).toContain('Example Co · Space');
    expect(row.textContent).toContain(String(Math.round(first.priority_score)));
    expect(row.textContent).not.toMatch(/likeness/);
    expect(row.className).toContain('min-h-[52px]');
  });

  it('opens a name to the score, what drove it, what it looks like, how far to trust it, the risks and Open', () => {
    const first = live().queue.filter((r) => r.surfaced)[0]!;
    render(<OpenedName result={first} demo={false} />);
    expect(screen.getByText('Likeness to past winners, out of 100')).toBeTruthy();
    expect(screen.getByText('Test run')).toBeTruthy();
    expect(screen.getByRole('list', { name: 'What drove the score' })).toBeTruthy();
    expect(screen.getByText('Looks like')).toBeTruthy();
    const trust = screen.getByRole('region', { name: 'How far to trust it' });
    expect(within(trust).getByText('Names like this, later').closest('li')!.textContent).toContain('Not measured yet');
    expect(within(trust).getByText('Data the model reads').closest('li')!.textContent).toContain(`${Math.round(first.completeness * 100)}% in`);
    for (const row of ['Risks and the risk gates', 'Full scorecard', 'Rough scenarios']) expect(screen.getByText(row)).toBeTruthy();
    expect(screen.getByRole('link', { name: `Open ${first.symbol}` }).getAttribute('href')).toBe(`/tickers/${first.symbol}`);
  });

  it('marks illustrative names as samples on every row', () => {
    const { container } = render(<EmergingWinnerView queue={DEMO_QUEUE} />);
    expect(screen.getByText('Illustrative examples')).toBeTruthy();
    const rows = container.querySelectorAll('ul[aria-label="Ranked names"] > li, ul[aria-label="Held back by the risk gates"] > li');
    expect(rows.length).toBe(DEMO_QUEUE.queue.length);
    for (const row of rows) expect(row.querySelector('[data-mark="sample"]')).not.toBeNull();
  });

  it('keeps every line at 12px or more, on the list and on a name with its rows open', () => {
    const queue = live();
    const { container } = render(<><EmergingWinnerView queue={queue} /><OpenedName result={queue.queue[0]!} demo={false} /></>);
    for (const details of container.querySelectorAll('details')) (details as HTMLDetailsElement).open = true;
    const small = [...container.querySelectorAll('*')].filter((el) => /(^|\s)text-\[(9|10|10\.5|11)px\]/.test(el.getAttribute('class') ?? ''));
    expect(small.map((el) => el.textContent)).toEqual([]);
  });

  it('says on a held-back row the first gate it failed', () => {
    const queue = live();
    const held = queue.queue.find((r) => !r.surfaced)!;
    const gate = held.risk.gates.find((g) => g.verdict === 'block')!;
    render(<EmergingWinnerView queue={queue} />);
    const list = screen.getByRole('list', { name: 'Held back by the risk gates' });
    const row = within(list).getAllByRole('link').find((b) => b.textContent?.includes(held.symbol))!;
    expect(row.textContent).toContain(`Failed the ${gate.label} gate`);
    const ranked = within(screen.getByRole('list', { name: 'Ranked names' })).getAllByRole('link');
    for (const r of ranked) expect(r.textContent).not.toMatch(/Failed the/);
  });
});

describe('The ranked list as explore-emerging-winners.html draws it', () => {
  it('says the test run and the model caution in one notice, above the figure', () => {
    const { container } = render(<EmergingWinnerView queue={live()} />);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.queryByText('How far to trust this list')).toBeNull();
    const notice = (screen.getByText('A test run').closest('[role="status"]')!.textContent ?? '').replace(/\s+/g, ' ');
    const caution = championCautionLine().slice(0, 40);
    expect(notice).toContain(caution);
    expect(notice.indexOf('This list is its run of')).toBeLessThan(notice.indexOf(caution));
    expect(container.textContent!.indexOf(caution)).toBeLessThan(container.textContent!.indexOf('Ranked in this run'));
  });

  it('goes from the figure straight to the rows, with how the list is ranked and what the model learned from one tap deeper', () => {
    const { container } = render(<EmergingWinnerView queue={live()} />);
    const text = container.textContent!;
    const firstRow = within(screen.getByRole('list', { name: 'Ranked names' })).getAllByRole('link')[0]!.textContent!;
    expect(text.slice(text.indexOf('Ranked in this run'), text.indexOf(firstRow))).not.toMatch(/Ranked by|Where no type/);
    const more = screen.getByRole('region', { name: 'More about this list' });
    const summaries = [...more.querySelectorAll('summary')].map((summary) => summary.textContent ?? '');
    expect(summaries).toHaveLength(2);
    expect(summaries[0]!.startsWith('How the list is ranked')).toBe(true);
    expect(summaries[1]!.startsWith('What the model is trained on')).toBe(true);
    for (const details of more.querySelectorAll('details')) expect((details as HTMLDetailsElement).open).toBe(false);
    expect(more.textContent).toContain('Ranked by how close the name is to past winners');
    expect(more.textContent).toContain('volatility alone scores 1.40x');
    expect(screen.queryByRole('button', { name: /What is this model trained on/ })).toBeNull();
    expect(text.indexOf('What the model is trained on')).toBeLessThan(text.indexOf('Emerging Winner model, test run'));
  });

  it('ends each row on one score chip, the priority, named under it', () => {
    const queue = live();
    render(<EmergingWinnerView queue={queue} />);
    const rows = within(screen.getByRole('list', { name: 'Ranked names' })).getAllByRole('link');
    const surfaced = queue.queue.filter((r) => r.surfaced);
    rows.forEach((row, i) => {
      const chips = [...row.querySelectorAll('.sr-only')].filter((el) => el.textContent === 'Score ').map((el) => el.parentElement!);
      expect(chips).toHaveLength(1);
      expect(chips[0]!.textContent).toBe(`Score ${Math.round(surfaced[i]!.priority_score)}`);
      expect(row.textContent).toMatch(/priority$/);
    });
  });
});
