'use client';

import { useEffect, useState } from 'react';
import { Database, Palette, Search, SlidersHorizontal, UserRound, X } from 'lucide-react';
import type { DashboardData, SignalRow, TickerSetting } from '@/types/scanner';
import { LocalTime } from '@/components/LocalTime';
import { Action, EmptyState, HeadlineFigure, ListCard, Notice, PlainRow, SourceLine, TickerRow } from '@/components/ScreenKit';
import { Spark, SplitBar, lineRangeWords, oneScale, percentFromStart } from '@/components/ScreenKitCharts';
import { TryAgain } from '@/components/TryAgain';
import { known, useScanSort } from '@/components/settings/ScanSort';
import { formatSessionDay, formatSignedPercent } from '@/lib/format';
import { sharedSession } from '@/lib/home-words';
import { howItWorks } from '@/lib/how-it-works-links';
import { scanCoverageLine } from '@/lib/scan-coverage';
import { markSessions, markSourceWords } from '@/lib/mark-price';
import { getStoredTheme } from '@/lib/theme';
import { priceText } from '@/lib/ticker-screen';
import type { ScanLines } from '@/lib/watch-lines';

/** The first few names; "Show all" opens the rest. A search shows every match. */
const FIRST = 4;
const NO_LINES: Promise<ScanLines> = Promise.resolve({});

