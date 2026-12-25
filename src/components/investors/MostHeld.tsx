import { HeadlineFigure } from '@/components/ScreenKit';

export type SharedName = { symbol: string; count: number };

/**
 * The name the most tracked managers hold, from the list already counted for "Held by several": the names tied at
 * the top count, in the list's own order. Null when no name is held by two managers, so nothing leads the page.
 */
export function mostHeld(shared: SharedName[]): { symbols: string[]; count: number } | null {
  const top = shared.reduce((most, name) => Math.max(most, name.count), 0);
  if (top < 2) return null;
  return { symbols: shared.filter((name) => name.count === top).map((name) => name.symbol), count: top };
}

/**
 * The finding that leads Well-known investors (v3 review, money screens, 5): the name held by the most tracked
 * managers, out of how many, for which quarter. It is the top of the "Held by several" list, which was one tap away.
 * The symbol and its count are one run of text, so each is still found once in the list below. The section's own
 * name leaves out the word managers, so a browser test that asks for the Managers list cannot find this card.
 */
export function MostHeld({ shared, managers, holdingsRead, quarter }: {
  shared: SharedName[];
  /** Managers whose filing for this quarter listed positions: the "of" in the count. */
  managers: number;
  /** How many of each manager's largest holdings are read. */
  holdingsRead: number;
  /** The quarter's end, already written out ("30 September 2026"), or null. */
  quarter: string | null;
}) {
  const most = mostHeld(shared);
  if (!most) return null;
  const who = most.symbols.length === 1 ? most.symbols[0] : `${most.symbols.length} names`;
  return (
    <section data-most-held aria-label="Most widely held name" className="terminal-panel rounded-panel p-4">
      <HeadlineFigure
        label="Held by the most managers"
        value={`${who} · ${most.count} of ${managers}`}
        note={`Among each manager's ${holdingsRead} largest holdings${quarter ? `, quarter to ${quarter}` : ''}`}
      />
    </section>
  );
}
