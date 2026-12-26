/**
 * The rows under an answer that names small companies: each with whether Lyra has a score for it, its newest stored
 * contract or insider purchase, and what could go wrong, with the source and day of each. The facts are the ones the
 * model was given for the same question, never read from its words. Pure.
 */
import { dayWords, usdShort } from '@/components/tickers/what-is-new';
import { sourceText } from '@/lib/ai/company-research';
import { priceWords, type PriceWords } from '@/lib/ai/price-words';
import { addedRiskLine, namesCompany, notedRisk, smallCompanies } from '@/lib/ai/small-company-risk';
import type { SourcedReason } from '@/lib/ingestion/sourced-reasons';
import type { ThemeCompany } from '@/lib/world-radar';
import type { SignalRow } from '@/types/scanner';

/** The most rows drawn. A company past these keeps its risk in the answer's words. */
export const MOST_COMPANY_ROWS = 3;

/** What this question's read of stored contracts and insider purchases covered. Null reasons: it did not load. */
export interface StoredReasons {
  of: readonly string[];
  reasons: Record<string, SourcedReason[]> | null;
}

interface SourcedFact {
  fact: string;
  source: string;
}

export interface CompanyRow {
  symbol: string;
  company: string;
  /** From the scan. Null: on the scan with no score yet. Left out: not on the scan, or the scan is not known. */
  score?: number | null;
  /** Its price and the day's move, from the scan. */
  price?: PriceWords;
  /** The day of the close the score is from. Left out when it is not known. */
  scoredDay?: string;
  /** The live scan was read and does not have this company, and neither does the reader's own book with a price. */
  notScanned?: true;
  /** Left out when this question did not read for it. */
  reason?: SourcedFact;
  risk: SourcedFact;
  /** The line of the answer this row says in full: a reader who sees the row is not shown it twice. */
  line?: string;
}

const WHO = { officer: 'An officer', director: 'A director', 'large owner': 'A large owner' } as const;

function reasonFact(reason: SourcedReason): SourcedFact {
  if (reason.kind === 'insider_buy') {
    const amount = usdShort(reason.valueUsd);
    return { fact: `${WHO[reason.role]} bought ${amount ? `${amount} of shares` : 'shares'}`, source: `${reason.dateIs === 'traded' ? 'Bought' : 'Filed'} ${dayWords(reason.date)}, SEC Form 4` };
  }
  const amount = usdShort(reason.amountUsd);
  return {
    fact: `${sourceText(reason.agency, 110) ?? 'A US federal agency'}: ${amount ? `${amount} committed so far` : 'a contract, amount not on the record'}`,
    source: `${reason.dateIs === 'started' ? 'Contract work from' : 'Contract signed'} ${dayWords(reason.date)}, USAspending`,
  };
}

/** A read that failed says so, and one that found nothing says where it looked: neither is ever a plain "none". */
function storedFact(symbol: string, stored: StoredReasons | undefined): SourcedFact | null {
  if (!stored?.of.includes(symbol)) return null;
  if (!stored.reasons) return { fact: 'Contracts and insider purchases could not be read just now', source: 'So there may be some' };
  const newest = [...(stored.reasons[symbol] ?? [])].sort((a, b) => b.date.localeCompare(a.date))[0];
  return newest ? reasonFact(newest) : { fact: 'No recent US contract or insider purchase found', source: "Lyra's stored records, which can miss some" };
}

/** The risk exactly as the answer's added line gives it, or the notes' first two when the answer has no such line. */
function riskOf(company: ThemeCompany, lines: ReadonlySet<string>) {
  const short = notedRisk(company);
  if (!short) return null;
  const given = [short, { ...short, risk: `${company.risks.join('; ')}.` }].find((one) => lines.has(addedRiskLine(one)));
  return { risk: { fact: `Risk: ${(given ?? short).risk}`, source: short.source }, ...(given ? { line: addedRiskLine(given) } : {}) };
}

/** Where a text first names a company, for rows in the order the answer speaks of them. */
function firstNamed(company: ThemeCompany, lines: readonly string[]): number {
  const at = lines.findIndex((line) => namesCompany(company, line));
  const line = lines[at] ?? '';
  const inLine = [line.indexOf(company.symbol), line.toLowerCase().indexOf(company.name.toLowerCase()), line.indexOf(company.name.split(' ')[0]!)].filter((index) => index >= 0);
  return at * 100_000 + Math.min(99_999, ...inLine);
}

interface RowInput {
  /** The answer as it leaves the guard. */
  text: string;
  signals: readonly SignalRow[];
  /** The live scan was read, so a company it lacks is one it does not have. */
  scanKnown: boolean;
  /** Solo's own close, which scores its strong setups in place of the scan. */
  close?: { session: string; strong: ReadonlyArray<{ symbol: string; score: number }>; covered: readonly string[] } | null;
  stored?: StoredReasons;
  /**
   * What the reader holds and watches. A name outside the shared scan can have a price or a score there, from its owner's
   * own read. No price field at all is a book kept on the device, whose prices are not sent here: not known.
   */
  own?: ReadonlyArray<{ symbol: string; currentPrice?: number; signalScore?: number | null }>;
}

const hasFigures = ({ currentPrice, signalScore }: NonNullable<RowInput['own']>[number]) => currentPrice === undefined || currentPrice > 0 || Number.isFinite(signalScore ?? NaN);

export function companyRows({ text, signals, scanKnown, close = null, stored, own = [] }: RowInput): CompanyRow[] {
  const lines = text.split('\n');
  const written = new Set(lines);
  return smallCompanies()
    .filter((company) => namesCompany(company, text))
    .map((company) => ({ company, at: firstNamed(company, lines) }))
    .sort((a, b) => a.at - b.at)
    .flatMap(({ company }): CompanyRow[] => {
      const risk = riskOf(company, written);
      // A small company is never drawn without what could go wrong with it.
      if (!risk) return [];
      const found = signals.find((row) => row.symbol === company.symbol);
      const row = found?.sample ? undefined : found;
      const closed = close?.strong.find((one) => one.symbol === company.symbol);
      const scoredDay = closed ? close?.session : row?.scoredDay;
      const covered = found || close?.covered.includes(company.symbol) || own.some((mine) => mine.symbol === company.symbol && hasFigures(mine));
      const reason = storedFact(company.symbol, stored);
      return [{
        symbol: company.symbol,
        company: company.name,
        ...(closed ? { score: closed.score } : row ? { score: Number.isFinite(row.score) ? row.score : null } : !covered && scanKnown ? { notScanned: true as const } : {}),
        ...(row ? { price: priceWords(row) } : {}),
        ...(scoredDay ? { scoredDay } : {}),
        ...(reason ? { reason } : {}),
        ...risk,
      }];
    })
    .slice(0, MOST_COMPANY_ROWS);
}
