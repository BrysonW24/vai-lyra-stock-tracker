'use client';

/**
 * How far down from the top, as chart-drawdown-v3.html draws it (approved by the founder, 25 Dec 2026): what you hold
 * below its own peak against the fall you said you would sit through, a small picture a name, and one name opened.
 * The words, the scale and the points are worked out in `@/lib/fall-card`; this reads the closes and places the pieces.
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FallChart, FallRow, FallSpark } from '@/components/FallPictures';
import { HandsOver } from '@/components/HandsOver';
import { LogoTile } from '@/components/LogoTile';
import { SKELETON } from '@/components/phone/Figure';
import { useFallLimit } from '@/components/portfolio/useFallLimit';
import { Action, HeadlineFigure, ICON, Notice, RowActions, SourceLine, Tag, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { OpeningRow, Sheet, SpanSwitch, TextField } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { holdingsFall, type FallSpan } from '@/lib/below-peak';
import { fallCard, fallTiles, nameFall, type LimitRead } from '@/lib/fall-card';
import { FallLimitInput, MAX_FALL_LIMIT_PCT, MIN_FALL_LIMIT_PCT } from '@/lib/fall-limit';
import { howItWorks } from '@/lib/how-it-works-links';
import { dayInWords } from '@/lib/local-day';
import { whyWords } from '@/lib/portfolio-first-card';
import { namesBySize, type ClosesBySymbol } from '@/lib/portfolio-lines';
import { ADD_PURCHASE_DATE_HREF } from '@/lib/portfolio-totals';
import { holdingsKey } from '@/lib/request-holding-actions';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { requestPortfolioFrame } from '@/lib/request-portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

const YOURS: Array<{ value: FallSpan; label: string }> = [
  { value: '6M', label: '6M' },
  { value: '1Y', label: '1Y' },
  { value: 'Held', label: 'Since bought' },
];
const ONE_NAME: Array<{ value: FallSpan; label: string }> = [
  { value: '6M', label: '6M' },
  { value: '1Y', label: '1Y' },
  { value: '5Y', label: '5Y' },
];
/** Tiles shown before "Show all": a broker file can bring thirty names. */
const TILES = 6;
const LINKS = 3;
const CARD = 'terminal-panel rounded-panel p-4';

/** A price and the day's move, as the page around the card says them. */
export interface NameNow {
  company?: string;
  price: string | null;
  move: { text: string; tone: 'up' | 'down' | 'flat' } | null;
}
const MOVE = { up: 'text-positive', down: 'text-negative-soft', flat: 'text-ink-2' } as const;

/** Five years of closes for some names. `closes` is undefined while they are read and null when they could not be. */
function useCloses(key: string): { closes: ClosesBySymbol | null | undefined; again: () => void } {
  const [read, setRead] = useState<{ key: string; closes: ClosesBySymbol | null } | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    requestHoldingCloses(key, '5y').then((answer) => {
      // An answer with no prices in it for any name is a read that failed.
      const some = answer && Object.values(answer).some((series) => (series?.closes.length ?? 0) > 0);
      if (live) setRead({ key, closes: some ? answer : null });
    });
    return () => {
      live = false;
    };
  }, [key, turn]);
  return {
    closes: read?.key === key ? read.closes : undefined,
    again: () => {
      setRead(null);
      setTurn((last) => last + 1);
    },
  };
}

/** The last day any of these closes is from, for the source line. */
function sourceOf(closes: ClosesBySymbol | null | undefined): string {
  let last: { day: string; open: boolean } | null = null;
  for (const series of Object.values(closes ?? {})) {
    const day = series?.dates[series.dates.length - 1];
    if (series && day && (!last || day > last.day)) last = { day, open: series.lastDayFinished === false };
  }
  return last ? `Prices: Yahoo Finance, ${dayInWords(last.day)}${last.open ? ' so far' : ' close'}` : 'Prices: Yahoo Finance';
}

const Facts = ({ facts }: { facts: string[] }) =>
  facts.length ? <p className="mt-[8px] text-sub leading-[1.4] text-ink-2"><Sentences plain headline={facts[0]!} lines={facts.slice(1)} /></p> : null;

/** The four grey shapes the card leaves while it reads, as tall as what will replace them. */
function Reading() {
  return (
    <div className="grid gap-[12px]">
      {['h-[14px] w-1/2', 'h-[34px] w-2/5', 'h-[44px] w-full', 'h-[176px] w-full'].map((shape) => <span key={shape} aria-hidden data-skeleton className={`block ${shape} ${SKELETON}`} />)}
      <span className="sr-only">Reading your past prices</span>
    </div>
  );
}

