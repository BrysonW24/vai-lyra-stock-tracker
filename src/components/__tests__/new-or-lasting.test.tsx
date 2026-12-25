// @vitest-environment jsdom
/** New or lasting (kit-charts-lyra-draw-1-v3.html, 3): each figure from the closes, the words under it, and when it is read. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewOrLasting } from '@/components/NewOrLasting';
import { spanDay, spanFigure, spanRows, spanWords, type SpanRow } from '@/lib/market/spans';

const day = (back: number) => new Date(Date.parse('2026-12-23') - back * 86_400_000).toISOString().slice(0, 10);
/** Every weekday to Wed 23 Dec 2026, priced by how many days back it is. */
function series(price: (back: number) => number, days = 200) {
  const backs = Array.from({ length: days + 1 }, (_, index) => days - index).filter((back) => ![0, 6].includes(new Date(day(back)).getUTCDay()));
  return { dates: backs.map(day), closes: backs.map(price), lastDayFinished: true };
}
const at = (month3: number, month1: number, week: number, yesterday: number) => series((back) => (back === 0 ? 100 : back === 1 ? yesterday : back <= 7 ? week : back <= 30 ? month1 : month3));
const moves = (closes: ReturnType<typeof series>, today = '2026-12-25') => spanRows(['A'], { A: closes }, today)[0]!.moves;
const row = (symbol: string, ...values: Array<number | null>): SpanRow => ({ symbol, moves: values, to: '2026-12-23', open: false });

describe('the figures', () => {
  it('measures each span from the last close on or before the day it starts', () => {
    // A week back is Wed 16 Dec, a month Mon 23 Nov, three months Wed 23 Sep.
    const priced: Record<string, number> = { '2026-12-23': 100, '2026-12-22': 80, '2026-12-16': 50, '2026-11-23': 40, '2026-09-23': 25 };
    const got = moves(series((back) => priced[day(back)] ?? 1000));
    [25, 100, 150, 300].forEach((wanted, place) => expect(got[place]).toBeCloseTo(wanted));
  });

  it('goes back to the close before a holiday, and not to one long before it', () => {
    const full = series((back) => (day(back) === '2026-12-15' ? 50 : 100));
    const without = (gone: (date: string) => boolean) => {
      const keep = full.dates.map((date) => !gone(date));
      return { ...full, dates: full.dates.filter((_, i) => keep[i]), closes: full.closes.filter((_, i) => keep[i]) };
    };
    expect(moves(without((date) => date === '2026-12-16'))[1]).toBeCloseTo(100);
    expect(moves(without((date) => date >= '2026-11-20' && date <= '2026-12-16'))[1]).toBeNull();
  });

  it('leaves a span out for a share too new to have it, and never calls it 0', () => {
    const got = moves(series(() => 100, 20));
    expect(got).toEqual([0, 0, null, null]);
    expect(got.map(spanFigure)).toEqual(['0.0%', '0.0%', '-', '-']);
  });

  it('has no figure for a name that was not read, or stopped trading', () => {
    expect(spanRows(['A', 'B'], { A: null }, '2026-12-25').map((one) => one.moves)).toEqual([[null, null, null, null], [null, null, null, null]]);
    expect(moves(series(() => 100), '2027-02-01')).toEqual([null, null, null, null]);
  });

  it('gives a tenth under 10 percent and a whole number from there', () => {
    expect([3, -0.44, 9.94, 9.96, 24.4, -131.6, 0.01].map(spanFigure)).toEqual(['+3.0%', '-0.4%', '+9.9%', '+10%', '+24%', '-132%', '0.0%']);
  });
});

describe('the words', () => {
  it('counts the lasting ones and names the ones that turned, each way', () => {
    expect(spanWords([row('A', 1, 2, 3, 4), row('B', 1, 2, 3, -4), row('C', 1, 1, -3, 4), row('D', 0.01, 1, 1, 1), row('E', 1, 1, 1, null)])).toEqual([
      '1 of 4 moved the same way over all four.',
      'Down over 3 months but up over 1 month: B.',
      'Up over 3 months but down over 1 month: C.',
    ]);
    expect(spanWords(['A', 'B', 'C', 'D'].map((name) => row(name, 1, 1, 1, -1)))[1]).toBe('Down over 3 months but up over 1 month: A, B and 2 more.');
    expect(spanWords([row('A', null, null, null, null)])).toEqual([]);
  });

  it('names one day only when every name ends on it', () => {
    expect(spanDay([row('A', 1), row('B', 1), { ...row('C', null), to: null }])).toBe('to Wed 23 Dec');
    expect(spanDay([{ ...row('A', 1), open: true }])).toBe('to Wed 23 Dec so far');
    expect(spanDay([{ ...row('A', 1), open: true }, row('B', 1)])).toBe('to Wed 23 Dec, some still trading');
    expect(spanDay([row('A', 1), { ...row('BHP.AX', 1), to: '2026-12-24' }])).toBe("to each name's last close");
  });
});

