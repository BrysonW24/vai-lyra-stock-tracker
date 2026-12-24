'use client';

import Link from 'next/link';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { DEFAULT_DAY_ZONE, localDayIso, writtenDay } from '@/lib/local-day';
import { todayHere } from '@/lib/today-here';
import { deviceTimezone } from '@/lib/timezone';
import { SourceFavicon } from '@/components/SourceFavicon';
import { DataMark } from '@/components/phone/DataLabel';
import { Action, HeadlineFigure, ICON, Notice, SourceLine, TickerRow } from '@/components/ScreenKit';
import { ChoiceList, OpeningRow, Segmented, Sheet } from '@/components/ScreenKitForms';
import { ArrowUpDown, CalendarX } from 'lucide-react';
import { TableHeading, sortedTableRows, useTableSort } from '@/components/tables/heading';
import {
  compareIpoDates,
  ipoCategoryLabel,
  isSpacUnit,
  ipoStatusClass,
  ipoStatusLabel,
  offerPriceLabel,
  type IpoCompany,
  type IpoCategory,
  type IpoStatus,
} from '@/lib/ipos';
import type { IpoSource } from '@/lib/ipos-live';
import { formatCurrency, formatSignedPercent, formatPercent, toneClass } from '@/lib/format';

interface IpoFace {
  label: string;
  value: string;
  detail: string;
  tone: string;
}

function IpoFaceBlock({ face }: { face: IpoFace }) {
  return (
    <div>
      <p className="md:truncate text-xs uppercase tracking-[0.08em] text-ink-3">{face.label}</p>
      <p className={`mt-0.5 md:truncate font-mono text-sm font-semibold md:text-base ${face.tone}`}>{face.value}</p>
      <p className="mt-0.5 md:truncate text-xs text-ink-3">{face.detail}</p>
    </div>
  );
}

type SortKey = 'valuationUsdM' | 'proceedsUsdM' | 'returnSinceIpoPct' | 'revenueGrowthPct' | 'ipoDate';

/** What the list can be sorted by, as the phone's sheet and the table's menu each name it. */
const SORTS: { value: SortKey; label: string; menu: string }[] = [
  { value: 'ipoDate', label: 'Date', menu: 'Sort: Date' },
  { value: 'valuationUsdM', label: 'Valuation', menu: 'Sort: Valuation' },
  { value: 'proceedsUsdM', label: 'Raised', menu: 'Sort: Raised' },
  { value: 'returnSinceIpoPct', label: 'Return', menu: 'Sort: Return' },
  { value: 'revenueGrowthPct', label: 'Revenue growth', menu: 'Sort: Rev growth' },
];

function billions(usdM: number): string {
  // '-' for unmeasured - the live sync writes placeholder zeros which map to NaN, and
  // '$0.0B' read as a measured raise/valuation (2026-08-14 audit).
  if (!Number.isFinite(usdM)) return '-';
  return `$${(usdM / 1000).toFixed(1)}B`;
}
/** Sum of the known figures only; NaN (shown as '-') when none is known, never a $0.0B made of unknowns. */
function sumKnown(values: number[]): number {
  const known = values.filter((v) => Number.isFinite(v));
  return known.length ? known.reduce((a, b) => a + b, 0) : Number.NaN;
}

interface IpoExplorerProps {
  /** Server-fetched set: live Supabase rows when configured, bundled sample otherwise. */
  ipos: IpoCompany[];
  source: IpoSource;
  updatedAt: string | null;
}

/** A listing opens on its own page, as explore-ipos.html draws "A listing opened". */
const listingHref = (symbol: string) => `/ipos/${encodeURIComponent(symbol)}`;

/** The visible mark on every sample row and tile: no invented figure sits unmarked beside a real company name. */
function ExampleChip() {
  return (
    <span data-example-mark className="inline-flex items-center gap-1 text-xs text-ink-2">
      <DataMark kind="example" />, made-up figures
    </span>
  );
}

function SpacChip() {
  return (
    <span data-spac-mark className="mt-0.5 inline-block rounded border border-line-strong bg-well px-1.5 py-0.5 font-mono text-xs font-medium uppercase tracking-[0.08em] text-ink-3">
      SPAC unit - a blank-cheque shell
    </span>
  );
}

/** Listings shown on a phone before "Show all". */
const PHONE_TOP = 5;

/** "31 Jul", as the render writes a day; the year only when it is not this year. */
const shortDay = (iso: string, thisYear: string) => (iso.slice(0, 4) === thisYear ? writtenDay(iso).replace(/ \d{4}$/, '') : writtenDay(iso));

