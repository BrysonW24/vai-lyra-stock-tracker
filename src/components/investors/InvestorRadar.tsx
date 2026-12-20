'use client';

import { ChevronRight, Clock } from 'lucide-react';
import { useState } from 'react';
import { Segmented, Sheet } from '@/components/ScreenKitForms';
import { Action, ListCard, Notice, PlainRow } from '@/components/ScreenKit';
import { SampleNote } from '@/components/SampleNote';
import { TickerLogo } from '@/components/TickerLogo';
import { FILING_CAVEAT, type Investor, type InvestorAction } from '@/lib/world-radar';

interface InvestorRadarProps {
  investors: Investor[];
  themesBySlug: Record<string, { name: string; emoji: string }>;
  smallCapSymbols: string[];
  /** False when no filing database is connected (Solo): the counts would be zeros that mean "not read", not "none found". */
  filingsConnected?: boolean;
}

/** Colour-coded chip tones per disclosed action. Accumulation greens, distribution amber/red. */
const ACTION_CHIP: Record<InvestorAction, string> = {
  new: 'border-positive/40 bg-positive-tint text-positive',
  increase: 'border-positive/40 bg-positive-tint text-positive',
  hold: 'border-line-hair bg-panel text-ink-2',
  reduce: 'border-accent-border bg-accent-tint text-accent',
  exit: 'border-negative/40 bg-negative/10 text-negative-soft',
  sold_options: 'border-accent-border bg-accent-tint text-accent',
  listed: 'border-line-hair bg-panel text-ink-2',
};

const ACTION_LABEL: Record<InvestorAction, string> = {
  new: 'NEW',
  increase: 'ADDED',
  hold: 'HELD',
  reduce: 'TRIMMED',
  exit: 'EXITED',
  sold_options: 'SHARES SOLD; OPTIONS HELD',
  listed: 'HOLDS',
};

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

/** One listed position (the filing's largest, held ones included): the issuer, what the filing says happened, and the weight - one row, the way the kit draws a list. */
function MoveRow({ move, inv, smallCap }: { move: Investor['moves'][number]; inv: Investor; smallCap: boolean }) {
  return (
    <li className="border-b border-line py-[8px] last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {move.symbol ? <TickerLogo symbol={move.symbol} companyName={move.name} size={36} drawn /> : null}
        {/* On a phone the name keeps a 10rem column and the weight and tag wrap under it: squeezed by them it was
            36px wide at 375px and names broke mid-word (walk, 20 Dec). From 640px up the sheet is wide enough for one line. */}
        <span data-testid="move-name" className="min-w-0 grow basis-40 sm:basis-0">
          <span className="block text-body font-semibold text-ink">
            {move.symbol || move.name}
            {smallCap ? <span className="ml-2 align-middle rounded border border-pending/40 bg-pending/10 px-1 py-px font-mono text-xs tracking-[0.08em] text-pending">SMALL CAP</span> : null}
          </span>
          {move.symbol ? <span className="block text-xs text-ink-3 [overflow-wrap:anywhere]">{move.name}</span> : null}
        </span>
        {typeof move.weightPct === 'number' ? (
          <span className="shrink-0 font-mono text-xs text-ink-2">
            {move.weightPct < 0.1 && move.weightPct > 0 ? '<0.1' : move.weightPct.toFixed(1)}% {inv.source === 'sec' ? 'of shares reported' : 'of book'}
          </span>
        ) : null}
        <span
          data-testid="move-chip"
          className={`rounded border px-1.5 py-0.5 font-mono text-[12px] tracking-[0.08em] ${ACTION_CHIP[move.action]} ${
            move.action === 'sold_options' ? 'w-full whitespace-normal break-words sm:w-auto sm:shrink-0' : 'shrink-0'
          }`}
        >
          {move.action === 'sold_options' && move.optionsHeld ? `SHARES SOLD; ${move.optionsHeld.toUpperCase()} STILL HELD` : ACTION_LABEL[move.action]}
        </span>
      </div>
      {move.shareClass && (
        <p data-testid="share-class" className="mt-1 text-[12px] leading-5 text-accent">
          {move.symbol ? `${move.symbol} is the issuer's ticker: ` : ''}this line is not common shares (OpenFIGI lists this CUSIP as {move.shareClass}).
        </p>
      )}
      {move.note && <p className="mt-1 text-[12px] leading-5 text-ink-3">{move.note}</p>}
    </li>
  );
}

