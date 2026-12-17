import { describe, expect, it, vi } from 'vitest';

import { ipoEvidence, ipoGrounding } from '@/lib/ai/ipo-facts';
import { executeTool } from '@/lib/ai/tools/runtime';
import { getIpos } from '@/lib/ipos';
import { mapIpoRow, type IpoDataset } from '@/lib/ipos-live';

const read = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/lib/ai/ipo-read', () => ({ readIposForAi: async () => read.value }));

const row = (over: Record<string, unknown>) => mapIpoRow({
  symbol: 'ZZLV', company_name: 'Zeta Live Corp', ipo_date: '2026-12-20', status: 'upcoming', offer_price: 21, exchange: 'NASDAQ',
  source_name: 'Finnhub IPO calendar', read_at: '2026-12-16T21:00:00Z', ...over,
})!;
const live = (ipos = [row({})], source: IpoDataset['source'] = 'live'): IpoDataset => ({ ipos, source, updatedAt: '2026-12-16T21:00:00Z' });

describe('listings the AI may read', () => {
  it('puts stored rows in the chat grounding with their source and day read, offer price and date only', () => {
    const text = ipoGrounding(live());
    expect(text).toContain('Zeta Live Corp (ZZLV): expected 2026-12-20; offer price $21');
    expect(text).toContain('Finnhub IPO calendar, read 2026-12-16');
    expect(text).toMatch(/no current price or return/);
    expect(text).not.toMatch(/since IPO|now \$/);
  });
  it('says a listing whose date passed is not confirmed, and leaves withdrawn ones out', () => {
    const unconfirmed = row({ symbol: 'ZZLU', company_name: 'Zeta Late Inc', ipo_date: '2026-11-01' });
    const withdrawn = mapIpoRow({ symbol: 'ZZWD', company_name: 'Zeta Gone Inc', ipo_date: '2026-12-22', status: 'withdrawn', offer_price: 5 });
    expect(withdrawn).toBeNull();
    const text = ipoGrounding(live([{ ...unconfirmed, status: 'unconfirmed' }]));
    expect(text).toContain('date passed and not confirmed as listed');
    expect(text).not.toContain('Zeta Gone');
  });
  it('says listings could not be read when the read failed, never that there are none', () => {
    const gone: IpoDataset = { ipos: [], source: 'unavailable', updatedAt: null };
    expect(ipoGrounding(gone)).toMatch(/could not read the stored listings/);
    expect(ipoGrounding(gone)).not.toMatch(/there are no listings|holds no listings/i);
    expect(ipoEvidence(gone, 'any ipos coming up').map((i) => i.text).join(' ')).toMatch(/couldn't be read/);
  });
  it('says nothing from samples: Solo has no stored table, so the grounding and the search are empty', () => {
    const sample: IpoDataset = { ipos: getIpos(), source: 'sample', updatedAt: null };
    expect(ipoGrounding(sample)).toBe('');
    expect(ipoGrounding(null)).toBe('');
    for (const i of getIpos()) expect(ipoEvidence(sample, `${i.companyName} ${i.symbol} ipo`)).toEqual([]);
  });
  it('reaches the search tool for a stored row by name, symbol or a question about listings', async () => {
    read.value = live();
    for (const q of ['Zeta Live', 'ZZLV', 'which ipos are coming up']) {
      const hits = (await executeTool('research_analyst', 'search_evidence', { query: q })) as { id: string; text: string }[];
      expect(hits.some((h) => h.id === 'ipo:ZZLV' && h.text.includes('Finnhub IPO calendar, read 2026-12-16')), q).toBe(true);
    }
  });
  it('does not match parts of words or common words: "the outlook for Nvidia" finds no listing', () => {
    const ipos = [
      row({ symbol: 'ZZAA', company_name: 'The Acquisition Corp for Growth' }),
      row({ symbol: 'ZZBB', company_name: 'Anderson Holdings Inc' }),
      row({ symbol: 'ZZCC', company_name: 'Zeta Live Corp' }),
    ];
    expect(ipoEvidence(live(ipos), 'the outlook for Nvidia')).toEqual([]);
    expect(ipoEvidence(live(ipos), 'what and the price')).toEqual([]);
    expect(ipoEvidence(live(ipos), 'Zeta Live').map((i) => i.id)).toEqual(['ipo:ZZCC']);
    expect(ipoEvidence(live(ipos), 'anderson').map((i) => i.id)).toEqual(['ipo:ZZBB']);
    expect(ipoEvidence(live(ipos), 'and')).toEqual([]);
  });
  it('matches a ticker only as a whole word, short ones included, and needs capitals for an everyday word', () => {
    const ipos = [row({ symbol: 'AB', company_name: 'Alpha Beta Labs' }), row({ symbol: 'NOW', company_name: 'Nowhere Labs' })];
    expect(ipoEvidence(live(ipos), 'how is AB doing').map((i) => i.id)).toEqual(['ipo:AB']);
    expect(ipoEvidence(live(ipos), 'abc')).toEqual([]);
    expect(ipoEvidence(live(ipos), 'is it up now')).toEqual([]);
    expect(ipoEvidence(live(ipos), 'what is NOW').map((i) => i.id)).toEqual(['ipo:NOW']);
  });
  it('lets listings take two slots unless the question is about listings, and still lists them for "any IPOs coming up?"', () => {
    const ipos = ['A1', 'B2', 'C3', 'D4'].map((s) => row({ symbol: `ZZ${s}`, company_name: `Zeta ${s} Labs` }));
    expect(ipoEvidence(live(ipos), 'Zeta Labs')).toHaveLength(2);
    expect(ipoEvidence(live(ipos), 'any IPOs coming up?')).toHaveLength(4);
  });
  it('never returns a sample through the search tool, even when the read is a sample', async () => {
    read.value = { ipos: getIpos(), source: 'sample', updatedAt: null };
    const name = getIpos()[0]!.companyName;
    const hits = (await executeTool('research_analyst', 'search_evidence', { query: `${name} ipo` })) as { id: string; text: string }[];
    expect(hits.some((h) => h.id.startsWith('ipo:') || h.text.includes(name))).toBe(false);
  });
});
