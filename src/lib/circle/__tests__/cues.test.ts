import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Briefing } from '@/lib/briefing';
import type { DeliveryRecord } from '@/lib/notifications/types';
import { buildWorldSnapshot, type DailyBars } from '@/lib/world/compute';
import { sendCircleRead } from '../broadcast';
import type { NoteWriter } from '../reads';
import { eventsFromBriefing, planCues, type CueEvent } from '../cues';
import { CircleStore, type CircleMember } from '../store';
import { fakeRedis } from './fake-redis';

const TODAY = '2026-12-09';
const APP = 'https://example.test';

const member = (overrides: Partial<CircleMember> = {}): CircleMember => ({
  chatId: '1', name: 'Sam', role: 'member', joinedAt: '2026-11-01T00:00:00.000Z', topics: [], holdings: ['NVDA', 'AMD', 'ARM', 'MU'],
  reads: { morning: true, evening: true }, paused: false, checkIn: { at: '2026-12-01T00:00:00.000Z', ticks: ['look'] }, ...overrides,
});
const event = (symbol: string, n = 1, date = TODAY): CueEvent => ({ symbol, headline: `${symbol} filed its quarterly report`, date, url: `https://example.test/${symbol}/${n}` });
const events = [event('NVDA'), event('AMD'), event('ARM'), event('MU'), event('TSLA')];

beforeEach(() => void vi.stubEnv('CUES_ENABLED', '1'));
afterEach(() => vi.unstubAllEnvs());

describe('take a look cues', () => {
  it('sends nothing while switched off', () => {
    vi.stubEnv('CUES_ENABLED', '');
    expect(planCues(member(), events, TODAY, APP)).toBeNull();
  });

  it('says what happened to at most three names they hold, with the date, source and a link', () => {
    const plan = planCues(member(), events, TODAY, APP)!;
    expect(plan.text).toContain('NVDA - you hold it');
    expect(plan.text).toContain('What happened: NVDA filed its quarterly report (Wed 9 Dec). Source: https://example.test/NVDA/1');
    expect(plan.text).toContain('https://example.test/tickers/NVDA');
    expect(plan.text).toContain('Research, not advice.');
    expect(plan.text).not.toContain('TSLA');
    expect(plan.sent).toHaveLength(3);
    expect(plan.text).not.toMatch(/\b(buy|sell|trim|hold on|top up)\b/i);
  });

  it('sends nothing without the yes, without news, for a muted name or for old news', () => {
    expect(planCues(member({ checkIn: null }), events, TODAY, APP)).toBeNull();
    expect(planCues(member({ checkIn: { at: '2026-12-01T00:00:00.000Z', ticks: ['themes'] } }), events, TODAY, APP)).toBeNull();
    expect(planCues(member({ holdings: ['NVDA'] }), [], TODAY, APP)).toBeNull();
    expect(planCues(member({ holdings: ['NVDA'], muted: ['NVDA'] }), events, TODAY, APP)).toBeNull();
    expect(planCues(member({ holdings: ['NVDA'] }), [event('NVDA', 1, '2026-12-05')], TODAY, APP)).toBeNull();
  });

  it('is one message a day, never the same event twice, and the next one refers back', () => {
    const first = planCues(member({ holdings: ['NVDA'] }), events, TODAY, APP)!;
    const after = member({ holdings: ['NVDA'], cuesSent: first.sent });
    expect(planCues(after, [event('NVDA', 2)], TODAY, APP)).toBeNull();
    expect(planCues(after, [event('NVDA', 1, '2026-12-10')], '2026-12-10', APP)).toBeNull();
    expect(planCues(after, [event('NVDA', 2, '2026-12-10')], '2026-12-10', APP)!.text).toContain('More on your NVDA note of Wed 9 Dec.');
  });

  it('comes at most weekly after Fewer of these', () => {
    const sent = [{ symbol: 'NVDA', url: 'https://example.test/NVDA/0', date: '2026-12-05' }];
    expect(planCues(member({ cuesSent: sent, fewerCues: true }), events, TODAY, APP)).toBeNull();
    expect(planCues(member({ cuesSent: sent }), events, TODAY, APP)).not.toBeNull();
  });

  it('takes only sourced items without advice wording', () => {
    const item = (headline: string, url: string) => ({ headline, ticker: 'NVDA', lyraSymbols: ['AMD'], sources: [{ url }] });
    const briefing = { date: TODAY, items: [item('Nvidia filed', 'https://example.test/a'), item('You should buy Nvidia', 'https://example.test/b'), item('No source', 'javascript:alert(1)')] } as unknown as Briefing;
    expect(eventsFromBriefing(briefing).map((one) => `${one.symbol} ${one.url}`)).toEqual(['NVDA https://example.test/a', 'AMD https://example.test/a']);
  });
});

describe('cues on the broadcast', () => {
  const NOW = Date.parse('2026-12-08T22:00:00Z'); // 09:00 Sydney, 9 December

  function board() {
    const symbols = ['^N225', '^KS11', '^HSI', '000001.SS', '^TWII', '2330.TW', '005930.KS', '000660.KS', '8035.T', '6857.T', '0700.HK', '^STOXX', '^GDAXI', '^FTSE', 'ASML.AS', 'SAP.DE', '^GSPC', '^NDX', '^SOX', 'XLK', '^AXJO', '^VIX'];
    const start = Date.parse('2026-07-01T01:00:00Z') / 1000;
    const bars: DailyBars = { closes: Array.from({ length: 70 }, () => 100), times: Array.from({ length: 70 }, (_, i) => start + i * 86_400), timezone: 'Asia/Tokyo', period: null };
    return buildWorldSnapshot(new Map(symbols.map((symbol) => [symbol, bars])), NOW);
  }

  async function broadcast(rehearsal: boolean) {
    const store = new CircleStore(fakeRedis().redis);
    await store.saveMember(member({ role: 'owner', holdings: ['NVDA'] }));
    const sent: string[] = [];
    const counted: string[] = [];
    await sendCircleRead('morning', NOW, {
      store,
      send: async (_chat, text) => {
        sent.push(text);
        return { status: 'sent' } as DeliveryRecord;
      },
      snapshot: async () => board(),
      headlines: async () => [],
      ipos: async () => [],
      holdings: async (symbols) => symbols.map(() => null),
      writer: { ready: () => false } as unknown as NoteWriter,
      circleOn: true,
      groupChatId: null,
      updatesUrl: `${APP}/updates`,
      cues: { events: async () => [event('NVDA')], count: (metric) => counted.push(metric) },
    }, { rehearsal });
    return { sent, counted, saved: (await store.getMember('1'))!.cuesSent };
  }

  it('follows the read, is remembered and counted - and a rehearsal sends none', async () => {
    const real = await broadcast(false);
    expect(real.sent[1]).toContain('NVDA - you hold it');
    expect(real.counted).toEqual(['accepted']);
    expect(real.saved).toHaveLength(1);
    const rehearsed = await broadcast(true);
    expect(rehearsed.sent.join()).not.toContain('NVDA - you hold it');
    expect(rehearsed.saved).toEqual([]);
  });
});