/** An opened manager, in a sheet: when it filed, what it did, then the option lines apart. */
function ManagerOpened({ inv, themesBySlug, smallCapSet }: { inv: Investor; themesBySlug: InvestorRadarProps['themesBySlug']; smallCapSet: Set<string> }) {
  return (
    <div className="space-y-3">
      <div>
        <p className="text-sub text-ink-2">{inv.firm}</p>
        <p className="font-mono text-xs text-ink-3">
          Last tracked {inv.filingType} filing - period ended {inv.periodEnd} - filed {inv.filingDate} -{' '}
          {inv.source === 'sec' && !inv.filingUrl ? 'read from the SEC filing' : inv.source === 'sec' ? null : 'typed by hand'}
        </p>
        {inv.source === 'sec' && inv.filingUrl && (
          <a
            href={inv.filingUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="filing-link"
            className="-mt-0.5 inline-flex min-h-[44px] items-center text-[12px] text-accent underline underline-offset-2"
          >
            read from the SEC filing (opens EDGAR)
          </a>
        )}
        {inv.comparedWithPeriod && (
          <p className="mt-0.5 text-[12px] text-ink-3">
            A quarter is missing from our records: the changes shown are against the filing for the period ended {inv.comparedWithPeriod}, not the quarter before.
          </p>
        )}
        {inv.source === 'sec' && Date.now() - new Date(`${inv.periodEnd}T00:00:00Z`).getTime() > 135 * 86_400_000 && (
          <p className="mt-0.5 text-[12px] text-accent">Last filed {inv.filingDate}. This is the newest 13F we have, not a current picture.</p>
        )}
      </div>
      <p className="text-sub text-ink-2">{inv.strategy}</p>
      {inv.themes.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {inv.themes.map((slug) => {
            const theme = themesBySlug[slug];
            return (
              <span className="rounded border border-line-strong bg-panel px-1.5 py-0.5 text-xs text-ink-2" key={slug}>
                {theme ? `${theme.emoji} ${theme.name}` : slug}
              </span>
            );
          })}
        </div>
      )}
      {inv.moves.length > 0 ? (
        <ListCard title="Positions listed" label={`${inv.name} positions listed`}>
          {inv.moves.map((move, i) => <MoveRow key={`${move.symbol}-${move.action}-${i}`} move={move} inv={inv} smallCap={smallCapSet.has(move.symbol)} />)}
        </ListCard>
      ) : (
        <Notice headline="No positions listed" lines={['This filing listed no positions to show.']} />
      )}
      {inv.options && inv.options.length > 0 && (
        <div className="rounded-cell border border-line bg-panel p-2">
          <p className="text-[12px] uppercase tracking-[0.12em] text-ink-3">Option lines - not counted in any weight above</p>
          <p className="mt-1 text-[12px] leading-5 text-ink-3">
            {inv.options
              .slice(0, 5)
              .map((o) => `${o.symbol || o.name} ${o.kind}s over shares worth ${o.pctOfSharesBook.toFixed(1)}% of the share book`)
              .join('; ')}
            . A 13F lists the value of the shares the options cover, not what the options cost, and not whether they hedge shares held.
          </p>
        </div>
      )}
    </div>
  );
}

/** Managers shown before "Show all". */
const MANAGERS_TOP = 5;

/**
 * Investor Radar - what tracked elite managers disclosed in their latest filings.
 * The point of this page is the overlap between disciplined money and small caps:
 * a manager with a real research budget showing up in a small name is the signal.
 * All filing data is delayed and incomplete - research context, never copy-trading.
 */
