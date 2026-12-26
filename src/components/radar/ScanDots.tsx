'use client';

import { use, useEffect, useRef, useState, type ReactNode } from 'react';
import { DotKeys, DotPlot } from '@/components/radar/DotPlot';
import { rowMove } from '@/components/radar/words';
import { SKELETON } from '@/components/phone/Figure';
import { HeadlineFigure, kitChipClass, kitChipOnClass, ListCard, Notice, PlainRow, SourceLine, TickerRow } from '@/components/ScreenKit';
import { OpeningRow, Segmented } from '@/components/ScreenKitForms';
import { TryAgain } from '@/components/TryAgain';
import { chipsThatFit, measures, offWords, wholeDollars, type DotName, type StockDots } from '@/lib/market/dot-plot';
import { priceText, type TickerPageMode } from '@/lib/ticker-screen';
import type { SignalRow } from '@/types/scanner';

export type ScanView = 'list' | 'dots';
/** The names that stand apart from the corner's, each behind a row of the list. */
export type ScanGroup = 'others' | 'off' | 'loss' | 'missing';

const CARD = 'terminal-panel min-w-0 overflow-hidden rounded-panel';
/**
 * A strip's room for names at 320, 375 and 430 wide, and beside the opened name on a laptop. Each class is written out
 * whole: the style builder reads this file as text, and a name put together in code is never made.
 * A pressed name is bolder, so it has less at its sides and the line stays as it was.
 */
const STRIP = [
  { room: 154, side: 14, sides: 'px-[14px]', pressed: 'px-[11px]', where: 'flex [@container_(min-width:340px)]:hidden' },
  { room: 206, side: 16, sides: 'px-[16px]', pressed: 'px-[13px]', where: 'hidden [@container_(min-width:340px)_and_(max-width:394.98px)]:flex' },
  { room: 261, side: 16, sides: 'px-[16px]', pressed: 'px-[13px]', where: 'hidden [@container_(min-width:395px)_and_(max-width:899.98px)]:flex' },
  { room: 396, side: 16, sides: 'px-[16px]', pressed: 'px-[13px]', where: 'hidden [@container_(min-width:900px)]:flex' },
];
/** What the list shows before "12 more". */
const FIRST = 4;
const nameCount = (count: number) => `${count} ${count === 1 ? 'name' : 'names'}`;

interface Shared {
  signals: SignalRow[];
  mode: TickerPageMode;
}

function Switch({ view, onView }: { view: ScanView; onView: (view: ScanView) => void }) {
  return (
    <div className="px-[16px] pt-[16px]">
      <Segmented label="Show the scan as" value={view} onChange={onView} options={[{ value: 'list', label: 'List' }, { value: 'dots', label: 'Dots' }]} />
    </div>
  );
}

/** A name's two measures under its symbol, its price and its day at the end. Opens its page, or says more under it. */
function NameRow({ name, signals, mode, open = true, below }: Shared & { name: DotName; open?: boolean; below?: ReactNode }) {
  const signal = signals.find((row) => row.symbol === name.symbol);
  const move = signal ? rowMove(signal, mode) : null;
  return (
    <TickerRow
      symbol={name.symbol}
      company={measures(name)}
      value={signal ? priceText(signal, mode) : '-'}
      sub={move?.text}
      subTone={move?.tone ?? 'flat'}
      href={open ? `/tickers/${name.symbol}` : undefined}
      prefetch={false}
      below={below}
    />
  );
}

/** The names the chart cannot place, as chips on a strip. More than a line of them ends in a count that opens the list. */
function Strip({ title, words = [], names, picked, onPick, onMore }: { title: string; words?: string[]; names: DotName[]; picked: string | null; onPick: (symbol: string) => void; onMore: () => void }) {
  if (names.length === 0) return null;
  const symbols = names.map((name) => name.symbol);
  const chip = 'inline-flex min-h-11 min-w-11 items-center justify-center whitespace-nowrap rounded-full text-sm';
  const row = ({ room, side, sides, pressed, where }: (typeof STRIP)[number]) => {
    const count = chipsThatFit(symbols, room, side);
    return (
      <span key={room} data-strip-room={room} className={`flex-wrap gap-[8px] ${where}`}>
        {symbols.slice(0, count).map((symbol) => (
          <button key={symbol} type="button" aria-pressed={symbol === picked} onClick={() => onPick(symbol)} className={`${chip} ${symbol === picked ? `${pressed} ${kitChipOnClass}` : `${sides} ${kitChipClass}`}`}>
            {symbol}
          </button>
        ))}
        {count < symbols.length ? (
          <button type="button" onClick={onMore} aria-label={`${title}: ${count ? `${symbols.length - count} more` : nameCount(symbols.length)}, in the list`} className={`${chip} ${sides} ${kitChipClass}`}>
            {count ? `${symbols.length - count} more` : nameCount(symbols.length)}
          </button>
        ) : null}
      </span>
    );
  };
  return (
    <div role="group" aria-label={title} data-strip={title} className="mx-[16px] mb-[8px] grid grid-cols-[84px_minmax(0,1fr)] items-center gap-[4px] rounded-control bg-well py-[4px] pl-[8px] pr-[4px] text-small text-ink-2">
      <span>
        <b className="block text-sub font-semibold text-ink">{title}</b>
        {words.map((line) => <span key={line} className="block">{line}</span>)}
      </span>
      {STRIP.map(row)}
    </div>
  );
}

