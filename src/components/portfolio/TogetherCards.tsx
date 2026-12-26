'use client';

/**
 * How your holdings move together, as portfolio-move-together-v3.html draws it: how they fell on their worst days, the
 * biggest thing they share, and what past falls of the S&P 500 would have done to what is held today. The sums are
 * `@/lib/moving-together` and the words `@/lib/together-card`; this reads the prices and places the pieces.
 *
 * What is open here is never in the page's address: a day or a fall is about the names someone holds.
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { FallRow } from '@/components/FallPictures';
import { LogoTile } from '@/components/LogoTile';
import { SectorCredit } from '@/components/market/SectorCredit';
import { SKELETON } from '@/components/phone/Figure';
import { useFallLimit } from '@/components/portfolio/useFallLimit';
import { Action, HeadlineFigure, ICON, Notice, SourceLine, TextAction } from '@/components/ScreenKit';
import { ChartKeys, MoveBars, seriesSlots, SplitBar, type SeriesSlot } from '@/components/ScreenKitCharts';
import { Sheet } from '@/components/ScreenKitForms';
import { ProgressTrack } from '@/components/ScreenKitTracks';
import { Sentences } from '@/components/Sentences';
import { DayHours, FallPair, FellDots, FellGrid, SquareKeys } from '@/components/TogetherPictures';
import { exchangeOf } from '@/lib/market-calendar';
import { formatWholeCurrency } from '@/lib/format';
import { dayInWords, writtenDay } from '@/lib/local-day';
import { nameList } from '@/lib/portfolio-first-card';
import type { ClosesBySymbol } from '@/lib/portfolio-lines';
import { holdingsKey } from '@/lib/request-holding-actions';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { forgetPortfolioFrame, requestPortfolioFrame, type FrameMarket } from '@/lib/request-portfolio-frame';
import {
  changeWords, daySessions, daySource, fallDates, fallsScale, fellWords, FLOORS, isReady, mostOfFall, moveWords, shortDay, togetherCard,
  type Counts, type FallsCard, type FirstCard, type ReadyFall, type SharedCard, type TogetherCard,
} from '@/lib/together-card';
import type { PortfolioHolding } from '@/types/scanner';

const CARD = 'terminal-panel min-w-0 rounded-panel p-4';
const SUB = 'text-sub leading-[1.4] text-ink-2';
const GO = <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />;
const ROWS = '-mb-[8px] mt-[8px] border-t border-line';
/** Names drawn before "Show all": a broker file can bring thirty. */
const NAMES = 9;
/** A part of the laptop's bar shorter than this has no room for its name beside it, so the names go under the bar. */
const ROOM = 0.07;

export interface TogetherRead {
  closes: ClosesBySymbol;
  market: Pick<FrameMarket, 'audPerUsd' | 'indices'>;
}
type Open = { kind: 'days' } | { kind: 'day'; day: string } | { kind: 'fall'; name: string } | { kind: 'how' };

/** Reads what the cards need. A read that failed says so and draws nothing in its place. */
export function TogetherCards({ holdings, account }: { holdings: PortfolioHolding[]; account: boolean }) {
  const key = holdingsKey(holdings);
  const { limit } = useFallLimit(account);
  const [turn, setTurn] = useState(0);
  const [read, setRead] = useState<{ key: string; turn: number; answer: TogetherRead | null } | null>(null);
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    Promise.all([requestHoldingCloses(key, '5y'), requestPortfolioFrame()]).then(([closes, market]) => {
      const some = closes && Object.values(closes).some((series) => (series?.closes.length ?? 0) > 0);
      // Without a market's own days, a day it was shut looks like a price that is missing.
      const days = market?.indices.USD && (market.indices.AUD || !key.split(',').some((symbol) => exchangeOf(symbol) === 'ASX'));
      if (live) setRead({ key, turn, answer: closes && some && market && days ? { closes, market } : null });
    });
    return () => {
      live = false;
    };
  }, [key, turn]);
  if (!key) return null;
  return (
    <TogetherView
      holdings={holdings}
      read={read?.key === key && read.turn === turn ? read.answer : undefined}
      limitPct={limit?.state === 'set' ? limit.pct : null}
      onAgain={() => {
        forgetPortfolioFrame();
        setTurn((last) => last + 1);
      }}
    />
  );
}

