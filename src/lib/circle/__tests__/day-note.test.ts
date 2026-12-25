import { describe, expect, it } from 'vitest';
import { visibleText } from '@/lib/notifications/telegram-templates';
import type { InstrumentMove, WorldSnapshot } from '@/lib/world/compute';
import type { WorldRegion } from '@/lib/world/instruments';
import type { Scan } from '../briefing-edition';
import { composeDay } from '../day-note';
import { NOTE_CHARS, type MorningInputs } from '../morning-note';
import { APP, board, eightAm, HOUR, monday, mondayEvening, mondayNoon, move, quiet } from './read-fixtures';

const MON = '2026-12-21';
const FRI = '2026-12-18';
const noonOf = (date: string) => eightAm(date) + 4 * HOUR;
const sixOf = (date: string) => eightAm(date) + 10 * HOUR;
type Slot = 'noon' | 'evening';
const note = (slot: Slot, input: MorningInputs, date = MON, ms = slot === 'noon' ? noonOf(date) : sixOf(date)) => composeDay(slot, date, ms, input, APP)!;
const words = (...args: Parameters<typeof note>) => note(...args).messages.map((html) => visibleText(html)).join('\n\n');
const part = (text: string, head: string) => text.split('\n\n').find((p) => p.split('\n')[0]!.includes(head)) ?? '';
/** Said once in a message that prints a score. */
const HOURLY = "Scores here are from hourly prices.\nThe app's score uses daily prices, so the two can differ.";
const heads = (text: string) => text.split('\n\n').slice(1).map((p) => p.split('\n')[0]);

/** As lib/world/compute.ts describes them: only an index, a share or a fund is ever `trading`. */
const add = (world: WorldSnapshot, ...moves: InstrumentMove[]) => ({ ...world, moves: [...world.moves.filter((m) => !moves.some((n) => n.symbol === m.symbol)), ...moves] });
const gauges = (session: string, prior: string) => [
  move('ES=F', 'S&P 500 futures', 'us', 0.2, 1, session, { kind: 'future', priorSession: prior }),
  move('NQ=F', 'Nasdaq 100 futures', 'us', 0.3, 1, session, { kind: 'future', priorSession: prior }),
  move('AUDUSD=X', 'AUD/USD', 'macro', 0.1, 0, session, { kind: 'fx', last: 0.6519, priorSession: prior }),
  move('GC=F', 'Gold', 'macro', 0.2, 0, session, { kind: 'commodity', last: 4195, priorSession: prior }),
  move('^VIX', 'VIX', 'macro', -6.1, 0, FRI, { kind: 'volatility', last: 15.2 }),
  move('^TNX', 'US 10-year yield', 'macro', 0.04, 0, FRI, { kind: 'rate', unit: 'points', last: 4.31 }),
];
const chipShare = (symbol: string, label: string, day: number, session = MON, trading = false, region: WorldRegion = 'asia') => move(symbol, label, region, day, -2, session, { kind: 'stock', tech: true, trading });
const share = (symbol: string, last: number, day: number, week: number, session: string, trading = false) => [symbol, move(symbol, symbol, symbol.endsWith('.AX') ? 'australia' : 'us', day, week, session, { kind: 'stock', last, trading })] as const;
const prices = (trading: boolean) => new Map([share('KSTL', 52.4, 6.5, 4.8, FRI), share('BWCL', 118.2, -0.8, 2.3, FRI), share('HQB.AX', 38.72, 0.3, 1.5, MON, trading), share('NVRB', 42.72, -3.4, 1, FRI)]);
const scan = (symbol: string, close: number, signal_status: string, signal_score: number, low: number, volume: number): Scan => ({ symbol, candle_time: '2026-12-18T20:30:00Z', signal_status, signal_score, raw_payload: { close, distance_from_60_period_low: low, volume_ratio: volume } });
const scans = [scan('KSTL', 52.4, 'watchlist_setup', 71, 2.8, 2.1), scan('BWCL', 118.2, 'no_setup', 41, 1, 3), scan('ORDV', 88.6, 'strong_setup', 80, 1.2, 2.4), scan('LMNA', 20, 'strong_setup', 80, 9, 2.4)];
const story = (ms: number, hoursAgo: number, headline: string, symbols: string[] = []) => ({ headline, source: 'Example Wire', url: `https://news.example.test/${headline.length}`, at: new Date(ms - hoursAgo * HOUR).toISOString(), symbols });

