import { describe, expect, it } from 'vitest';
import { accessionFromUrl, isAccession, summaryState } from '@/lib/sec/filing-accession';
import { checkWords, readMinutes, summaryFromRow } from '@/lib/sec/filing-summaries';

const ROW = {
  accession: '0000006951-26-000012',
  symbol: 'AMAT',
  form: '8-K',
  filed: '2026-12-17',
  edgar_url: 'https://www.sec.gov/Archives/edgar/data/6951/000000695126000012/a.htm',
  lines: [
    { text: 'Quarterly revenue was $7.1 billion.', quote: 'Net revenue for the quarter was $7.1 billion.' },
    { text: 'The board approved a buyback.', quote: 'The Board approved a new share repurchase program.' },
  ],
  writer_model: 'groq:openai/gpt-oss-120b',
  judge_model: 'cloudflare:@cf/google/gemma-4-26b-a4b-it',
  judge_independent: true,
  read_at: '2026-12-18T11:50:00Z',
  written_at: '2026-12-18T11:52:00Z',
};

describe('accession numbers', () => {
  it('reads the accession from an EDGAR archive URL', () => {
    expect(accessionFromUrl(ROW.edgar_url)).toBe('0000006951-26-000012');
    expect(accessionFromUrl('https://example.com/a.htm')).toBeNull();
  });
  it('accepts only the SEC shape', () => {
    expect(isAccession('0000006951-26-000012')).toBe(true);
    expect(isAccession('../etc')).toBe(false);
  });
});

describe('summaryFromRow', () => {
  it('maps a stored row', () => {
    const s = summaryFromRow(ROW)!;
    expect(s.lines).toHaveLength(2);
    expect(s.judgeIndependent).toBe(true);
    expect(s.edgarUrl).toBe(ROW.edgar_url);
  });
  it('shows nothing with fewer than two usable lines', () => {
    expect(summaryFromRow({ ...ROW, lines: [ROW.lines[0], { text: '', quote: 'x' }] })).toBeNull();
  });
  it('shows nothing when the link is not SEC', () => {
    expect(summaryFromRow({ ...ROW, edgar_url: 'https://evil.example/a.htm' })).toBeNull();
  });
  it('never calls one model checking itself independent', () => {
    expect(summaryFromRow({ ...ROW, judge_model: ROW.writer_model })!.judgeIndependent).toBe(false);
    expect(summaryFromRow({ ...ROW, judge_independent: false })!.judgeIndependent).toBe(false);
  });
});

describe('the words around the summary', () => {
  it('names a second model only when there was one', () => {
    const independent = checkWords(summaryFromRow(ROW)!);
    expect(independent).toEqual(['AI summary, written from the filing itself by a free open-source model.', 'Each line was checked against its passage by a second model.']);
    const same = checkWords(summaryFromRow({ ...ROW, judge_independent: false })!);
    expect(same.join(' ')).toContain('No second model checked it.');
    expect(same.join(' ')).not.toContain('by a second model');
  });
  it('never prints a model id, and says when the writer ran on Lyra\'s own machine', () => {
    const local = checkWords(summaryFromRow({ ...ROW, writer_model: 'local:gemma-4-12b' })!);
    expect(local[0]).toBe("AI summary, written from the filing itself by an open-source model running on Lyra's own machine.");
    for (const words of [...local, ...checkWords(summaryFromRow(ROW)!)]) expect(words).not.toMatch(/gpt-oss|gemma|groq|cloudflare/i);
  });
  it('gives a read time of at least a minute', () => {
    expect(readMinutes(summaryFromRow(ROW)!)).toBe(1);
  });
});

describe('summaryState', () => {
  const now = Date.parse('2026-12-18T05:00:00Z');
  const acc = '0000006951-26-000012';
  it('is ready when a summary is stored', () => {
    expect(summaryState(acc, '2026-12-01', new Set([acc]), now)).toBe('ready');
  });
  it('is pending inside the nightly window', () => {
    expect(summaryState(acc, '2026-12-17', new Set(), now)).toBe('pending');
    expect(summaryState(null, '2026-12-11', new Set(), now)).toBe('pending');
  });
  it('is never once older than the window', () => {
    expect(summaryState(acc, '2026-12-10', new Set(), now)).toBe('never');
  });
});