export function IpoExplorer({ ipos: all, source, updatedAt }: IpoExplorerProps) {
  const [statusFilter, setStatusFilter] = useState<IpoStatus | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<IpoCategory | 'all'>('all');
  const [chosenSort, setSortKey] = useState<SortKey>('ipoDate');
  // A figure is offered to sort by only when a listing holds one: with none, every row ties and the choice means nothing.
  const sorts = useMemo(() => SORTS.filter(({ value }) => value === 'ipoDate' || all.some((i) => Number.isFinite(i[value] ?? Number.NaN))), [all]);
  const sortable = (key: SortKey) => (sorts.some(({ value }) => value === key) ? key : undefined);
  const sortKey = sortable(chosenSort) ?? 'ipoDate';
  const { sort: headingSort, toggle: toggleHeadingSort, clear: clearHeadingSort } = useTableSort<SortKey>();
  const [phoneAll, setPhoneAll] = useState(false);
  // Phone only: the Recent or Upcoming tab, and the Sort sheet. The desktop table and its filters are as they were.
  const [tab, setTab] = useState<'recent' | 'upcoming'>('recent');
  const [sortOpen, setSortOpen] = useState(false);
  // The server cannot know the reader's zone: the first paint (server and client) is Sydney, the device zone replaces it after mount, so the order never hydrates differently.
  const [zone, setZone] = useState(DEFAULT_DAY_ZONE);
  useEffect(() => setZone(deviceTimezone() ?? DEFAULT_DAY_ZONE), []);

  // The sector and the sort apply everywhere; the Status select is a desktop control, so the phone tabs read this before it.
  const sortedAll = useMemo(() => {
    const filtered = all.filter((i) => categoryFilter === 'all' || i.category === categoryFilter);
    // Stable "now" per memo so SSR and hydration sort identically within the pass.
    const now = new Date();
    const sorted = [...filtered].sort((a, b) => {
      if (sortKey === 'ipoDate') return compareIpoDates(a, b, now, zone);
      const av = a[sortKey] ?? Number.NaN;
      const bv = b[sortKey] ?? Number.NaN;
      const aHeld = Number.isFinite(av);
      // Largest first, a listing with no figure last, and equal or missing figures in date order.
      if (aHeld !== Number.isFinite(bv)) return aHeld ? -1 : 1;
      return (aHeld ? bv - av : 0) || compareIpoDates(a, b, now, zone);
    });
    // Real companies first, blank-cheque shells after them, each keeping the chosen order.
    return [...sorted.filter((i) => !isSpacUnit(i)), ...sorted.filter((i) => isSpacUnit(i))];
  }, [all, categoryFilter, sortKey, zone]);
  // Said as it runs. By date the calendar puts what is still to come first (soonest), then what has traded (newest first);
  // for a figure, largest first from the Sort menu. Missing figures and blank-cheque companies always come last.
  const SORT_NAMES: Record<SortKey, string> = { ipoDate: 'date', valuationUsdM: 'valuation', proceedsUsdM: 'amount raised', returnSinceIpoPct: 'return', revenueGrowthPct: 'revenue growth' };
  const LAST = 'Missing figures and blank-cheque companies come last.';
  const said = (...parts: string[]) => parts.join(' ');
  const tableOrderWords = headingSort
    ? said(
        `Sorted by ${SORT_NAMES[headingSort.key]},`,
        headingSort.key === 'ipoDate'
          ? `${headingSort.direction === 'ascending' ? 'earliest' : 'latest'} first.`
          : `${headingSort.direction === 'ascending' ? 'smallest' : 'largest'} first.`,
        LAST,
      )
    : sortKey === 'ipoDate'
      ? said('Upcoming listings first, soonest first,', 'then those that have traded, newest first.', LAST)
      : said(`Sorted by ${SORT_NAMES[sortKey]}, largest first.`, LAST);
  // On a phone the line sits above the Recent / Upcoming tab, so it names the tab that is open.
  const phoneOrderWords = sortKey === 'ipoDate'
    ? said(tab === 'upcoming' ? 'Soonest first.' : 'Newest first.', LAST)
    : said(`${tab === 'upcoming' ? 'Upcoming' : 'Recent'} listings by ${SORT_NAMES[sortKey]}, largest first.`, LAST);
  const rows = useMemo(() => sortedAll.filter((i) => statusFilter === 'all' || i.status === statusFilter), [sortedAll, statusFilter]);
  // Keep blank-cheque shells after companies even when a desktop heading changes the order.
  // The existing selector retains its calendar-aware soonest-first default.
  const displayRows = useMemo(() => {
    if (!headingSort) return rows;
    const value = (ipo: IpoCompany, key: SortKey) => key === 'ipoDate'
      ? /^\d{4}-\d{2}-\d{2}$/.test(ipo.ipoDate) ? ipo.ipoDate : null
      : ipo[key];
    return [
      ...sortedTableRows(rows.filter((ipo) => !isSpacUnit(ipo)), headingSort, value),
      ...sortedTableRows(rows.filter(isSpacUnit), headingSort, value),
    ];
  }, [rows, headingSort]);

  // Listed means trading. A priced deal has its terms set and has not traded, so it waits with Upcoming.
  // A past listing the provider never confirmed is neither Upcoming nor Recent: it waits in its own list, with its words.
  const notConfirmed = useMemo(() => sortedAll.filter((i) => i.status === 'unconfirmed'), [sortedAll]);
  // Recent is the last 90 days; older listings sit behind Show all. They are grouped first (last 90 days, then Earlier),
  // and the chosen sort and blank-cheque shells last keep their order inside each group, so Earlier is one block with nothing recent under it.
  const windowStart = useMemo(() => new Date(Date.parse(`${todayHere(new Date(), zone)}T12:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10), [zone]);
  const phoneRows = useMemo(() => {
    if (tab === 'upcoming') return sortedAll.filter((i) => i.status !== 'recent' && i.status !== 'unconfirmed');
    const traded = sortedAll.filter((i) => i.status === 'recent');
    return [...traded.filter((i) => i.ipoDate >= windowStart), ...traded.filter((i) => i.ipoDate < windowStart)];
  }, [sortedAll, tab, windowStart]);
  const phoneHead = tab === 'recent' ? phoneRows.filter((i) => i.ipoDate >= windowStart) : phoneRows;
  const phoneShown = phoneAll ? phoneRows : phoneHead.slice(0, PHONE_TOP);
  const more = !phoneAll && phoneRows.length > phoneShown.length;
  // "read 13 Dec", as the render writes it; the year only when it is not this year.
  const thisYear = localDayIso(new Date(), zone).slice(0, 4);
  const readDay = updatedAt ? localDayIso(new Date(updatedAt), zone) : null;
  const readWords = readDay ? `Finnhub IPO calendar, read ${shortDay(readDay, thisYear)}` : 'Finnhub IPO calendar';

  // Only sectors that have a deal in this set (row 637): a filter that returns nothing is not a choice.
  const SECTOR_ORDER: IpoCategory[] = ['mega_cap_platform', 'ai_infrastructure', 'semiconductor', 'software', 'cloud_data', 'cybersecurity', 'consumer_internet', 'fintech_tech', 'uncategorised'];
  const present = new Set(all.map((i) => i.category));
  const categories: (IpoCategory | 'all')[] = ['all', ...SECTOR_ORDER.filter((c) => present.has(c))];
  const statuses: (IpoStatus | 'all')[] = ['all', 'recent', 'priced', 'upcoming', 'unconfirmed'];

  // Rotating stat-tile faces - derived once from the full set (3 sides per tile).
  const upcomingIpos = all.filter((i) => i.status === 'upcoming');
  const recentIpos = all.filter((i) => i.status === 'recent');
  const pricedIpos = all.filter((i) => i.status === 'priced');
  // Profit is known only where the filing figures are: Finnhub's calendar carries none, and "not shown" is not "no".
  const profitKnown = all.filter((i) => i.profitable || Number.isFinite(i.netIncomeUsdM ?? Number.NaN));
  const profitableIpos = profitKnown.filter((i) => i.profitable || (i.netIncomeUsdM ?? 0) > 0);
  const sectorCount = new Set(all.map((i) => i.category).filter((c) => c !== 'uncategorised')).size;
  const spacCount = all.filter(isSpacUnit).length;
  const notConfirmedCount = all.filter((i) => i.status === 'unconfirmed').length;
  const trackedDetail = [
    sectorCount === 0 ? 'No sector data yet' : `${sectorCount} ${sectorCount === 1 ? 'sector' : 'sectors'} covered`,
    notConfirmedCount > 0 ? `${notConfirmedCount} more not confirmed` : null,
    spacCount > 0 ? `${spacCount} ${spacCount === 1 ? 'is a SPAC unit' : 'are SPAC units'}` : null,
  ].filter(Boolean).join(' · ');
  // The largest KNOWN valuation; with none known there is no top row, not an arbitrary first one.
  const topIpo = [...all].filter((i) => Number.isFinite(i.valuationUsdM)).sort((a, b) => b.valuationUsdM - a.valuationUsdM)[0];
  const nextUp = [...upcomingIpos].sort((a, b) => a.ipoDate.localeCompare(b.ipoDate))[0];
  const biggestUpcoming = [...upcomingIpos].filter((i) => Number.isFinite(i.valuationUsdM)).sort((a, b) => b.valuationUsdM - a.valuationUsdM)[0];
  const withReturns = all.filter((i) => i.returnSinceIpoPct !== undefined);
  const bestReturn = [...withReturns].sort((a, b) => (b.returnSinceIpoPct ?? 0) - (a.returnSinceIpoPct ?? 0))[0];
  const worstReturn = [...withReturns].sort((a, b) => (a.returnSinceIpoPct ?? 0) - (b.returnSinceIpoPct ?? 0))[0];
  // No raise figure held means no largest raise: never crown the first name in the list.
  const largestRaise = [...all].filter((i) => Number.isFinite(i.proceedsUsdM)).sort((a, b) => b.proceedsUsdM - a.proceedsUsdM)[0];
  const totalRaisedM = sumKnown(all.map((i) => i.proceedsUsdM));
  const raisesKnown = all.filter((i) => Number.isFinite(i.proceedsUsdM)).length;
  const fastestGrowth = [...all]
    .filter((i) => i.revenueGrowthPct !== undefined)
    .sort((a, b) => (b.revenueGrowthPct ?? 0) - (a.revenueGrowthPct ?? 0))[0];
  const top5ValM = sumKnown([...all].filter((i) => Number.isFinite(i.valuationUsdM)).sort((a, b) => b.valuationUsdM - a.valuationUsdM).slice(0, 5).map((i) => i.valuationUsdM));
  const knownVals = all.map((i) => i.valuationUsdM).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const medianValM = knownVals.length ? knownVals[Math.floor(knownVals.length / 2)] : Number.NaN;

  // A face with no figure behind it is null, so it is left out.
  const statTiles: { key: string; faces: (IpoFace | null)[] }[] = [
    {
      key: 'tracked',
      faces: [
        { label: 'Tracked IPOs', value: (all.length - notConfirmedCount).toString(), detail: trackedDetail, tone: 'text-ink' },
        { label: 'Priced', value: pricedIpos.length.toString(), detail: 'Terms set, not trading', tone: 'text-blue-info' },
        { label: 'Top 5 value', value: billions(top5ValM), detail: 'Five largest combined', tone: 'text-ink-title' },
      ],
    },
    {
      key: 'upcoming',
      faces: [
        { label: 'Upcoming', value: upcomingIpos.length.toString(), detail: 'On the runway', tone: 'text-pending' },
        nextUp
          ? { label: 'Next up', value: nextUp.symbol, detail: `IPO ${writtenDay(nextUp.ipoDate)}`, tone: 'text-pending' }
          : null,
        biggestUpcoming
          ? { label: 'Biggest ahead', value: biggestUpcoming.symbol, detail: `${billions(biggestUpcoming.valuationUsdM)} estimated`, tone: 'text-ink' }
          : null,
      ],
    },
    {
      key: 'recent',
      faces: [
        { label: 'Recent', value: recentIpos.length.toString(), detail: 'Traded their debut', tone: 'text-positive' },
        bestReturn
          ? { label: 'Best return', value: bestReturn.symbol, detail: formatSignedPercent(bestReturn.returnSinceIpoPct ?? 0), tone: 'text-positive' }
          : null,
        worstReturn
          ? { label: 'Worst return', value: worstReturn.symbol, detail: formatSignedPercent(worstReturn.returnSinceIpoPct ?? 0), tone: 'text-negative-soft' }
          : null,
      ],
    },
    {
      key: 'valuation',
      faces: [
        { label: 'Top valuation', value: billions(topIpo?.valuationUsdM ?? Number.NaN), detail: topIpo ? topIpo.companyName : '-', tone: 'text-ink' },
        topIpo
          ? { label: 'Who it is', value: topIpo.symbol, detail: ipoCategoryLabel(topIpo.category), tone: 'text-ink-title' }
          : null,
        { label: 'Median size', value: billions(medianValM), detail: 'Middle of the set', tone: 'text-ink-2' },
      ],
    },
    {
      key: 'raised',
      faces: [
        { label: 'Total raised', value: billions(totalRaisedM), detail: 'All tracked deals', tone: 'text-accent' },
        largestRaise
          ? { label: 'Largest raise', value: largestRaise.symbol, detail: billions(largestRaise.proceedsUsdM), tone: 'text-accent' }
          : null,
        { label: 'Average raise', value: billions(raisesKnown ? totalRaisedM / raisesKnown : Number.NaN), detail: 'Per deal', tone: 'text-ink-title' },
      ],
    },
    {
      key: 'profitable',
      faces: [
        profitKnown.length === 0
          ? null
          : { label: 'Profitable', value: profitableIpos.length.toString(), detail: `${Math.round((profitableIpos.length / profitKnown.length) * 100)}% of the ${profitKnown.length} with figures`, tone: 'text-positive' },
        fastestGrowth
          ? { label: 'Top grower', value: fastestGrowth.symbol, detail: `${formatPercent(fastestGrowth.revenueGrowthPct ?? 0)} revenue YoY`, tone: 'text-positive' }
          : null,
        profitKnown.length === 0
          ? null
          : { label: 'Pre-profit', value: (profitKnown.length - profitableIpos.length).toString(), detail: profitKnown.length === all.length ? 'Story stage - mind risk' : `${all.length - profitKnown.length} have no profit figures`, tone: 'text-accent' },
      ],
    },
  ];

  // Only what Lyra holds: a figure it has none of is left out, and so is a box with nothing left in it. A counted zero stays.
  const heldTiles = statTiles.map((tile) => ({ ...tile, faces: tile.faces.filter((face): face is IpoFace => face !== null && face.value !== '-') })).filter((tile) => tile.faces.length > 0);

  return (
    <div className="space-y-3">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-title font-bold leading-tight tracking-[-0.01em] text-ink">New listings</h1>
          {source === 'sample' && all.length > 0 ? <ExampleChip /> : null}
          {source === 'stale' ? <DataMark kind="stale" /> : null}
        </div>
        {/* The render's sub, as the kit's PageHeader sets it; the marks stay beside the title. */}
        <p className="text-sm text-ink-3">Recent and coming listings</p>
      </div>
      {source === 'sample' && (
        <div role="note" className="rounded-panel border border-accent-border/60 bg-accent-tint px-3 py-2.5 text-sm leading-snug text-ink-title">
          <p className="font-semibold">These are example figures, not real listings.</p>
          <p className="mt-0.5 text-[12px] text-ink-2">
            The dates, prices and valuations below are made up to show how this page works. Real company names appear only as examples. Nothing here is a live or confirmed IPO.
          </p>
        </div>
      )}
      {/* Phone: Recent and Upcoming, the figure for the tab, and Sort in a sheet (explore-ipos.html). The table below keeps its own filters. */}
      <div className="hidden space-y-3 max-md:block">
        <Segmented
          label="Listings"
          value={tab}
          onChange={(next) => { setTab(next); setPhoneAll(false); }}
          options={[{ value: 'recent', label: 'Recent' }, { value: 'upcoming', label: 'Upcoming' }]}
        />
        {phoneHead.length > 0 ? (
          <section className="terminal-panel rounded-panel p-4" aria-label={tab === 'upcoming' ? 'Upcoming listings' : 'Recent listings'}>
            <HeadlineFigure
              label={tab === 'upcoming' ? 'On the calendar' : 'Listed in the last 90 days'}
              value={String(phoneHead.length)}
              note={(() => {
                // Only a return Lyra holds counts, and a sample set says its figures are examples.
                const best = tab === 'recent' ? [...phoneHead].filter((i) => Number.isFinite(i.returnSinceIpoPct ?? Number.NaN)).sort((a, b) => (b.returnSinceIpoPct ?? 0) - (a.returnSinceIpoPct ?? 0))[0] : undefined;
                return best ? `Best since listing: ${best.symbol}, ${formatSignedPercent(best.returnSinceIpoPct ?? 0)}${source === 'sample' ? ' (example figures)' : ''}` : undefined;
              })()}
            />
          </section>
        ) : categoryFilter !== 'all' && phoneRows.length === 0 ? (
          <div className="space-y-3">
            <Notice icon={CalendarX} headline="No listings in this sector" lines={['Pick another sector to see more.']} />
            <Action quiet wide onClick={() => setCategoryFilter('all')}>Show all sectors</Action>
          </div>
        ) : (
          <Notice
            icon={CalendarX}
            headline={tab === 'upcoming' ? 'No listings on the calendar' : 'Nothing confirmed as listed in the last 90 days'}
            lines={[tab === 'upcoming' ? 'Nothing is scheduled.' : phoneRows.length > 0 ? 'Older listings are under Show all.' : 'Nothing has listed lately.']}
          />
        )}
      </div>

      <section className="terminal-panel overflow-hidden rounded-panel">
        {/* The table's head. A phone has no method line over its list, as the render draws it: its order words sit in the Sort sheet. */}
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-3 max-md:hidden">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {/* The page's own heading and the phone tabs already say what this is: the card heading is for the table. */}
              <h2 className="text-body font-semibold text-ink max-md:hidden">IPO calendar</h2>
              {/* Mark the table heading too: a crop of its columns must not look like confirmed listings. */}
              {source === 'sample' && all.length > 0 ? <span className="max-md:hidden"><ExampleChip /></span> : null}
              {source === 'stale' ? <DataMark kind="stale" /> : null}
            </div>
            <p className="mt-1 font-mono text-xs text-ink-3">
              <span className="max-md:hidden">{tableOrderWords}</span>
              <span className="max-md:hidden"> Tap a row to open the listing.</span> Research only - not advice.{' '}
              <span className={source === 'stale' || source === 'unavailable' ? 'text-accent' : 'text-ink-3'}>
                {source === 'live'
                  ? `Live calendar${updatedAt ? ` · synced ${updatedAt.slice(0, 10)}` : ''}`
                  : source === 'stale'
                    ? updatedAt
                      ? `Not synced since ${updatedAt.slice(0, 10)} - listings and dates may be out of date`
                      : 'No live listings have synced yet'
                    : source === 'unavailable'
                      ? 'IPO calendar unavailable right now - nothing here is a sample'
                      : 'Sample set - not live listings'}
              </span>
            </p>
          </div>
          {/* h-11 on mobile = the 44px touch floor; a mouse (pointer: fine) on sm+ returns to a dense 28px row; touch keeps 44px. */}
          <div className="ml-auto flex w-full flex-nowrap gap-1 font-mono sm:w-auto">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as IpoStatus | 'all')} className="max-md:hidden h-11 min-w-0 flex-1 rounded-cell border border-line-strong bg-panel px-1.5 text-xs text-ink-title outline-none sm:[@media(pointer:fine)]:h-7 sm:flex-none">
              {statuses.map((s) => <option key={s} value={s}>{s === 'all' ? 'All status' : ipoStatusLabel(s)}</option>)}
            </select>
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value as IpoCategory | 'all')} className="max-md:hidden h-11 min-w-0 flex-1 rounded-cell border border-line-strong bg-panel px-1.5 text-xs text-ink-title outline-none sm:[@media(pointer:fine)]:h-7 sm:flex-none">
              {categories.map((c) => <option key={c} value={c}>{c === 'all' ? 'All sectors' : ipoCategoryLabel(c)}</option>)}
            </select>
            <select value={sortKey} onChange={(e) => { setSortKey(e.target.value as SortKey); clearHeadingSort(); }} className="max-md:hidden h-11 min-w-0 flex-1 rounded-cell border border-line-strong bg-panel px-1.5 text-xs text-ink-title outline-none sm:[@media(pointer:fine)]:h-7 sm:flex-none">
              {/* Live-synced rows can carry no valuation, raise, growth or return: offering a sort when every value is
                  missing produced an arbitrary order dressed as a ranking (2026-08-11 audit). */}
              {sorts.map(({ value, menu }) => <option key={value} value={value}>{menu}</option>)}
            </select>
          </div>
        </div>

        {/* Desktop table. Row 497: it was at least 1040px, so at 768 (a 721px box) Return and everything after it
            sat behind a sideways scroll. Below xl, Revenue, Growth, Profit and Sector are left to each company's
            detail (a row opens it) and the table fits its box; from xl, with room, all eleven show. */}
        <p className="hidden px-3 pb-2 text-xs text-ink-3 md:block xl:hidden">Revenue, growth, profit and sector are in each company&apos;s detail - select a row.</p>

        {/* Said once, so a wall of dashes is not a wall of questions: a dash is "no figure", never zero. */}
        <p data-testid="dash-note" className="border-b border-line px-3 py-2 text-xs text-ink-3 max-md:hidden">
          A dash (-) means Lyra has no figure for it yet. It is not zero.
        </p>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs" data-ipo-table>
            <thead className="bg-chrome font-mono uppercase text-ink-3">
              <tr>
                <TableHeading label="Company" help="Company name; SPAC units stay after operating companies." className="px-2 py-2 xl:px-2" />
                <TableHeading label="IPO Date" help="Scheduled or actual IPO date; missing dates sort last." className="px-2 py-2 xl:px-2" sortKey="ipoDate" sort={headingSort} onSort={(key) => { setSortKey(key); toggleHeadingSort(key); }} />
                <TableHeading label="Status" help="Upcoming, priced or recently traded status." className="px-2 py-2 xl:px-2" />
                <TableHeading label="Offer" help="Offer price when known; not a current market price." className="px-2 py-2 xl:px-2" />
                <TableHeading label="Raised" help="Known proceeds in US dollars; missing figures sort last." className="px-2 py-2 xl:px-2" sortKey={sortable('proceedsUsdM')} sort={headingSort} onSort={(key) => { setSortKey(key); toggleHeadingSort(key); }} />
                <TableHeading label="Valuation" help="Known valuation in US dollars; missing figures sort last." className="px-2 py-2 xl:px-2" sortKey={sortable('valuationUsdM')} sort={headingSort} onSort={(key) => { setSortKey(key); toggleHeadingSort(key); }} />
                <TableHeading label="Return" help="Since-IPO return when tracked; missing figures sort last." className="px-2 py-2 xl:px-2" sortKey={sortable('returnSinceIpoPct')} sort={headingSort} onSort={(key) => { setSortKey(key); toggleHeadingSort(key); }} />
                <TableHeading label="Revenue" help="Reported revenue, when available." className="hidden px-2 py-2 xl:px-2 xl:table-cell" />
                <TableHeading label="Growth" help="Reported revenue growth, when available; missing values sort last." className="hidden px-2 py-2 xl:px-2 xl:table-cell" sortKey={sortable('revenueGrowthPct')} sort={headingSort} onSort={(key) => { setSortKey(key); toggleHeadingSort(key); }} />
                <TableHeading label="Profit" help="Reported profitability, when known." className="hidden px-2 py-2 xl:px-2 xl:table-cell" />
                <TableHeading label="Sector" help="Reported company sector." className="hidden px-2 py-2 xl:px-2 xl:table-cell" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {displayRows.map((ipo) => (
                <tr
                  key={ipo.symbol}
                  className="cursor-pointer font-mono text-ink-title hover:bg-line/30"
                  // The name is the row's link; a click anywhere else on the row follows it too.
                  onClick={(event) => {
                    if ((event.target as Element).closest('a')) return;
                    event.currentTarget.querySelector('a')?.click();
                  }}
                >
                  <td className="px-2 py-2 xl:px-2">
                    <div className="flex items-center gap-2">
                      <SourceFavicon domain={ipo.domain} sourceName={ipo.companyName} />
                      <div className="min-w-0">
                        <Link href={listingHref(ipo.symbol)} prefetch={false} className="block break-words font-semibold text-ink hover:underline">{ipo.companyName}</Link>
                        <p className="text-xs text-ink-3">{ipo.symbol}</p>
                        {isSpacUnit(ipo) && <SpacChip />}
                        {source === 'sample' && <ExampleChip />}
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2 xl:px-2">{ipo.status === 'unconfirmed' ? `Expected ${writtenDay(ipo.ipoDate)}, not confirmed` : writtenDay(ipo.ipoDate)}</td>
                  <td className="px-2 py-2 xl:px-2"><span className={`rounded-full border px-2 py-0.5 text-xs uppercase tracking-[0.1em] ${ipoStatusClass(ipo.status)}`}>{ipoStatusLabel(ipo.status)}</span></td>
                  <td className="px-2 py-2 xl:px-2">{offerPriceLabel(ipo, formatCurrency)}</td>
                  <td className="px-2 py-2 xl:px-2">{billions(ipo.proceedsUsdM)}</td>
                  <td className="px-2 py-2 font-semibold text-ink">{billions(ipo.valuationUsdM)}</td>
                  <td className={`px-2 py-2 xl:px-2 ${toneClass(ipo.returnSinceIpoPct ?? 0)}`}>{ipo.returnSinceIpoPct !== undefined ? formatSignedPercent(ipo.returnSinceIpoPct) : '-'}</td>
                  <td className="hidden px-2 py-2 xl:px-2 xl:table-cell">{ipo.revenueTtmUsdM ? billions(ipo.revenueTtmUsdM) : '-'}</td>
                  <td className={`hidden px-2 py-2 xl:px-2 xl:table-cell ${toneClass(ipo.revenueGrowthPct ?? 0)}`}>{ipo.revenueGrowthPct !== undefined ? formatPercent(ipo.revenueGrowthPct) : '-'}</td>
                  <td className={`hidden px-2 py-2 xl:px-2 xl:table-cell ${ipo.profitable ? 'text-positive' : 'text-ink-3'}`}>{ipo.profitable ? '●' : Number.isFinite(ipo.netIncomeUsdM ?? Number.NaN) ? '○' : '-'}</td>
                  <td className="hidden px-2 py-2 xl:px-2 text-ink-2 xl:table-cell">{ipoCategoryLabel(ipo.category)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Phone rows, as explore-ipos.html draws one: the ticker over the company and its sector, the move since listing over the day.
            The status, the raise and the value are on the listing's own page, one tap down. */}
        <ul aria-label="Listing rows" className="px-4 md:hidden">
          {phoneShown.map((ipo, at) => {
            // Only a return Lyra holds is a figure; with none the day stands alone, never a dash or a zero.
            const move = Number.isFinite(ipo.returnSinceIpoPct ?? Number.NaN) ? (ipo.returnSinceIpoPct as number) : null;
            const day = shortDay(ipo.ipoDate, thisYear);
            const sector = ipo.category === 'uncategorised' ? null : ipoCategoryLabel(ipo.category);
            const marks = isSpacUnit(ipo) || source === 'sample';
            return (
              <Fragment key={ipo.symbol}>
                {/* After Show all, the listings older than the 90 days above sit under their own heading, so the count at the top matches what is under it. */}
                {tab === 'recent' && phoneAll && ipo.ipoDate < windowStart && (at === 0 || phoneShown[at - 1]!.ipoDate >= windowStart) && (
                  <li className="pt-3 text-xs font-semibold uppercase tracking-[0.12em] text-ink-3">Earlier</li>
                )}
                <TickerRow
                  symbol={ipo.symbol}
                  company={[ipo.companyName, sector].filter(Boolean).join(' · ')}
                  value={move === null ? undefined : formatSignedPercent(move)}
                  tone={move === null || move === 0 ? 'flat' : move > 0 ? 'up' : 'down'}
                  sub={ipo.status === 'recent' ? `Listed ${day}` : ipo.status === 'priced' ? `Priced, expected ${day}` : `Expected ${day}`}
                  href={listingHref(ipo.symbol)}
                  prefetch={false}
                  note={marks ? (
                    <span className="mt-0.5 flex flex-wrap items-center gap-1">
                      {isSpacUnit(ipo) && <SpacChip />}
                      {source === 'sample' && <ExampleChip />}
                    </span>
                  ) : undefined}
                />
              </Fragment>
            );
          })}
        </ul>
        {/* Past listing days the calendar never confirmed: not in the render's list, so they wait behind one row that opens. */}
        {tab === 'recent' && notConfirmed.length > 0 && (
          <ul className="hidden border-t border-line px-3 max-md:block" aria-label="Not confirmed listings">
            <OpeningRow name="Not confirmed" second={`${notConfirmed.length} past ${notConfirmed.length === 1 ? 'listing' : 'listings'} the calendar has not confirmed`}>
              <div className="divide-y divide-line">
                {notConfirmed.map((ipo) => (
                  <Link key={ipo.symbol} href={listingHref(ipo.symbol)} prefetch={false} className="block min-h-11 w-full py-3 text-left">
                    <p className="font-mono font-semibold text-ink">{ipo.companyName}</p>
                    <p className="font-mono text-xs text-ink-3">{ipo.symbol} · Expected {writtenDay(ipo.ipoDate)}, not confirmed</p>
                  </Link>
                ))}
              </div>
            </OpeningRow>
          </ul>
        )}

        {/* Honest empty-column note: on live deploys the sync doesn't compute
            return columns yet, so every Return cell is a dash. Say why, once, instead of
            leaving a wall of unexplained dashes (2026-08-11 audit). */}
        {withReturns.length === 0 && rows.length > 0 && (
          <p className="border-t border-line px-3 py-2 text-xs text-ink-3 max-md:hidden">
            Returns not tracked live yet - the listings sync does not compute first-day or since-IPO returns, so the Return column stays empty rather than showing an invented number.
          </p>
        )}
      </section>

      {/* Phone foot, as the render draws it: Sort and Show all side by side under the list. */}
      <div className={more ? 'hidden grid-cols-2 gap-2 max-md:grid' : 'hidden max-md:block'}>
        <Action quiet wide onClick={() => setSortOpen(true)}>
          <ArrowUpDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0" />
          {categoryFilter === 'all' ? 'Sort' : `Sort, ${ipoCategoryLabel(categoryFilter)} only`}
        </Action>
        {more ? (
          <Action quiet wide onClick={() => setPhoneAll(true)}>
            Show all {phoneRows.length}
          </Action>
        ) : null}
      </div>
      <Sheet open={sortOpen} title="Sort and sector" onClose={() => setSortOpen(false)}>
        <ChoiceList
          label="Sort by"
          mark="check"
          value={sortKey}
          onChange={(next) => { setSortKey(next as SortKey); clearHeadingSort(); setSortOpen(false); }}
          choices={sorts.map(({ value, label }) => ({ value, label }))}
        />
        {/* The order the list runs in, naming the open tab: the line that sat over the phone's list, one tap deeper. */}
        <p data-order-words className="pt-2 text-xs text-ink-3">{phoneOrderWords}</p>
        {withReturns.length === 0 && all.length > 0 ? <p className="pt-1 text-xs text-ink-3">Returns since listing are not tracked yet, so there is no return to sort by.</p> : null}
        {/* The sector filter lives here on a phone, in the same sheet, instead of a second native menu in the list header. */}
        <p className="pb-1 pt-3 text-xs uppercase tracking-[0.1em] text-ink-3">Sector</p>
        <ChoiceList
          label="Sector"
          mark="check"
          value={categoryFilter}
          onChange={(next) => { setCategoryFilter(next as IpoCategory | 'all'); setSortOpen(false); }}
          choices={categories.map((c) => ({ value: c, label: c === 'all' ? 'All sectors' : ipoCategoryLabel(c) }))}
        />
      </Sheet>

      {/* The render keeps one figure card on top and puts the rest behind a Summary row; it sits under the list. */}
      <details className="terminal-panel rounded-panel px-3 open:pb-3">
        <summary className="min-h-12 cursor-pointer py-3 text-body font-semibold text-ink">
          {source === 'sample' ? 'Example figures' : 'Listing summary'} · {all.length} {all.length === 1 ? 'company' : 'companies'}
        </summary>
        {/* Every figure stands still: the render draws no rolling tile, and a phone had no way to hold one. */}
        {/* Two across on a phone, so a figure and its label are never cut. */}
        <section className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-6">
          {heldTiles.map((tile) => (
            <div className="terminal-panel space-y-[12px] rounded-panel p-2" key={tile.key}>
              {source === 'sample' && <ExampleChip />}
              {tile.faces.map((face) => <IpoFaceBlock key={face.label} face={face} />)}
            </div>
          ))}
        </section>
      </details>

      {/* The render's foot line: the calendar and the day Lyra read it, in the reader's zone. A sample set has none: its notice says what it is. */}
      {source !== 'sample' ? <SourceLine words={readWords} /> : null}

    </div>
  );
}