function NotRead({ says = 'Your past prices did not load.', onAgain }: { says?: string; onAgain: () => void }) {
  return (
    <div className="grid gap-[12px]">
      <Notice kind="trouble" headline={says} lines={['Nothing is shown in its place.']} />
      <Action quiet wide onClick={onAgain}>Try again</Action>
    </div>
  );
}

/** Asks for the reader's own limit, or changes it. The box starts empty: no number is suggested. */
function LimitSheet({ limit, account, onSave, onClose }: { limit: LimitRead; account: boolean; onSave: (pct: number | null) => Promise<string[] | null>; onClose: () => void }) {
  const [typed, setTyped] = useState(limit.state === 'set' ? String(limit.pct) : '');
  const [error, setError] = useState<string[] | undefined>();
  const [busy, setBusy] = useState(false);
  async function keep(pct: number | null) {
    setBusy(true);
    const wrong = await onSave(pct);
    setBusy(false);
    if (wrong) setError(wrong);
    else onClose();
  }
  function submit() {
    const read = FallLimitInput.safeParse({ limitPct: typed.trim() === '' ? null : Number(typed) });
    if (read.success) void keep(read.data.limitPct);
    else setError([`Enter a whole number from ${MIN_FALL_LIMIT_PCT} to ${MAX_FALL_LIMIT_PCT}.`]);
  }
  return (
    <Sheet open title="How deep a fall would you sit through?" onClose={onClose}>
      <form noValidate className="grid gap-[12px]" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <TextField
          label="Percent below your peak"
          value={typed}
          onChange={(value) => { setTyped(value); setError(undefined); }}
          inputMode="numeric"
          input={{ name: 'limit', autoComplete: 'off', maxLength: 2, enterKeyHint: 'done' }}
          suffix={<span aria-hidden className="pr-[8px] text-body text-ink-3">%</span>}
          hint={<Sentences plain headline={account ? 'Only you see it.' : 'Kept on this device.'} lines={['It is a line on your chart and nothing else.']} />}
          error={error ? <Sentences plain headline={error[0]} lines={error.slice(1)} /> : undefined}
        />
        <Action wide type="submit" disabled={busy}>Save</Action>
        {limit.state === 'set' ? <Action quiet wide disabled={busy} onClick={() => void keep(null)}>Remove my limit</Action> : null}
      </form>
    </Sheet>
  );
}

