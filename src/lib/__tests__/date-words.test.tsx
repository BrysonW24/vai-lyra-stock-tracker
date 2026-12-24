// @vitest-environment jsdom
/**
 * Safari pass on live, 25 Dec: the server wrote "25 Dec, 12:30 am" and Safari "25 Dec at 12:30 am", so NVDA,
 * BHP.AX and Updates threw React error 418. Every date with a time is checked here against two engines: this
 * one, and one that joins and shortens the way Apple's does (read from JavaScriptCore on a Mac the same night).
 */
import { act } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalDay, LocalTime } from '@/components/LocalTime';
import { scannedWords } from '@/components/radar/words';
import { sydneyTime } from '@/lib/ai/pool-tally';
import { dateWords } from '@/lib/date-words';
import { runTime } from '@/lib/emerging-winner/run-time';
import { dayLabel } from '@/lib/local-day';
import { formatCalendarDate, formatInZone } from '@/lib/market-story/zone';
import { sydneyDayTime } from '@/lib/models/lab-time';
import { readClock } from '@/lib/ticker-screen';
import { exchangeTime } from '@/lib/track-record-signals';

const CHRISTMAS = '2026-12-24T13:30:00Z';
const SPRING = '2026-09-01T02:05:00Z';
const SYDNEY = 'Australia/Sydney';

const ownFormat = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, 'format')!;

/** Apple's wording: " at " before the hour, and "Sep", "Jun" and "Jul" where Node writes "Sept", "June" and "July". */
function likeSafari() {
  const plain = Intl.DateTimeFormat.prototype.formatToParts;
  const apple = function (this: Intl.DateTimeFormat, at?: Date | number) {
    const parts = plain.call(this, at);
    return parts.map((piece, i) => {
      if (piece.type === 'literal' && parts[i + 1]?.type === 'hour' && piece.value === ', ') return { ...piece, value: ' at ' };
      return piece.type === 'month' && /[a-z]/i.test(piece.value) ? { ...piece, value: piece.value.slice(0, 3) } : piece;
    });
  };
  const whole = (format: Intl.DateTimeFormat, at?: Date | number) => apple.call(format, at).map((piece) => piece.value).join('');
  vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts').mockImplementation(apple);
  Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', {
    configurable: true,
    get(this: Intl.DateTimeFormat) {
      return (at?: Date | number) => whole(this, at);
    },
  });
  vi.spyOn(Date.prototype, 'toLocaleString').mockImplementation(function (this: Date, locale?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
    return whole(new Intl.DateTimeFormat(locale as string, options), this);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', ownFormat);
  document.body.innerHTML = '';
});

const engines: Array<[string, () => void]> = [['the server and Chrome', () => {}], ['Safari', likeSafari]];

describe.each(engines)('dates with a time, as %s would print them', (_name, printLike) => {
  it.each<[string, () => string, string]>([
    ['LocalTime', () => renderToString(<LocalTime iso={CHRISTMAS} />), '25 Dec, 12:30 am'],
    ['LocalTime in September', () => renderToString(<LocalTime iso={SPRING} />), '1 Sept, 12:05 pm'],
    ['LocalDay', () => renderToString(<LocalDay iso={SPRING} />), '1 Sept 2026'],
    ['the market story', () => formatInZone(CHRISTMAS, SYDNEY), 'Fri, 25 Dec, 12:30 am'],
    ['a story day', () => formatCalendarDate('2026-07-01'), 'Wed, 1 July'],
    ['a model run', () => sydneyDayTime(CHRISTMAS), '25 Dec 2026, 12:30 am'],
    ['an emerging-winner run', () => runTime(CHRISTMAS), '25 Dec 2026, 12:30 am Sydney'],
    ['the radar', () => scannedWords(CHRISTMAS, SYDNEY), '12:30am, 25 Dec'],
    ['a shared budget count', () => sydneyTime(Date.parse(CHRISTMAS)), 'Fri, 25 Dec, 12:30 am Sydney time'],
    ['a signal at the exchange', () => exchangeTime(CHRISTMAS, 'NVDA'), 'Thu 24 Dec 08:30'],
    ['when a price was read', () => String(readClock(SPRING, SYDNEY, new Date(CHRISTMAS))), '1 Sept, 12:05pm'],
    ['a price read today', () => String(readClock(CHRISTMAS, SYDNEY, new Date('2026-12-24T14:15:00Z'))), '12:30am'],
    ['a calendar day', () => dayLabel('2026-09-01'), 'Tue 1 Sept'],
  ])('%s', (_what, say, words) => {
    printLike();
    expect(say()).toContain(words);
  });
});

it('a page the server wrote is taken over by Safari with no mismatch', async () => {
  const box = document.createElement('div');
  document.body.append(box);
  box.innerHTML = renderToString(<LocalTime iso={CHRISTMAS} />);
  likeSafari();
  // The stand-in does join the way Safari does, or this test would prove nothing.
  const joined = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: SYDNEY });
  expect(joined.format(new Date(CHRISTMAS))).toMatch(/^25 Dec at 12:30/);
  const wrong: unknown[] = [];
  let root: ReturnType<typeof hydrateRoot> | undefined;
  await act(async () => {
    root = hydrateRoot(box, <LocalTime iso={CHRISTMAS} />, { onRecoverableError: (error) => wrong.push(error) });
  });
  expect(wrong).toEqual([]);
  await act(async () => root?.unmount());
});

describe('the pieces', () => {
  it('writes midnight and noon as 12, and 00 on the 24-hour clock', () => {
    expect(dateWords(new Date('2026-06-30T14:00:00Z'), SYDNEY)).toEqual({ weekday: 'Wed', day: '1', month: 'July', year: '2026', clock: '12:00 am', clock24: '00:00' });
    expect(dateWords(new Date('2026-06-30T02:00:00Z'), SYDNEY)?.clock).toBe('12:00 pm');
  });

  it('follows the zone, and is null for a moment that cannot be read', () => {
    expect(dateWords(new Date(CHRISTMAS), 'America/New_York')?.clock24).toBe('08:30');
    expect(dateWords(new Date('not a date'), SYDNEY)).toBeNull();
  });
});
