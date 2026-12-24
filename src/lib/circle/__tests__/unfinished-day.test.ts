/**
 * Gold, oil, currencies and bitcoin have no closing bell; the VIX and the 10-year yield have one of their own. Until their day ends the figure is a price so far, and
 * no Telegram read may call it a close. The moves are worked out from bars by the board's own code, at fixed
 * instants: gold's day here is Thursday 24 December in New York.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { visibleText } from '@/lib/notifications/telegram-templates';
import { buildWorldSnapshot, describeMove, type DailyBars, type InstrumentMove, type WorldSnapshot } from '@/lib/world/compute';
import { WORLD_INSTRUMENTS } from '@/lib/world/instruments';
import { regionHtml, themeFactsText, worldFactsText } from '@/lib/world/text';
import { figuresCard } from '../figures-card';
import { composeMorning } from '../morning-note';
import { APP, quiet } from './read-fixtures';

/** 8:45am Friday in Sydney, 4:45pm Thursday in New York: gold is trading. */
const TRADING = '2026-12-24T21:45:00Z';
/** 9:45am in Sydney, 5:45pm in New York: gold has stopped for its daily break. */
const BREAK = '2026-12-24T22:45:00Z';
/** 5pm Friday in Sydney, 1am in New York: Thursday is finished there. */
const DONE = '2026-12-25T06:00:00Z';
const LAST_TRADE: Record<string, string> = { [TRADING]: '2026-12-24T21:43:00Z', [BREAK]: '2026-12-24T22:00:00Z', [DONE]: '2026-12-24T22:00:00Z' };

const DAYS = ['2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'];
const bars = (closes: number[], at: string): DailyBars => ({
  closes,
  times: DAYS.map((day) => Date.parse(`${day}T17:00:00Z`) / 1000),
  timezone: 'America/New_York',
  period: null,
  traded: Date.parse(LAST_TRADE[at]!) / 1000,
});
const GOLD = [3580, 3590, 3601, 3607, 3619, 3652];
const VIX = [17, 17, 17, 17, 17, 18];
/** The VIX's day as Yahoo gives it: 3:00am to 4:15pm in New York. */
const VIX_DAY = { start: Date.parse('2026-12-24T08:00:00Z') / 1000, end: Date.parse('2026-12-24T21:15:00Z') / 1000 };
const vixBars = (tradedAt: string): DailyBars => ({ ...bars(VIX, TRADING), timezone: 'America/Chicago', period: VIX_DAY, traded: Date.parse(tradedAt) / 1000 });
const board = (at: string): WorldSnapshot =>
  buildWorldSnapshot(new Map([['GC=F', bars(GOLD, at)], ['^VIX', vixBars('2026-12-24T21:15:01Z')]]), Date.parse(at));
const gold = (at: string): InstrumentMove => describeMove(WORLD_INSTRUMENTS.find((i) => i.symbol === 'GC=F')!, bars(GOLD, at), Date.parse(at))!;
const clockTo = (at: string) => void vi.setSystemTime(new Date(at));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('the facts a model writes from', () => {
  const facts = (at: string) => {
    clockTo(at);
    const lines = worldFactsText(board(at)).split('\n');
    return { head: lines.find((line) => / - session 2026-12-24/.test(line))!, gold: lines.find((line) => line.startsWith('- Gold'))!, vix: lines.find((line) => line.startsWith('- VIX'))! };
  };

  it('never call the group closed while gold trades, and say which line is not a close', () => {
    const now = facts(TRADING);
    expect(now.head).not.toContain('closed');
    expect(now.gold).toMatch(/not a close$/);
    expect(now.vix).not.toContain('not a close');
  });

  it('say the day is not finished in the daily break, with no clock time for a model to quote', () => {
    const paused = facts(BREAK);
    expect(paused.head).not.toContain('closed');
    expect(paused.gold).toMatch(/not a close$/);
    expect(paused.gold).not.toMatch(/\d(am|pm)/);
  });

  it('call it closed once the day has ended', () => {
    const done = facts(DONE);
    expect(done.head).toContain('closed');
    expect(done.gold).not.toMatch(/trading|not a close/);
  });
});

