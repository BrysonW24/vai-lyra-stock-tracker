import { companyLine, groupsBySymbol } from '@/lib/group-names';

/**
 * "Company · industry" for each name the scan list knows, for the Emerging Winner list and a name
 * opened. A run records no company name, so the rest show the model's own type.
 */
export function emergingNames(
  signals: ReadonlyArray<{ symbol: string; companyName?: string | null }>,
  tickers: ReadonlyArray<{ symbol: string; companyName?: string | null; category?: string | null }>,
): Record<string, string> {
  const groups = groupsBySymbol(tickers);
  const names: Record<string, string> = {};
  for (const { symbol, companyName } of [...signals, ...tickers]) {
    const line = companyLine(companyName !== symbol ? companyName : null, groups[symbol]);
    if (line && !names[symbol]) names[symbol] = line;
  }
  return names;
}
