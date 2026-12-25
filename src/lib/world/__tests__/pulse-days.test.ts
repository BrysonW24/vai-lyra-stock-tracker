/**
 * The Tech pulse sentence in two Telegram messages (the world reads and the morning note) said "down over
 * five sessions" and named no day. Pins that it now says the day those five sessions end on, from the
 * sessions of the names counted, says so when markets stand on different days or are still trading, and
 * names no day at all when none can be read. Days are calendar days: no clock or zone is involved.
 */
import { describe, expect, it } from 'vitest';
import { tech as techSection } from '@/lib/circle/morning-note';
import { move } from '@/lib/circle/__tests__/read-fixtures';
import { techPulse, type InstrumentMove, type WorldSnapshot } from '../compute';
import { fiveSessionsTo, pulseDays, pulseMoves } from '../pulse-days';
import { sessionLabel, techPulseHtml, worldFactsText } from '../text';

const WED = '2026-12-23';
const THU = '2026-12-24';
const plain = (session: string) => session;

/** Eight technology names, down 3.0% to 4.4% over five sessions (average 3.7%, with no figure on a rounding edge), on the days and trading states given. */
function names(sessions: string[], more: (index: number) => Partial<InstrumentMove> = () => ({})): InstrumentMove[] {
  return sessions.map((session, index) => move(`T${index}`, `Name ${index}`, index % 2 ? 'asia' : 'us', -1, -3 - index * 0.2, session, { kind: 'stock', tech: true, ...more(index) }));
}
const allOn = (session: string, count = 8) => Array.from({ length: count }, () => session);
const world = (moves: InstrumentMove[]): WorldSnapshot => ({ moves, techPulse: techPulse(moves.filter((each) => !each.themeOnly)) }) as unknown as WorldSnapshot;

describe('the day the five sessions end on', () => {
  it('is one day with "close" when every counted name closed on it', () => {
    expect(fiveSessionsTo(names(allOn(THU)), plain)).toBe(`the five sessions to ${THU} close`);
  });

  it("is each market's last close, with the first and last day, when they stand on different days", () => {
    expect(fiveSessionsTo(names([THU, WED, THU, WED, THU, THU, WED, THU]), plain)).toBe(`the five sessions to each market's last close (${WED} to ${THU})`);
  });

  it('says when some or all are still trading, and then never says "close"', () => {
    const some = names(allOn(THU), (index) => ({ trading: index < 3 }));
    const all = names(allOn(THU), () => ({ trading: true }));
    const mixed = names([THU, WED, THU, WED, THU, THU, WED, THU], (index) => ({ trading: index === 0 }));
    expect(fiveSessionsTo(some, plain)).toBe(`the five sessions to ${THU}, some still trading`);
    expect(fiveSessionsTo(all, plain)).toBe(`the five sessions to ${THU}, still trading`);
    expect(fiveSessionsTo(mixed, plain)).toBe(`the five sessions to each market's latest day (${WED} to ${THU}), some still trading`);
  });

  it('is nothing when no counted name has a session that can be read: a day is never made up', () => {
    expect(fiveSessionsTo([], plain)).toBeNull();
    expect(fiveSessionsTo(names(['', 'soon', '']), plain)).toBeNull();
    // A name with no readable session is left out of the days, not guessed.
    expect(pulseDays(names([THU, '', WED]))).toEqual([WED, THU]);
  });

  it('counts the names the pulse counts: technology, on the board, with a five-session move', () => {
    const counted = names(allOn(THU, 3));
    const others = [
      move('IDX', 'An index', 'us', -1, -3, WED),
      move('OFF', 'Off the board', 'us', -1, -3, WED, { tech: true, themeOnly: true }),
      move('NEW', 'No five sessions yet', 'us', -1, null, WED, { tech: true }),
    ];
    expect(pulseMoves({ moves: [...counted, ...others] }).map((each) => each.symbol)).toEqual(['T0', 'T1', 'T2']);
  });
});

