// @vitest-environment jsdom
/** What a reader put away on Home, as this browser keeps it: "Not now", "Stop flagging", and bringing either back. */
import { afterEach, describe, expect, it } from 'vitest';
import { bringBack, keepPutAway, marksIn, NEXT_AWAY_COOKIE, putAwayBy, putAwayForGood, putAwayNow } from '@/lib/next-away';

const cookie = () => document.cookie.match(new RegExp(`${NEXT_AWAY_COOKIE}=([^;]*)`))?.[1];
/** What the next page is sent. */
const next = (reader = 'one') => putAwayBy(reader, marksIn(cookie()));

afterEach(() => {
  document.cookie = `${NEXT_AWAY_COOKIE}=; path=/; max-age=0`;
});

describe('what is put away', () => {
  it('is still away on the next page, for that reader only, and is a mark with no name in it', () => {
    putAwayNow('one', 'limit:CBA.AX:20:38', 'limit:BHP.AX:20:24');
    expect([next().has('limit:CBA.AX:20:38'), next().has('limit:BHP.AX:20:24')]).toEqual([true, true]);
    expect(next().has('limit:CBA.AX:20:39')).toBe(false);
    expect(next('two').has('limit:CBA.AX:20:38')).toBe(false);
    expect(cookie()).not.toMatch(/CBA|BHP|limit/);
  });

  it('keeps a name the reader stopped flagging however many rows they put away after it', () => {
    putAwayForGood('one', 'limit:CBA.AX');
    for (let row = 0; row < 90; row += 1) putAwayNow('one', `level:NWR:${row}`);
    keepPutAway();
    expect(next().has('limit:CBA.AX')).toBe(true);
    expect([next().has('level:NWR:0'), next().has('level:NWR:89')]).toEqual([false, true]);
  });

  it('is brought back whichever way it was put away, and nothing else is', () => {
    putAwayNow('one', 'limit:CBA.AX:20:38', 'tax:CSL.AX:2026-12-28');
    putAwayForGood('one', 'limit:BHP.AX');
    bringBack('one', 'limit:CBA.AX:20:38', 'limit:CBA.AX', 'limit:BHP.AX:20:24', 'limit:BHP.AX');
    expect([next().has('limit:CBA.AX:20:38'), next().has('limit:BHP.AX'), next().has('tax:CSL.AX:2026-12-28')]).toEqual([false, false, true]);
  });

  it('reads nothing from a cookie that is not its own marks', () => {
    expect(marksIn('abc.<script>.Sabc.SS1.toolongamark.S')).toEqual(['Sabc', 'abc']);
    expect(marksIn(undefined)).toEqual([]);
  });
});
