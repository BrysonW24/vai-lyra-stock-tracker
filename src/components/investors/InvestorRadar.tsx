'use client';

import { Building2, Clock } from 'lucide-react';
import { useState } from 'react';
import { Chips, OpeningRow, Segmented, Sheet } from '@/components/ScreenKitForms';
import { Action, IconTile, ListCard, Notice, PlainRow, SourceLine, Tag, TickerRow } from '@/components/ScreenKit';
import { SampleNote } from '@/components/SampleNote';
import { MostHeld } from '@/components/investors/MostHeld';
import { companyLine } from '@/lib/group-names';
import { FILING_CAVEAT, type Investor, type InvestorAction, type InvestorMove } from '@/lib/world-radar';

interface InvestorRadarProps {
  investors: Investor[];
  themesBySlug: Record<string, { name: string; emoji: string }>;
  smallCapSymbols: string[];
  /** False when no filing database is connected (Solo): the counts would be zeros that mean "not read", not "none found". */
  filingsConnected?: boolean;
  /** Plain company names by symbol: a filing writes "Applied Matls". A name not here stays as filed. */
  companies?: Record<string, string>;
  /** The industry group of each name the scan list knows: "Semiconductors". */
  groups?: Record<string, string>;
  /** The names with a stock page to open. A row for any other name opens nothing. */
  opens?: readonly string[];
}

/** What the filing says happened, in the render's words, toned up or down. */
const ACTION: Record<InvestorAction, { word: string; tone: 'up' | 'down' | 'flat' }> = {
  new: { word: 'New', tone: 'up' },
  increase: { word: 'Added', tone: 'up' },
  hold: { word: 'Held', tone: 'flat' },
  reduce: { word: 'Trimmed', tone: 'down' },
  exit: { word: 'Sold', tone: 'down' },
  sold_options: { word: 'Sold', tone: 'down' },
  listed: { word: 'Listed', tone: 'flat' },
};

/** A change since the filing before. "Held" is no change, and "listed" means there was no earlier filing to compare with. */
const isMove = (move: InvestorMove) => move.action !== 'hold' && move.action !== 'listed';
const stillHolds = (move: InvestorMove) => move.action !== 'exit' && move.action !== 'sold_options';
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** The person, where the firm does not already carry the name ("Baillie Gifford" of Baillie Gifford & Co). */
const personOf = (inv: Investor) => (inv.firm.startsWith(inv.name) ? null : inv.name);

const NOT_SHOWN: string[] = [
  'Short positions - a long position here can be one leg of a hedged pair you cannot see.',
  'Options detail beyond basic put/call disclosure - strikes, expiries and intent stay hidden.',
  'Private positions - venture stakes and non-public holdings never appear.',
  'Non-US listings - international books are invisible to 13F.',
  'Timing - filings land up to 45 days after quarter end, and positions may have changed since.',
];

/** "30 Sep 2026" and "March 2026": a day or a month written out, never 2026-09-30. Anything that is not a plain date stays as written. */
function dayWritten(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const month = m ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1] : undefined;
  return m && month ? `${Number(m[3])} ${month} ${m[1]}` : iso;
}
function monthYear(iso: string): string {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(iso);
  const month = m ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(m[2]) - 1] : undefined;
  return m && month ? `${month} ${m[1]}` : iso;
}
/** "30 Sep", with its year only when that is not the year most of the page is about. */
const dayShort = (iso: string, year: string) => dayWritten(iso).replace(new RegExp(` ${year}$`), '');

function weightWords(pct: number): string {
  if (pct > 0 && pct < 0.1) return '<0.1%';
  return `${pct >= 10 ? Math.round(pct) : pct.toFixed(1)}%`;
}

type Names = { companies: Record<string, string>; groups: Record<string, string>; opens: readonly string[] };
const stockPage = (symbol: string, opens: readonly string[]) => (opens.includes(symbol) ? `/tickers/${encodeURIComponent(symbol)}` : undefined);

