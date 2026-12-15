/**
 * The worker's industry groups (GROUP_NAMES in workers/stock_scanner/daily_read.py), capitalised for
 * a row: "Skyworks Solutions · Semiconductors". One table for every screen: Updates, Watchlist and
 * Portfolio all read it here.
 */
const GROUP_NAMES: Record<string, string> = {
  semiconductor: 'Semiconductors',
  software: 'Software',
  consumer_internet: 'Consumer internet',
  cybersecurity: 'Cybersecurity',
  ai_infrastructure: 'AI infrastructure',
  cloud_data: 'Cloud and data',
  enterprise_software: 'Enterprise software',
  mega_cap_platform: 'Mega-cap platforms',
  fintech_tech: 'Fintech',
};

/** A group's name for a row; a key the table does not hold is written out with spaces. */
export const groupName = (category: string) => GROUP_NAMES[category] ?? category.replace(/_/g, ' ');

/** The group's name only when it is one of the worker's groups: never a guess, a sector or a placeholder. */
export const knownGroupName = (category: string | null | undefined): string | null => (category ? (GROUP_NAMES[category] ?? null) : null);

/** Each listed name's group, for the names whose category is one of the worker's groups. */
export function groupsBySymbol(tickers: ReadonlyArray<{ symbol: string; category?: string | null }>): Record<string, string> {
  const groups: Record<string, string> = {};
  for (const ticker of tickers) {
    const group = knownGroupName(ticker.category);
    if (group) groups[ticker.symbol] = group;
  }
  return groups;
}

/** A row's second line: the company, then its group where one is known. */
export function companyLine(company: string | null | undefined, group: string | null | undefined): string | undefined {
  return [company, group].filter((part): part is string => Boolean(part)).join(' · ') || undefined;
}
