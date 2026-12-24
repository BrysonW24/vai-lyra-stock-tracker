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

  it('is the mock for one name: the heading, the company, what happened, the source and the research line', () => {
    const news: CueEvent = { symbol: 'TXN', headline: 'Texas Instruments opens a new production line in Utah', date: '2026-12-08', url: 'https://www.example.test/txn-utah', source: 'company release' };
    const plan = planCues(member({ holdings: ['TXN'] }), [news], TODAY, APP)!;
    expect(plan.text.split('\n')).toEqual([
      '<b>News on a name you hold</b>',
      '<b>Texas Instruments</b> (TXN) · chips',
      '',
      'Texas Instruments opens a new production line in Utah',
      '<i><a href="https://www.example.test/txn-utah">company release</a> · Research, not advice.</i>',
    ]);
    expect(plan.keyboard).toEqual({ inline_keyboard: [[{ text: 'Open TXN', url: 'https://example.test/tickers/TXN' }, { text: 'Fewer of these', callback_data: 'cl:fw' }]] });
  });

  it("names the source by its address when the briefing gave it no name, and a company Lyra has no words for by its code", () => {
    const plan = planCues(member({ holdings: ['ZZZZ'] }), [{ symbol: 'ZZZZ', headline: 'ZZZZ filed its quarterly report', date: TODAY, url: 'https://www.example.test/zzzz/1' }], TODAY, APP)!;
    expect(plan.text.split('\n')[1]).toBe('<b>ZZZZ</b>');
    expect(plan.text).toContain('<i><a href="https://www.example.test/zzzz/1">example.test</a> · Research, not advice.</i>');
  });

  it('says what happened to at most three names they hold, each with its own source', () => {
    const plan = planCues(member(), events, TODAY, APP)!;
    const lines = plan.text.split('\n');
    expect(lines[0]).toBe('<b>News on names you hold</b>');
    expect(lines.slice(1, 5)).toEqual(['', '<b>Nvidia</b> (NVDA) · AI chips', 'NVDA filed its quarterly report', '<i><a href="https://example.test/NVDA/1">example.test</a></i>']);
    expect(lines.filter((line) => line.startsWith('<b>') && line !== lines[0])).toHaveLength(3);
    expect(lines.at(-1)).toBe('<i>Research, not advice.</i>');
    expect(plan.text).not.toContain('TSLA');
    expect(plan.text).not.toContain('MU');
    expect(plan.sent).toHaveLength(3);
    expect(plan.text).not.toMatch(/\b(buy|sell|trim|hold on|top up)\b/i);
    // One button to each name's page, then the way to get fewer.
    expect(plan.keyboard.inline_keyboard).toEqual([
      [
        { text: 'Open NVDA', url: 'https://example.test/tickers/NVDA' },
        { text: 'Open AMD', url: 'https://example.test/tickers/AMD' },
        { text: 'Open ARM', url: 'https://example.test/tickers/ARM' },
      ],
      [{ text: 'Fewer of these', callback_data: 'cl:fw' }],
    ]);
  });

  it('keeps markup in a headline as words, and gives no page button without a real address', () => {
    const plan = planCues(member({ holdings: ['NVDA'] }), [{ symbol: 'NVDA', headline: 'Nvidia <b>& partners</b> sign', date: TODAY, url: 'https://example.test/a?x=1&y=2' }], TODAY, 'http://localhost:3000')!;
    expect(plan.text).toContain('Nvidia &lt;b&gt;&amp; partners&lt;/b&gt; sign');
    expect(plan.text).toContain('href="https://example.test/a?x=1&amp;y=2"');
    expect(plan.keyboard).toEqual({ inline_keyboard: [[{ text: 'Fewer of these', callback_data: 'cl:fw' }]] });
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
    expect(planCues(after, [event('NVDA', 2, '2026-12-10')], '2026-12-10', APP)!.text.split('\n').slice(2, 5)).toEqual(['', 'More on your NVDA note of Wed 9 Dec.', 'NVDA filed its quarterly report']);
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

  it("never gives the briefing's day as the day of the news, which can be older", () => {
    const item = { headline: 'Nvidia opened a new office', ticker: 'NVDA', lyraSymbols: [], sources: [{ url: 'https://example.test/office', label: 'Example Wire' }], catchUp: true };
    const plan = planCues(member({ holdings: ['NVDA'] }), eventsFromBriefing({ date: TODAY, items: [item] } as unknown as Briefing), TODAY, APP)!;
    expect(plan.text.split('\n').at(-1)).toBe('<i><a href="https://example.test/office">Example Wire</a> · Research, not advice.</i>');
    expect(plan.text).not.toMatch(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/);
  });

  it("carries the briefing's own name for the source, when it has one", () => {
    const briefing = { date: TODAY, items: [{ headline: 'Nvidia filed', ticker: 'NVDA', lyraSymbols: [], sources: [{ url: 'https://example.test/a', label: ' Reuters ' }] }] } as unknown as Briefing;
    expect(eventsFromBriefing(briefing)).toEqual([{ symbol: 'NVDA', headline: 'Nvidia filed', date: TODAY, url: 'https://example.test/a', source: 'Reuters' }]);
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
    const options: unknown[] = [];
    await sendCircleRead('morning', NOW, {
      store,
      send: async (_chat, text, _key, sendOptions) => {
        sent.push(text);
        options.push(sendOptions);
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
    return { sent, counted, options, saved: (await store.getMember('1'))!.cuesSent };
  }

  it('follows the read, is remembered and counted - and a rehearsal sends none', async () => {
    const real = await broadcast(false);
    expect(real.sent[1]).toContain('<b>News on a name you hold</b>');
    expect(real.sent[1]).toContain('<b>Nvidia</b> (NVDA)');
    // It goes in HTML mode with its buttons, or the markup would show as text.
    expect(real.options[1]).toEqual({ parseMode: 'HTML', replyMarkup: { inline_keyboard: [[{ text: 'Open NVDA', url: 'https://example.test/tickers/NVDA' }, { text: 'Fewer of these', callback_data: 'cl:fw' }]] } });
    expect(real.counted).toEqual(['accepted']);
    expect(real.saved).toHaveLength(1);
    const rehearsed = await broadcast(true);
    expect(rehearsed.sent.join()).not.toContain('News on a name you hold');
    expect(rehearsed.saved).toEqual([]);
  });
});