describe('the row', () => {
  const asked: Array<{ url: string; body: { symbols: string[]; range: string } }> = [];
  let reply: () => Promise<Response>;
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-25T00:00:00Z'), toFake: ['Date'] });
    asked.length = 0;
    vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit) => {
      asked.push({ url, body: JSON.parse(String(init.body)) });
      return reply();
    }));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const open = () => fireEvent.click(screen.getByText('New or lasting'));
  const answer = (closes: Record<string, unknown>) => () => Promise.resolve(Response.json({ closes }));

  it('reads nothing until it is opened, then asks once with the names in the body', async () => {
    reply = answer({ ONEA: at(125, 80, 100, 99), ONEB: null });
    render(<ul><NewOrLasting symbols={['ONEB', 'ONEA', 'ONEB']} /></ul>);
    await act(async () => {});
    expect(asked).toEqual([]);
    expect(document.querySelector('table')).toBeNull();
    open();
    await screen.findByText('Daily closes: Yahoo Finance');
    expect(asked).toEqual([{ url: '/api/holdings/closes', body: { symbols: ['ONEA', 'ONEB'], range: '1y' } }]);
    const cells = (name: string) => within(screen.getByRole('rowheader', { name }).closest('tr')!).getAllByRole('cell').map((cell) => cell.textContent);
    expect(cells('ONEA')).toEqual(['+1.0%', '0.0%', '+25%', '-20%']);
    expect(cells('ONEB')).toEqual(Array(4).fill('-not known'));
    // Green for a rise, red for a fall, and no fill at 0.0% or with no price.
    const fills = (name: string) => within(screen.getByRole('rowheader', { name }).closest('tr')!).getAllByRole('cell').map((cell) => [...cell.classList].find((one) => one.startsWith('bg-')) ?? null);
    expect(fills('ONEA')).toEqual(['bg-positive-tint', null, 'bg-positive-tint', 'bg-negative-tint']);
    expect(fills('ONEB')).toEqual([null, null, null, null]);
    expect(screen.getAllByRole('rowheader').map((one) => one.textContent)).toEqual(['ONEB', 'ONEA']);
    expect(screen.getByText('1 day, 1 week, 1 month and 3 months · to Wed 23 Dec')).toBeTruthy();
    expect(document.querySelector('a')).toBeNull();
  });

  it('holds a place for every name while it waits', async () => {
    let send: (response: Response) => void = () => {};
    reply = () => new Promise((resolve) => { send = resolve; });
    render(<ul><NewOrLasting symbols={['TWOA', 'TWOB']} /></ul>);
    open();
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(screen.getAllByRole('rowheader')).toHaveLength(2);
    expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText('-')).toBeNull();
    expect(document.querySelector('td[class*="-tint"]')).toBeNull();
    await act(async () => send(Response.json({ closes: { TWOA: at(90, 90, 90, 90), TWOB: at(90, 90, 90, 90) } })));
    expect(await screen.findByText('2 of 2 moved the same way over all four.')).toBeTruthy();
    expect(screen.getAllByRole('rowheader')).toHaveLength(2);
  });

  it('says so when the prices are not read, and tries again when asked', async () => {
    reply = () => Promise.resolve(new Response('{}', { status: 503 }));
    render(<ul><NewOrLasting symbols={['THREEA']} /></ul>);
    open();
    await screen.findByText('The daily prices could not be read.');
    expect(screen.queryByRole('table')).toBeNull();
    reply = answer({ THREEA: at(90, 90, 90, 90) });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Daily closes: Yahoo Finance');
    expect(asked).toHaveLength(2);
  });

  it('draws ten names and the rest on a press', async () => {
    const names = Array.from({ length: 12 }, (_, index) => `FOUR${index}`);
    reply = answer(Object.fromEntries(names.map((name) => [name, at(90, 90, 90, 90)])));
    render(<ul><NewOrLasting symbols={names} /></ul>);
    open();
    await screen.findByText('Daily closes: Yahoo Finance');
    expect(screen.getAllByRole('rowheader')).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 12 names' }));
    expect(screen.getAllByRole('rowheader')).toHaveLength(12);
  });

  it('is not there with no names', () => {
    const { container } = render(<NewOrLasting symbols={[]} />);
    expect(container.textContent).toBe('');
  });
});