const noon = (): MorningInputs => ({
  ...mondayNoon(),
  world: add(mondayNoon().world, ...gauges('2026-12-20', FRI), chipShare('005930.KS', 'Samsung Electronics', -1.8, MON, true), chipShare('0700.HK', 'Tencent', -4, FRI)),
  headlines: [story(noonOf(MON), 1, 'Kestrel Micro says its new plant starts in March', ['KSTL']), story(noonOf(MON), 2, 'Chip shares in Japan fall for a fifth day'), story(noonOf(MON), 9, 'An older story the morning had')],
  holdings: ['HQB.AX', 'KSTL', 'BWCL'],
  scans,
  prices: prices(true),
});
const evening = (): MorningInputs => ({
  ...mondayEvening(),
  world: add(mondayEvening().world, ...gauges(MON, FRI), ...[-2.6, -1.9, -1.2, -0.9, -0.4, 1.2].map((n, i) => chipShare(`${i}.T`, `Share ${i}`, n)), chipShare('0700.HK', 'Tencent', -4, FRI)),
  headlines: [story(sixOf(MON), 1, 'Australian shares end flat before the holidays'), story(sixOf(MON), 8, 'A story midday had')],
  holdings: ['HQB.AX', 'KSTL', 'BWCL'],
  scans,
  prices: prices(false),
});

describe('the midday read', () => {
  it('goes in the drawing’s order', () => {
    expect(heads(words('noon', noon()))).toEqual(['🌏 Asia now', '🇦🇺 Australia now', '🌎 US futures now', '🧭 Macro now', '💼 Your names', '👀 Names you watch', '🎯 Setups near their lows - Fri 18 Dec close', '📰 Since this morning', '🗓️ Coming up', HOURLY.split('\n')[0], '🔗 Open the full read']);
  });

  it('gives only what is open now, and the usual hour of what is still to open', () => {
    const asia = part(words('noon', noon()), 'Asia now');
    expect(asia).toBe('🌏 Asia now\nNikkei 225 100.00 (+0.9%) · KOSPI 100.00 (+0.4%)\nTech: Samsung Electronics -1.8%\nTaiwan opens at 12pm, Hong Kong and Shanghai at 12:30pm, holidays aside.');
    // In the Australian winter the same exchanges are open well before midday.
    const winter = '2026-07-06';
    const ms = Date.parse('2026-07-06T02:00:00Z');
    const open = { trading: true, session: winter };
    expect(words('noon', quiet(board('2026-07-03', { '^N225': open, '^TWII': open, '^HSI': open, '000001.SS': open, '^KS11': open })), winter, ms)).not.toContain('holidays aside');
  });

  it('says the day a futures move is counted from when it takes in the US session that has just ended', () => {
    const text = words('noon', noon());
    expect(part(text, 'US futures now')).toBe('🌎 US futures now\nS&P 500 +0.2% · Nasdaq 100 +0.3%\nWall Street opens at 1:30am.');
    // Tuesday midday is still Monday evening in New York: the move runs from Friday's close, through all of Monday.
    const tuesday = add(board(MON), ...gauges(MON, FRI));
    const next = words('noon', quiet(tuesday), '2026-12-22');
    expect(part(next, 'US futures now')).toContain('S&P 500 +0.2% · Nasdaq 100 +0.3%, since Fri 18 Dec');
    expect(part(next, 'Macro now')).toContain('Gold 4,195 (+0.2%, since Fri 18 Dec)');
  });

  it('never calls a futures move from an earlier day "now"', () => {
    const old = words('noon', quiet(add(board(FRI), ...gauges(FRI, '2026-12-17'))));
    expect(old).not.toContain('US futures now');
    expect(old).not.toContain('Macro now');
    expect(part(old, 'United States')).toBe('🌎 United States\nWall Street opens at 1:30am.');
  });

  it('gives each name its price, and says which moves are today’s', () => {
    const text = words('noon', noon());
    expect(part(text, 'Your names')).toBe('💼 Your names\n🔺 HQB.AX\nA$38.72 · +0.3% so far today · 5 sessions +1.5%\n🔺 Kestrel Micro (KSTL)\nUS$52.40 · +6.5% (Fri 18 Dec) · score 71, a watch setup · new headline below\n🔻 Brightwater Cloud (BWCL)\nUS$118.20 · -0.8% (Fri 18 Dec) · score 41, no setup');
    expect(part(text, 'Names you watch')).toBe('👀 Names you watch\n🔻 Norvale Robotics (NVRB)\nUS$42.72 · -3.4% (Fri 18 Dec) · 4.2% above the level you set, US$41.00\nUS scores change again after Wall Street opens.');
  });

  it('lists the setups within 5% of their low, and no other name', () => {
    expect(part(words('noon', noon()), 'near their lows')).toBe('🎯 Setups near their lows - Fri 18 Dec close\n2 setups within 5% of the 60-bar low · 2 at twice average volume or more\n• Orrin Devices (ORDV) · US$88.60 · 1.2% above the low · volume 2.4×\n• Kestrel Micro (KSTL), yours · US$52.40 · +6.5% · 2.8% above the low · volume 2.1×\nNear a low is where Lyra looks, not a forecast.');
  });

  it('counts what is new, and tells a story once', () => {
    const { messages, keys } = note('noon', noon());
    const text = visibleText(messages.join('\n\n'));
    expect(text.split('\n')[1]).toContain('Two new headlines since this morning, one on a name you hold.');
    expect(text).not.toContain('An older story');
    const again = words('noon', { ...noon(), previous: new Set(keys.flat()) });
    expect(again).toContain('Nothing new since this morning.');
    expect(again).not.toContain('Since this morning\n');
  });

  it('leaves out what has already happened today', () => {
    const calendar = [{ event_date: '2027-02-09', title: 'RBA Monetary Policy Decision (2:30pm Sydney)', importance: 'high', source_name: 'RBA board meeting schedule' }, { event_date: '2027-02-10', title: 'RBA Chart Pack release (11:30am Sydney)', importance: 'medium', source_name: 'RBA board meeting schedule' }];
    const due = (slot: Slot, date: string) => part(words(slot, { ...quiet(board('2027-02-08')), calendar }, date), 'Coming up');
    expect(due('noon', '2027-02-09')).toContain('Today: RBA cash rate decision, 2:30pm');
    expect(due('evening', '2027-02-09')).not.toContain('Today');
    expect(due('noon', '2027-02-10')).toContain('Today: nothing more on the calendars Lyra reads');
    expect(due('noon', '2027-02-10')).not.toContain('Chart Pack');
  });
});

