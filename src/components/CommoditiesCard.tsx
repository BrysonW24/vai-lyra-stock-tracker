'use client';

import { useState } from 'react';
import { Flame, Gem, Zap } from 'lucide-react';
import { Chips } from '@/components/ScreenKitForms';
import { Action, GroupLabel, HeadlineFigure, ListCard, Notice, PlainRow, SourceLine, TickerRow } from '@/components/ScreenKit';
import { TryAgain } from '@/components/TryAgain';
import { BiggestMove } from '@/components/commodities/BiggestMove';
import { COMMODITIES, commoditySlug, IMF_PRICES_URL, MONTHLY_SERIES, type Commodity } from '@/lib/commodities';
import { formatSessionDay, formatSharePrice, formatSignedPercent, formatWholeMoney } from '@/lib/format';
import { periodLabel } from '@/lib/economy/period';
import type { CommodityPrice } from '@/lib/world/commodity-prices';
import type { MonthlyPrice, MonthlyPrices } from '@/lib/world/monthly-prices';

/**
 * Commodities as explore-commodities.html draws it: what is tracked, chips to narrow the list, and one
 * row a material that leads with its price and the day's move and opens the material's own page.
 * A price is the last recorded close of the material's future. A material with no future shows the IMF's
 * average for a month, named as one and with no day's move; one with neither shows no figure, and with none at all the page carries "Sample commentary. No prices yet.".
 */

const groups = ['All', 'AI build-out', 'Metals', 'Energy'] as const;
const energy = new Set(['Crude oil', 'Natural gas', 'Uranium']);
const linked = COMMODITIES.filter((material) => material.ai).length;
/** The render's five lead the list; the rest keep the catalogue's order. */
const LEADS = ['Copper', 'Gold', 'Uranium', 'Natural gas', 'Lithium'];
const place = (name: string) => (LEADS.includes(name) ? LEADS.indexOf(name) : LEADS.length);
const LISTED = [...COMMODITIES].sort((a, b) => place(a.name) - place(b.name));
/** One drawing a kind, as the render: a bolt for uranium, a flame for oil and gas, a stone for the rest. */
const iconOf = (name: string) => (name === 'Uranium' ? Zap : energy.has(name) ? Flame : Gem);
/** The render shows five rows, then "Show all". */
const FIRST = 5;

/** Whole dollars from a thousand up, cents under it: "US$4,512", "US$58.12". */
export const commodityPrice = (price: number) => (price >= 1000 ? formatWholeMoney(price, 'USD') : formatSharePrice(price, 'USD'));
const toneOf = (pct: number | null) => (pct === null || pct === 0 ? 'flat' : pct > 0 ? 'up' : 'down');
/** The newest close among the prices shown, for the source line. */
const newestSession = (prices: Record<string, CommodityPrice>) =>
  Object.values(prices)
    .map((price) => price.session)
    .sort()
    .pop();