/** The cards for what was read. `read` is undefined while it is on its way and null when it failed. */
export function TogetherView({ holdings, read, limitPct, onAgain }: { holdings: PortfolioHolding[]; read: TogetherRead | null | undefined; limitPct: number | null; onAgain: () => void }) {
  const [open, setOpen] = useState<Open | null>(null);
  const card = useMemo(
    () => (read?.market.indices.USD ? togetherCard(holdings, read.closes, read.market.audPerUsd, { USD: read.market.indices.USD, AUD: read.market.indices.AUD }) : null),
    [holdings, read],
  );
  const single = new Set(holdings.map(({ symbol }) => symbol)).size === 1;
  const title = single ? 'How your holding moves' : 'How your holdings move together';
  if (read === undefined) return <Section title={title} busy><Reading /></Section>;
  if (!read) {
    return (
      <Section title={title}>
        <div className={`${CARD} grid gap-[12px]`}>
          <Notice kind="caution" headline="Prices could not be read just now" lines={['So no picture is drawn, and nothing here is a sample.']} />
          <Action quiet wide onClick={onAgain}>Try again</Action>
        </div>
      </Section>
    );
  }
  // Nothing held has a worth to weigh a day by. The page above says which names have no price.
  if (!card) return null;
  const slots = seriesSlots(card.names);
  const shared = card.first.kind === 'one' ? null : card.shared;
  const foot = <SourceLine source={card.source} linkLabel="How it is counted" onOpen={() => setOpen({ kind: 'how' })} />;
  return (
    <Section title={card.title}>
      <div className="grid items-start gap-[12px] xl:grid-cols-3 xl:gap-[16px]">
        <div className="grid min-w-0 gap-[12px]">
          <First first={card.first} ofWhat={card.ofWhat} names={card.names} onOpen={setOpen} />
          {/* On a phone the other two cards are a screen further down, so these figures have their day here too. Alone, the card has the line at the foot. */}
          {shared || card.falls ? <div className="xl:hidden">{foot}</div> : null}
        </div>
        {shared ? <Shared shared={shared} slots={slots} /> : null}
        {card.falls ? <Falls card={card.falls} ofWhat={card.ofWhat} limitPct={limitPct} single={single ? card.names[0]! : null} onOpen={(name) => setOpen({ kind: 'fall', name })} /> : null}
      </div>
      {shared?.credit ? <SectorCredit values={false} /> : null}
      {foot}
      {/* Each kind of sheet is its own, so what is read out starts at its top. */}
      {open ? <Opened key={open.kind} open={open} card={card} slots={slots} onOpen={setOpen} onClose={() => setOpen(null)} /> : null}
    </Section>
  );
}

function Section({ title, busy = false, children }: { title: string; busy?: boolean; children: ReactNode }) {
  return (
    <section aria-label={title} aria-busy={busy || undefined} className="grid min-w-0 gap-[12px]" data-together>
      <h2 className="text-title font-bold leading-[1.2] tracking-[-0.01em] text-ink">{title}</h2>
      {children}
    </section>
  );
}

function Reading() {
  return (
    <>
      {[['h-[12px] w-1/2', 'h-[34px] w-2/5', 'h-[20px] w-2/3', 'h-[176px] w-full', 'h-[20px] w-4/5'], ['h-[12px] w-1/2', 'h-[34px] w-2/5', 'h-[32px] w-full']].map((shapes, at) => (
        <div key={at} className={`${CARD} grid gap-[12px]`}>
          {shapes.map((shape) => <span key={shape} aria-hidden data-skeleton className={`block ${shape} ${SKELETON}`} />)}
        </div>
      ))}
      <span className="sr-only">Reading your past prices</span>
    </>
  );
}

