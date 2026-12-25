'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Action, KeyValueLine, KeyValueRow, ListCard, Notice, ReasonTags, TickerRow } from '@/components/ScreenKit';
import { DoneLine, Segmented, Sheet, TextField } from '@/components/ScreenKitForms';
import { PinnedFoot } from '@/components/practice/PinnedFoot';
import type { PlanToTry } from '@/components/practice/TryWithPretendMoney';
import { dayInWords } from '@/lib/local-day';
import { moneyNamed, wholeMoneyNamed } from '@/lib/money-named';
import { PAPER_BOT_MAX_SHARES } from '@/lib/trading/paper-bot-link';
import type { PaperIdea } from '@/lib/trading/paper-idea';
import type { PaperTryChecks, PaperTryFill, PaperTryOffer, PaperTrySize } from '@/lib/trading/paper-try';

/**
 * The sheet behind "Try it with pretend money" (mockups/pretend-trade, the founder's yes of 25 Dec 2026). It
 * shows the price, one thing that could go wrong, what the pretend money buys with its costs, and then buys.
 * It says pretend at every step, and the address it posts to can only write to the practice account. The total
 * and Buy stay in view however short the phone is, so it is two taps and nobody buys with the cost out of sight.
 *
 * Every figure is the server's. The browser sends back the order it was given, the levels typed and the most it
 * may cost, so a price that has gone up since is asked about again and never spent.
 */

const TITLE = 'Try it with pretend money';
const ADDRESS = '/api/trading/paper-try';
/** Where these trades are shown with their results. */
const RESULTS = '/track-record#pretend-trades';
const PRACTICE = '/paper-bot';
/** How long a typed number of shares rests before it is priced. */
const TYPING_MS = 400;

const FUND = {
  'STW.AX': { name: 'ASX 200 fund', why: 'STW, since this is an ASX share' },
  QQQ: { name: 'Nasdaq-100 fund', why: 'QQQ, since this is a US share' },
} as const;

interface Said {
  headline: string;
  lines?: string[];
}
type Step =
  | { at: 'reading' }
  | { at: 'stopped'; said: Said; signIn?: boolean }
  | { at: 'ready'; offer: PaperTryOffer }
  | { at: 'done'; shares: number; symbol: string; checks: PaperTryChecks | null };

type Refused = { ok: false; reason?: string; signIn?: boolean };

const Small = ({ children }: { children: ReactNode }) => <p className="text-center text-xs text-ink-3">{children}</p>;

/** "7 shares", "1 share", "1,200 shares". */
const sharesWords = (count: number) => `${count.toLocaleString('en-AU')} ${count === 1 ? 'share' : 'shares'}`;
/** "23 Dec". */
const dayAndMonth = (day: string) => dayInWords(day).replace(/^\S+ /, '');

/** A plan's price as the box shows it: "77.40", or every digit of one under a dollar. */
const priceText = (price: number | undefined) => (!price ? '' : price >= 1 ? price.toFixed(2) : String(price));

/** A level as typed. Null when the box is empty, NaN when it is not a price. */
function levelOf(text: string): number | null {
  const plain = text.replace(/[\s,]/g, '');
  if (!plain) return null;
  return /^(\d+\.?\d*|\.\d+)$/.test(plain) && Number(plain) > 0 ? Number(plain) : Number.NaN;
}

/** What is wrong with a stop or target as typed. It keeps Buy off, whether or not it is on the screen yet. */
function levelWrong(text: string, price: number, side: 'stop' | 'target'): string | undefined {
  const at = levelOf(text);
  if (at === null) return undefined;
  if (Number.isNaN(at)) return 'Enter a price.';
  if (side === 'stop') return at >= price ? 'Needs to be below the price.' : undefined;
  return at <= price ? 'Needs to be above the price.' : undefined;
}

/** Too soon to call it wrong: "1" may be the start of "100", and "0" of "0.50". Letters never become a price. */
function halfTyped(text: string, price: number): boolean {
  const plain = text.replace(/[\s,]/g, '');
  if (!/^\d*\.?\d*$/.test(plain)) return false;
  const digits = (amount: number) => String(Math.trunc(amount)).length;
  return Number.isNaN(levelOf(text)) || digits(Number(plain)) < digits(price);
}

