'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { CURRENCY_SETUP_HREF } from '@/components/CurrencyNotSet';
import { Action, KeyValueLine, KeyValueRow, ListCard, Notice, ReasonTags, TextAction, TickerRow } from '@/components/ScreenKit';
import { DoneLine, Segmented, Sheet, TextField } from '@/components/ScreenKitForms';
import { levelOf, levelWrong, moreCouldFix, type LevelSide } from '@/components/practice/level';
import { PinnedFoot } from '@/components/practice/PinnedFoot';
import type { PlanToTry } from '@/components/practice/TryWithPretendMoney';
import { forgetBuy, keepBuy, unansweredBuy, untilSettled, type SentBuy } from '@/components/practice/unanswered-buy';
import { dayInWords } from '@/lib/local-day';
import { moneyNamed, wholeMoneyNamed } from '@/lib/money-named';
import type { DollarLine } from '@/lib/trading/paper-dollar';
import { PAPER_BOT_MAX_SHARES } from '@/lib/trading/paper-bot-link';
import type { PaperIdea } from '@/lib/trading/paper-idea';
import type { PaperTryChecks, PaperTryFill, PaperTryNoOffer, PaperTryOffer, PaperTrySize } from '@/lib/trading/paper-try';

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
/** The second view, one tap down: the exchange rate over three months, and the sum (practice-trade-currency-v3.html). */
const DOLLAR_TITLE = 'The dollar and this trade';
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
  /** A buy sent from here before has no end the reader was told of, so that is found out first. */
  | { at: 'settling' }
  /** What to press next: sign in, set a currency, or nothing but close when trying again now cannot help. */
  | { at: 'stopped'; said: Said; signIn?: boolean; needsCurrency?: boolean; wait?: boolean }
  | { at: 'ready'; offer: PaperTryOffer }
  /** `checks` left out: it was bought before the sheet was opened again. */
  | { at: 'done'; shares: number; symbol: string; checks?: PaperTryChecks | null };

export type Refused = Partial<PaperTryNoOffer> & { ok: false; signIn?: boolean };

const Small = ({ children }: { children: ReactNode }) => <p className="text-center text-xs text-ink-3">{children}</p>;

/** "7 shares", "1 share", "1,200 shares". */
export const sharesWords = (count: number) => `${count.toLocaleString('en-AU')} ${count === 1 ? 'share' : 'shares'}`;
/** "23 Dec". */
const dayAndMonth = (day: string) => dayInWords(day).replace(/^\S+ /, '');

/** A plan's price as the box shows it: "77.40", or every digit of one under a dollar. */
const priceText = (price: number | undefined) => (!price ? '' : price >= 1 ? price.toFixed(2) : String(price));

function countOf(text: string): number | null {
  const plain = text.replace(/[\s,]/g, '');
  const count = /^\d{1,6}$/.test(plain) ? Number(plain) : 0;
  return count >= 1 && count <= PAPER_BOT_MAX_SHARES ? count : null;
}

/** Longer than the server's own 30 seconds (the route's `maxDuration`): a buy it is still saving is never given up on. */
export const ANSWER_LIMIT_MS = 35_000;

/** Null when no answer came back, or none came in time. One that is not Lyra's own, or was cut off, has no reason in it. */
export async function post<T>(body: unknown): Promise<{ status: number; answer: T | Refused } | null> {
  try {
    const response = await fetch(ADDRESS, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(ANSWER_LIMIT_MS) });
    return { status: response.status, answer: ((await response.json().catch(() => null)) ?? { ok: false }) as T | Refused };
  } catch {
    return null;
  }
}

/**
 * What became of a buy whose end the reader was not told. Ask once it can no longer be on its way (`untilSettled`).
 * "not yours" is kept all the same: the reader who made it may only be signed out for now.
 */
export async function whatBecameOf(sent: SentBuy): Promise<{ end: 'bought' | 'nothing' | 'not yours' } | { end: 'not known'; signIn?: boolean; said: Said }> {
  const reply = await post<{ ok: true; bought: boolean }>({ action: 'bought', id: sent.id, symbol: sent.symbol, quantity: sent.quantity, token: sent.token });
  if (reply?.answer.ok) return { end: reply.answer.bought ? 'bought' : 'nothing' };
  const refused = reply?.answer as (Refused & { notYours?: boolean }) | undefined;
  if (refused?.notYours) return { end: 'not yours' };
  return {
    end: 'not known', signIn: refused?.signIn,
    said: { headline: refused?.reason ?? 'Lyra could not check your last buy just now.', lines: refused?.signIn ? undefined : ['Check your practice account before you try again.'] },
  };
}