/** Who is counted, and each name that is not with why. */
function Counted({ counts }: { counts: Counts | null }) {
  if (!counts) return null;
  const { line, coveredPct, out } = counts;
  return (
    <div className="mt-[12px]" data-counted>
      <p className="text-sub font-semibold text-ink">{line}</p>
      <div className="my-[8px]"><SplitBar label={line} parts={[{ name: 'Counted', share: coveredPct, tone: 'ink' }, { name: 'Not counted', share: 100 - coveredPct, tone: 'off' }]} /></div>
      <ul className={SUB}>
        {out.map(({ symbols, why }) => <li key={symbols.join()}>{nameList(symbols)}: {why}</li>)}
      </ul>
    </div>
  );
}

function First({ first, ofWhat, names, onOpen }: { first: FirstCard; ofWhat: string; names: string[]; onOpen: (open: Open) => void }) {
  const [all, setAll] = useState(false);
  if (first.kind === 'one') {
    return (
      <div className={CARD}>
        <h3 className="text-body font-[650] text-ink">{first.held === 'one' ? 'One holding, nothing to compare' : 'One holding to count, nothing to compare'}</h3>
        <p className={`mt-[4px] ${SUB}`}>Two or more show how they fall together.</p>
        <Counted counts={first.counts} />
      </div>
    );
  }
  if (first.kind === 'days') {
    const { count, of, short, since, counts } = first;
    return (
      <div className={CARD}>
        <HeadlineFigure label="Not enough days" value={`${count} of ${FLOORS.days}`} sub={of === 1 ? 'days with a price' : of === 2 ? 'days with a price for both' : `days with a price for all ${of}`} />
        <div className="my-[12px]"><ProgressTrack share={count / FLOORS.days} label={`${count} of the ${FLOORS.days} days it needs`} /></div>
        <ul className="border-t border-line">
          {short.map(({ symbol, days }, at) => (
            <li key={symbol} className="flex min-h-[52px] items-center gap-[12px] border-b border-line py-[8px]">
              <LogoTile symbol={symbol} />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-body font-semibold leading-[1.3] text-ink">{symbol}</span>
                <span className="block text-small leading-[1.4] text-ink-3">Prices held since {since[at]}</span>
              </span>
              <span className="shrink-0 text-body font-semibold tabular-nums text-ink">{days} {days === 1 ? 'day' : 'days'}</span>
            </li>
          ))}
        </ul>
        <Counted counts={counts} />
        <p className={`mt-[8px] ${SUB}`}>{FLOORS.days} is Lyra&apos;s own choice.</p>
      </div>
    );
  }
  if (first.kind === 'money') {
    const share = Math.floor(first.coveredPct);
    return (
      <div className={CARD}>
        <HeadlineFigure label="Not enough of your money" value={`${share}%`} sub={`of ${ofWhat} can be counted`} />
        <div className="my-[12px]"><ProgressTrack share={first.coveredPct / 100} ticks={[FLOORS.coveredPct / 100]} label={`${share}% counted, and it needs ${FLOORS.coveredPct}%`} /></div>
        <ul className="border-t border-line">
          {first.rows.map(({ symbols, why, aud }) => (
            <li key={symbols.join()} className="flex min-h-[52px] items-center gap-[12px] border-b border-line py-[8px]">
              {symbols.length === 1 ? <LogoTile symbol={symbols[0]!} /> : null}
              <span className="min-w-0 flex-1">
                <span className="block break-words text-body font-semibold leading-[1.3] text-ink">{nameList(symbols)}</span>
                <span className="block text-small leading-[1.4] text-ink-3">{why.charAt(0).toUpperCase() + why.slice(1)}</span>
              </span>
              {aud === null ? null : <span className="shrink-0 text-body font-semibold tabular-nums text-ink">{formatWholeCurrency(aud, 'AUD')}</span>}
            </li>
          ))}
        </ul>
        <p className={`mt-[8px] ${SUB}`}>It needs half, Lyra&apos;s own choice.</p>
      </div>
    );
  }
  const { of, typical, days, worst, deepest, counts } = first;
  if (!typical) {
    return (
      <div className={CARD}>
        <HeadlineFigure label="A typical worst day" value="None" sub={`No day fell, of ${days}`} />
        <Counted counts={counts} />
      </div>
    );
  }
  const counted = names.filter((symbol) => worst[0]!.moves.some((move) => move.symbol === symbol));
  return (
    <div className={CARD}>
      <HeadlineFigure label="A typical worst day" value={`${typical.worst} of ${of} fell`} />
      <div className="mt-[6px] grid gap-[2px] text-small text-ink-2">
        <p className="flex flex-wrap items-center gap-x-[8px] gap-y-[2px]"><FellDots fell={typical.worst} of={of} />{worst.length} worst {worst.length === 1 ? 'day' : 'days'}</p>
        <p className="flex flex-wrap items-center gap-x-[8px] gap-y-[2px]"><FellDots fell={typical.every} of={of} />{typical.every} of {of}, all {days} days</p>
      </div>
      <Counted counts={counts} />
      <div className="mt-[16px]"><FellGrid days={worst} names={all ? counted : counted.slice(0, NAMES)} deepest={deepest} onDay={(day) => onOpen({ kind: 'day', day })} /></div>
      {!all && counted.length > NAMES ? <TextAction label={`Show all ${counted.length}`} onClick={() => setAll(true)} /> : null}
      <div className="mt-[8px]"><SquareKeys label="What the squares mean" keys={[{ says: 'Did not fall', look: 'not' }, { says: 'Fell', look: 'fell' }, { says: 'Fell further', look: 'further' }]} /></div>
      <ul className={ROWS}><FallRow name="See each day" onClick={() => onOpen({ kind: 'days' })} end={GO} /></ul>
    </div>
  );
}