function countOf(text: string): number | null {
  const plain = text.replace(/[\s,]/g, '');
  const count = /^\d{1,6}$/.test(plain) ? Number(plain) : 0;
  return count >= 1 && count <= PAPER_BOT_MAX_SHARES ? count : null;
}

/** Null when no answer came back. One that is not Lyra's own, or was cut off, has no reason in it. */
async function post<T>(body: unknown): Promise<{ status: number; answer: T | Refused } | null> {
  try {
    const response = await fetch(ADDRESS, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, answer: ((await response.json().catch(() => null)) ?? { ok: false }) as T | Refused };
  } catch {
    return null;
  }
}

export function PretendTradeSheet({ symbol, cameFrom, plan, onClose }: { symbol: string; cameFrom: PaperIdea['cameFrom']; plan?: PlanToTry; onClose: () => void }) {
  const [step, setStep] = useState<Step>({ at: 'reading' });
  const [picked, setPicked] = useState<number | null>(null);
  const [typed, setTyped] = useState(plan?.shares ? String(plan.shares) : '');
  const [stop, setStop] = useState(priceText(plan?.stop));
  const [target, setTarget] = useState(priceText(plan?.target));
  const [buying, setBuying] = useState(false);
  /** What the last press of buy came to, when it bought nothing. `look`: it may have, so buying again is not offered. */
  const [trouble, setTrouble] = useState<{ said: Said; look?: boolean } | null>(null);
  const asked = useRef(0);
  const done = useRef<HTMLDivElement>(null);
  const said = useRef<HTMLDivElement>(null);

  const planned = plan?.shares !== undefined;
  const count = countOf(typed);

  const read = useCallback(async (shares: number | null) => {
    const turn = ++asked.current;
    const reply = await post<PaperTryOffer>({ action: 'offer', symbol, ...(shares === null ? {} : { shares }) });
    if (turn !== asked.current) return;
    if (reply?.answer.ok) return setStep({ at: 'ready', offer: reply.answer });
    const refused = reply?.answer as Refused | undefined;
    setStep({ at: 'stopped', signIn: refused?.signIn, said: { headline: refused?.reason ?? 'Lyra could not read a price just now, so try again.' } });
  }, [symbol]);

  // The first tap, and again when the number of shares is changed, once the typing rests.
  const first = useRef(true);
  useEffect(() => {
    const wait = first.current ? 0 : TYPING_MS;
    first.current = false;
    const timer = setTimeout(() => void read(planned ? count : null), wait);
    return () => clearTimeout(timer);
  }, [read, planned, count]);
  useEffect(() => () => void (asked.current += 1), []);

  // The button that was pressed has gone, so a keyboard and a screen reader go to what took its place.
  useEffect(() => {
    if (step.at === 'done') done.current?.focus();
  }, [step.at]);

  const close = () => {
    if (!buying) onClose();
  };
  /** Nothing is changed while it is buying, nor once it may have bought: a new check would offer to buy again. */
  const change = (make: () => void) => {
    if (buying || trouble?.look) return;
    make();
    setTrouble(null);
  };
  const again = () => {
    setTrouble(null);
    setStep({ at: 'reading' });
    void read(planned ? count : null);
  };

  const buy = async (offer: PaperTryOffer, size: PaperTrySize) => {
    if (buying || !size.token) return;
    // An offer still being read is for the sheet as it was, and must not take the place of what comes back.
    asked.current += 1;
    setBuying(true);
    setTrouble(null);
    const [stopPrice, targetPrice] = [levelOf(stop), levelOf(target)];
    const perUnit = offer.rate?.rate ?? 1;
    const reply = await post<Extract<PaperTryFill, { ok: true }>>({
      action: 'buy',
      id: offer.id,
      symbol: offer.symbol,
      quantity: size.shares,
      token: size.token,
      upTo: size.amount === null ? size.costOwn : Math.max(size.costOwn, size.amount / perUnit),
      idea: { cameFrom, ...(stopPrice ? { stopPrice } : {}), ...(targetPrice ? { targetPrice } : {}) },
    });
    if (reply?.answer.ok) {
      setStep({ at: 'done', shares: reply.answer.order.quantity, symbol: reply.answer.order.symbol, checks: reply.answer.checks });
    } else if (!reply || !(reply.answer as Refused).reason) {
      // Without words of Lyra's own it may have been saved: a timeout can come after the save.
      setTrouble({ look: true, said: { headline: 'Lyra did not get an answer.', lines: ['Check your practice account before you try again.'] } });
    } else {
      const refused = reply.answer as Extract<PaperTryFill, { ok: false }> & Refused;
      const said = { headline: refused.reason!, lines: refused.blocking?.map((check) => check.detail) };
      if (refused.signIn) setStep({ at: 'stopped', signIn: true, said });
      else {
        setTrouble({ said, look: reply.status >= 500 && reply.status !== 503 || refused.saved === 'unsure' || refused.saved === 'already_filled' });
        // The price has moved, or the check is old: the same sheet with today's figures, to look at again.
        if (refused.checkAgain) await read(planned ? count : null);
      }
    }
    setBuying(false);
  };

  return (
    <Sheet open title={TITLE} onClose={close}>
      {step.at === 'reading' ? (
        <p role="status" className="py-3 text-sub text-ink-3">Reading the price and your practice cash...</p>
      ) : step.at === 'stopped' ? (
        <div className="space-y-3">
          <Notice kind="caution" headline={step.said.headline} lines={step.said.lines} />
          {step.signIn ? <Action block href="/auth/login">Sign in</Action> : <Action block onClick={again}>Try again</Action>}
          <Small>No real money and no real order.</Small>
        </div>
      ) : step.at === 'done' ? (
        <div ref={done} tabIndex={-1} className="space-y-3 outline-none">
          <Bought shares={step.shares} symbol={step.symbol} checks={step.checks} />
          <Action block quiet onClick={onClose}>Done</Action>
        </div>
      ) : (
        <Ready
          offer={step.offer}
          picked={picked}
          onPick={(amount) => change(() => setPicked(amount))}
          shares={planned ? { typed, count, onType: (text) => change(() => setTyped(text)) } : null}
          levels={{ stop, target, setStop, setTarget }}
          buying={buying}
          trouble={trouble}
          troubleRef={said}
          onBuy={(size) => void buy(step.offer, size)}
        />
      )}
    </Sheet>
  );
}