/** One listed position: what the manager did with it (Moves), or how much of the book it is (Top holdings). */
function PositionRow({ move, view, smallCap, names }: { move: InvestorMove; view: 'moves' | 'holdings'; smallCap: boolean; names: Names }) {
  const { word, tone } = ACTION[move.action];
  const weight = move.weightPct !== undefined && stillHolds(move) ? weightWords(move.weightPct) : null;
  const figure =
    view === 'holdings'
      ? { value: weight ?? 'Not given', sub: weight ? 'of book' : undefined }
      : { value: word, tone, sub: move.changePct !== undefined ? `${move.changePct > 0 ? '+' : ''}${move.changePct}%` : weight ? `${weight} of book` : undefined };
  const extras = [
    move.action === 'sold_options' ? `Shares sold; ${move.optionsHeld ?? 'options'} still held.` : null,
    move.note ?? null,
  ].filter((line): line is string => Boolean(line));
  const shareClass = move.shareClass
    ? `${move.symbol ? `${move.symbol} is the issuer's ticker: ` : ''}this line is not common shares (OpenFIGI lists this CUSIP as ${move.shareClass}).`
    : null;
  if (!move.symbol) return <PlainRow tall name={move.name} value={figure.value} tone={figure.tone} second={[figure.sub, shareClass, ...extras].filter(Boolean).join(' · ') || undefined} />;
  return (
    <TickerRow
      symbol={move.symbol}
      company={companyLine(names.companies[move.symbol] ?? move.name, names.groups[move.symbol])}
      {...figure}
      href={stockPage(move.symbol, names.opens)}
      prefetch={false}
      note={smallCap ? <Tag>Small cap</Tag> : undefined}
      below={
        shareClass || extras.length ? (
          <div className="space-y-1 text-xs text-ink-3">
            {shareClass ? <p data-testid="share-class" className="text-accent">{shareClass}</p> : null}
            {extras.map((line) => <p key={line}>{line}</p>)}
          </div>
        ) : undefined
      }
    />
  );
}

/** An opened manager, in a sheet: what it did, what it holds, then what the filing leaves out. */
function ManagerOpened({ inv, year, themesBySlug, smallCapSet, names }: { inv: Investor; year: string; themesBySlug: InvestorRadarProps['themesBySlug']; smallCapSet: Set<string>; names: Names }) {
  const moves = inv.moves.filter(isMove);
  const holdings = inv.moves.filter(stillHolds);
  const [view, setView] = useState<'moves' | 'holdings'>(moves.length || !holdings.length ? 'moves' : 'holdings');
  const rows = view === 'moves' ? moves : holdings;
  const sec = inv.source === 'sec';
  const filed = sec ? `filed ${dayShort(inv.filingDate, year)} for ${dayShort(inv.periodEnd, year)}` : `typed by hand for ${dayShort(inv.periodEnd, year)}`;
  return (
    <div className="space-y-3">
      <p className="-mt-2 text-sub text-ink-2">{[personOf(inv), inv.style, filed].filter(Boolean).join(' · ')}</p>
      {inv.comparedWithPeriod && (
        <p className="text-xs text-ink-3">
          A quarter is missing from our records: the changes shown are against the filing for the period ended {dayWritten(inv.comparedWithPeriod)}, not the quarter before.
        </p>
      )}
      {sec && Date.now() - new Date(`${inv.periodEnd}T00:00:00Z`).getTime() > 135 * 86_400_000 && (
        <p className="text-xs text-accent">Last filed {dayWritten(inv.filingDate)}. This is the newest 13F we have, not a current picture.</p>
      )}
      <Segmented label="Show" value={view} onChange={setView} options={[{ value: 'moves', label: 'Moves' }, { value: 'holdings', label: 'Top holdings' }]} />
      {rows.length > 0 ? (
        <ListCard label={view === 'moves' ? 'Moves' : 'Top holdings'} foot={sec ? ['Of book means of the US shares in this filing.'] : undefined}>
          {rows.map((move, i) => <PositionRow key={`${move.symbol}-${move.action}-${i}`} move={move} view={view} smallCap={smallCapSet.has(move.symbol)} names={names} />)}
        </ListCard>
      ) : inv.moves.length === 0 ? (
        <Notice headline="No positions listed" lines={['This filing listed no positions to show.']} />
      ) : view === 'holdings' ? (
        <Notice headline="No holdings listed" lines={['Every position listed here was sold.']} />
      ) : inv.moves.every((move) => move.action === 'listed') ? (
        <Notice headline="Nothing to compare with yet" lines={['Lyra has read one filing for this manager, so it cannot say what changed.']} />
      ) : (
        <Notice headline="No moves this quarter" lines={['Its largest holdings barely changed.']} />
      )}
      <ListCard title="What a 13F does not show" foot={['A 13F lists US shares held at quarter end.', 'It leaves out short positions, cash, most bonds and most non-US shares.', 'Options are listed apart and not counted in any weight here.']}>
        {inv.options && inv.options.length > 0 ? (
          <OpeningRow name="Option lines - not counted in any weight">
            {inv.options
              .slice(0, 5)
              .map((o) => `${o.symbol || o.name} ${o.kind}s over shares worth ${o.pctOfSharesBook.toFixed(1)}% of the share book`)
              .join('; ')}
            . A 13F lists the value of the shares the options cover, not what the options cost, and not whether they hedge shares held.
          </OpeningRow>
        ) : null}
        <OpeningRow name="How it invests">
          <p>{inv.strategy}</p>
          {inv.themes.length > 0 ? <p className="mt-2">Known for {inv.themes.map((slug) => themesBySlug[slug]?.name ?? slug).join(', ')}.</p> : null}
        </OpeningRow>
      </ListCard>
      {sec && inv.filingUrl ? (
        <a href={inv.filingUrl} target="_blank" rel="noopener noreferrer" data-testid="filing-link" className="-my-2 inline-flex min-h-[44px] items-center text-xs text-blue-info underline underline-offset-2">
          read from the SEC filing (opens EDGAR)
        </a>
      ) : null}
      <SourceLine words={!sec ? `Typed by hand, ${monthYear(inv.periodEnd)}` : `SEC ${inv.filingType}, filed ${dayShort(inv.filingDate, year)}${inv.filingUrl ? '' : ', read from the SEC filing'}`} />
    </div>
  );
}