function Shared({ shared, slots }: { shared: SharedCard; slots: Map<string, SeriesSlot> }) {
  const { value, what, note, parts, sector } = shared;
  const total = parts.reduce((sum, { aud }) => sum + aud, 0);
  const bar = (part: SharedCard['parts'][number]) => ({
    label: `${part.name}: ${nameList(part.names.map(({ symbol }) => symbol))}`,
    parts: part.names.map(({ symbol, aud }) => ({ name: symbol, share: aud, tone: slots.get(symbol) ?? ('other' as const) })),
  });
  const roomy = parts.every((part) => part.names.every(({ aud }) => aud / total >= ROOM));
  const keys = parts.flatMap((part) => part.names.map(({ symbol }) => ({ name: symbol, slot: slots.get(symbol) ?? ('other' as const) })));
  return (
    <div className={CARD}>
      <HeadlineFigure label="Biggest thing they share" value={value} sub={what} note={note} />
      <div className="mt-[12px] xl:hidden" data-money-bar="across">
        <div className="flex gap-[8px]">
          {parts.map((part) => <div key={part.name} className="min-w-[2px] basis-0" style={{ flexGrow: part.aud }}><SplitBar size="tall" {...bar(part)} /></div>)}
        </div>
        {/* Each name starts under its own part, unless the part is too narrow for it. */}
        <div className="mt-[4px] flex gap-[8px] text-small text-ink-2">
          {parts.map((part) => <p key={part.name} className="min-w-max basis-0" style={{ flexGrow: part.aud }}>{part.name}</p>)}
        </div>
      </div>
      <div className="mt-[12px] hidden h-[308px] flex-col gap-[8px] xl:flex" data-money-bar="upright">
        {parts.map((part) => (
          <div key={part.name} className="flex min-h-[20px] basis-0 gap-[12px]" style={{ flexGrow: part.aud }}>
            <SplitBar size="upright" {...bar(part)} />
            <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
              {roomy ? part.names.map(({ symbol, aud }) => <span key={symbol} className="flex basis-0 items-center text-sub font-semibold text-ink" style={{ flexGrow: aud }}>{symbol}</span>) : null}
            </div>
            <p className="flex w-[104px] shrink-0 items-center border-l-2 border-line-strong pl-[12px] text-sub text-ink-2">{part.short}</p>
          </div>
        ))}
      </div>
      <div className={`mt-[8px] ${roomy ? 'xl:hidden' : ''}`}><ChartKeys label="Your holdings" keys={keys} /></div>
      {sector ? <p className={`mt-[8px] ${SUB}`}>{sector}</p> : null}
    </div>
  );
}