/**
 * The share's code and each word of the company's name stay whole. Where the move does not fit beside them its day goes
 * to a second line, and on the narrowest phones it always does, so the name has the room.
 */
const NAME_WHOLE = '[&_.flex-1]:min-w-min [&_.text-right]:min-w-min [&_.text-right]:shrink max-[374px]:[&_.text-right]:w-min';
/** Breaks only before the day: "+0.4%" then "on Wednesday". "+0.4% today" stays together. */
const breakBeforeDay = (move: string) => move.replace(/ (?!on |last )/g, '\u00a0');

/** The words on the left never squeeze a figure or a day onto two lines. */
const WHOLE_FIGURES = '[&_[data-key-value]>b]:shrink-0 [&_[data-key-value]>b]:whitespace-nowrap';

function Bought({ shares, symbol, checks }: { shares: number; symbol: string; checks: PaperTryChecks | null }) {
  const fund = checks?.index ? FUND[checks.index] : null;
  return (
    <>
      <DoneLine>{shares.toLocaleString('en-AU')} {symbol} bought with pretend money</DoneLine>
      {checks ? (
        <>
          <div className={WHOLE_FIGURES}>
            <ListCard title="Lyra checks it for you">
              {checks.days.map(({ days, on }) => (
                <KeyValueRow key={days} label={`After ${days} trading days`} value={dayInWords(on)} />
              ))}
              {fund ? <KeyValueRow label="Measured against" value={fund.name} second={fund.why} /> : null}
            </ListCard>
          </div>
          <Action block href={RESULTS}>See it in Track Record</Action>
        </>
      ) : (
        // A copy with no accounts keeps the trade in memory, and no idea with it, so there is no result to promise.
        <Small>This copy of Lyra keeps it until it restarts.</Small>
      )}
    </>
  );
}

/** The amount shown first: the middle one, or the most there is cash for. */
function sizeShown(offer: PaperTryOffer, picked: number | null): PaperTrySize | undefined {
  return offer.sizes.find((size) => size.amount === picked) ?? offer.sizes[Math.min(1, offer.sizes.length - 1)];
}

