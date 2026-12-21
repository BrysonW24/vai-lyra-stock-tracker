import { readerSymbols } from '@/lib/ai/prompts/chat';
import type { SignalRow } from '@/types/scanner';

/** The most names one question is given scan rows for. */
const ASKED_NAMES = 5;

const LEGAL_WORDS = /[,.]|\b(?:inc|corp|corporation|ltd|limited|plc|co|holdings|group|class [a-z])\b/gi;
const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join(' ');

/** True when `text` has the company's name in it, without its legal words: "Nvidia" for "NVIDIA Corporation". */
function saysCompany(text: string, company: string): boolean {
  const name = words(company.replace(LEGAL_WORDS, ' '));
  return name.length > 3 && ` ${words(text)} `.includes(` ${name} `);
}

/**
 * The scanned names a question is about: the ones the reader wrote, by ticker or company, then the one whose
 * page Ask was opened from. Ask is given each one's own scan row (buildGrounding, `asked`).
 */
export function askedNames(signals: readonly Pick<SignalRow, 'symbol' | 'companyName'>[], typed: string, screen: string | null): string[] {
  const tickers = readerSymbols({ conversation: [{ role: 'user', content: typed }] });
  const open = /^\/tickers\/([A-Za-z0-9.-]{1,12})$/.exec(screen ?? '')?.[1]?.toUpperCase();
  const said = signals.filter((s) => tickers.has(s.symbol.split('.')[0]!) || saysCompany(typed, s.companyName));
  return [...new Set([...said, ...signals.filter((s) => s.symbol === open)].map((s) => s.symbol))].slice(0, ASKED_NAMES);
}