/**
 * Whether a reply to a buy says for certain how it ended. One with no words of Lyra's own does not, since a timeout can
 * come after the save, and nor does a failure part way or a save Lyra is not sure of.
 */
export function saysHowItEnded(reply: { status: number; answer: Extract<PaperTryFill, { ok: true }> | Refused } | null): boolean {
  if (!reply) return false;
  if (reply.answer.ok) return true;
  const refused = reply.answer as Extract<PaperTryFill, { ok: false }> & Refused;
  return Boolean(refused.reason) && (reply.status < 500 || reply.status === 503) && refused.saved !== 'unsure';
}

export function PretendTradeSheet({ symbol, cameFrom, plan, onClose }: { symbol: string; cameFrom: PaperIdea['cameFrom']; plan?: PlanToTry; onClose: () => void }) {
  const [step, setStep] = useState<Step>({ at: 'reading' });
  const [picked, setPicked] = useState<number | null>(null);
  const [typed, setTyped] = useState(plan?.shares ? String(plan.shares) : '');
  const [stop, setStop] = useState(priceText(plan?.stop));
  const [target, setTarget] = useState(priceText(plan?.target));
  const [buying, setBuying] = useState(false);
  /** The second view is showing: the rate and the sum. Nothing in it buys or changes the order. */
  const [dollar, setDollar] = useState(false);
  /** Back was pressed in the second view, so the reader's place goes back to the link that opened it. */
  const cameBack = useRef(false);
  /** What the last press of buy came to, when it bought nothing. `look`: it may have, so buying again is not offered. */
  const [trouble, setTrouble] = useState<{ said: Said; look?: boolean } | null>(null);
  const asked = useRef(0);
  /** The sheet is still up, so what comes back is seen. */
  const here = useRef(true);
  const done = useRef<HTMLDivElement>(null);
  const said = useRef<HTMLDivElement>(null);

  const planned = plan?.shares !== undefined;
  const count = countOf(typed);

  /** What became of a buy sent before. True: nothing was bought, so a new one can be offered. */
  const settle = useCallback(async (sent: SentBuy, turn: number): Promise<boolean> => {
    setStep({ at: 'settling' });
    await untilSettled(sent);
    if (turn !== asked.current) return false;
    const became = await whatBecameOf(sent);
    if (turn !== asked.current) return false;
    if (became.end === 'not known') setStep({ at: 'stopped', signIn: became.signIn, said: became.said });
    else if (became.end !== 'not yours') forgetBuy(sent.symbol);
    if (became.end === 'bought') setStep({ at: 'done', shares: sent.quantity, symbol: sent.symbol });
    return became.end === 'nothing' || became.end === 'not yours';
  }, []);

  const read = useCallback(async (shares: number | null) => {
    const turn = ++asked.current;
    const sent = unansweredBuy(symbol);
    if (sent) {
      if (!(await settle(sent, turn))) return;
      setStep({ at: 'reading' });
    }
    const reply = await post<PaperTryOffer>({ action: 'offer', symbol, ...(shares === null ? {} : { shares }) });
    if (turn !== asked.current) return;
    if (reply?.answer.ok) return setStep({ at: 'ready', offer: reply.answer });
    const refused = reply?.answer as Refused | undefined;
    setStep({ at: 'stopped', signIn: refused?.signIn, needsCurrency: refused?.needsCurrency, wait: refused?.wait, said: { headline: refused?.reason ?? 'Lyra could not read a price just now, so try again.' } });
  }, [symbol, settle]);

  // The first tap, and again when the number of shares is changed, once the typing rests.
  const first = useRef(true);
  useEffect(() => {
    const wait = first.current ? 0 : TYPING_MS;
    first.current = false;
    const timer = setTimeout(() => void read(planned ? count : null), wait);
    return () => clearTimeout(timer);
  }, [read, planned, count]);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      asked.current += 1;
    };
  }, []);

  // The button that was pressed has gone, so a keyboard and a screen reader go to what took its place.
  useEffect(() => {
    if (step.at === 'done') done.current?.focus();
  }, [step.at]);

  /** Nothing is changed while it is buying, nor once it may have bought: a new check would offer to buy again. */
  const change = (make: () => void) => {
    if (buying || trouble?.look) return;
    make();
    setTrouble(null);
  };
  const again = () => {
    setTrouble(null);
    setDollar(false);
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
    const { id, symbol: name } = offer;
    const order = { id, symbol: name, quantity: size.shares, token: size.token };
    const answer = post<Extract<PaperTryFill, { ok: true }>>({
      action: 'buy',
      ...order,
      upTo: size.amount === null ? size.costOwn : Math.max(size.costOwn, size.amount / perUnit),
      idea: { cameFrom, ...(stopPrice ? { stopPrice } : {}), ...(targetPrice ? { targetPrice } : {}) },
    });
    keepBuy({ ...order, settledAt: Date.now() + ANSWER_LIMIT_MS }, answer.then(saysHowItEnded));
    const reply = await answer;
    // Closed before the answer: nobody saw it, so the sheet finds out when it is opened again.
    if (!here.current) return;
    if (reply?.answer.ok) {
      forgetBuy(name);
      setStep({ at: 'done', shares: reply.answer.order.quantity, symbol: reply.answer.order.symbol, checks: reply.answer.checks });
    } else if (!reply || !(reply.answer as Refused).reason) {
      // Without words of Lyra's own it may have been saved: a timeout can come after the save.
      setTrouble({ look: true, said: { headline: 'Lyra did not get an answer.', lines: ['Check your practice account before you try again.'] } });
    } else {
      const refused = reply.answer as Extract<PaperTryFill, { ok: false }> & Refused;
      const look = !saysHowItEnded(reply);
      if (!look) forgetBuy(name);
      const said = { headline: refused.reason!, lines: refused.blocking?.map((check) => check.detail) };
      if (refused.signIn) setStep({ at: 'stopped', signIn: true, said });
      else {
        setTrouble({ said, look: look || refused.saved === 'already_filled' });
        // The price has moved, or the check is old: the same sheet with today's figures, to look at again.
        if (refused.checkAgain) await read(planned ? count : null);
      }
    }
    setBuying(false);
  };

  // One answer for the title and the body, so the second view's title is never over the trade.
  const second = dollar ? dollarOf(step, picked) : null;
  return (
    <Sheet open title={second ? DOLLAR_TITLE : TITLE} onClose={onClose}>
      {second ? (
        <DollarView
          offer={second.offer}
          rate={second.rate}
          size={second.size}
          onBack={() => {
            cameBack.current = true;
            setDollar(false);
          }}
        />
      ) : step.at === 'reading' ? (
        <p role="status" className="py-3 text-sub text-ink-3">Reading the price and your practice cash...</p>
      ) : step.at === 'settling' ? (
        <p role="status" className="py-3 text-sub text-ink-3">Checking what became of your last buy...</p>
      ) : step.at === 'stopped' ? (
        <div className="space-y-3">
          <Notice kind="caution" headline={step.said.headline} lines={step.said.lines} />
          {step.signIn ? <Action block href="/auth/login">Sign in</Action>
            : step.needsCurrency ? <Action block href={CURRENCY_SETUP_HREF}>Set your currency</Action>
            : step.wait ? <Action block quiet onClick={onClose}>Done</Action>
            : <Action block onClick={again}>Try again</Action>}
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
          onDollar={() => {
            if (!buying) setDollar(true);
          }}
          cameBack={cameBack}
        />
      )}
    </Sheet>
  );
}

