import { SKELETON } from '@/components/phone/Figure';
import { readSectorLine, SECTOR_LINES } from '@/lib/market/sector-line';
import { SECTOR_CREDIT, sectorOf } from '@/lib/market/sectors';
import { AheadOrBehindCard, type SectorCredit } from './AheadOrBehindCard';
import { leadSides, type SideInput } from './ahead-or-behind';
import { indexFor } from './how-it-is-doing';
import { readDoing } from './read-doing';

/** What the card's place shows while its closes are read (chart-relative-strength-v3.html, "Loading"). */
export function AheadOrBehindLoading() {
  return (
    <section aria-label="Ahead or behind" aria-busy="true" className="terminal-panel grid gap-[12px] rounded-panel p-[16px]">
      {['h-[44px] w-full', 'h-[14px] w-3/5', 'h-[32px] w-2/5', 'h-[190px] w-full'].map((shape) => (
        <span key={shape} aria-hidden data-skeleton className={`block ${shape} ${SKELETON}`} />
      ))}
    </section>
  );
}

/** Where the stock's sector came from. The licence asks for the credit wherever a sector is shown. */
function creditFor(symbol: string): SectorCredit | null {
  const sector = sectorOf(symbol);
  if (!sector) return null;
  const onAsx = symbol.toUpperCase().endsWith('.AX');
  return sector.from === 'wikipedia' ? { from: 'wikipedia', page: SECTOR_CREDIT.pages[onAsx ? 1 : 0], licence: SECTOR_CREDIT.licenceUrl } : { from: sector.from };
}

/**
 * Is it the stock, or is everything rising? The stock against its sector's fund or index, and against its market's,
 * under How it is doing. The stock and the market are that card's own reads; only the sector's line is asked for here,
 * when the page is opened, and nothing is stored. Left out when the stock's own closes did not come back, which the card
 * above already says, and for a listing with neither a sector nor an index to set it beside.
 */
export async function AheadOrBehind({ symbol }: { symbol: string }) {
  const sector = sectorOf(symbol);
  const index = indexFor(symbol);
  // Five years, as the stock's own read is: a one-year read starts a day after the day a year is measured from.
  const [doing, line] = await Promise.all([readDoing(symbol), sector ? readSectorLine(symbol, '5y').catch(() => null) : null]);
  if (!doing || (!sector && !index)) return null;
  const onAsx = symbol.toUpperCase().endsWith('.AX');
  const lower = sector?.name.toLowerCase();
  const sides: SideInput[] = [
    ...(sector
      ? [{
          id: 'sector' as const,
          tab: onAsx ? `ASX ${lower}` : sector.name,
          against: onAsx ? `the ASX ${lower} index` : `the ${lower} fund`,
          name: line?.label ?? SECTOR_LINES[sector.id][onAsx ? 'asx' : 'us'],
          closes: line,
        }]
      : []),
    ...(index ? [{ id: 'index' as const, tab: index.name, against: `the ${index.name}`, name: index.name, closes: doing.market }] : []),
  ];
  return <AheadOrBehindCard sides={leadSides(symbol, doing.own, sides)} credit={creditFor(symbol)} />;
}
