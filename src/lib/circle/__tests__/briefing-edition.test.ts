import { describe, expect, it, vi } from 'vitest';
import type { InstrumentMove } from '@/lib/world/compute';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';
import { composeEdition, currentEdition, type Inputs, type Scan } from '../briefing-edition';
import { sendEdition } from '../send-edition';
import { loadAccountReaders } from '../account-reads';

const morning = Date.parse('2026-12-15T21:00:00Z');
const noon = morning + 4 * 3600_000;
const night = noon + 6 * 3600_000;
const app = 'https://example.test';
const headline = {
  headline: 'Robotics & AI partners build a factory',
  source: 'Wire',
  url: 'https://example.test/article?one=1&two=2',
  at: new Date(morning - 3600000).toISOString(),
};
const scan = (symbol: string, low: number): Scan => ({
  symbol,
  signal_status: 'strong_setup',
  candle_time: '2026-12-15T20:30:00Z',
  raw_payload: { distance_from_60_period_low: low, volume_ratio: 2.4 },
});
const data = (): Inputs => ({
  headlines: [headline],
  previous: new Set(),
  awards: [],
  reports: [],
  asx: [],
  scans: [scan('PTC', 0.2), scan('TSM', 2), scan('AMD', 4), scan('DOCU', 5), scan('PLTR', 5.01)],
  moves: [-1, -2, 12].map(
    (change5d, i) =>
      ({
        change5d,
        session: '2026-12-15',
        label: ['One', 'Two', 'Three'][i],
        symbol: ['AAA', 'BBB', 'CCC'][i],
        kind: 'stock',
        themes: ['robotics'],
        region: 'us',
        market: 'US',
        tech: true,
        smallCap: false,
        last: 11,
        trading: false,
        unit: 'percent',
        change1d: null,
        change20d: null,
        fromHigh: null,
        flags: [],
      }) as InstrumentMove,
  ),
  filings: [
    {
      manager_id: 'coatue-management',
      period_end: '2026-09-30',
      filing_date: '2026-11-16',
      form: '13F-HR',
      cik: '123',
      accession: '0001234567-26-123456',
      options: [],
      positions: [{ symbol: 'TSM', action: 'increase', weight_pct: 7.9, name: 'TSM', cusip: '1234' }],
    },
  ],
});
const render = (ms: number, input: Partial<Inputs> = {}) => composeEdition(currentEdition(ms)!, ms, { ...data(), ...input }, app);