function Falls({ card, ofWhat, limitPct, single, onOpen }: { card: FallsCard; ofWhat: string; limitPct: number | null; single: string | null; onOpen: (name: string) => void }) {
  if (card.kind === 'none') {
    return (
      <div className={CARD}>
        <HeadlineFigure label="S&P 500 falls" value="None" sub="of 10% or more, from start to finish, in the five years Lyra holds" />
      </div>
    );
  }
  if (card.kind === 'money') {
    return (
      <div className={CARD}>
        <h3 className="text-body font-[650] text-ink">S&amp;P 500 falls: not enough</h3>
        <p className={`mt-[4px] ${SUB}`}><Sentences plain headline={card.says[0] ?? ''} lines={card.says.slice(1)} /></p>
      </div>
    );
  }
  const { first, falls, what, counts } = card;
  const own = single ? `Your ${single}` : 'Your holdings';
  const figures = falls.map((fall) => ({ name: fall.name, index: fall.pct, own: isReady(fall) ? fall.on.pct : null }));
  const said = figures.map((fall) => `${fall.name}: the S&P 500 ${moveWords(fall.index)}, ${fall.own === null ? 'too few of your holdings had prices' : `${own.replace('Your', 'your')} ${moveWords(fall.own)}`}.`);
  return (
    <div className={CARD}>
      <HeadlineFigure label="S&P 500 falls" value={moveWords(first.on.pct)} sub={what} note="Not a forecast." />
      <Counted counts={counts} />
      <div className="mt-[8px]"><FallPair falls={figures} {...fallsScale(falls, limitPct)} limitPct={limitPct} label={[...said, ...(limitPct === null ? [] : [`Your limit is -${limitPct}%.`])].join(' ')} /></div>
      <div className="mt-[8px]"><SquareKeys label="What the columns are" keys={[{ says: 'S&P 500', look: 'not' }, { says: own, look: 'further' }]} /></div>
      <ul className={ROWS}>
        {falls.map((fall) =>
          isReady(fall) ? (
            <FallRow key={fall.name} name={fall.name} second={`${fall.days} trading days`} onClick={() => onOpen(fall.name)} end={<span className="flex shrink-0 items-center gap-[12px] text-body font-semibold tabular-nums text-ink">{changeWords(fall.on.money)}{GO}</span>} />
          ) : (
            <FallRow key={fall.name} name={fall.name} second={`Under half of ${ofWhat} had prices then`} value="Not enough" />
          ),
        )}
      </ul>
    </div>
  );
}

/* ---- the sheets ---- */

/** The day a sheet's figures are from. Every sheet has one. */
const SheetSource = ({ children }: { children: string }) => <p className="text-xs leading-relaxed text-ink-3">{children}</p>;

