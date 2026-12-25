/** What the page reads: whose messages, who it is open to, and what the prices did. Every company is made up. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cache = vi.hoisted(() => new Map<string, unknown>());
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => cache.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => {
    cache.set(key, value);
    return true;
  },
}));

import type { DailyCloses } from '@/lib/market/daily-closes';
import { GOAL_RULE_STANDS } from '@/lib/preferences/goal-message';
import { getsGoalMessages } from '../owner';
import { closesReader, readKeptMessages, readPictures, readSetupBars } from '../read';
import { becameOf, finishedCloses, movedTogether, runLine, TOGETHER_DAYS } from '../since';
import type { SaidIdea } from '../words';

type Row = Record<string, unknown>;
/** A database that keeps its filters: a read that forgot one gets rows it should not. */
function database(tables: Record<string, Row[] | 'fails'>) {
  return {
    from: (table: string) => {
      let found = tables[table] ?? [];
      const keep = (test: (row: Row) => boolean) => {
        if (found !== 'fails') found = found.filter(test);
        return query;
      };
      const query: Record<string, unknown> = {
        select: () => query,
        eq: (column: string, value: unknown) => keep((row) => row[column] === value),
        gte: (column: string, value: string) => keep((row) => Date.parse(String(row[column])) >= Date.parse(value)),
        lt: (column: string, value: string) => keep((row) => Date.parse(String(row[column])) < Date.parse(value)),
        order: (column: string, { ascending = true } = {}) => {
          if (found !== 'fails') found = [...found].sort((a, b) => (ascending ? 1 : -1) * (String(a[column]) < String(b[column]) ? -1 : 1));
          return query;
        },
        limit: (n: number) => {
          if (found !== 'fails') found = found.slice(0, n);
          return query;
        },
        range: (from: number, to: number) => {
          if (found !== 'fails') found = found.slice(from, to + 1);
          return query;
        },
        then: (done: (answer: unknown) => unknown) => Promise.resolve(found === 'fails' ? { data: null, error: { message: 'down' } } : { data: found, error: null }).then(done),
      };
      return query;
    },
  };
}

const weekday = (day: Date) => day.getUTCDay() !== 0 && day.getUTCDay() !== 6;
/** Weekday closes ending on `last`, the price of each from its place in the list. */
function closesTo(last: string, count: number, price: (i: number) => number): DailyCloses {
  const dates: string[] = [];
  for (let at = Date.parse(`${last}T12:00:00Z`); dates.length < count; at -= 86_400_000) if (weekday(new Date(at))) dates.unshift(new Date(at).toISOString().slice(0, 10));
  return { dates, closes: dates.map((_, i) => price(i)), lastDayFinished: true };
}
const idea: SaidIdea = {
  symbol: 'HLSX', company: 'Harbourline', price: 'US$118.40', move: 1.8, priceSource: 'Yahoo Finance', closeOn: '2026-12-16',
  tie: { company: 'Quillgate', how: 'watched' }, setups: null, worst: null, insiders: null, run: null, why: [], wrong: [], notes: [],
};

beforeEach(() => cache.clear());

describe('who the page is open to', () => {
  const proofs = database({ telegram_chat_proofs: [{ chat_id: '11', user_id: 'owner' }, { chat_id: '22', user_id: 'friend' }] });
  const ownerIds = async () => ['11'];

  it('is the account that confirmed an owner\'s chat, and nobody else', async () => {
    expect(await getsGoalMessages({ client: proofs, ownerIds }, 'owner')).toBe(true);
    expect(await getsGoalMessages({ client: proofs, ownerIds }, 'friend')).toBe(false);
    expect(await getsGoalMessages({ client: proofs, ownerIds }, 'never-connected')).toBe(false);
  });

  it('is not told as "no" when the proof or the owners cannot be read', async () => {
    await expect(getsGoalMessages({ client: null, ownerIds }, 'owner')).rejects.toThrow();
    await expect(getsGoalMessages({ client: database({ telegram_chat_proofs: 'fails' }), ownerIds }, 'owner')).rejects.toThrow();
    await expect(getsGoalMessages({ client: proofs, ownerIds: async () => { throw new Error('down'); } }, 'owner')).rejects.toThrow();
  });

  it('is the owners only while the message is: the two change together', () => {
    expect(GOAL_RULE_STANDS).toBe(true);
  });
});

describe('the kept messages', () => {
  const event = (change: Row) => ({ user_id: 'me', type: 'goal_message', body: 'Words.', symbol: null, created_at: '2026-12-21T20:30:00Z', ...change });

  it('are the reader\'s own goal messages, newest first, each on its Sydney day', async () => {
    const kept = await readKeptMessages(database({ notification_events: [
      event({}), event({ created_at: '2026-12-23T20:30:00Z' }), event({ user_id: 'other', created_at: '2026-12-24T20:30:00Z' }), event({ type: 'price_alert', created_at: '2026-12-24T20:30:00Z' }),
    ] }), 'me');
    expect(kept.map((message) => message.day)).toEqual(['2026-12-24', '2026-12-22']);
  });

  it('are never told as none when they could not be read', async () => {
    await expect(readKeptMessages(database({ notification_events: 'fails' }), 'me')).rejects.toThrow();
  });
});