function Ready({ offer, picked, onPick, shares, levels, buying, trouble, troubleRef, onBuy }: {
  offer: PaperTryOffer;
  picked: number | null;
  onPick: (amount: number) => void;
  /** Only for a plan, which brings its own number of shares. */
  shares: { typed: string; count: number | null; onType: (text: string) => void } | null;
  levels: { stop: string; target: string; setStop: (text: string) => void; setTarget: (text: string) => void };
  buying: boolean;
  trouble: { said: Said; look?: boolean } | null;
  troubleRef: RefObject<HTMLDivElement | null>;
  onBuy: (size: PaperTrySize) => void;
}) {
  const { account, currency } = offer;
  const whole = (amount: number) => wholeMoneyNamed(amount, account);
  const unit = currency === 'USD' ? 'US$' : 'A$';
  const size = sizeShown(offer, picked);
  // While a new number of shares is being priced, the figures on the screen are for the old one.
  const pricing = shares !== null && shares.count !== null && size?.shares !== shares.count;
  const wrong = Boolean(levelWrong(levels.stop, offer.price, 'stop') || levelWrong(levels.target, offer.price, 'target'));

  const enough = size?.shares === 0 ? offer.sizes.find((other) => other.shares > 0 && other.amount !== null) : undefined;
  const count = shares ? shares.count : size?.shares ?? 0;
  const able = Boolean(size) && count !== null && size?.shares !== 0 && (!size?.refused || pricing);

  // Under the amounts, so nothing above it moves. The old figure is not shown while a new count is worked out.
  const ofAccount = size && count !== null && size.accountShare != null
    ? <p data-account-share className="mt-2 text-xs text-ink-3">{offer.symbol} would be {pricing ? '...' : percentWords(size.accountShare)} of your practice account.</p>
    : null;

  const body = () => {
    if (!size) {
      return (
        <Notice
          kind="caution"
          headline={`You have ${moneyNamed(offer.cash, account)} of practice cash left.`}
          lines={[`That is less than ${whole(offer.smallest)}, the smallest amount here, so nothing can be bought.`]}
        />
      );
    }
    if (count === null) return null;
    if (size.shares === 0) return <TooDear offer={offer} amount={size.amount ?? 0} whole={whole} />;
    if (size.refused && !pricing) return <Notice kind="caution" headline={size.refused.headline} lines={[size.refused.line]} />;
    return (
      <>
        <div className={WHOLE_FIGURES}>
          <ListCard label="What it costs">
            {offer.rate ? (
              <KeyValueRow label={currency === 'USD' ? 'In US dollars' : 'In Australian dollars'} value={pricing ? '...' : moneyNamed(size.costOwn, currency)} second={`With costs, at ${offer.rate.rate} on ${dayAndMonth(offer.rate.day)}`} />
            ) : null}
            {pricing || size.currencyCost === 0 ? null : (
              <KeyValueRow label="Currency cost" value={size.currencyCost === null ? 'Not counted' : moneyNamed(size.currencyCost, account)} second={size.currencyCost === null ? "Lyra can't tell your account's currency" : 'To change money, in the total below'} />
            )}
            {size.mostShares ? <KeyValueRow label="Most shares in one trade" value={PAPER_BOT_MAX_SHARES.toLocaleString('en-AU')} /> : null}
            <KeyValueRow label="Practice cash left" value={pricing ? '...' : whole(size.cashLeft)} second={offer.rate ? undefined : 'After the price and its costs'} />
          </ListCard>
        </div>
        <div>
          <div className="grid grid-cols-2 items-start gap-3">
            <LevelField label={`Stop (${unit})`} side="stop" typed={levels.stop} onType={levels.setStop} price={offer.price} />
            <LevelField label={`Target (${unit})`} side="target" typed={levels.target} onType={levels.setTarget} price={offer.price} />
          </div>
          <p className="mt-1 text-xs text-ink-3">Kept as a note: nothing is sold and no alert is sent.</p>
        </div>
        {trouble ? <div ref={troubleRef}><Notice kind="caution" headline={trouble.said.headline} lines={trouble.said.lines} /></div> : null}
      </>
    );
  };

  const foot = () => {
    if (trouble?.look) return <Action block href={PRACTICE}>Open your practice account</Action>;
    if (enough?.amount) {
      return (
        <>
          <Action block onClick={() => onPick(enough.amount!)}>Use {whole(enough.amount)} instead</Action>
          <Small>{whole(enough.amount)} buys {sharesWords(enough.shares)} for {whole(enough.cost)}.</Small>
        </>
      );
    }
    if (count === null) {
      return (
        <>
          <p className="text-sub text-ink-3">Type how many shares to see the cost.</p>
          <Action block disabled>Buy with pretend money</Action>
        </>
      );
    }
    if (!size || !able) return null;
    return (
      <>
        <div data-total className="whitespace-nowrap text-[16px] leading-6">
          {pricing ? <p role="status" className="text-ink-3">Working out what {sharesWords(count)} cost...</p> : <KeyValueLine label={`Buys ${sharesWords(size.shares)}`} value={whole(size.cost)} />}
        </div>
        <Action block disabled={buying || pricing || wrong} onClick={() => onBuy(size)}>
          {buying ? 'Buying...' : `Buy ${count.toLocaleString('en-AU')} with pretend money`}
        </Action>
      </>
    );
  };

  return (
    <PinnedFoot clear={{ part: troubleRef, when: trouble }} foot={<>{foot()}<Small>No real money and no real order.</Small></>}>
      <ul className={`-mt-2 ${NAME_WHOLE}`}>
        <TickerRow symbol={offer.symbol} company={offer.company} value={moneyNamed(offer.price, currency)} sub={breakBeforeDay(offer.move.text)} subTone={offer.move.tone} />
      </ul>
      <ReasonTags reasons={offer.reasons} />
      <section aria-label="What could go wrong" className="rounded-card bg-well px-[16px] py-[12px]">
        <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">What could go wrong</h3>
        <p className="mt-1 text-sub font-semibold text-ink">{offer.risk.fact}</p>
        <p className="mt-[2px] text-xs text-ink-3">{offer.risk.from}</p>
      </section>
      {shares ? (
        <div data-field>
          <TextField
            compact
            label="Shares, from your plan"
            inputMode="numeric"
            value={shares.typed}
            onChange={shares.onType}
            error={shares.count === null ? `Enter a whole number from 1 to ${PAPER_BOT_MAX_SHARES.toLocaleString('en-AU')}.` : undefined}
          />
          {ofAccount}
        </div>
      ) : size ? (
        <div>
          <p className="mb-1 text-sub font-medium text-ink">How much pretend money</p>
          <Segmented
            label="How much pretend money"
            value={String(size.amount)}
            onChange={(amount) => onPick(Number(amount))}
            options={offer.sizes.map(({ amount }) => ({ value: String(amount), label: whole(amount ?? 0) }))}
          />
          {ofAccount}
        </div>
      ) : null}
      {body()}
    </PinnedFoot>
  );
}