/** "3 moves", or "15 listed" when there was no earlier filing to compare with. */
function movesWords(inv: Investor): string {
  if (!inv.moves.length) return 'None listed';
  if (inv.moves.every((move) => move.action === 'listed')) return `${inv.moves.length} listed`;
  return plural(inv.moves.filter(isMove).length, 'move');
}

/**
 * What the managers did with a name several hold, as one short line under "5 of 8". A sale comes first: the count
 * leaves out a manager that sold, and the line says one did.
 */
function whatTheyDid(symbol: string, investors: Investor[]): string | undefined {
  const did = (...actions: InvestorAction[]) => investors.filter((inv) => inv.moves.some((move) => move.symbol === symbol && actions.includes(move.action))).length;
  const sold = did('exit', 'sold_options');
  if (sold) return `${sold} sold`;
  const [most] = [{ n: did('increase'), word: 'added' }, { n: did('new'), word: 'new' }, { n: did('reduce'), word: 'trimmed' }].sort((a, b) => b.n - a.n);
  return most!.n ? `${most!.n} ${most!.word}` : undefined;
}

/** How many of each manager's holdings the job stores: TOP_POSITIONS in workers/investor_filings/parse.py. */
const HOLDINGS_READ = 15;

/** Managers shown before "Show all". */
const MANAGERS_TOP = 5;

/**
 * Investor Radar - what tracked elite managers disclosed in their latest filings.
 * The point of this page is the overlap between disciplined money and small caps:
 * a manager with a real research budget showing up in a small name is the signal.
 * All filing data is delayed and incomplete - research context, never copy-trading.
 */