function Opened({ open, card, slots, onOpen, onClose }: { open: Open; card: TogetherCard; slots: Map<string, SeriesSlot>; onOpen: (open: Open) => void; onClose: () => void }) {
  if (open.kind === 'how') return <HowCounted card={card} onClose={onClose} />;
  if (open.kind === 'fall') {
    const fall = card.falls?.kind === 'ready' ? card.falls.falls.find((one) => one.name === open.name) : undefined;
    return fall && isReady(fall) ? <OneFall fall={fall} card={card} slots={slots} onClose={onClose} /> : null;
  }
  if (card.first.kind !== 'ready') return null;
  const { worst, of } = card.first;
  if (open.kind === 'days') {
    return (
      <Sheet open title={worst.length === 1 ? 'The worst day' : `The ${worst.length} worst days`} onClose={onClose}>
        <div className="grid gap-[12px]">
          <ul>
            {worst.map(({ day, pct, fell }) => (
              <FallRow key={day} name={writtenDay(day)} second={fellWords(fell, of)} onClick={() => onOpen({ kind: 'day', day })} end={<span className="flex shrink-0 items-center gap-[12px] text-body font-semibold tabular-nums text-ink">{moveWords(pct)}{GO}</span>} />
            ))}
          </ul>
          <SheetSource>{card.source}</SheetSource>
        </div>
      </Sheet>
    );
  }
  const at = worst.findIndex(({ day }) => day === open.day);
  const day = worst[at];
  if (!day) return null;
  const sessions = daySessions(day.day, day.moves.map(({ symbol }) => symbol), card.newYork);
  const [before, after] = [worst[at - 1], worst[at + 1]];
  return (
    <Sheet open title={`${dayInWords(day.day).split(' ')[0]} ${writtenDay(day.day)}`} onClose={onClose}>
      <div className="grid gap-[12px]">
        <HeadlineFigure label={day.place} value={moveWords(day.pct)} note={fellWords(day.fell, of)} />
        <MoveBars label="What each holding did" rows={day.moves.map(({ symbol, pct }) => ({ name: symbol, value: pct, text: moveWords(pct), slot: slots.get(symbol), plain: pct === 0 }))} />
        {sessions ? (
          <div className="border-t border-line pt-[12px]">
            <h3 className="mb-[8px] text-small font-semibold text-ink-3">One day, Sydney time</h3>
            <DayHours sessions={sessions} />
          </div>
        ) : null}
        <div className="grid grid-cols-2 gap-[8px]">
          {before ? <Action quiet onClick={() => onOpen({ kind: 'day', day: before.day })}><ChevronLeft aria-hidden size={ICON.small} strokeWidth={ICON.stroke} /><span className="sr-only">Before it, </span>{shortDay(before.day)}</Action> : <span />}
          {after ? <Action quiet onClick={() => onOpen({ kind: 'day', day: after.day })}><span className="sr-only">After it, </span>{shortDay(after.day)}<ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} /></Action> : null}
        </div>
        <SheetSource>{daySource(day.day, day.moves.map(({ symbol }) => symbol), card.newYork)}</SheetSource>
      </div>
    </Sheet>
  );
}

