import { describe, expect, it } from 'vitest';
import type { EconomyIndicator } from '@/lib/economy/types';
import { visibleText } from '@/lib/notifications/telegram-templates';
import type { InstrumentMove } from '@/lib/world/compute';
import { calendarLine, composeMorning, NOTE_CHARS, type MorningInputs } from '../morning-note';
import { APP, board, eightAm, HOUR, monday, move, quiet } from './read-fixtures';

const DATE = '2026-12-21';
const MON = eightAm(DATE);
const FRI = '2026-12-18';
const note = (input: MorningInputs, ms = MON, date = DATE) => composeMorning(date, ms, input, APP)!;
const words = (input: MorningInputs, ms = MON, date = DATE) => note(input, ms, date).messages.map((html) => visibleText(html)).join('\n\n');
const part = (text: string, head: string) => text.split('\n\n').find((p) => p.includes(head)) ?? '';
const share = (symbol: string, last: number, change1d: number | null, change5d: number | null, more: Partial<InstrumentMove> = {}) => [symbol, move(symbol, symbol, symbol.endsWith('.AX') ? 'australia' : 'us', change1d, change5d, FRI, { kind: 'stock', last, ...more })] as const;
/** Every heading's own emoji, in the order the sections come. */
const markers = (text: string) => text.split('\n\n').flatMap((p) => /^(\p{Extended_Pictographic}|\p{Regional_Indicator}{2})/u.exec(p)?.[0] ?? []);