describe('the morning read and /world', () => {
  const macro = (at: string) => {
    const ms = Date.parse(at);
    const note = composeMorning('2026-12-25', ms, quiet(board(at)), APP)!;
    return note.messages.map((html) => visibleText(html)).join('\n\n').split('\n\n').find((part) => part.includes('Macro'))!;
  };
  const world = (at: string) => {
    clockTo(at);
    return regionHtml(board(at).regions.find((region) => region.region === 'macro')!);
  };

  it.each([
    ['at 8:43am', TRADING],
    ['at 9:00am', BREAK],
  ])('say %s beside gold', (words, at) => {
    expect(macro(at)).toContain(`Gold 3,652 (+0.9%, ${words})`);
    expect(world(at)).toContain(`Gold 3,652 (+0.9%, ${words})`);
  });

  it('give the figure alone once the day in the heading is finished', () => {
    expect(macro(DONE)).toContain('Gold 3,652 (+0.9%)');
    expect(world(DONE)).toContain('Gold 3,652 (+0.9%)');
  });

  it('name the day of a price that stopped before today', () => {
    // 12:30am Friday in Sydney, and the last trade was at 11:30pm on Thursday.
    clockTo('2026-12-24T13:30:00Z');
    const region = board(TRADING).regions.find((entry) => entry.region === 'macro')!;
    const moves = region.moves.map((move) => (move.symbol === 'GC=F' ? { ...move, movingAt: '2026-12-24T12:30:00Z' } : move));
    expect(regionHtml({ ...region, moves })).toContain('Gold 3,652 (+0.9%, at 11:30pm Thu)');
  });
});

describe('the reply when no answer can be written', () => {
  const card = (at: string) => {
    clockTo(at);
    return figuresCard([gold(at)], 'busy').text;
  };

  it('never signs off with a close over a price still trading', () => {
    expect(card(TRADING)).toContain('Gold +0.9% on the day, at 8:43am');
    expect(card(TRADING)).not.toContain('close');
    expect(card(BREAK)).toContain('Gold +0.9% on the day, at 9:00am');
    expect(card(BREAK)).not.toContain('close');
  });

  it('dates the close once there is one', () => {
    expect(card(DONE)).toMatch(/Thu,? 24 Dec close/);
    expect(card(DONE)).not.toContain('still trading');
  });
});

describe('a gauge with a closing bell', () => {
  const one = (symbol: string, tradedAt: string, at: string, period = VIX_DAY) => {
    clockTo(at);
    return describeMove(WORLD_INSTRUMENTS.find((i) => i.symbol === symbol)!, { ...vixBars(tradedAt), period }, Date.parse(at))!;
  };
  const only = (symbol: string, tradedAt: string, at: string) => {
    clockTo(at);
    return buildWorldSnapshot(new Map([[symbol, vixBars(tradedAt)]]), Date.parse(at));
  };

  it.each(['^VIX', '^TNX'])('%s is never called a close while it trades', (symbol) => {
    // 11:00am in New York.
    const at = '2026-12-24T16:00:00Z';
    const card = figuresCard([one(symbol, '2026-12-24T15:58:00Z', at)], 'busy').text;
    // 2:58am on Friday in Sydney.
    expect(card).toContain('at 2:58am');
    expect(card).not.toContain('close');
    const facts = worldFactsText(only(symbol, '2026-12-24T15:58:00Z', at));
    expect(facts).toContain('a price so far, not a close');
    expect(facts).not.toContain(', closed');
    expect(regionHtml(only(symbol, '2026-12-24T15:58:00Z', at).regions[0]!)).toContain(', at 2:58am)');
  });

  it('is moving before the start Yahoo gives, which the yield trades ahead of', () => {
    const late = { start: Date.parse('2026-12-24T15:30:00Z') / 1000, end: Date.parse('2026-12-24T19:00:00Z') / 1000 };
    expect(one('^TNX', '2026-12-24T14:29:00Z', '2026-12-24T14:45:00Z', late).movingAt).toBeDefined();
  });

  it.each([
    ['its last trade is at the bell', '2026-12-24T21:15:01Z', '2026-12-24T21:20:00Z', false],
    ['the bell has rung but the last price has not come', '2026-12-24T21:05:00Z', '2026-12-24T21:20:00Z', true],
    ['half an hour after the bell, whatever came', '2026-12-24T21:14:00Z', '2026-12-24T21:45:00Z', false],
  ])('when %s', (_when, tradedAt, at, moving) => {
    expect(one('^VIX', tradedAt, at).movingAt !== undefined).toBe(moving);
  });

  const dayOff = (days: number) => ({ start: VIX_DAY.start + days * 86_400, end: VIX_DAY.end + days * 86_400 });

  it('is moving when the period is still the day before', () => {
    // 3:30am in New York, with yesterday's bell long gone.
    expect(one('^VIX', '2026-12-24T08:28:00Z', '2026-12-24T08:30:00Z', dayOff(-1)).movingAt).toBeDefined();
  });

  it('is closed when the period has moved on to the next day', () => {
    // 9:00pm in New York.
    expect(one('^VIX', '2026-12-24T21:14:00Z', '2026-12-25T02:00:00Z', dayOff(1)).movingAt).toBeUndefined();
  });
});