/**
 * The share's code and each word of the company's name stay whole. Where the move does not fit beside them its day goes
 * to a second line, and on the narrowest phones it always does, so the name has the room.
 */
export const NAME_WHOLE = '[&_.flex-1]:min-w-min [&_.text-right]:min-w-min [&_.text-right]:shrink max-[374px]:[&_.text-right]:w-min';
/** Breaks only before the day: "+0.4%" then "on Wednesday". "+0.4% today" stays together. */
export const breakBeforeDay = (move: string) => move.replace(/ (?!on |last )/g, '\u00a0');

/** The words on the left never squeeze a figure or a day onto two lines. */
const WHOLE_FIGURES = '[&_[data-key-value]>b]:shrink-0 [&_[data-key-value]>b]:whitespace-nowrap';

export function Bought({ shares, symbol, checks }: { shares: number; symbol: string; checks?: PaperTryChecks | null }) {
  const fund = checks?.index ? FUND[checks.index] : null;
  return (
    <>
      <DoneLine>{shares.toLocaleString('en-AU')} {symbol} bought with pretend money</DoneLine>
      {checks === undefined ? (
        <Action block href={RESULTS}>See it in Track Record</Action>
      ) : checks ? (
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

/** What the second view shows, or null when there is nothing for it: no trade ready, no money changed, or no shares. */
function dollarOf(step: Step, picked: number | null): { offer: PaperTryOffer; rate: { rate: number; day: string }; size: PaperTrySize } | null {
  if (step.at !== 'ready' || !step.offer.rate) return null;
  const size = sizeShown(step.offer, picked);
  return size?.shares ? { offer: step.offer, rate: step.offer.rate, size } : null;
}

/** The amount shown first: the middle one, or the most there is cash for. When that buys no share, the first that buys one, so a dear share is still two taps. */
function sizeShown(offer: PaperTryOffer, picked: number | null): PaperTrySize | undefined {
  const first = offer.sizes[Math.min(1, offer.sizes.length - 1)];
  return offer.sizes.find((size) => size.amount === picked) ?? (first?.shares === 0 ? offer.sizes.find((size) => size.shares > 0) : undefined) ?? first;
}

function Ready({ offer, picked, onPick, shares, levels, buying, trouble, troubleRef, onBuy, onDollar, cameBack }: {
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
  /** Opens the second view. */
  onDollar: () => void;
  cameBack: RefObject<boolean>;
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
        <ExchangeNote offer={offer} size={size} pricing={pricing} onOpen={onDollar} cameBack={cameBack} />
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
    // Nothing here can be bought, whatever is pressed: the way on is the practice account, where shares can be sold.
    if (!size || !able) return <Action block href={PRACTICE}>Open your practice account</Action>;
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
      <p data-price-from className="text-xs text-ink-3">Price from {offer.priceFrom}.</p>
      <ReasonTags reasons={offer.reasons} />
      <WhatCouldGoWrong risk={offer.risk} />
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

/** How long without typing counts as finished. */
const PAUSE_MS = 1000;

/**
 * A stop or target. What is wrong with it waits while more typing could still make it right, until the person leaves the
 * box or stops typing. Once said it stays until the number is right, so a screen reader hears it once. A plan's own
 * number, not typed here, never waits.
 */
function LevelField({ label, side, typed, onType, price }: { label: string; side: LevelSide; typed: string; onType: (text: string) => void; price: number }) {
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const paused = setTimeout(() => setWaiting(false), PAUSE_MS);
    return () => clearTimeout(paused);
  }, [waiting, typed]);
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
          setWaiting(!said && moreCouldFix(text, price, side));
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
/** The one fact against the trade, and where it is from. The practice ticket shows the same. */
export function WhatCouldGoWrong({ risk }: { risk: PaperTryOffer['risk'] }) {
  return (
    <section aria-label="What could go wrong" className="rounded-card bg-well px-[16px] py-[12px]">
      <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">What could go wrong</h3>
      <p className="mt-1 text-sub font-semibold text-ink">{risk.fact}</p>
      <p className="mt-[2px] text-xs text-ink-3">{risk.from}</p>
    </section>
  );
}

export const percentWords = (percent: number) => (percent < 1 ? 'less than 1%' : `${Math.round(percent)}%`);

/** One share costs more than the amount: said plainly. The smallest amount that does buy one is the button below. */
export function TooDear({ offer, amount, whole }: { offer: PaperTryOffer; amount: number; whole: (amount: number) => string }) {
  // To the cent when whole dollars would read as the same figure twice.
  const one = Math.round(offer.oneCosts) > amount ? whole(offer.oneCosts) : moneyNamed(offer.oneCosts, offer.account);
  return <Notice kind="caution" headline={`One share costs ${one}.`} lines={[`That is more than ${whole(amount)}, so this buys nothing.`]} />;
}

const CURRENCY_NAMES: Record<string, { one: string; many: string }> = {
  AUD: { one: 'Australian dollar', many: 'Australian dollars' },
  USD: { one: 'US dollar', many: 'US dollars' },
};
/** "Australian dollars", or the code for a currency Lyra has no words for. */
const currencyNamed = (currency: string, count: 'one' | 'many' = 'many') => CURRENCY_NAMES[currency]?.[count] ?? currency;
/** What goes in front of an amount in this currency: "A$", "US$". */
const signOf = (currency: string) => moneyNamed(0, currency).replace(/0.*$/, '');
/** The rate to the four places the buy uses, so the figure shown is the figure used: "US$1 = A$1.5385". */
export const rateWords = (offer: PaperTryOffer, rate: number) => `${signOf(offer.currency)}1 = ${signOf(offer.account)}${rate.toFixed(4)}`;
/** To the cent, with a half always up: 876.945 is 876.95, though a computer holds it a hair under. */
const toCent = (value: number) => Math.round(value * 100 + 1e-6) / 100;

/**
 * Under what it costs: the shares in their own currency, the rate with its day, and the way to the second view. A share
 * priced in the account's own currency says there is no exchange. A rate's day is always said, so one from before today
 * is never read as today's.
 */
function ExchangeNote({ offer, size, pricing, onOpen, cameBack }: { offer: PaperTryOffer; size: PaperTrySize; pricing: boolean; onOpen: () => void; cameBack: RefObject<boolean> }) {
  const link = useRef<HTMLDivElement>(null);
  // Back from the second view: the reader's place returns to the link that opened it.
  useEffect(() => {
    if (!cameBack.current) return;
    cameBack.current = false;
    link.current?.querySelector('button')?.focus();
  }, [cameBack]);
  if (!offer.rate) {
    return offer.currency === offer.account ? <p data-rate-line className="text-xs text-ink-3">Priced in {currencyNamed(offer.currency)}, so there is no exchange.</p> : null;
  }
  return (
    <div data-rate-line>
      <p className="text-xs text-ink-3">{pricing ? '...' : moneyNamed(toCent(size.shares * offer.price), offer.currency)} of shares.</p>
      <p className="text-xs text-ink-3">{rateWords(offer, offer.rate.rate)}, Yahoo Finance&apos;s rate for {dayInWords(offer.rate.day)}.</p>
      {/* Not while a new number of shares is being priced: the second view would show the old count's sum. */}
      <div ref={link}>{pricing ? null : <TextAction label="How the dollar changes this" onClick={onOpen} />}</div>
    </div>
  );
}

type DollarLineRead = Extract<DollarLine, { ok: true }>;

/**
 * "The dollar and this trade": the rate over three months, the sum in three rows, and what a 5% rise in the account's
 * currency would do. The line is the European Central Bank's daily rates and is named as theirs. The sum uses the buy's
 * own rate, named with its source and day, so the figure shown is the figure used. Nothing here buys.
 */
function DollarView({ offer, rate, size, onBack }: { offer: PaperTryOffer; rate: { rate: number; day: string }; size: PaperTrySize; onBack: () => void }) {
  const { account, currency } = offer;
  // The bank's line is one US dollar in Australian dollars, so it is drawn for that pair and no other.
  const hasLine = currency === 'USD' && account === 'AUD';
  const [line, setLine] = useState<DollarLineRead | 'reading' | 'not read'>(hasLine ? 'reading' : 'not read');
  useEffect(() => {
    if (!hasLine) return;
    let showing = true;
    void post<DollarLineRead>({ action: 'dollar' }).then((reply) => {
      const answer = reply?.answer;
      if (showing) setLine(answer && answer.ok ? answer : 'not read');
    });
    return () => {
      showing = false;
    };
  }, [hasLine]);

  // Each row to the cent, so the three add up as they are read.
  const own = toCent(size.shares * offer.price);
  const shares = toCent(own * rate.rate);
  const costs = Math.max(0, toCent(size.cost - shares));
  // The view takes the place of the trade, so the reader's place goes to its top.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => top.current?.focus(), []);
  return (
    <div ref={top} tabIndex={-1} className="space-y-3 outline-none">
      {hasLine ? (
        <section aria-label={`One ${currencyNamed(currency, 'one')}, in ${currencyNamed(account)}`}>
          <h3 className="text-sub font-semibold text-ink">One {currencyNamed(currency, 'one')}, in {currencyNamed(account)}</h3>
          {line === 'reading' ? (
            <p role="status" className="py-3 text-sub text-ink-3">Reading three months of the rate...</p>
          ) : line === 'not read' ? (
            <div className="py-1 text-xs text-ink-3">
              <p>The three-month line could not be read just now.</p>
              <p>The sum below does not need it.</p>
            </div>
          ) : (
            <RateLine line={line} sign={signOf(account)} />
          )}
        </section>
      ) : null}
      <div className={WHOLE_FIGURES}>
        <ListCard label="The sum">
          <KeyValueRow label="Shares" value={moneyNamed(shares, account)} second={`${moneyNamed(own, currency)} at ${signOf(account)}${rate.rate.toFixed(4)}`} />
          <KeyValueRow label="Costs" value={moneyNamed(costs, account)} second={size.currencyCost ? 'Fee and exchange' : 'Fee'} />
          <KeyValueRow label="You pay" value={moneyNamed(size.cost, account)} />
        </ListCard>
      </div>
      <p data-rate-used className="text-xs text-ink-3">
        Rate used: {rateWords(offer, rate.rate)}, Yahoo Finance&apos;s rate for {dayInWords(rate.day)}.
      </p>
      <Notice
        headline={`If the ${currencyNamed(account, 'one')} rises 5%`}
        lines={[`These shares are worth ${wholeMoneyNamed(shares / 1.05, account)}, with no change in the share price.`]}
      />
      <Action block quiet onClick={onBack}>Back to the trade</Action>
      <Small>No real money and no real order.</Small>
    </div>
  );
}

/**
 * The rate, a point for each day the bank published, between its own lowest and highest so a small move can be seen.
 * Three figures down the right edge, the first, middle and last day under it, and the source with its last day below.
 */
function RateLine({ line, sign }: { line: DollarLineRead; sign: string }) {
  const { days, audPerUsd: rates } = line;
  const [low, high] = [Math.min(...rates), Math.max(...rates)];
  const span = high - low || 1;
  const x = (place: number) => (place / (rates.length - 1)) * 100;
  const y = (value: number) => ((high - value) / span) * 100;
  const path = rates.map((value, place) => `${place === 0 ? 'M' : 'L'}${x(place).toFixed(1)} ${y(value).toFixed(1)}`).join(' ');
  const figure = (value: number) => `${sign}${value.toFixed(2)}`;
  const [first, middle, last] = [days[0]!, days[Math.floor((days.length - 1) / 2)]!, days[days.length - 1]!];
  const said = `From ${dayAndMonth(first)} to ${dayAndMonth(last)}: ${figure(rates[0]!)} at the start and ${figure(rates[rates.length - 1]!)} at the end, between ${figure(low)} and ${figure(high)}.`;
  return (
    <div data-rate-chart>
      <div className="mt-2 pr-[64px]">
        <div className="relative h-[112px]">
          <svg role="img" aria-label={said} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            {[0, 50, 100].map((at) => (
              <line key={at} x1="0" x2="100" y1={at} y2={at} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            <path d={path} fill="none" className="stroke-series-1" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {[high, (high + low) / 2, low].map((value, place) => (
            <span key={place} aria-hidden className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[8px] text-small tabular-nums text-ink-3" style={{ top: `${place * 50}%` }}>
              {figure(value)}
            </span>
          ))}
        </div>
        <p aria-hidden className="mt-[6px] flex justify-between gap-[6px] text-small tabular-nums text-ink-3">
          <span>{dayAndMonth(first)}</span>
          <span>{dayAndMonth(middle)}</span>
          <span>{dayAndMonth(last)}</span>
        </p>
      </div>
      <div className="mt-2 text-xs text-ink-3">
        <p>{line.source} daily rates to {dayInWords(last)}.</p>
        <p>{line.worked}.</p>
      </div>
    </div>
  );
}
