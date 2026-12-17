/**
 * The More about screen (/tickers/[symbol]/more): which panels exist, and which are open. Open panels
 * are named in the address (?open=figures,insider), so the server draws, and reads data for, only what
 * is open; nothing is open when the screen loads. Pure, so it is tested without a page.
 */
export const MORE_PANELS = ['earnings', 'figures', 'insider', 'research', 'chart', 'prices', 'outcomes'] as const;
export type MorePanel = (typeof MORE_PANELS)[number];

/** The panels the address names, in the screen's own order, each once; unknown words are dropped. */
export function openPanels(param: string | undefined, view?: string): MorePanel[] {
  const named = new Set((param ?? '').split(',').map((word) => word.trim().toLowerCase()));
  // "Full setup" links land with the chart open and every study on.
  if (view === 'setup') named.add('chart');
  return MORE_PANELS.filter((id) => named.has(id));
}

/** The address a row links to: this panel opened if it was shut, shut if it was open. */
export function moreHref(symbol: string, open: readonly MorePanel[], toggle: MorePanel, view?: string): string {
  const next = open.includes(toggle) ? open.filter((id) => id !== toggle) : [...open, toggle];
  const params = new URLSearchParams();
  if (next.length > 0) params.set('open', MORE_PANELS.filter((id) => next.includes(id)).join(','));
  // The full-setup link opens the chart by itself, so shutting the chart ends that view; otherwise it could never be shut.
  const keepView = view && !(toggle === 'chart' && open.includes('chart'));
  if (keepView) params.set('view', view);
  const query = params.toString();
  return `/tickers/${encodeURIComponent(symbol)}/more${query ? `?${query}` : ''}`;
}

/** "One of these did not load." / "Two of these did not load." */
export function didNotLoadHeadline(count: number): string {
  const words = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
  return `${words[count] ?? String(count)} of these did not load.`;
}
