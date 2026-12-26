/** A scanned small company reaches only a reader who holds or watches it. LUNR and SERV are on the Small Caps page; the figures are invented. */
import { describe, expect, it } from 'vitest';
import { isSmallName, mayName } from '@/lib/small-names';
import type { Inputs, Scan } from '../briefing-edition';
import { forReader } from '../daily-read';
import { ownSections } from '../full-read';
import { strongMoves } from '../goal-ideas';
import { pennyHtml } from '../reads';
import { quiet } from './read-fixtures';
import type { ScoreTestRow } from '@/lib/score-test';

const LAST = '2026-12-18T20:30:00Z';
const BEFORE = '2026-12-17T20:30:00Z';
const bar = (symbol: string, candle_time: string, close: number, signal_status: string, signal_score: number): Scan => ({ symbol, candle_time, signal_status, signal_score, raw_payload: { close } });
const input = (own: Partial<Inputs> = {}): Inputs => ({
  ...quiet(null),
  scans: [bar('NVDA', LAST, 118, 'strong_setup', 80), bar('LUNR', LAST, 3, 'strong_setup', 90), bar('SERV', LAST, 2, 'strong_setup', 88)],
  prior: [bar('NVDA', BEFORE, 117, 'neutral', 60), bar('LUNR', BEFORE, 2.5, 'neutral', 60), bar('SERV', BEFORE, 2.1, 'neutral', 60)],
  ...own,
});
const scanned = (own?: Partial<Inputs>) => forReader(input(own), Date.parse('2026-12-20T21:00:00Z')).input.scans.map((s) => s.symbol);

describe('small companies in messages', () => {
  it('knows the companies on the Small Caps page, however they are typed', () => {
    expect([isSmallName('LUNR'), isSmallName(' lunr '), isSmallName('NVDA'), isSmallName(null)]).toEqual([true, true, false, false]);
    expect(mayName(['lunr'])('LUNR')).toBe(true);
    expect(mayName([])('LUNR')).toBe(false);
  });

  it('leaves them out of a read, but for one the reader holds or watches', () => {
    expect(scanned()).toEqual(['NVDA']);
    expect(scanned({ holdings: ['LUNR'] })).toEqual(['NVDA', 'LUNR']);
    expect(scanned({ watched: [{ symbol: 'SERV', target_price: null }] })).toEqual(['NVDA', 'SERV']);
    expect(scanned({ holdings: ['LUNR'], mutedSymbols: ['LUNR'] })).toEqual(['NVDA']);
  });

  it('leaves them out of the full read lists, and still shows a held one under Your names', () => {
    const symbols = (own: Partial<Inputs>, id: string) => ownSections(input(own), '2026-12-19').find((s) => s.id === id)?.rows.flatMap((r) => (r.kind === 'company' ? [r.symbol] : [])) ?? [];
    expect(symbols({}, 'setups')).toEqual(['NVDA']);
    expect(symbols({}, 'under-five')).toEqual([]);
    expect(symbols({ holdings: ['LUNR'] }, 'your-names')).toEqual(['LUNR']);
    expect(symbols({ holdings: ['LUNR'] }, 'under-five')).toEqual(['LUNR']);
  });

  it('leaves them out of Shares under US$5, and does not say none of the scan is that cheap', () => {
    const cheap = (symbol: string) => ({ symbol, price: 2, day: null });
    expect(pennyHtml([cheap('LUNR'), cheap('CHEAP')])).toContain('CHEAP');
    expect(pennyHtml([cheap('LUNR'), cheap('CHEAP')])).not.toContain('LUNR');
    expect(pennyHtml([cheap('LUNR')])).toContain('None of the larger names Lyra scans is under US$5');
  });

  it('leaves their results out of the setup record the goal message quotes', () => {
    const row = (symbol: string, return_20d: number): ScoreTestRow => ({ symbol, signal_status: 'strong_setup', signal_candle_time: '2026-10-01T15:30:00Z', return_1d: null, return_5d: null, return_20d, return_60d: null });
    expect(strongMoves([row('NVDA', 4), row('LUNR', 60)])).toEqual([4]);
  });
});