describe('figures that share a time', () => {
  const both = (at: string) =>
    buildWorldSnapshot(new Map([['GC=F', bars(GOLD, at)], ['CL=F', bars([84, 84, 84, 84, 81.29, 80.53], at)], ['^VIX', vixBars('2026-12-24T21:15:01Z')]]), Date.parse(at));

  it.each([
    ['At 8:43am', TRADING],
    ['At 9:00am', BREAK],
  ])('say "%s" once for the line', (lead, at) => {
    clockTo(at);
    const world = both(at);
    const line = `${lead}: Gold 3,652 (+0.9%) · Crude oil 80.53 (-0.9%)`;
    expect(regionHtml(world.regions.find((region) => region.region === 'macro')!).split('\n')).toContain(line);
    const note = composeMorning('2026-12-25', Date.parse(at), quiet(world), APP)!.messages.map((html) => visibleText(html)).join('\n');
    expect(note.split('\n')).toContain(line);
    expect(note).toMatch(/VIX 18\.00 \(\+5\.9%\)/);
    expect(`${regionHtml(world.regions[0]!)}${note}`).not.toMatch(/\bnow\b/i);
  });

  it('never put one time over a price from another, and name the day once it is past', () => {
    // Read at 7:00am on Saturday in Sydney, from prices of Friday morning there, bitcoin's a minute before the others.
    const at = '2026-12-25T04:00:00Z';
    clockTo('2026-12-25T20:00:00Z');
    const coin = { ...bars([47000, 47000, 47000, 47000, 47000, 48504], TRADING), traded: Date.parse('2026-12-24T21:42:00Z') / 1000 };
    const world = buildWorldSnapshot(new Map([['GC=F', bars(GOLD, TRADING)], ['CL=F', bars([84, 84, 84, 84, 81.29, 80.53], TRADING)], ['BTC-USD', coin]]), Date.parse(at));
    const lines = regionHtml(world.regions[0]!).split('\n');
    expect(lines).toContain('At 8:43am Fri: Gold 3,652 (+0.9%) · Crude oil 80.53 (-0.9%)');
    expect(lines).toContain('Bitcoin 48,504 (+3.2%, at 8:42am Fri)');
  });
});

it('the theme facts do not call an open market’s line a daily close', () => {
  clockTo('2026-12-24T16:00:00Z');
  const open = { start: Date.parse('2026-12-24T14:30:00Z') / 1000, end: Date.parse('2026-12-24T21:00:00Z') / 1000 };
  const themed = WORLD_INSTRUMENTS.find((i) => i.themeOnly && i.themes?.length)!;
  const world = buildWorldSnapshot(new Map([[themed.symbol, { ...bars(GOLD, TRADING), period: open }]]), Date.parse('2026-12-24T16:00:00Z'));
  const text = themeFactsText(world, `how is ${themed.label}?`);
  expect(text).toContain(' - still trading');
  expect(text.split('\n')[0]).toContain('except where a line says it is still trading');
});