export function InvestorRadar({ investors, themesBySlug, smallCapSymbols, filingsConnected = true, companies = {}, groups = {}, opens = [] }: InvestorRadarProps) {
  const [view, setView] = useState<'manager' | 'shared'>('manager');
  const [allManagers, setAllManagers] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const openInv = investors.find((inv) => inv.id === opened) ?? null;
  const smallCapSet = new Set(smallCapSymbols);
  // Hand-typed managers keep the "entered by hand" warning; a manager read from the SEC filing does not need it.
  const handTyped = investors.some((inv) => inv.source !== 'sec');

  // The tiles count official filings only: a position typed by hand is not a filing.
  const official = investors.filter((inv) => inv.source === 'sec');
  const newPositions = official.reduce(
    (acc, inv) => acc + inv.moves.filter((m) => m.action === 'new').length,
    0,
  );
  const smallCapMoves = official.reduce(
    (acc, inv) => acc + inv.moves.filter((m) => smallCapSet.has(m.symbol)).length,
    0,
  );

  // Filings are compared only within one quarter: the newest quarter most managers' read filings share.
  // Hand-typed managers and filings for another quarter never count towards "N of M".
  const read = investors.filter((inv) => inv.source === 'sec');
  const quarterCounts = new Map<string, number>();
  for (const inv of read) quarterCounts.set(inv.periodEnd, (quarterCounts.get(inv.periodEnd) ?? 0) + 1);
  const quarter = [...quarterCounts.entries()].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0] ?? null;
  const sameQuarter = read.filter((inv) => inv.periodEnd === quarter);
  const olderCount = read.length - sameQuarter.length;
  const withPositions = sameQuarter.filter((inv) => inv.moves.some((m) => m.symbol)).length;

  // The year most of the page is about: a date in it is written without its year.
  const year = (quarter ?? investors.map((inv) => inv.periodEnd).sort().at(-1) ?? '').slice(0, 4);
  const names = { companies, groups, opens };

  // Held means still held: a manager that sold a name does not count as holding it.
  const holdersBySymbol = new Map<string, Set<string>>();
  for (const inv of sameQuarter) {
    for (const move of inv.moves) {
      if (!move.symbol || !stillHolds(move)) continue;
      const holders = holdersBySymbol.get(move.symbol) ?? new Set<string>();
      holders.add(inv.id);
      holdersBySymbol.set(move.symbol, holders);
    }
  }
  const convergence = [...holdersBySymbol.entries()]
    .filter(([, holders]) => holders.size >= 2)
    .map(([symbol, holders]) => ({ symbol, count: holders.size, name: companies[symbol] ?? sameQuarter.flatMap((inv) => inv.moves).find((m) => m.symbol === symbol)?.name ?? '', did: whatTheyDid(symbol, sameQuarter) }))
    .sort((a, b) => b.count - a.count || a.symbol.localeCompare(b.symbol));

  return (
    <div className="space-y-3">
      {/* The finding leads; the notices that qualify it and the two views follow. Nothing is drawn with no shared name. */}
      <MostHeld shared={convergence} managers={withPositions} holdingsRead={HOLDINGS_READ} quarter={quarter ? dayWritten(quarter) : null} />
      {handTyped && (
        <SampleNote label="Written summaries, not a live feed">
          {investors.some((inv) => inv.source === 'sec')
            ? 'Managers tagged "typed by hand" below have positions, weights and notes entered by hand for the quarter to 31 March 2026. Check the filing itself before relying on any of them.'
            : 'Positions, weights and notes were entered by hand for the quarter to 31 March 2026. Check the filing itself before relying on any of them.'}
        </SampleNote>
      )}

      <Notice kind="caution" icon={Clock} headline="Filings run up to 45 days late" lines={['Each shows a quarter end, not today.']} />

      {!filingsConnected ? (
        <Notice kind="caution" headline="Solo does not read filings" lines={['The managers below are typed by hand, so there are no filing counts to show.']} />
      ) : null}

      <Chips oneRow label="View filings" value={view} onChange={setView}
        options={[{ value: 'manager', label: 'Managers' }, { value: 'shared', label: 'Held by several' }]} />
      <div hidden={view !== 'manager'} className="space-y-3">
        <ListCard label="Managers" foot={['Moves are changes in a manager\'s largest holdings since its filing before.']}>
          {(allManagers ? investors : investors.slice(0, MANAGERS_TOP)).map((inv) => (
            <li className="border-b border-line last:border-b-0" key={inv.id}>
              <button type="button" onClick={() => setOpened(inv.id)} className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left transition hover:bg-panel">
                <IconTile icon={Building2} group="discover" row />
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-semibold text-ink">{inv.firm}</span>
                  <span className="block text-xs text-ink-3">
                    {inv.style ? <span>{inv.style}</span> : null}
                    {inv.style && personOf(inv) ? ' · ' : null}
                    {personOf(inv) ? <span>{personOf(inv)}</span> : null}
                  </span>
                  {inv.source !== 'sec' ? <span className="block text-xs text-ink-3">Entered by hand, {monthYear(inv.periodEnd)}</span> : null}
                  {inv.source === 'sec' && quarter && inv.periodEnd < quarter ? (
                    <span data-testid="old-filing" className="block text-xs font-semibold text-accent">Old filing: the others are for {dayWritten(quarter)}, this one is for {dayWritten(inv.periodEnd)}</span>
                  ) : null}
                </span>
                <span className="shrink-0 text-right font-mono text-body font-semibold tabular-nums text-ink-2">
                  {movesWords(inv)}
                  <span className="block text-xs font-normal text-ink-3">to {dayShort(inv.periodEnd, year)}</span>
                </span>
              </button>
            </li>
          ))}
        </ListCard>
        {!allManagers && investors.length > MANAGERS_TOP && (
          <Action quiet wide onClick={() => setAllManagers(true)}>
            Show all {investors.length}
          </Action>
        )}
        <Sheet open={Boolean(openInv)} title={openInv?.firm ?? ''} onClose={() => setOpened(null)}>
          {openInv ? <ManagerOpened inv={openInv} year={year} themesBySlug={themesBySlug} smallCapSet={smallCapSet} names={names} /> : null}
        </Sheet>
      </div>

      <div hidden={view !== 'shared'} className="space-y-3">
        {read.length === 0 ? (
          <Notice headline="No filings read yet" lines={['Every manager here is entered by hand, so there is nothing to compare.']} />
        ) : sameQuarter.length < 2 ? (
          <Notice headline="Not enough filings to compare" lines={[`Only ${sameQuarter.length} filing for the quarter to ${dayWritten(quarter as string)} has been read.`]} />
        ) : convergence.length > 0 ? (
          <ListCard label="Held by several managers" foot={[`Counts each manager's ${HOLDINGS_READ} largest holdings only${quarter ? `, for the quarter to ${dayWritten(quarter)}` : ''}.`]}>
            {convergence.map(({ symbol, count, name, did }) => (
              <TickerRow key={symbol} symbol={symbol} company={companyLine(name, groups[symbol])} value={`${count} of ${withPositions}`} sub={did} href={stockPage(symbol, opens)} prefetch={false} />
            ))}
          </ListCard>
        ) : withPositions < 2 ? (
          <Notice headline="Not enough positions read" lines={['Fewer than two of these filings listed any positions.']} />
        ) : (
          <Notice headline="No overlap this quarter" lines={[`No name is in the top ${HOLDINGS_READ} of more than one tracked manager.`]} />
        )}
        <ListCard label="About this count">
          <OpeningRow name="How this is counted">
            {quarter ? <p>Quarter to {dayWritten(quarter)}</p> : null}
            <p>{sameQuarter.length} of {investors.length} filings read.</p>
            {olderCount > 0 && <p>{olderCount} {olderCount === 1 ? 'manager is' : 'managers are'} on a different quarter and left out.</p>}
            <p>A manager that sold all its shares is not counted.</p>
          </OpeningRow>
        </ListCard>
      </div>

      <ListCard label="About these filings">
        {filingsConnected ? (
          <OpeningRow name="What Lyra read">
            <p data-testid="filing-counts">
              {[`${plural(official.length, 'filing')} read`, plural(newPositions, 'new position'), `${plural(smallCapMoves, 'small cap')} held`].join(' · ')}
            </p>
            <p className="mt-2">
              <strong>Small caps held</strong> counts reported positions, so it reads 0 when no tracked book holds a small cap this quarter.
            </p>
          </OpeningRow>
        ) : null}
        <OpeningRow name="What 13F does not show">
          <p>{FILING_CAVEAT}</p>
          <ul className="mt-2 list-disc space-y-1 pl-4 marker:text-ink-3">
            {NOT_SHOWN.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </OpeningRow>
      </ListCard>

      {/* The screen's own words, as explore-investors.html ends: the source, then How it works. */}
      <SourceLine words={official.length > 0 ? `SEC 13F filings, newest filed ${dayShort(official.map((inv) => inv.filingDate).sort().at(-1)!, year)}` : 'Typed by hand from 13F filings'} />
    </div>
  );
}