describe('the morning read in full', () => {
  it('goes in the drawing’s order, with an emoji on every section', () => {
    const text = words(monday());
    expect(markers(text)).toEqual(['☀', '🧩', '🌎', '🐣', '🏢', '🌍', '🌏', '🇦🇺', '💼', '👀', '🎯', '✋', '🗓', '🆕', '🏛', '📰', '🔗']);
  });

  it('gives an index and a gauge as the figure and its move, and a move from another day with that day', () => {
    const world = board(FRI, { '^GSPC': { last: 6812.4 }, '^N225': { session: '2026-12-17', last: 49210.5 } });
    world.moves.push(
      move('AUDUSD=X', 'AUD/USD', 'macro', -0.3, -0.9, FRI, { kind: 'fx', last: 0.6512 }),
      move('JPY=X', 'USD/JPY', 'macro', 0.2, 0.7, FRI, { kind: 'fx', last: 151.2 }),
      move('GC=F', 'Gold', 'macro', 0.4, 1.9, FRI, { kind: 'commodity', last: 4186.5 }),
      move('CL=F', 'Crude oil', 'macro', -1.2, -3.3, FRI, { kind: 'commodity', last: 61.84 }),
      move('BTC-USD', 'Bitcoin', 'macro', -2.6, 1.2, '2026-12-20', { kind: 'crypto', last: 88420 }),
      move('^TNX', 'US 10-year yield', 'macro', 0.04, 0.09, FRI, { kind: 'rate', unit: 'points', last: 4.31 }),
    );
    const text = words({ ...monday(), world });
    expect(text).toContain('United States - Fri 18 Dec close\nS&P 500 6,812 (+0.6%)');
    expect(text).toContain('Nikkei 225 49,211 (-0.8%, Thu 17 Dec)');
    expect(part(text, 'Macro')).toBe('🧭 Macro - Fri 18 Dec\nAUD/USD 0.6512 (-0.3%) · USD/JPY 151.20 (+0.2%)\nGold 4,187 (+0.4%) · Crude oil 61.84 (-1.2%) · Bitcoin 88,420 (-2.6%, Sun 20 Dec)\nUS 10-year yield 4.31% (+0.04 pts)');
  });

  it('gives every holding its price and move first, in its own currency', () => {
    const prices = new Map([share('KSTL', 52.4, 6.5, 4.8), share('HQB.AX', 38.6, 0.4, 1.2), share('ZLON.L', 412.5, -1.2, 0.3)]);
    const own = part(words({ ...monday(), holdings: ['KSTL', 'HQB.AX', 'ZLON.L', 'NONE'], prices }), 'Your names');
    expect(own).toContain('🔺 Kestrel Micro (KSTL)\nUS$52.40 · +6.5% · 5 sessions +4.8% · score 40, no setup');
    expect(own).toContain('🔺 HQB.AX\nA$38.60 · +0.4% · 5 sessions +1.2% · not scored: Lyra scores US names');
    // Pence are not dollars: a currency Lyra does not know is never given a dollar sign.
    expect(own).toContain('🔻 ZLON.L\n412.50 · -1.2%');
    expect(own).toContain('➖ NONE\nno price read · not in the scan');
  });

  it('says "now" only of a name whose earlier scan was read', () => {
    const base = monday();
    const scans = base.scans.map((s) => (s.symbol === 'KSTL' ? { ...s, signal_status: 'watchlist_setup' } : s));
    expect(part(words({ ...base, scans }), 'Your names')).toContain('now a watch setup');
    const own = part(words({ ...base, scans, prior: [] }), 'Your names');
    expect(own).toContain(', a watch setup');
    expect(own).not.toContain('now a');
  });

  it('says the day of a name priced on another session, and that an open market is not finished', () => {
    const prices = new Map([share('KSTL', 52.4, 6.5, 4.8), share('BWCL', 118.2, -0.8, 2.3), share('HQB.AX', 38.6, 0.4, 1.2, { session: '2026-12-17' })]);
    expect(words({ ...monday(), holdings: ['KSTL', 'BWCL', 'HQB.AX'], prices })).toContain('A$38.60 · +0.4% (Thu 17 Dec)');
    const open = new Map([share('KSTL', 52.4, 6.5, 4.8, { trading: true })]);
    // Before the closing bell in New York the move is still going; once it has rung, it is the close.
    const before = Date.parse('2026-12-18T20:00:00Z');
    expect(words({ ...monday(), holdings: ['KSTL'], prices: open }, before, '2026-12-19')).toContain('+6.5% so far');
    expect(words({ ...monday(), holdings: ['KSTL'], prices: open }, before + 2 * HOUR, '2026-12-19')).not.toContain('so far');
  });

  it('says once, in each message that prints a score, which prices the scores are from', () => {
    const line = "Scores here are from hourly prices.\nThe app's score uses daily prices, so the two can differ.";
    const base = monday();
    const [seed] = base.scans;
    const symbols = Array.from({ length: 140 }, (_, i) => `H${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`);
    const { messages } = note({ ...base, holdings: symbols, scans: [...base.scans, ...symbols.map((symbol) => ({ ...seed!, symbol }))] });
    expect(messages.length).toBeGreaterThan(2);
    const texts = messages.map((html) => visibleText(html));
    for (const text of texts) {
      expect(text.split(line)).toHaveLength(/ · score \d/.test(text) ? 2 : 1);
      expect(text.length).toBeLessThanOrEqual(NOTE_CHARS);
    }
    expect(texts.filter((text) => text.includes(line)).length).toBeGreaterThan(1);
  });

  it('says once, in each message that gives a score or a setup, that it is a reading list', () => {
    const line = 'A reading list: not yet shown to beat the average stock.';
    const base = monday();
    const [seed] = base.scans;
    const symbols = Array.from({ length: 140 }, (_, i) => `H${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`);
    const { messages } = note({ ...base, holdings: symbols, scans: [...base.scans, ...symbols.map((symbol) => ({ ...seed!, symbol }))] });
    const texts = messages.map((html) => visibleText(html));
    for (const text of texts) expect(text.split(line)).toHaveLength(/ · score \d|setup/i.test(text) ? 2 : 1);
    expect(texts.filter((text) => text.includes(line)).length).toBeGreaterThan(1);
    // The setups at the close are the score's own picks, so they carry it with no name held or watched.
    expect(words({ ...base, holdings: [], watched: [] })).toContain(line);
    expect(words({ ...base, holdings: [], watched: [], scans: [], prior: [] })).not.toContain(line);
  });

  it('never cuts a holding: a long list runs on into another message, each within Telegram’s limit', () => {
    const symbols = Array.from({ length: 50 }, (_, i) => `H${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`);
    const input = { ...monday(), holdings: symbols, prices: new Map(symbols.map((s, i) => share(s, 10 + i, i % 3, 1))), companies: symbols.map((symbol) => ({ symbol, company_name: `${symbol} Company With A Long Name`, industry: 'Semiconductor Equipment' })) };
    const { messages, keys } = note(input);
    expect(messages.length).toBeGreaterThan(2);
    expect(keys).toHaveLength(messages.length);
    for (const html of messages) expect(visibleText(html).length).toBeLessThanOrEqual(NOTE_CHARS);
    const text = messages.join('\n');
    for (const s of symbols) expect(text.split(`(${s})`)).toHaveLength(2);
    expect(visibleText(messages[1]!).split('\n')[0]).toBe(`☀️ Lyra morning read · Mon 21 Dec · 2 of ${messages.length}`);
    expect(visibleText(messages[1]!)).toContain('💼 Your names');
    // The way to the full read and the footer come once, at the end.
    expect(text.match(/Open the full read/g)).toHaveLength(1);
    expect(messages.at(-1)).toContain('Open the full read');
  });

  it('is one message on a quiet day, and says that nothing is new and nothing is due', () => {
    const { messages } = note(quiet(board(FRI)));
    expect(messages).toHaveLength(1);
    expect(visibleText(messages[0]!)).toContain('In the news\nNothing new since yesterday.');
    expect(visibleText(messages[0]!)).toContain('• Today: nothing on the calendars Lyra reads');
  });

  it('puts what is due today first, and says whose results they are', () => {
    const input = { ...monday(), earnings: [{ symbol: 'BWCL', date: DATE, source: null }, { symbol: 'ORDV', date: DATE, source: null }] };
    expect(part(words(input), 'Coming up')).toContain('🗓️ Coming up\n• Today: Brightwater Cloud results, yours\n• Today: 1 other company Lyra follows reports\n');
  });

  describe('with the rows workers/stock_scanner/macro_calendar.py stores', () => {
    const RBA = 'RBA board meeting schedule';
    const row = (event_date: string, title: string, importance: string, source_name = RBA) => ({ event_date, title, importance, source_name });
    const calendar = [
      row('2027-01-27', 'FOMC rate decision (2:00pm ET)', 'high', 'Federal Reserve FOMC calendar'),
      row('2027-02-09', 'RBA Monetary Policy Decision (2:30pm Sydney)', 'high'),
      row('2027-02-10', 'RBA Chart Pack release (11:30am Sydney)', 'medium'),
      row('2027-02-23', 'RBA Board Minutes (11:30am Sydney)', 'medium'),
    ];
    const due = (date: string) => part(words({ ...quiet(board(FRI)), calendar }, eightAm(date), date), 'Coming up');

    it('tells the RBA decision once, on the way to it and on its day', () => {
      for (const date of ['2027-01-26', '2027-02-08']) expect(due(date).match(/RBA .*decision[^·]*(?= ·)/g)).toEqual(['RBA cash rate decision, 2:30pm']);
      expect(due('2027-02-09')).toContain('• Today: RBA cash rate decision, 2:30pm · RBA');
      expect(due('2027-02-09').match(/decision/g)).toHaveLength(1);
    });

    it('tells the minutes and the chart pack, and never calls their day empty', () => {
      expect(due('2027-02-10')).toContain('• Today: RBA Chart Pack release, 11:30am · RBA');
      expect(due('2027-02-23')).toContain('• Today: RBA Board Minutes, 11:30am · RBA');
      for (const date of ['2027-02-10', '2027-02-23']) expect(due(date)).not.toContain('nothing on the calendars');
    });

    it('gives the Fed’s decision its day and time in Sydney, and drops it once it is past', () => {
      expect(due('2027-01-27')).toContain('• Thu 28 Jan: US Fed rate decision, 6am · Federal Reserve');
      expect(due('2027-01-28')).not.toContain('Fed');
      // New York on summer time, Sydney on standard time: the same rule, another gap.
      expect(calendarLine(row('2027-06-16', 'FOMC rate decision (2:00pm ET)', 'high', 'Federal Reserve FOMC calendar'))).toMatchObject({ on: '2027-06-17', text: 'US Fed rate decision, 4am · Federal Reserve' });
    });

    it('never calls the day empty when a calendar could not be read', () => {
      for (const unread of [{ calendarUnread: true }, { earningsUnread: true }]) {
        const text = part(words({ ...quiet(board(FRI)), ...unread }), 'Coming up');
        expect(text).toContain('A calendar could not be read, so something may be missing here');
        expect(text).not.toContain('nothing on the calendars');
      }
    });
  });

  it('tells a story once, and not again on a later morning', () => {
    const base = monday();
    const url = 'https://news.example.test/orrin';
    const largeCaps = [{ ...base.largeCaps![0]!, news: { text: 'Orrin Devices to buy a sensor business for US$420M', source: 'Example Wire', url, at: new Date(MON - 12 * HOUR).toISOString() } }];
    const first = note({ ...base, largeCaps });
    expect(first.messages.join('').split(url)).toHaveLength(2);
    const later = words({ ...base, largeCaps, previous: new Set(first.keys.flat()) });
    expect(later).not.toMatch(/sensor business|five-year supply deal|Quarry Labs|Harrow Grid/);
    // The figures are told every morning.
    expect(later).toContain('US$52.40');
  });

  it('gives the Australian figures with their month, and leaves out one that was not read', () => {
    const figure = (id: string, value: number, period: string, provenance = 'live') => ({ id, value, period, provenance }) as unknown as EconomyIndicator;
    const economy = [figure('cashRate', 3.6, '2026-11'), figure('cpi', NaN, '', 'unavailable'), figure('unemployment', 4.3, '2026-11'), figure('wages', 3.4, '2026-Q3')];
    expect(part(words({ ...monday(), economy }), 'Australian economy')).toBe('📈 Australian economy, latest figures\nCash rate 3.60% (Nov)\nUnemployment 4.3% (Nov) · wages 3.4% a year (Sep quarter)');
  });

  it('leaves out what the reader muted', () => {
    const text = words({ ...monday(), mutedSymbols: ['KSTL', 'PNNY'] });
    expect(text).not.toMatch(/Kestrel|KSTL|Pennyworth/);
    expect(text).toContain('Brightwater Cloud');
  });

  it('says when the world markets could not be read, and still gives the reader’s own names', () => {
    const text = words({ ...monday(), world: null });
    expect(text).toContain('World markets could not be read, so their sections are missing.');
    expect(text).toContain('US$52.40');
    expect(composeMorning(DATE, MON, quiet(null), APP)).toBeNull();
  });

  it('never prints a gap in the data, a long dash or advice', () => {
    for (const input of [monday(), quiet(board(FRI)), { ...monday(), world: null }, { ...monday(), scans: [], prior: [] }]) {
      const text = words(input);
      expect(text).not.toMatch(/undefined|NaN|null|n\/a|[\u2013\u2014]/);
      expect(text.replace(/In the news[\s\S]*/, '')).not.toMatch(/\b(buy|sell|should|must|opportunity|recommend\w*)\b/i);
    }
  });
});