/** "November", for a month written "2026-11". */
const monthName = (month: string) => periodLabel(month).split(' ')[0]!;
/** The IMF's month before the one priced, for "+1.4% on October". */
const monthBefore = (month: string) => {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return monthName(number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`);
};
/** "per pound", or "per tonne of lithium metal" where the price is for one form of the material. */
const unitOf = (average: MonthlyPrice) => `per ${average.per}${average.product ? ` of ${average.product}` : ''}`;
const monthlyOf = (read?: MonthlyPrices): Record<string, MonthlyPrice> => (read?.status === 'ok' ? read.prices : {});

/** Names the monthly dataset and links it, wherever its figures are shown. */
function MonthlySource({ label }: { label: string }) {
  return (
    <p className="text-xs leading-relaxed text-ink-3">
      {label}:{' '}
      <a href={IMF_PRICES_URL} target="_blank" rel="noopener noreferrer" className="inline-block py-[calc((44px-1lh)/2)] -my-[calc((44px-1lh)/2)] text-blue-info underline underline-offset-2 hover:text-ink">
        International Monetary Fund, Primary Commodity Prices
      </a>
    </p>
  );
}

/** The render's third frame: one red notice, Try again, and nothing that could be out of date. */
export function CommoditiesFailed() {
  return (
    <section className="space-y-[12px]">
      <Notice kind="trouble" headline="This page did not load." lines={['Nothing is shown rather than something out of date.']} />
      <TryAgain />
      <SourceLine words="Prices come from Lyra's own record of each close" />
    </section>
  );
}

export function CommoditiesCard({ prices = {}, monthly }: { prices?: Record<string, CommodityPrice>; monthly?: MonthlyPrices }) {
  const averages = monthlyOf(monthly);
  const [group, setGroup] = useState<(typeof groups)[number]>('All');
  const [all, setAll] = useState(false);
  const materials = LISTED.filter((item) => {
    if (group === 'All') return true;
    if (group === 'AI build-out') return item.ai;
    return group === 'Energy' ? energy.has(item.name) : !energy.has(item.name);
  });
  const shown = all ? materials : materials.slice(0, FIRST);
  const priced = COMMODITIES.filter((material) => prices[material.name] ?? averages[material.name]).length;
  const session = newestSession(prices);
  return (
    <section className="space-y-[12px]">
      {/* The finding leads; the notice that says whose prices they are follows it. Nothing is drawn with no move. */}
      <BiggestMove names={LISTED.map((material) => material.name)} prices={prices} />
      <Notice
        kind="caution"
        headline="Sample commentary."
        lines={[
          ...(priced === 0 ? ['No prices yet.'] : priced < COMMODITIES.length ? [`Prices for ${priced} of ${COMMODITIES.length} so far.`] : []),
          // Each sentence is its own part, so each takes its own line.
          ...(session ? [`Futures prices are Yahoo Finance's, in US dollars, at the close ${formatSessionDay(session)}.`] : []),
          ...(Object.keys(averages).length > 0 ? ['Monthly averages are in US dollars.'] : []),
          ...(monthly?.status === 'failed' ? ['Monthly averages did not load.'] : []),
        ]}
      />
      <div className="terminal-panel rounded-panel p-[16px]">
        <HeadlineFigure label="Tracked" value={String(COMMODITIES.length)} note={`${linked} tied to the AI build-out`} />
      </div>
      <Chips
        label="Materials"
        oneRow
        value={group}
        onChange={setGroup}
        options={groups.map((value) => ({ value, label: value === 'All' ? `All ${COMMODITIES.length}` : value }))}
      />
      <ListCard label="Materials">
        {shown.map((c) => {
          const price = prices[c.name];
          const average = price ? undefined : averages[c.name];
          return (
            <PlainRow
              key={c.name}
              // Research's tile colour, as on the Explore menu: a tile's colour is its group.
              icon={iconOf(c.name)}
              group="research"
              name={c.name}
              // The unit, then the month of an average. The notice gives the newest close; a price from an earlier one says so itself.
              second={[
                c.from,
                price ? `per ${price.per}` : average ? `${monthName(average.month)} average, ${unitOf(average)}` : '',
                price && price.session !== session ? `Close ${formatSessionDay(price.session)}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
              value={price ? [commodityPrice(price.price), price.dayPct === null ? '' : formatSignedPercent(price.dayPct)].filter(Boolean).join(' ') : average ? commodityPrice(average.price) : undefined}
              tone={price ? toneOf(price.dayPct) : 'flat'}
              href={`/commodities/${commoditySlug(c.name)}`}
            />
          );
        })}
      </ListCard>
      {materials.length > FIRST && !all ? (
        <Action quiet wide onClick={() => setAll(true)}>
          {`Show all ${materials.length}`}
        </Action>
      ) : null}
      {Object.keys(averages).length > 0 ? <MonthlySource label="Monthly averages" /> : null}
      {/* The render's own last line. The day of the prices is said once, in the notice above the list. */}
      <SourceLine words="Source countries are reference data" />
    </section>
  );
}

/** A scanned company on a supply-chain link that uses the material: the row leads with its price and move. */
export interface ExposedRow {
  symbol: string;
  /** "Fluence Energy · Grid storage and batteries" */
  company: string;
  price: string;
  /** The day's move, written out ("+1.2%"). Absent when it was not read: never "+0.0%". */
  move?: string;
  tone: 'up' | 'down' | 'flat';
}

/**
 * A commodity opened, as the render's second frame: its price where there is one, the line of
 * commentary, and the scanned companies that sit on a supply-chain link using it.
 */
export function CommodityOpened({
  commodity,
  price,
  monthly,
  companies,
  pricedBy,
  scanUnread = false,
}: {
  commodity: Commodity;
  price?: CommodityPrice;
  /** The monthly averages, for a material with no recorded close. */
  monthly?: MonthlyPrices;
  companies: ExposedRow[];
  /** Whose prices the companies' are; left out for example rows. */
  pricedBy?: string;
  /** The scan could not be read, so which companies are scanned is not known: say so, never "none". */
  scanUnread?: boolean;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? companies : companies.slice(0, FIRST);
  const average = price ? undefined : monthlyOf(monthly)[commodity.name];
  const unread = !price && monthly?.status === 'failed' && commodity.name in MONTHLY_SERIES;
  return (
    <section className="space-y-[12px]">
      <Notice kind="caution" headline="Sample commentary." lines={[price ? 'The price is a recorded close.' : average ? 'The price is an average for the month.' : unread ? 'The monthly price did not load.' : 'No price yet.']} />
      {price ? (
        <div className="terminal-panel rounded-panel p-[16px]">
          <HeadlineFigure
            label={`Price per ${price.per}`}
            value={commodityPrice(price.price)}
            // The move is against the recorded close before, which is the day before only when no day was missed.
            change={price.dayPct === null ? undefined : `${formatSignedPercent(price.dayPct)} since the close before`}
            tone={toneOf(price.dayPct)}
            note={`Yahoo Finance futures, US dollars · At the close ${formatSessionDay(price.session)}`}
          />
        </div>
      ) : average ? (
        <div className="terminal-panel rounded-panel p-[16px]">
          <HeadlineFigure
            label={`Price ${unitOf(average)}`}
            value={commodityPrice(average.price)}
            change={average.monthPct === null ? undefined : `${formatSignedPercent(average.monthPct)} on ${monthBefore(average.month)}`}
            tone={toneOf(average.monthPct)}
            note={`US dollars · Average for ${periodLabel(average.month)}`}
          />
          <div className="mt-[4px]">
            <MonthlySource label="Source" />
          </div>
        </div>
      ) : null}
      <div className="terminal-panel rounded-panel p-[16px]">
        <p className="text-[16px] font-semibold leading-6 text-ink">{commodity.note}</p>
        {commodity.ai ? <p className="mt-[4px] text-sub text-ink-2">Tied to the AI build-out.</p> : null}
      </div>
      {scanUnread ? <Notice headline="Scanned companies did not load." lines={['Try again in a minute.']} /> : null}
      {companies.length > 0 ? (
        <>
          <GroupLabel>Scanned companies exposed</GroupLabel>
          <ListCard label="Scanned companies exposed">
            {shown.map((row) => (
              <TickerRow key={row.symbol} symbol={row.symbol} company={row.company} value={row.price} sub={row.move} tone={row.tone} href={`/tickers/${row.symbol}`} prefetch={false} />
            ))}
          </ListCard>
          {companies.length > FIRST && !all ? (
            <Action quiet wide onClick={() => setAll(true)}>
              {`Show all ${companies.length}`}
            </Action>
          ) : null}
        </>
      ) : null}
      <SourceLine words={companies.length > 0 ? `Companies come from Lyra's own supply-chain research, not from filings${pricedBy ? ` · Their prices: ${pricedBy}` : ''}` : 'Source countries are reference data'} />
    </section>
  );
}