/**
 * A stop or target. What is wrong with it waits while the number is half typed, until the person leaves the box or it is
 * as long as the price. Once said, it stays until the number is right. A plan's own number, not typed here, never waits.
 */
function LevelField({ label, side, typed, onType, price }: { label: string; side: 'stop' | 'target'; typed: string; onType: (text: string) => void; price: number }) {
  const [waiting, setWaiting] = useState(false);
  const wrong = levelWrong(typed, price, side);
  const said = waiting ? undefined : wrong;
  return (
    <div data-field>
      <TextField
        compact
        label={label}
        inputMode="decimal"
        value={typed}
        onChange={(text) => {
          setWaiting(!said && halfTyped(text, price));
          onType(text);
        }}
        placeholder="Optional"
        error={said}
        input={{ onBlur: () => setWaiting(false) }}
      />
    </div>
  );
}

/** "19%". A small part is never called 0%. */
const percentWords = (percent: number) => (percent < 1 ? 'less than 1%' : `${Math.round(percent)}%`);

/** One share costs more than the amount: said plainly. The smallest amount that does buy one is the button below. */
function TooDear({ offer, amount, whole }: { offer: PaperTryOffer; amount: number; whole: (amount: number) => string }) {
  // To the cent when whole dollars would read as the same figure twice.
  const one = Math.round(offer.oneCosts) > amount ? whole(offer.oneCosts) : moneyNamed(offer.oneCosts, offer.account);
  return <Notice kind="caution" headline={`One share costs ${one}.`} lines={[`That is more than ${whole(amount)}, so this buys nothing.`]} />;
}