describe('the Tech pulse sentence in the world reads', () => {
  const first = (moves: InstrumentMove[], counted = pulseMoves(world(moves))) => techPulseHtml(world(moves).techPulse, counted).split('\n')[0];

  it('says the day its five sessions end on, written as the rest of that message writes a day', () => {
    expect(first(names(allOn(THU)))).toContain(`8 of 8 tech names and gauges are down over the five sessions to ${sessionLabel(THU)} close (average -3.7%).`);
  });

  it('gives both days when markets stand on different days', () => {
    expect(first(names([THU, WED, THU, WED, THU, THU, WED, THU]))).toContain(`are down over the five sessions to each market's last close (${sessionLabel(WED)} to ${sessionLabel(THU)}) (average -3.7%).`);
  });

  it('keeps the sentence as it was, with no day, when it is given no names or none has a session', () => {
    expect(first(names(allOn(THU)), [])).toContain('8 of 8 tech names and gauges are down over five sessions (average -3.7%).');
    expect(first(names(allOn('')))).toContain('are down over five sessions (average -3.7%).');
  });

  it('keeps its heading and layout: only the day is added', () => {
    const lines = techPulseHtml(world(names(allOn(THU))).techPulse, names(allOn(THU))).split('\n');
    expect(lines[0]).toMatch(/^🔻 <b>Tech pulse: [^<]+<\/b> - 8 of 8 /u);
    expect(lines[1]).toMatch(/^Biggest falls: /);
    expect(lines).toHaveLength(2);
  });
});

describe('the Tech pulse part of the morning note', () => {
  const section = (moves: InstrumentMove[]) => techSection(world(moves), () => true)!;

  it('says the day in its sentence, and on one day the falls take that day', () => {
    const { head, lines } = section(names(allOn(THU)));
    expect(head).toBe('🔻 <b>Tech pulse: weak</b>');
    expect(lines[0]).toBe('8 of 8 tech names and gauges are down over the five sessions to Thu 24 Dec close (average -3.7%).');
    expect(lines[1]).toBe('🔻 Biggest falls: Name 7 -4.4% · Name 6 -4.2% · Name 5 -4.0%');
    expect(lines).toHaveLength(2);
  });

  it('gives each fall its own day where markets stand on different days', () => {
    const { lines } = section(names([THU, WED, THU, WED, THU, THU, WED, THU]));
    expect(lines[0]).toBe("8 of 8 tech names and gauges are down over the five sessions to each market's last close (Wed 23 Dec to Thu 24 Dec) (average -3.7%).");
    expect(lines[1]).toBe('🔻 Biggest falls: Name 7 -4.4% (Thu 24 Dec) · Name 6 -4.2% (Wed 23 Dec) · Name 5 -4.0% (Thu 24 Dec)');
  });

  it('keeps the sentence as it was when no session can be read', () => {
    expect(section(names(allOn(''))).lines[0]).toBe('8 of 8 tech names and gauges are down over five sessions (average -3.7%).');
  });
});

describe('the Tech pulse line in the facts handed to the writer', () => {
  // The facts read a whole snapshot: these have only the counted names, with no region or notable move.
  const facts = (moves: InstrumentMove[]) => {
    const snapshot = { asOf: '2026-12-24T22:00:00.000Z', moves, missing: [], regions: [], notable: [], themes: [], techPulse: techPulse(moves) } as unknown as WorldSnapshot;
    return worldFactsText(snapshot).split('\n').find((line) => line.startsWith('TECH PULSE:'));
  };

  it('says the day the five sessions end on, written as the facts write a day', () => {
    expect(facts(names(allOn(THU)))).toBe(`TECH PULSE: technology under pressure - average change -3.7% over the five sessions to ${THU} close across 8 technology names and gauges, 8 of 8 down.`);
  });

  it('gives both days when markets stand on different days, and says when some still trade', () => {
    expect(facts(names([THU, WED, THU, WED, THU, THU, WED, THU]))).toContain(`over the five sessions to each market's last close (${WED} to ${THU}) across 8 technology names`);
    expect(facts(names(allOn(THU), (index) => ({ trading: index < 3 })))).toContain(`over the five sessions to ${THU}, some still trading across 8 technology names`);
  });

  it('keeps the line as it was, with no day, when no session can be read', () => {
    expect(facts(names(allOn('')))).toBe('TECH PULSE: technology under pressure - average 5-session change -3.7% across 8 technology names and gauges, 8 of 8 down.');
  });
});
