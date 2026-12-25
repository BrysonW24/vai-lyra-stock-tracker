/**
 * The short name of an index whose own name is too long for a narrow place: a column of the Telegram pulse table, a
 * Markets tile on Home. One list, so the same index is called the same thing wherever it is cut short. A place with
 * room writes the whole name.
 */
export const SHORT_INDEX_NAME: Readonly<Record<string, string>> = {
  '^STOXX': 'STOXX 600',
  '^STOXX50E': 'Euro Stoxx',
  '000001.SS': 'Shanghai',
  '^SOX': 'US chips',
  '^AXIJ': 'ASX tech',
  '^STI': 'Singapore',
};

/** The same indexes by the name the board gives them, for a row that was stored before it carried its symbol. */
const SYMBOL_OF_NAME: Readonly<Record<string, string>> = {
  'STOXX Europe 600': '^STOXX',
  'Euro Stoxx 50': '^STOXX50E',
  'Shanghai Composite': '000001.SS',
  'US semiconductors (SOX)': '^SOX',
  'ASX 200 tech': '^AXIJ',
  'Straits Times': '^STI',
};

/** An index's short name where it has one, else `name` as given. `symbol` may be missing; the name then finds it. */
export function shortIndexName(symbol: string | null | undefined, name: string): string {
  return SHORT_INDEX_NAME[symbol ?? SYMBOL_OF_NAME[name] ?? ''] ?? name;
}