describe('what became of an idea', () => {
  const read = closesTo('2026-12-23', 20, (i) => 100 + i);

  it('is not counted from any day when the message gave no price, read or not', () => {
    expect([becameOf(finishedCloses(read), null), becameOf(null, null)]).toEqual([{ state: 'no_price' }, { state: 'no_price' }]);
  });

  it('counts from the close the message gave to the last finished one', () => {
    const became = becameOf(finishedCloses(read), '2026-12-16');
    expect(became).toMatchObject({ state: 'known', since: { from: '2026-12-16', to: '2026-12-23' } });
    expect(became.state === 'known' && became.since.pct).toBeCloseTo((119 / 114 - 1) * 100, 6);
    // The same week with its last day still trading stops a day sooner.
    expect(becameOf(finishedCloses({ ...read, lastDayFinished: false }), '2026-12-16')).toMatchObject({ since: { to: '2026-12-22' } });
  });

  it('says when no day has closed since, and when the prices are not there', () => {
    expect(becameOf(finishedCloses(read), '2026-12-23').state).toBe('none_yet');
    expect([becameOf(null, '2026-12-16').state, becameOf(finishedCloses(read), '2026-12-19').state]).toEqual(['unknown', 'unknown']);
  });

  it('draws the run only when the closes tell the run the message told', () => {
    const month = finishedCloses(closesTo('2026-12-16', 60, (i) => 100 + i))!;
    const real = runLine(month, { pct: 16, days: 30, on: '2026-12-16' });
    expect(real?.to).toBe('2026-12-16');
    expect(real?.pct).toBeGreaterThan(15);
    expect(runLine(month, { pct: -9, days: 30, on: '2026-12-16' })).toBeNull();
  });

  it('counts the days two companies went the same way, over six months or not at all', () => {
    const mine = finishedCloses(closesTo('2026-12-16', 160, (i) => 100 + i))!;
    // Up on two days of every three, so the other falls on a third of the days.
    const theirs = finishedCloses(closesTo('2026-12-16', 160, (i) => 100 + i - (i % 3 === 0 ? 5 : 0)))!;
    const same = Array.from({ length: TOGETHER_DAYS }, (_, i) => 160 - TOGETHER_DAYS + i).filter((i) => i % 3 !== 0).length;
    expect(movedTogether(mine, theirs, '2026-12-16')).toMatchObject({ same, of: 126 });
    expect(movedTogether(mine, finishedCloses(closesTo('2026-12-16', 90, (i) => 100 + i)), '2026-12-16')).toBeNull();
    const holed = { dates: theirs.dates.filter((_, i) => i !== 100), closes: theirs.closes.filter((_, i) => i !== 100) };
    expect(movedTogether(mine, holed, '2026-12-16')).toBeNull();
  });

  it('reads each company once, and leaves the rest standing when one read fails', async () => {
    const asked: string[] = [];
    const closes = closesReader(async (symbol) => {
      asked.push(symbol);
      if (symbol === 'QLGT') throw new Error('down');
      return read;
    });
    const client = database({ stock_tickers: [{ symbol: 'QLGT', company_name: 'Quillgate' }] });
    const [pictures] = await Promise.all([readPictures(client, idea, '2026-12-17', closes), closes('HLSX')]);
    expect(asked.sort()).toEqual(['HLSX', 'QLGT']);
    expect(pictures).toMatchObject({ became: { state: 'known' }, peer: { symbol: 'QLGT', together: null }, bars: null, run: null });
  });
});

describe('the past setups behind the count', () => {
  const setup = (id: number, symbol: string, at: string, return_20d: number) => ({ id, symbol, signal_status: 'strong_setup', signal_candle_time: at, return_1d: 0, return_5d: 0, return_20d, return_60d: null });
  const outcomes = [
    { ...setup(1, 'QLGT', '2026-09-01T15:30:00Z', 1), signal_status: 'watch' },
    setup(2, 'HLSX', '2026-10-05T15:30:00Z', 12.4), setup(3, 'TMBR', '2026-10-06T15:30:00Z', -18), setup(4, 'PLWT', '2026-10-07T15:30:00Z', 3.2),
    // Its 20 trading days were not up by the message.
    setup(5, 'NWTR', '2026-12-10T15:30:00Z', 40),
  ];
  const told = (rose: number, of: number, worst: number | null): SaidIdea => ({ ...idea, worst, setups: { rose, of, days: 20, limit: 'x', source: 'Track Record', on: '15 Dec' } });
  const client = database({ signal_outcomes: outcomes });

  it('are drawn worst first when they are the ones the message counted', async () => {
    expect(await readSetupBars(client, told(2, 3, 18), '2026-12-16')).toEqual([-18, 3.2, 12.4]);
  });

  it('are not drawn when what is stored gives another count or another worst', async () => {
    // Even straight after a message whose bars were found and kept.
    await readSetupBars(client, told(2, 3, 18), '2026-12-16');
    expect(await readSetupBars(client, told(3, 4, 18), '2026-12-16')).toBeNull();
    expect(await readSetupBars(client, told(2, 3, 25), '2026-12-16')).toBeNull();
  });
});