/** The two cards under "You against the S&P 500". `nowOf` gives the price and the day's move the page already shows. */
export function FallCards({ holdings, account, currency, nowOf, onOpen }: {
  holdings: PortfolioHolding[];
  account: boolean;
  /** What the money in the fall is given in. */
  currency: string;
  nowOf: (symbol: string) => NameNow;
  onOpen: (symbol: string) => void;
}) {
  const { closes, again } = useCloses(holdingsKey(holdings));
  const { limit, save } = useFallLimit(account);
  const [rate, setRate] = useState<{ audPerUsd: number | null } | null>(null);
  const [span, setSpan] = useState<FallSpan>('1Y');
  const [asking, setAsking] = useState(false);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    requestPortfolioFrame().then((market) => {
      if (live) setRate({ audPerUsd: market?.audPerUsd ?? null });
    });
    return () => {
      live = false;
    };
  }, []);

  if (holdings.length === 0) return null;
  const loading = closes === undefined || limit === null || rate === null;
  const held = loading || !closes ? null : holdingsFall(holdings, closes, rate.audPerUsd, currency);
  const card = held ? fallCard(held, span, limit!, currency) : null;
  const limitPct = limit?.state === 'set' ? limit.pct : null;
  const names = namesBySize(holdings, rate?.audPerUsd ?? null);
  const tiles = loading || !closes ? null : fallTiles(names, closes, limitPct);
  const undated = [...new Set((held?.leftOut ?? []).filter((row) => row.reason === 'date').map((row) => row.symbol))];
  const leftOut = held && held.leftOut.length ? `Not in the line: ${whyWords(held.leftOut)}.` : null;
  const change = limit?.state === 'set' ? <span className="-my-[12px] inline-flex"><TextAction label="Change" ariaLabel="Change your limit" onClick={() => setAsking(true)} /></span> : null;

  let body: ReactNode;
  if (loading) body = <Reading />;
  else if (!closes) body = <NotRead onAgain={again} />;
  else if (!card) {
    body = (
      <>
        <h2 className={kitLabelClass}>Below your peak</h2>
        <p className="mt-[4px] text-body text-ink-2">There is no line for your holdings yet.</p>
      </>
    );
  } else {
    body = (
      <>
        <HeadlineFigure label={card.label} value={card.value} />
        {card.past ? <p className="mt-[4px] flex flex-wrap items-center gap-x-[12px]"><Tag kind="caution">{card.past}</Tag>{change}</p> : null}
        {card.sub ? <p className="mt-[2px] flex flex-wrap items-center gap-x-[12px] text-body text-ink-2">{card.sub}{limitPct !== null && card.sub.startsWith('Your limit') ? change : null}</p> : null}
        {card.note ? <p className="mt-[2px] text-small text-ink-3">{card.note}</p> : null}
        {card.periods ? <div className="mt-[16px]"><SpanSwitch label="Period of the fall" value={span} onChange={setSpan} options={YOURS} /></div> : null}
        <div className={card.periods ? 'mt-[8px]' : 'mt-[16px]'}><FallChart picture={card.picture} label={card.spoken} wide /></div>
      </>
    );
  }
  const facts = [...(card?.facts ?? []), ...(leftOut ? [leftOut] : [])];
  // The limit said beside its line has "Change" there. With no line drawn for it yet, it is said here, so it can still be changed.
  const limitSaid = Boolean(card?.past || card?.sub?.startsWith('Your limit'));
  const rows = closes && !loading ? [
    card?.most ? <FallRow key="most" name={card.most.name} second={card.most.second} onClick={() => onOpen(card.most!.symbol)} end={<ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />} /> : null,
    card?.toGetBack ? <FallRow key="back" name="To get back to your peak" value={card.toGetBack} /> : null,
    limitPct !== null && !limitSaid ? (
      <FallRow key="limit" name={`Your limit is -${limitPct}%`} second={card ? 'Drawn here once there are 20 days of prices' : 'Drawn on each name'} end={<span className="shrink-0"><TextAction label="Change" ariaLabel="Change your limit" onClick={() => setAsking(true)} /></span>} />
    ) : null,
    limit?.state === 'none' && card?.periods ? (
      <FallRow key="ask" name="How deep a fall would you sit through?" second="Lyra draws your line on this chart" end={<span className="shrink-0"><Action quiet onClick={() => setAsking(true)}>Set it</Action></span>} />
    ) : null,
  ].filter(Boolean) : [];

  return (
    <div className="grid items-start gap-[12px] xl:grid-cols-[3fr_2fr] xl:gap-[16px]" data-fall-cards>
      <div className="grid min-w-0 gap-[12px]">
        <section className={CARD} aria-label="How far below your peak" aria-busy={loading || undefined}>
          {body}
          <Facts facts={facts} />
          {undated.length ? (
            <div className="mt-[8px]">
              <RowActions>
                {undated.slice(0, LINKS).map((symbol) => (
                  <HandsOver key={symbol} to="purchase-date" symbol={symbol} className="inline-flex">
                    <TextAction href={ADD_PURCHASE_DATE_HREF} label={`Open ${symbol}`} ariaLabel={`Open ${symbol} to add its purchase date`} />
                  </HandsOver>
                ))}
              </RowActions>
            </div>
          ) : null}
          {rows.length ? <ul className="-mb-[8px] mt-[4px]">{rows}</ul> : null}
        </section>
        {closes ? <SourceLine source={sourceOf(closes)} href={howItWorks('watchlistPortfolio')} /> : null}
      </div>
      {tiles ? (
        <section className="terminal-panel min-w-0 rounded-panel p-4 pt-[12px]" aria-label="Each name, below its own peak">
          <h2 className="text-body font-[650] text-ink">Each name, below its own peak</h2>
          <p className="mb-[12px] mt-[2px] text-sub text-ink-2">{tiles.second}</p>
          <ul aria-label="Your names" className="grid grid-cols-2 gap-[8px]">
            {(all ? tiles.tiles : tiles.tiles.slice(0, TILES)).map(({ symbol, depths, words }) => {
              const now = nowOf(symbol);
              return (
                <li key={symbol} className="flex min-w-0">
                  <button type="button" data-open-holding={fallKey(symbol)} onClick={() => onOpen(symbol)} className="grid w-full min-w-0 content-start gap-[6px] rounded-control border border-line p-[8px] text-left transition hover:bg-well">
                    <span className="flex min-w-0 items-center gap-[8px]">
                      <LogoTile symbol={symbol} name={now.company} size="tile" />
                      <span className="min-w-0 break-words text-sub font-semibold text-ink">{symbol}</span>
                    </span>
                    {depths ? <FallSpark depths={depths} bottom={tiles.bottom} limitPct={limitPct} /> : null}
                    <span className="flex flex-wrap items-center justify-between gap-x-[8px] gap-y-[2px] text-small tabular-nums">
                      <span className="text-sub font-semibold text-ink">{now.price ?? 'Not priced yet'}</span>
                      {now.move ? <span className={MOVE[now.move.tone]}>{now.move.text}</span> : null}
                    </span>
                    <span className="text-small leading-[1.4] text-ink-3">{words}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {!all && tiles.tiles.length > TILES ? <div className="-mb-[8px] mt-[4px]"><TextAction label={`Show all ${tiles.tiles.length}`} onClick={() => setAll(true)} /></div> : null}
        </section>
      ) : null}
      {asking && limit ? <LimitSheet limit={limit} account={account} onSave={save} onClose={() => setAsking(false)} /> : null}
    </div>
  );
}

const FALL = 'fall:';
/** The history entry's name for one name's fall, beside the holdings' own keys. */
export const fallKey = (symbol: string) => `${FALL}${symbol}`;
export const fallSymbol = (key: string | null) => (key?.startsWith(FALL) ? key.slice(FALL.length) : null);

/** One name below its own peak: the card and its rows, for Portfolio's opened name and the stock page of a name you hold. */
export function NameFallCard({ symbol, currency, account, reason }: { symbol: string; currency: string; account: boolean; reason?: string }) {
  const { closes, again } = useCloses(symbol);
  const { limit } = useFallLimit(account);
  const [span, setSpan] = useState<FallSpan>('1Y');
  const loading = closes === undefined || limit === null;
  const name = loading || !closes ? null : nameFall(symbol, closes[symbol], currency, span, limit.state === 'set' ? limit.pct : null);
  return (
    <div className="grid min-w-0 gap-[12px]" data-name-fall={symbol}>
      <section className={CARD} aria-label={`${symbol} below its own peak`} aria-busy={loading || undefined}>
        {loading ? <Reading /> : !name ? <NotRead says={`No past prices were read for ${symbol}.`} onAgain={again} /> : (
          <>
            <HeadlineFigure label={name.label} value={name.value} />
            <p className="mt-[2px] text-body text-ink-2">{name.sub}</p>
            {name.periods ? <div className="mt-[16px]"><SpanSwitch label="Period of the fall" value={span} onChange={setSpan} options={ONE_NAME} /></div> : null}
            <div className={name.periods ? 'mt-[8px]' : 'mt-[16px]'}><FallChart picture={name.picture} label={name.spoken} /></div>
            <Facts facts={name.facts} />
          </>
        )}
      </section>
      {name ? (
        <ul className="terminal-panel rounded-panel px-4" aria-label={`${symbol} and its peak`}>
          <FallRow name="Its peak" second={name.peak.day} value={name.peak.price} />
          {name.toGetBack ? <FallRow name="To get back there" second="More than it fell, because it starts lower" value={name.toGetBack} /> : null}
          {reason ? <OpeningRow name="Why you own it" second="Your note" chevron="right"><p className="whitespace-pre-line break-words text-sub text-ink">{reason}</p></OpeningRow> : null}
        </ul>
      ) : null}
      {name ? <SourceLine source={sourceOf(closes)} href={howItWorks('watchlistPortfolio')} /> : null}
    </div>
  );
}

/** One name opened from its tile, over Portfolio's own list. */
export function NameFallPage({ symbol, now, currency, account, reason, onBack }: { symbol: string; now: NameNow; currency: string; account: boolean; reason?: string; onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.documentElement.scrollTo?.({ top: 0, behavior: 'instant' });
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="mx-auto grid max-w-3xl min-w-0 gap-[12px] pb-28 xl:pb-6">
      <div className="flex min-w-0 items-center gap-[8px]">
        <button type="button" onClick={onBack} aria-label="Back to Portfolio" className="-ml-[12px] grid h-11 w-11 shrink-0 place-items-center text-ink-2">
          <ChevronLeft aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />
        </button>
        <LogoTile symbol={symbol} name={now.company} size="tile" />
        <div className="min-w-0">
          <h1 ref={heading} tabIndex={-1} className="break-words text-title font-bold leading-tight text-ink outline-none">{symbol}</h1>
          <p className="text-sub text-ink-2">
            {[now.company, now.price].filter(Boolean).join(' · ')}
            {now.move ? <span className={MOVE[now.move.tone]}> {now.move.text}</span> : null}
          </p>
        </div>
      </div>
      <NameFallCard symbol={symbol} currency={currency} account={account} reason={reason} />
    </div>
  );
}