/** The figure the chart is read by, or how many names it has so far. */
function Lead({ plot }: { plot: StockDots }) {
  const { corner, above, dots, middle, total } = plot;
  const few = middle === null;
  return (
    <div className="px-[16px] pb-[8px] pt-[16px]">
      <HeadlineFigure label={few ? 'Names with both figures so far' : 'Rose, and cost less than most'} value={`${few ? dots.length : corner.length} of ${total}`} />
      <p className="mt-[2px] text-body text-ink-2">{few ? 'Too few to say what most cost' : 'in the shaded corner'}</p>
      {above ? <p className="text-sub text-ink-2">{`${nameCount(above)} rose past the top of the chart`}</p> : null}
    </div>
  );
}

/** Why the pressed name is not on the chart, a line. */
function whyOff(name: DotName, plot: StockDots, signals: SignalRow[]): string | null {
  if (plot.loss.includes(name)) return 'It lost money over the past year.';
  if (!plot.off.includes(name)) return null;
  const price = signals.find((row) => row.symbol === name.symbol)?.close;
  if (name.cost! > plot.cost.end && price) return `It made US$${(price / name.cost!).toFixed(2)} a share over the past year.`;
  return `Its price moved ${name.move! > 0 ? 'up' : 'down'} further than the chart shows.`;
}

function Dots({ plot, held, picked, onPick, onGroup, signals, mode, top }: Shared & { plot: StockDots; held: ReadonlySet<string>; picked: string | null; onPick: (symbol: string) => void; onGroup: (group: ScanGroup) => void; top: ReactNode }) {
  const known = [...plot.dots, ...plot.off, ...plot.loss];
  const called = (symbol: string | null | undefined) => known.find((name) => name.symbol === symbol);
  // The first look has a name open already: the one in the corner that rose most.
  const chosen = called(picked) ?? called(plot.corner[0]?.symbol) ?? plot.dots[0] ?? null;
  const symbol = chosen?.symbol ?? null;
  const why = chosen ? whyOff(chosen, plot, signals) : null;
  const missing = plot.missing.length;
  return (
    <div className="grid gap-[12px] [@container_(min-width:900px)]:grid-cols-[3fr_2fr] [@container_(min-width:900px)]:items-start [@container_(min-width:900px)]:gap-[16px]">
      <section aria-label="Every stock as a dot" data-scan-dots className={CARD}>
        {top}
        <Lead plot={plot} />
        {plot.dots.length ? (
          <>
            <p className="px-[16px] text-sub text-ink-2">Move over 3 months</p>
            <DotPlot plot={plot} held={held} picked={symbol} onPick={onPick} />
            <p className="px-[16px] pb-[12px] pt-[4px] text-center text-sub text-ink-2">US$ paid for each $1 of yearly profit</p>
          </>
        ) : null}
        <Strip title="Off the chart" words={offWords(plot)} names={plot.off} picked={symbol} onPick={onPick} onMore={() => onGroup('off')} />
        <Strip title="No profit" names={plot.loss} picked={symbol} onPick={onPick} onMore={() => onGroup('loss')} />
        {plot.dots.length ? (
          <div className="px-[16px] pb-[12px] pt-[4px]">
            <DotKeys holds={plot.dots.some((dot) => held.has(dot.symbol))} middle={plot.middle} />
          </div>
        ) : null}
        {missing ? (
          <ul className="border-t border-line px-[16px]">
            <PlainRow name={`${nameCount(missing)} not drawn: a figure is missing`} second="See which, and why" tall chevron onClick={() => onGroup('missing')} />
          </ul>
        ) : null}
      </section>
      {chosen ? (
        <div aria-live="polite" data-picked={symbol}>
          <ListCard label={`${symbol}, the name you chose`}>
            <NameRow name={chosen} signals={signals} mode={mode} open={false} below={why ? <p className="pb-[4px] text-sub text-ink-2">{why}</p> : undefined} />
            <PlainRow name={`Open ${symbol}`} tall chevron href={`/tickers/${symbol}`} />
          </ListCard>
        </div>
      ) : null}
    </div>
  );
}

/** Where the profit under a price is from, and the months it covers. */
const PROFIT_FROM = 'Profit: SEC filings, last 12 months';