export function InvestorRadar({ investors, themesBySlug, smallCapSymbols, filingsConnected = true }: InvestorRadarProps) {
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

  const holdersBySymbol = new Map<string, Set<string>>();
  for (const inv of sameQuarter) {
    for (const move of inv.moves) {
      if (!move.symbol) continue;
      const holders = holdersBySymbol.get(move.symbol) ?? new Set<string>();
      holders.add(inv.id);
      holdersBySymbol.set(move.symbol, holders);
    }
  }
  const convergence = [...holdersBySymbol.entries()]
    .filter(([, holders]) => holders.size >= 2)
    .map(([symbol, holders]) => ({ symbol, count: holders.size, name: sameQuarter.flatMap((inv) => inv.moves).find((m) => m.symbol === symbol)?.name ?? '' }))
    .sort((a, b) => b.count - a.count || a.symbol.localeCompare(b.symbol));

  return (
    <div className="space-y-3">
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

      {filingsConnected ? (
        <p data-testid="filing-counts" className="text-sub text-ink-2">
          {[`${official.length} ${official.length === 1 ? 'filing' : 'filings'} read`, `${newPositions} new ${newPositions === 1 ? 'position' : 'positions'}`, `${smallCapMoves} small ${smallCapMoves === 1 ? 'cap' : 'caps'} held`].join(' · ')}
        </p>
      ) : null}

      {filingsConnected && official.length > 0 && smallCapMoves === 0 && (
        <p className="text-xs leading-snug text-ink-2">
          None of the filings read disclosed a small cap, so there is no overlap to show yet. The count is zero, not missing.
        </p>
      )}

      <Segmented label="View filings" value={view} onChange={setView}
        options={[{ value: 'manager', label: 'Managers' }, { value: 'shared', label: 'Held by several' }]} />
      <div hidden={view !== 'manager'} className="space-y-3">
        <ListCard label="Managers">
          {(allManagers ? investors : investors.slice(0, MANAGERS_TOP)).map((inv) => (
            <li className="border-b border-line last:border-b-0" key={inv.id}>
              <button type="button" onClick={() => setOpened(inv.id)} className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left transition hover:bg-panel">
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-semibold text-ink">{inv.name}</span>
                  <span className="block text-sub text-ink-3">{inv.firm}</span>
                  <span className="block text-xs text-ink-3">{inv.filingType} · {inv.periodEnd} · {inv.source === 'sec' ? 'SEC' : `Entered by hand, ${monthYear(inv.periodEnd)}`}</span>
                  {inv.source === 'sec' && quarter && inv.periodEnd < quarter ? (
                    <span data-testid="old-filing" className="block text-xs font-semibold text-accent">Old filing: the others are for {dayWritten(quarter)}, this one is for {dayWritten(inv.periodEnd)}</span>
                  ) : null}
                </span>
                <span className="shrink-0 text-right font-mono text-sub tabular-nums text-ink-2">{inv.moves.length} {inv.moves.length === 1 ? 'position' : 'positions'} listed</span>
                <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-3" />
              </button>
            </li>
          ))}
        </ListCard>
        {!allManagers && investors.length > MANAGERS_TOP && (
          <Action quiet wide onClick={() => setAllManagers(true)}>
            Show all {investors.length}
          </Action>
        )}
        <Sheet open={Boolean(openInv)} title={openInv?.name ?? ''} onClose={() => setOpened(null)}>
          {openInv ? <ManagerOpened inv={openInv} themesBySlug={themesBySlug} smallCapSet={smallCapSet} /> : null}
        </Sheet>
      </div>

      <div hidden={view !== 'shared'} className="space-y-3">
        {quarter ? <p className="text-sub font-semibold text-ink">Quarter to {dayWritten(quarter)}</p> : null}
        {read.length === 0 ? (
          <Notice headline="No filings read yet" lines={['Every manager here is entered by hand, so there is nothing to compare.']} />
        ) : sameQuarter.length < 2 ? (
          <Notice headline="Not enough filings to compare" lines={[`Only ${sameQuarter.length} filing for the quarter to ${dayWritten(quarter as string)} has been read.`]} />
        ) : convergence.length > 0 ? (
          <ListCard title="Held by several" label="Held by several managers">
            {convergence.map(({ symbol, count, name }) => (
              <PlainRow key={symbol} name={symbol} second={name || undefined} value={`${count} of ${withPositions}`} />
            ))}
          </ListCard>
        ) : withPositions < 2 ? (
          <Notice headline="Not enough positions read" lines={['Fewer than two of these filings listed any positions.']} />
        ) : (
          <Notice headline="No overlap this quarter" lines={['No name is held by more than one tracked manager.']} />
        )}
        <p className="text-xs text-ink-3">{sameQuarter.length} of {investors.length} filings read.</p>
        {olderCount > 0 && (
          <p className="text-xs text-ink-3">{olderCount} {olderCount === 1 ? 'manager is' : 'managers are'} on a different quarter and left out.</p>
        )}
        <p className="text-xs text-ink-3">A report can include a sale.</p>
      </div>

      <section className="terminal-panel rounded-panel p-3">
        <p className="text-xs uppercase tracking-[0.12em] text-ink-3">What 13F does not show</p>
        <p className="mt-1.5 text-xs leading-4 text-ink-3">{FILING_CAVEAT}</p>
        <ul className="mt-1.5 space-y-1 text-xs leading-4 text-ink-3">
          {NOT_SHOWN.map((item) => (
            <li className="flex gap-1.5" key={item}>
              <span className="shrink-0 text-line-hair">-</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