describe('three Sydney reads', () => {
  it.each([
    ['2026-12-15', 21],
    ['2026-06-20', 22],
    ['2026-10-03', 21],
    ['2026-04-04', 22],
  ] as const)('three local slots on and across clock changes %s', (date, utc) => {
    const start = Date.parse(date + 'T00:00Z') + utc * 3600000;
    const day = currentEdition(start)!.date;
    expect([0, 4, 10].map((h) => currentEdition(start + h * 3600000))).toEqual(
      ['morning', 'noon', 'evening'].map((slot) => ({ date: day, slot })),
    );
    expect(currentEdition(start + 10 * 60000)?.slot).toBe('morning');
    expect(currentEdition(start + 15 * 60000)).toBeNull();
    expect(currentEdition(start - 60000)).toBeNull();
  });

  it('shows how one stock masks the rest, links the article and dates the holding', () => {
    const msg = render(morning)!.html;
    expect(msg).toContain('Robotics averaged +3.0%');
    expect(msg).toContain('2 of 3 fell');
    expect(msg).toContain('without it, -1.5%');
    expect(msg).toContain('Robotics &amp; AI partners');
    expect(msg).toContain('?one=1&amp;two=2');
    expect(msg).toContain('30 Sept 2026');
    expect(msg).toContain('www.sec.gov/Archives/');
    expect(msg).toContain('7.9%');
    expect(msg.length).toBeLessThan(900);
  });

  it('noon shows actual distances and volume for at most three qualifying names, no scores', () => {
    const msg = render(noon)!.html;
    expect(msg.match(/\/tickers\//g)).toHaveLength(3);
    expect(msg).toContain('2.0% above low');
    expect(msg).toContain('volume 2.4×');
    expect(msg).toContain('US hourly bar');
    expect(msg).not.toMatch(/score|PLTR|\/article\?/i);
    expect(render(noon, { scans: [scan('TSM', 1)], mutedSymbols: ['TSM'] })!.html).not.toContain('TSM');
    expect(render(noon, { scans: [{ ...scan('AMD', 2), candle_time: '2026-11-01' }] })!.html).toContain('No recent hourly scan');
  });

  it('does not call an old filing news, repeat an article, accept a forged source or claim a deal caused a move', () => {
    const first = render(morning)!;
    const next = render(night, {
      previous: new Set(first.keys),
      headlines: [
        headline,
        { ...headline, headline: 'Fake', url: 'javascript:alert(1)' },
        { ...headline, headline: 'Future', at: '2026-12-20', url: 'https://example.test/future' },
      ],
      reports: [
        {
          form: '8-K',
          filed: '2026-12-14',
          readAt: '2026-12-15',
          symbol: 'ABC',
          name: 'Acme',
          url: 'https://www.sec.gov/Archives/edgar/data/1/doc.htm',
          covers: 'Current report: material agreement',
        },
      ],
    });
    expect(next!.html).toContain('material agreement');
    expect(next!.html).not.toMatch(/caused|partners build|7\.9%|Fake|Future/);
    expect(render(morning, { headlines: [], moves: [], filings: [] })).toBeNull();
  });

  it('dates an award and compares only matching sessions of Australian raw closes', () => {
    const asx = ['NXT.AX', 'GMG.AX'].map((symbol) => ({
      symbol,
      valid: true,
      exchange: 'ASX',
      currency: 'AUD',
      name: symbol,
      sessionDate: '2026-12-16',
      source: 'EODHD · ASX',
      price: 21,
      previousClose: 20,
      changePercent: null,
    }));
    const msg = render(night, {
      asx,
      awards: [
        {
          award_date: '2026-08-27',
          source_url: 'https://www.usaspending.gov/award/TEST',
          agency: 'Agency',
          recipient: 'A & B',
          tickers: ['ABC'],
          amount_text: '$6K',
        },
      ],
    })!;
    expect(msg.html).toContain('NXT</a> +5.0%');
    expect(msg.html).toContain('US award · 27 Aug 2026');
    expect(msg.html).toContain('A &amp; B · US$6K');
    asx[0]!.sessionDate = '2026-12-15';
    expect(render(night, { asx })!.html).not.toContain('EODHD');
  });
});

function setup() {
  const pref = {
    user_id: 'only',
    frequency: 'briefings_only',
    timezone: 'Australia/Sydney',
    mute_all: false,
    telegram_enabled: true,
    quiet_hours_enabled: true,
    quiet_start: '23:00:00',
    quiet_end: '06:00:00',
    alert_mode: 'custom',
  };
  const tables: Record<string, Row[]> = {
    notification_channels: ['only', 'ordinary'].map((user_id, i) => ({
      user_id,
      channel_type: 'telegram',
      is_active: true,
      is_verified: true,
      destination: String(41 + i),
    })),
    telegram_chat_proofs: [
      { user_id: 'only', chat_id: '41' },
      { user_id: 'ordinary', chat_id: '42' },
    ],
    user_alert_preferences: [pref, { ...pref, user_id: 'ordinary', frequency: 'hourly' }],
    stock_signals: data().scans.map((s) => ({ ...s, timeframe: '1h' })),
  };
  const io = {
    client: fakeSupabase(tables),
    now: () => noon,
    app,
    send: vi.fn().mockResolvedValue({ status: 'sent' }),
    filings: vi.fn().mockResolvedValue([]),
    asx: vi.fn().mockResolvedValue([]),
    moves: vi.fn().mockResolvedValue(data().moves),
    headlines: vi.fn().mockResolvedValue([headline]),
  };
  return { tables, io, pref };
}

describe('private delivery', () => {
  it('claims each window atomically across concurrent invocations and the later retry', async () => {
    const { tables, io } = setup();
    for (const slot of [morning, noon, night]) {
      io.now = () => slot;
      expect((await Promise.all([sendEdition(io), sendEdition(io)])).sort()).toEqual(['already_claimed', 'sent']);
      io.now = () => slot + 600000;
      expect(await sendEdition(io)).toBe('already_claimed');
    }
    expect(io.send.mock.calls.map((args) => args[0])).toEqual(['41', '41', '41']);
    expect(io.asx).toHaveBeenCalledTimes(2);
    expect(tables.notification_deliveries).toHaveLength(3);
    expect((await loadAccountReaders(io.client, noon, 'morning')).some((r) => r.userId === 'only')).toBe(false);
  });
  it.each([
    { mute_all: true },
    { alert_mode: 'muted' },
    { telegram_enabled: false },
    { muted_until: '2027-01-01' },
    { quiet_end: '13:00:00' },
    { frequency: 'hourly' },
  ])('honours %j before any source call', async (patch) => {
    const { pref, io } = setup();
    Object.assign(pref, patch);
    expect(await sendEdition(io)).toBe('paused');
    expect(io.moves).not.toHaveBeenCalled();
    expect(io.send).not.toHaveBeenCalled();
  });
  it('rechecks proof after collecting data', async () => {
    const { tables, io } = setup();
    io.moves.mockImplementation(async () => {
      tables.telegram_chat_proofs = [];
      return [];
    });
    expect(await sendEdition(io)).toBe('paused');
    expect(io.send).not.toHaveBeenCalled();
  });
  it('keeps the claim even if delivery is ambiguous', async () => {
    const { io } = setup();
    io.send.mockResolvedValue({ status: 'failed' });
    await expect(sendEdition(io)).rejects.toThrow();
    expect(await sendEdition(io)).toBe('already_claimed');
    expect(io.send).toHaveBeenCalledOnce();
  });
});