describe('the evening read', () => {
  it('goes in the drawing’s order', () => {
    const world = { ...evening().world!, notable: [{ ...chipShare('6857.T', 'Kaito Precision', -1.2), change5d: -7.5, flags: ['correction' as const] }] };
    expect(heads(words('evening', { ...evening(), world }))).toEqual([
      '🔻 Tech pulse, Asia: weak', '🌏 Asia - Mon 21 Dec close', '🇦🇺 Australia - Mon 21 Dec close', '🌍 Europe - Fri 18 Dec close, usually opens at 7pm', '🌎 United States tonight - opens at 1:30am', '🧭 Macro now',
      '💼 Your names', '👀 Names you watch', '💡 Worth knowing', '📰 Since midday', '🗓️ Coming up', HOURLY.split('\n')[0], '🔗 Open the full read',
    ]);
  });

  it('gives the day’s closes, what is still open, and never an earlier day as today', () => {
    const text = words('evening', evening());
    expect(part(text, 'Asia - ')).toBe('🌏 Asia - Mon 21 Dec close\nNikkei 225 100.00 (+1.1%) · KOSPI 100.00 (+0.6%) · Taiex 100.00 (+0.8%) · Shanghai 100.00 (-0.1%)\nHang Seng 100.00 (-0.6%, now)\nTech: Share 0 -2.6% · Share 1 -1.9% · Share 2 -1.2% · Share 5 +1.2%');
    expect(text).not.toContain('Tencent');
    expect(part(text, 'Tech pulse')).toBe('🔻 Tech pulse, Asia: weak\n5 of 6 tech names are down today (average -1.0%).\n🔻 Biggest falls: Share 0 -2.6% · Share 1 -1.9% · Share 2 -1.2%\n🔺 Biggest gain: Share 5 +1.2%');
    expect(part(text, 'tonight')).toContain('Futures now: S&P 500 +0.2% · Nasdaq 100 +0.3%');
    expect(part(text, 'Macro now')).toBe('🧭 Macro now\nAUD/USD 0.6519 (+0.1%)\nGold 4,195 (+0.2%)\nVIX 15.20 (-6.1%, Fri 18 Dec) · US 10-year yield 4.31% (+0.04 pts, Fri 18 Dec)');
  });

  it('gives the VIX the time of its price once it trades overnight, not the day it last closed', () => {
    // 7:30pm in Sydney is 3:30am in New York.
    const input = evening();
    const vix = move('^VIX', 'VIX', 'macro', 5.1, 0, MON, { kind: 'volatility', last: 16, movingAt: '2026-12-21T08:20:00Z' });
    const text = words('evening', { ...input, world: add(input.world!, vix) }, MON, Date.parse('2026-12-21T08:30:00Z'));
    expect(part(text, 'Macro now')).toContain('VIX 16.00 (+5.1%, at 7:20pm) · US 10-year yield 4.31% (+0.04 pts, Fri 18 Dec)');
  });

  it('gives each name today’s close, and when it reports', () => {
    const own = part(words('evening', evening()), 'Your names');
    expect(own).toContain('A$38.72 · +0.3% today · 5 sessions +1.5%');
    expect(own).toContain('US$118.20 · -0.8% (Fri 18 Dec) · score 41, no setup · results Wed 23 Dec');
  });

  it('has only what came in since midday', () => {
    const text = words('evening', evening());
    expect(part(text, 'Since midday')).toContain('Australian shares end flat');
    expect(text).not.toContain('A story midday had');
  });

  it('keeps Europe when it opens at 6pm and its first prices are not in yet', () => {
    // Late March: Frankfurt opens at 6pm Sydney, and the read goes out two minutes later.
    const text = (minute: string) => words('evening', quiet(board('2027-03-30')), '2027-03-31', Date.parse(`2027-03-31T07:${minute}:00Z`));
    expect(part(text('02'), 'Europe')).toContain('Tue 30 Mar close, usually opens at 6pm');
    // Long after the open with no price, it is not called about to open.
    expect(text('20')).not.toContain('usually opens');
  });

  it('gives Europe as open when it is, in the Australian winter', () => {
    const open = { trading: true, session: '2026-07-06' };
    const text = words('evening', quiet(board('2026-07-03', { '^STOXX': open, '^FTSE': open, '^GDAXI': open })), '2026-07-06', Date.parse('2026-07-06T08:00:00Z'));
    expect(part(text, 'Europe')).toBe('🌍 Europe now\nSTOXX Europe 600 100.00 (+0.4%) · DAX 100.00 (+0.7%) · FTSE 100 100.00 (+0.2%)');
  });

  it('says a holiday is one, and a weekend repeats no market from the morning', () => {
    const christmas = words('evening', quiet(board('2026-12-24', { '^N225': { session: '2026-12-25' } })), '2026-12-25');
    expect(part(christmas, 'Australia')).toContain('The ASX is shut today.');
    expect(part(christmas, 'United States tonight')).toContain('Wall Street is shut tonight.');
    expect(part(christmas, 'Asia - ')).toContain('Nikkei 225 100.00 (-0.8%) · Hang Seng 100.00 (-0.4%, Thu 24 Dec)');
    const saturday = words('evening', { ...evening(), world: add(board(FRI), ...gauges(FRI, '2026-12-17'), move('BTC-USD', 'Bitcoin', 'macro', 1.1, 0, '2026-12-19', { kind: 'crypto', last: 89393 })), headlines: [] }, '2026-12-19');
    expect(saturday).toContain('No exchange Lyra follows traded today. Nothing new since this morning.');
    expect(heads(saturday)).toEqual(['🧭 Macro now', '💼 Your names', '👀 Names you watch', '🗓️ Coming up', HOURLY.split('\n')[0], '🔗 Open the full read']);
    expect(part(saturday, 'Macro now')).toBe('🧭 Macro now\nBitcoin 89,393 (+1.1%)');
  });
});