/** Each part of the bar as a dot, its count and its words: filled for scanned, hollow for a name that is not. */
function Key({ filled, words }: { filled: boolean; words: string }) {
  return (
    <li className="inline-flex min-h-[24px] items-center gap-[6px]">
      <span aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-full ${filled ? 'bg-ink-3' : 'border-2 border-line-strong'}`} />
      {words}
    </li>
  );
}

/** The lines once they are read. Until then, and when they cannot be, there are none and the rows stand without. */
function useLines(lines: Promise<ScanLines>): ScanLines {
  const [read, setRead] = useState<ScanLines>({});
  useEffect(() => {
    let here = true;
    lines.then((arrived) => { if (here) setRead(arrived); }, () => undefined);
    return () => { here = false; };
  }, [lines]);
  return read;
}

/** What day the moves are from, said once for the list: a closed market's move is not today's. */
function moveWords(signals: SignalRow[]): string {
  const session = sharedSession(signals);
  if (!session) return "Price and last session's move";
  return session.open ? "Price and today's move" : `Price and the move on ${session.day}`;
}

/** The day the small lines end on, or the first and last of those days where they end on different ones. */
function linesEnd(ends: Array<string | null | undefined>): string {
  const days = [...new Set(ends.filter((day): day is string => Boolean(day)))].sort();
  const [first, last] = [days[0], days[days.length - 1]];
  if (!first || !last) return '';
  return first === last ? ` to ${formatSessionDay(last)}` : `, ending ${formatSessionDay(first)} to ${formatSessionDay(last)}`;
}

/**
 * The scan list with an account, as learn-settings-v3.html draws it: how many names Lyra scans, the names
 * with their price, the day's move and a 30-day line, then the other settings. Solo keeps SettingsPanel.
 * Every figure is the scan's own; nothing is worked out here.
 */
export function ScanSettings({ data, lines = NO_LINES, readAt }: { data: DashboardData; /** Each name's last 30 days of closes, still being read. */ lines?: Promise<ScanLines>; readAt: string }) {
  const [theme, setTheme] = useState<string>();
  useEffect(() => setTheme(getStoredTheme() === 'dark' ? 'Dark' : 'Light'), []);

  return (
    <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)] gap-[12px] xl:max-w-[1160px] xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:grid-rows-[auto_1fr] xl:items-start xl:gap-x-[16px]">
      {data.unavailable ? (
        <div data-scan-unavailable className="grid gap-[12px] xl:row-span-2">
          <Notice
            kind="trouble"
            headline="The scan list could not be read just now."
            lines={['Nothing has changed.', 'Try again in a minute.']}
            facts={[<span key="tried">Tried <LocalTime iso={readAt} /></span>]}
          />
          <TryAgain />
        </div>
      ) : (
        <>
          <div className="xl:col-start-2 xl:row-start-1">
            <Count data={data} />
          </div>
          <div className="xl:col-start-1 xl:row-span-2 xl:row-start-1">
            <Names data={data} lines={lines} />
          </div>
        </>
      )}
      <div className={`grid gap-[12px] xl:col-start-2 ${data.unavailable ? 'xl:row-start-1' : 'xl:row-start-2'}`}>
        <ListCard label="More settings">
          <PlainRow name="Strategy rules" href="/settings/rules" icon={SlidersHorizontal} chevron />
          <PlainRow name="Appearance" value={theme} href="/account/appearance" icon={Palette} chevron />
          <PlainRow name="Account" second="Name, AI key and alerts" href="/account" icon={UserRound} chevron />
          {/* Off the Explore menu, so it is reached from here. */}
          <PlainRow name="Stored data" href="/data" icon={Database} chevron />
        </ListCard>
        <SourceLine words="Scores are worked out by the scanner, not on this screen." href={howItWorks('score')} linkLabel="How it works" />
      </div>
    </div>
  );
}

// The scan reads names that are both active and switched on for it - the count the worker reports.
const isScanned = (ticker: TickerSetting) => ticker.isActive && ticker.scanEnabled !== false;

/** "4 on file, not scanned", with any paused names beside it. Null when every name is scanned. */
function outsideWords(tickers: TickerSetting[]): string[] {
  const paused = tickers.filter((ticker) => !ticker.isActive).length;
  const unscanned = tickers.filter((ticker) => ticker.isActive && ticker.scanEnabled === false).length;
  return [paused > 0 ? `${paused} paused` : '', unscanned > 0 ? `${unscanned} on file, not scanned` : ''].filter(Boolean);
}

function Count({ data }: { data: DashboardData }) {
  const scanned = data.tickers.filter(isScanned).length;
  const outside = outsideWords(data.tickers);
  const coverage = scanCoverageLine(data.latestRun?.coverage);
  const finished = data.latestRun?.finishedAt;
  return (
    <section aria-label="Scan list" className="terminal-panel grid gap-[12px] rounded-panel p-4">
      <HeadlineFigure label="Lyra scans" value={String(scanned)} unit={scanned === 1 ? 'name' : 'names'} note={coverage ? <><span data-scan-scored>{coverage}</span>{finished ? <span>, <LocalTime iso={finished} /></span> : null}</> : undefined} />
      {outside.length > 0 && scanned > 0 ? (
        <div className="grid gap-[8px]">
          <SplitBar
            label={[`${scanned} scanned`, ...outside].join(', ')}
            parts={[{ name: 'Scanned', share: scanned, tone: 'other' }, { name: 'Not scanned', share: data.tickers.length - scanned, tone: 'off' }]}
          />
          <ul data-scan-summary aria-label="Scanned and on file" className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
            <Key filled words={`${scanned} scanned`} />
            {outside.map((words) => <Key key={words} filled={false} words={words} />)}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function Names({ data, lines }: { data: DashboardData; lines: Promise<ScanLines> }) {
  const [query, setQuery] = useState('');
  const [openAll, setOpenAll] = useState(false);
  const { tickers } = data;
  const { sorted, button, sheet, manySectors } = useScanSort(tickers);
  const closes = useLines(lines);
  const signals = new Map(data.signals.filter((signal) => !signal.sample).map((signal) => [signal.symbol, signal]));

  const needle = query.trim().toLowerCase();
  const scanned = tickers.filter(isScanned);
  // A search reaches every name on file. Before Show all, only names that are scanned.
  const shown = needle
    ? sorted(tickers.filter((ticker) => `${ticker.symbol} ${ticker.companyName}`.toLowerCase().includes(needle)))
    : openAll
      ? sorted(tickers)
      : scanned.slice(0, FIRST);
  // Percent changes on one scale for the rows on screen, so a name that went twice as far is drawn twice as tall.
  const drawn = new Map(shown.filter((ticker) => isScanned(ticker) && signals.has(ticker.symbol) && closes[ticker.symbol]).map(({ symbol }) => [symbol, percentFromStart(closes[symbol]!.closes)]));
  const range = oneScale([...drawn.values()]);
  // Named from the names on screen: New York and Sydney can close on different days, and a search keeps its day.
  const priced = markSourceWords(markSessions(data, shown.filter(isScanned).map(({ symbol }) => symbol)));
  const outside = outsideWords(tickers);
  const more = !openAll && !needle && tickers.length > shown.length;

  return (
    <section aria-label="Names" className="terminal-panel rounded-panel px-4">
      <h2 className="pt-[12px] text-body font-[650] text-ink">The scan list</h2>
      <p role="status" className="text-xs text-ink-3">
        {needle ? `${shown.length} of ${tickers.length} names` : moveWords([...signals.values()])}
      </p>
      {/* As on Home: a row of its own, kept while there is no line, so nothing moves when the lines arrive. The kit
          drops the small line under 360px wide, and these words go with it. Under 375 they are shortened to fit one row. */}
      <p data-lines-span aria-hidden={drawn.size > 0 ? undefined : true} className="text-xs text-ink-3 first-letter:uppercase max-[359px]:hidden">
        {drawn.size > 0 ? (
          <>
            <span className="max-[374px]:hidden">lines show </span>30 days{range ? <span data-lines-range>{`, ${lineRangeWords(range)}`}</span> : null}
          </>
        ) : (
          '\u00a0'
        )}
      </p>
      <div className="mt-[8px] flex min-h-11 items-center gap-2 rounded border border-line-strong bg-panel px-2">
        <Search size={14} className="text-ink-3" aria-hidden />
        <input
          type="text"
          placeholder="Find a name"
          aria-label="Find a name"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-sub text-ink placeholder-ink-3 outline-none"
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="-my-2 -mr-2 grid h-11 w-11 shrink-0 place-items-center rounded hover:bg-blue-tint">
            <X size={14} className="text-ink-3" aria-hidden />
          </button>
        )}
      </div>
      {openAll && !needle ? <div className="mt-[8px]">{button}</div> : null}
      {sheet}

      {shown.length === 0 ? (
        needle ? (
          <EmptyState icon={Search} line={`No name matches "${query.trim()}"`} second="Try the ticker or the company name." />
        ) : (
          <p className="py-[16px] text-body text-ink-2">No names to show right now.</p>
        )
      ) : (
        <ul>
          {shown.map((ticker) => {
            const line = drawn.get(ticker.symbol);
            const signal = isScanned(ticker) ? signals.get(ticker.symbol) : undefined;
            const move = signal && Number.isFinite(signal.priceChange1d) ? signal.priceChange1d : null;
            // What kind of name it is: on the row on a laptop, and on a phone once the whole list is open.
            const kind = [manySectors ? known(ticker.sector) : null, known(ticker.industry), known(ticker.exchange)].filter(Boolean).join(' · ');
            const note = kind ? <span data-kind className={`text-xs text-ink-3 [overflow-wrap:anywhere] ${openAll ? 'block' : 'hidden xl:block'}`}>{kind}</span> : undefined;
            const same = { symbol: ticker.symbol, company: ticker.companyName, note };
            return signal ? (
              <TickerRow
                key={ticker.symbol}
                {...same}
                // The scan list is public, and the same for every reader: this address says nothing about their book.
                href={`/tickers/${ticker.symbol}`}
                prefetch={false}
                value={priceText(signal, data.mode)}
                sub={move === null ? 'Move not read' : formatSignedPercent(move)}
                subTone={move === null || move === 0 ? 'flat' : move > 0 ? 'up' : 'down'}
                spark={
                  <span data-line-room className="flex h-[24px] w-[44px] shrink-0 max-[359px]:hidden">
                    {line ? <Spark values={line} range={range} /> : null}
                  </span>
                }
              />
            ) : (
              <TickerRow key={ticker.symbol} {...same} sub={!ticker.isActive ? 'Paused' : ticker.scanEnabled === false ? 'Not scanned' : 'Price not read'} />
            );
          })}
        </ul>
      )}
      {more ? (
        <div data-card-actions className="grid gap-[8px] py-[16px]">
          <Action quiet wide onClick={() => setOpenAll(true)}>{`Show all ${tickers.length}`}</Action>
          {outside.length > 0 ? <p className="text-center text-xs text-ink-3">{outside.join(' · ')}</p> : null}
        </div>
      ) : null}
      {/* The last thing in the card, so its words changing with a search move nothing above them. */}
      <div data-scan-source className={`pb-[12px] text-xs text-ink-3 ${more ? '' : 'pt-[8px]'}`}>
        {priced ? <p>{priced}</p> : null}
        {/* The kit drops the small lines under 360px wide, and their source goes with them. */}
        <p data-lines-source aria-hidden={drawn.size > 0 ? undefined : true} className="max-[359px]:hidden">
          {drawn.size > 0 ? `Lines: Yahoo Finance daily closes${linesEnd([...drawn.keys()].map((symbol) => closes[symbol]?.to))}` : '\u00a0'}
        </p>
      </div>
    </section>
  );
}