/** The same names in words: the corner's, then every other one behind a row. */
function Names({ plot, group, signals, mode, top, short }: Shared & { plot: StockDots; group: ScanGroup | null; top: ReactNode; short: boolean }) {
  const [all, setAll] = useState(false);
  const cards = useRef<HTMLDivElement>(null);
  // A count pressed on the chart lands on its own row, open.
  useEffect(() => {
    if (!group) return;
    const row = cards.current?.querySelector<HTMLElement>('details[open] > summary');
    row?.focus({ preventScroll: true });
    row?.scrollIntoView?.({ block: 'start' });
  }, [group]);
  if (short) return <section className={`${CARD} pb-[16px]`}>{top}</section>;
  const { corner, above, dots, off, loss, missing, middle, cost } = plot;
  const few = middle === null;
  const first = few ? dots : corner;
  const others = few ? [] : dots.filter((dot) => !corner.some((name) => name.symbol === dot.symbol));
  const over = off.length > 0 && off.every((name) => name.cost! > cost.end);
  const rows: Array<{ key: ScanGroup; name: string; names: DotName[] }> = [
    { key: 'others', name: `${others.length} ${others.length === 1 ? 'other' : 'others'} on the chart`, names: others },
    { key: 'off', name: `${off.length} off the chart${over ? `, over ${wholeDollars(cost.end)}` : above ? `, ${above} also listed above` : ''}`, names: off },
    { key: 'loss', name: `${loss.length} with no profit`, names: loss },
    { key: 'missing', name: `${missing.length} with a figure missing`, names: missing },
  ];
  const symbols = (names: DotName[]) => `${names.slice(0, 4).map((name) => name.symbol).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''}`;
  return (
    <div ref={cards} data-scan-names className="grid gap-[12px]">
      <section aria-label={few ? 'Names with both figures so far' : 'Rose, and cost less than most'} className={CARD}>
        {top}
        <p className="px-[16px] pb-[4px] pt-[12px] text-sub text-ink-2">{few ? `Names with both figures so far: ${first.length}` : `Rose, and cost less than most: ${first.length}`}</p>
        <ul className="px-[16px]">
          {(all ? first : first.slice(0, FIRST)).map((name) => <NameRow key={name.symbol} name={name} signals={signals} mode={mode} />)}
          {!all && first.length > FIRST ? <PlainRow name={`${first.length - FIRST} more`} tall chevron onClick={() => setAll(true)} /> : null}
        </ul>
      </section>
      {rows.some(({ names }) => names.length) ? (
        <ListCard label="The rest of the scan">
          {rows.filter(({ names }) => names.length).map(({ key, name, names }) => (
            <OpeningRow key={key} name={name} second={symbols(names)} chevron="right" open={group === key}>
              <ul>
                {names.map((one) => <NameRow key={one.symbol} name={one} signals={signals} mode={mode} below={one.why ? <p className="text-xs text-ink-3">{one.why}</p> : undefined} />)}
              </ul>
            </OpeningRow>
          ))}
        </ListCard>
      ) : null}
    </div>
  );
}

/** Today's scan on its List and Dots switch (chart-scatter-v3.html). `short` leaves only the switch over a list the reader came for. */
export function ScanCard({
  scan,
  view,
  onView,
  group,
  onGroup,
  picked,
  onPick,
  held,
  short,
  source,
  ...shared
}: Shared & {
  scan: Promise<StockDots | null>;
  view: ScanView;
  onView: (view: ScanView) => void;
  group: ScanGroup | null;
  onGroup: (group: ScanGroup) => void;
  picked: string | null;
  onPick: (symbol: string) => void;
  held: ReadonlySet<string>;
  short: boolean;
  source: string;
}) {
  const plot = use(scan);
  const top = <Switch view={view} onView={onView} />;
  if (!plot) {
    return (
      <section aria-label="Every stock as a dot" className={`${CARD} grid gap-[12px] pb-[16px]`}>
        {top}
        <div className="grid gap-[12px] px-[16px]">
          {view === 'dots' ? (
            <>
              <Notice kind="trouble" headline="The dots did not load." lines={['Nothing is shown in their place.']} />
              <TryAgain />
            </>
          ) : (
            <p className="text-sub text-ink-2">The three-month moves and profits did not load.</p>
          )}
        </div>
      </section>
    );
  }
  if (view === 'list') {
    return (
      <div className="grid gap-[12px]">
        <Names plot={plot} group={group} top={top} short={short} {...shared} />
        {/* The prices are credited at the foot of the page; what each profit is from is said here. */}
        {short ? null : <SourceLine source={PROFIT_FROM} />}
      </div>
    );
  }
  return (
    <div className="[container-type:inline-size]">
      <Dots plot={plot} held={held} picked={picked} onPick={onPick} onGroup={onGroup} top={top} {...shared} />
      <div className="mt-[12px]">
        <SourceLine source={`${source} · ${PROFIT_FROM}`} />
      </div>
    </div>
  );
}

/** The card's shape in grey while the figures are read. */
export function ScanCardPending({ view }: { view: ScanView }) {
  return (
    <section aria-label="Every stock as a dot" aria-busy className={`${CARD} grid gap-[12px] p-[16px]`}>
      <span className="sr-only">Reading the scan</span>
      <span aria-hidden data-skeleton className={`block h-[44px] ${SKELETON}`} />
      <span aria-hidden data-skeleton className={`block h-[14px] w-[60%] ${SKELETON}`} />
      {view === 'dots' ? <span aria-hidden data-skeleton className={`block h-[34px] w-[40%] ${SKELETON}`} /> : null}
      <span aria-hidden data-skeleton className={`block h-[260px] ${SKELETON}`} />
    </section>
  );
}