describe('both day reads', () => {
  it.each(['noon', 'evening'] as const)('%s: say when the board could not be read, and keep the reader’s names', (slot) => {
    const text = words(slot, { ...(slot === 'noon' ? noon() : evening()), world: null });
    expect(text).toContain('World markets could not be read, so their sections are missing.');
    expect(text).toContain('US$52.40');
    expect(composeDay(slot, MON, slot === 'noon' ? noonOf(MON) : sixOf(MON), quiet(null), APP)).toBeNull();
  });

  it.each(['noon', 'evening'] as const)('%s: hold every name, in messages Telegram takes, and leave out what is muted', (slot) => {
    const symbols = Array.from({ length: 150 }, (_, i) => `H${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`);
    const { messages } = note(slot, { ...monday(), holdings: symbols, mutedSymbols: ['HAA', 'NVRB'] });
    const text = messages.map((html) => visibleText(html)).join('\n');
    for (const html of messages) expect(visibleText(html).length).toBeLessThanOrEqual(NOTE_CHARS);
    for (const symbol of symbols.slice(1)) expect(text.split('\n').filter((l) => l.endsWith(` ${symbol}`))).toHaveLength(1);
    expect(text).not.toMatch(/HAA|NVRB/);
  });

  it.each(['noon', 'evening'] as const)('%s: say once which prices the scores are from, and nothing when no score is printed', (slot) => {
    const input = slot === 'noon' ? noon() : evening();
    expect(words(slot, input).split(HOURLY)).toHaveLength(2);
    expect(words(slot, { ...input, holdings: [], watched: [] })).not.toContain(HOURLY);
  });

  it('gives a move that rounds to nothing no sign', () => {
    const text = words('evening', { ...evening(), world: board(FRI, { '^AXJO': { session: MON, change1d: -0.04 }, '^AXIJ': { session: MON, change1d: 0.04 } }) });
    expect(text).toContain('ASX 200 100.00 (0.0%) · ASX 200 tech 100.00 (0.0%)');
  });
});
