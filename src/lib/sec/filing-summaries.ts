/**
 * The stored summary of one SEC filing (table filing_summaries, migration 117), written nightly by
 * workers/filing_summaries on open models: 2 to 6 lines, each with the verbatim passage it came from,
 * kept only when that passage is in the filing and a judge supports it. A filing with no row has no
 * summary, and the screen links to EDGAR as before. Any failure to read (no database, the table not
 * applied yet, a timeout) reads as "no summary", never as an error on the page.
 */
import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import { isAccession } from '@/lib/sec/filing-accession';

export { accessionFromUrl, isAccession } from '@/lib/sec/filing-accession';

export interface SummaryLine {
  text: string;
  quote: string;
}

export interface FilingSummary {
  accession: string;
  symbol: string;
  form: string;
  filed: string;
  edgarUrl: string;
  lines: SummaryLine[];
  writerModel: string;
  judgeModel: string;
  /** False when one model both wrote and checked the lines: the screen must not call that an independent check. */
  judgeIndependent: boolean;
  readAt: string;
  writtenAt: string;
}

const COLUMNS = 'accession,symbol,form,filed,edgar_url,lines,writer_model,judge_model,judge_independent,read_at,written_at';
const READ_MS = 2_500;

/** A stored row as the screen may show it, or null when anything in it is not what the worker writes. */
export function summaryFromRow(row: unknown): FilingSummary | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const lines = Array.isArray(r.lines)
    ? r.lines.flatMap((l) => {
        const line = l as Record<string, unknown> | null;
        const t = text(line?.text);
        const q = text(line?.quote);
        return t && q ? [{ text: t, quote: q }] : [];
      })
    : [];
  const accession = text(r.accession);
  const symbol = text(r.symbol);
  const form = text(r.form);
  const filed = text(r.filed);
  const edgarUrl = text(r.edgar_url);
  const writerModel = text(r.writer_model);
  const judgeModel = text(r.judge_model);
  const readAt = text(r.read_at);
  const writtenAt = text(r.written_at);
  if (!accession || !symbol || !form || !filed || !edgarUrl || !writerModel || !judgeModel || !readAt || !writtenAt) return null;
  if (!edgarUrl.startsWith('https://www.sec.gov/')) return null;
  if (lines.length < 2) return null;
  return {
    accession, symbol, form, filed, edgarUrl, writerModel, judgeModel, readAt, writtenAt,
    lines: lines.slice(0, 6),
    judgeIndependent: r.judge_independent === true && writerModel !== judgeModel,
  };
}

const WORDS_PER_MINUTE = 200;

/** Minutes to read the lines and their passages, at least one. */
export function readMinutes(summary: FilingSummary): number {
  const words = summary.lines.reduce((n, l) => n + `${l.text} ${l.quote}`.split(/\s+/).filter(Boolean).length, 0);
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

/**
 * Who wrote and who checked, said as it happened, one sentence a line: never an independent check that was not one.
 * A model's id ("gpt-oss-120b") means nothing to a reader, so it is named as Ask and the AI Briefing name it. Only
 * where it ran is read from the stored "groq:openai/gpt-oss-120b"; every writer of these is an open model.
 */
export function checkWords(summary: FilingSummary): string[] {
  const writer = summary.writerModel.startsWith('local:') ? "an open-source model running on Lyra's own machine" : 'a free open-source model';
  const written = `AI summary, written from the filing itself by ${writer}.`;
  return summary.judgeIndependent
    ? [written, 'Each line was checked against its passage by a second model.']
    : [written, 'Each line was checked against its passage by the same model.', 'No second model checked it.'];
}

function client() {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

function withTimeout<T>(work: PromiseLike<T>, ms: number): Promise<T> {
  return Promise.race([
    Promise.resolve(work),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

/** One filing's summary, or null (no row, no database, table not applied, too slow). */
export async function readFilingSummary(accession: string): Promise<FilingSummary | null> {
  const supabase = client();
  if (!supabase || !isAccession(accession)) return null;
  try {
    const { data, error } = await withTimeout(supabase.from('filing_summaries').select(COLUMNS).eq('accession', accession).maybeSingle(), READ_MS);
    return error ? null : summaryFromRow(data);
  } catch {
    return null;
  }
}

/** Which of these filings have a summary. An empty set on any failure: every row then links to EDGAR. */
export async function readSummarisedAccessions(accessions: string[]): Promise<Set<string>> {
  const wanted = [...new Set(accessions.filter(isAccession))];
  const supabase = client();
  if (!supabase || !wanted.length) return new Set();
  try {
    const { data, error } = await withTimeout(supabase.from('filing_summaries').select('accession').in('accession', wanted), READ_MS);
    if (error || !Array.isArray(data)) return new Set();
    return new Set(data.map((row) => String((row as { accession: unknown }).accession)));
  } catch {
    return new Set();
  }
}