function OneFall({ fall, card, slots, onClose }: { fall: ReadyFall; card: TogetherCard; slots: Map<string, SeriesSlot>; onClose: () => void }) {
  const { names, money, pct } = fall.on;
  const had = pct === 0 ? null : (money / pct) * 100;
  const most = mostOfFall(fall);
  const lost = names.filter((name) => name.money < 0);
  return (
    <Sheet open title={`The ${fall.name} fall`} onClose={onClose}>
      <div className="grid gap-[12px]">
        <div>
          <HeadlineFigure label={`${fallDates(fall)}, ${fall.days} trading days`} value={changeWords(money)} />
          {had === null ? null : <p className="mt-[2px] text-body text-ink-2">{formatWholeCurrency(had, 'AUD')} would have been {formatWholeCurrency(had + money, 'AUD')}</p>}
        </div>
        {lost.length > 1 ? <SplitBar size="tall" label={`Of the money lost: ${lost.map((name) => `${name.symbol} ${formatWholeCurrency(-name.money, 'AUD')}`).join(', ')}`} parts={lost.map((name) => ({ name: name.symbol, share: -name.money, tone: slots.get(name.symbol) ?? ('other' as const) }))} /> : null}
        {most ? <p className={SUB}>{most}</p> : null}
        <ul className="border-t border-line">
          {names.map((name) => {
            const share = card.shareOf(name.symbol);
            return (
              <li key={name.symbol} className="flex min-h-[52px] items-center gap-[12px] border-b border-line py-[8px]">
                <LogoTile symbol={name.symbol} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-body font-semibold leading-[1.3] text-ink">{name.symbol}</span>
                  {share === null ? null : <span className="block text-small leading-[1.4] text-ink-3">{share < 1 ? 'Under 1' : Math.round(share)}% of {card.allValued ? 'your money' : card.ofWhat}</span>}
                </span>
                <span className="shrink-0 text-right text-body font-semibold tabular-nums text-ink">
                  {changeWords(name.money)}
                  <span className="block text-small font-normal text-ink-3">{moveWords(name.pct)}</span>
                </span>
              </li>
            );
          })}
        </ul>
        {fall.out.length ? <ul className={SUB}>{fall.out.map(({ symbols, why }) => <li key={symbols.join()}>{nameList(symbols)}: {why}</li>)}</ul> : null}
        <p className="text-xs leading-relaxed text-ink-3">
          <span className="block">S&amp;P 500 over the same days: {moveWords(fall.pct)}</span>
          <span className="block">{card.source.replace('Prices: ', 'Past prices: ')}</span>
          {/* What is held is worth what the page above says, which moves during the day: it is newer than the last close. */}
          <span className="block">Today&apos;s money: as at the top of this page</span>
        </p>
      </div>
    </Sheet>
  );
}

function HowCounted({ card, onClose }: { card: TogetherCard; onClose: () => void }) {
  const { days, coveredPct, left } = card.counted;
  const share = Math.floor(coveredPct + 1e-6);
  const floor = (name: string, yours: string, filled: number, tick: number) => (
    <div className="grid gap-[8px]">
      <p className="flex flex-wrap justify-between gap-x-[8px] text-sub text-ink-2">{name} <b className="font-semibold text-ink">{yours}</b></p>
      <ProgressTrack share={filled} ticks={[tick]} label={`${name}. ${yours}`} />
    </div>
  );
  return (
    <Sheet open title="How it is counted" onClose={onClose}>
      <div className="grid gap-[12px]">
        <p className={SUB}><Sentences plain headline="What you hold today, put through past days." lines={['Not what you held then.']} /></p>
        <div className="grid gap-[16px]">
          <h3 className="text-small font-semibold text-ink-3">Two floors, Lyra&apos;s own choice</h3>
          {floor(`At least ${FLOORS.days} days`, `You: ${days}`, days / Math.max(days, FLOORS.days), FLOORS.days / Math.max(days, FLOORS.days))}
          {floor(`At least half of ${card.ofWhat}`, `You: ${share}%`, coveredPct / 100, FLOORS.coveredPct / 100)}
        </div>
        <ul className="border-t border-line">
          <FallRow name="Typical" second="The middle day, once days are put in order" />
          <li className="border-b border-line py-[6px]">
            <span className="block text-body font-semibold leading-[1.3] text-ink">Days left out</span>
            <span className="block text-small leading-[1.4] text-ink-3">
              <Sentences plain headline={`${left.shut} when New York was shut, ${left.two} after an ASX holiday, ${left.price} for a missing price.`} lines={['None filled in.']} />
            </span>
          </li>
          <FallRow name="Market falls" second="10% or more, high to low, once over" />
          <FallRow name="Not counted" second="Dividends, and the dollar rate moving" />
        </ul>
        <SheetSource>{card.source}</SheetSource>
      </div>
    </Sheet>
  );
}
