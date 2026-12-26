'use client';

import { HandsOver } from '@/components/HandsOver';
import { ADD_PURCHASE_DATE_HREF } from '@/lib/portfolio-totals';
import { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import { Action, ICON, KeyValueLine, Notice } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { Chips, fieldLabelClass } from '@/components/ScreenKitForms';
import { formatSessionDay } from '@/lib/format';
import { EARLIEST_BUY_DAY, localDayIso, TOO_EARLY, writtenDay } from '@/lib/local-day';
import { currencyWords, moneyNamed } from '@/lib/money-named';
import { tradeCurrency } from '@/lib/symbols';
import { deviceTimezone } from '@/lib/timezone';
import { isTypedPair } from '@/lib/trading/trade-intent';
import { addLocalTradeLog, previewTradeCash, rateWords, type CashPreview } from '@/lib/local-trades';
import { logAccountBuy, type AccountRefusal } from '@/lib/account-trade';

type FieldName = 'symbol' | 'shares' | 'price' | 'day';
type Errors = Partial<Record<FieldName | 'form', string>>;

/** Digits with at most one point. `Number` alone also reads "1e3" and "0x10", which nobody means as a trade. */
const PLAIN_NUMBER = /^\s*(\d+(\.\d*)?|\.\d+)\s*$/;

/** The line that says a buy is more than the saved cash: Log trade points to it as the reason it waits. */
const TOO_BIG_ID = 'log-trade-cash-too-big';
const PRICE_CURRENCY_ID = 'log-trade-price-currency';
const DAY_NOTE_ID = 'log-trade-day-note';

/** The reader's own today, which on a Sydney morning is a day ahead of UTC's. */
const readersToday = () => localDayIso(new Date(), deviceTimezone());

const NOT_YET = 'That day has not happened yet.';
const UNFINISHED_DAY = 'Choose a whole day, or clear it.';
/** A half-typed date reads as empty, so it would be saved as a day the reader does not know. Only the browser can say. */
const unfinishedDay = (box: HTMLInputElement | null): boolean => !!box?.validity?.badInput;
/** "2024" goes through the years 2, 20 and 202 while it is typed, so this is said once the box is left, or on the save. */
const tooEarly = (day: string): boolean => !!day && day < EARLIEST_BUY_DAY;

/** What the preview says about the saved cash, before the reader confirms: what comes off, at which rate and day, or why nothing does. */
function cashWords(preview: CashPreview, side: 'buy' | 'sell'): string {
  if (preview.kind === 'left') return `Your saved cash will not change, since ${preview.why}.`;
  if (preview.kind === 'too-big') {
    return `That is ${moneyNamed(preview.amount, preview.cashIn)}, more than the cash you have saved in Lyra, so it cannot be logged.`;
  }
  if (preview.kind === 'refused') return preview.words;
  const where = side === 'buy' ? 'comes off' : 'goes onto';
  const amount = moneyNamed(preview.amount, preview.cashIn);
  if (!preview.rate) return `${amount} ${where} your saved cash.`;
  const day = formatSessionDay(preview.session);
  return `${amount} ${where} your saved cash, at ${rateWords(preview.rate)} ${preview.cashIn} per ${preview.tradeIn}${day ? ` (${day})` : ''}.`;
}

/** A trade just logged, and what to say about it. */
export interface LoggedTrade {
  id: string;
  message: string;
  /** Said under the message, each on its own line, before the way to undo it. */
  lines?: string[];
  /** The form is still saying something about it, so the sheet around it stays up until `onDone`. */
  stay?: boolean;
}

/** `listed`: the trade is in the list under these words, so its Undo is there to point at. */
export function LoggedWords({ trade, listed = true }: { trade: LoggedTrade; listed?: boolean }) {
  if (!trade.lines) return trade.message;
  return <Sentences plain headline={trade.message} lines={listed ? [...trade.lines, 'Undo it from the list below.'] : trade.lines} />;
}

/**
 * A plain "Log a trade" form. On Solo there is no account, and chat was the only way in.
 * It writes the same device-local log the chat does (addLocalTradeLog), so holdings, cash and the
 * trade list update through the same path, with the same Undo. Shares and price are recorded as typed.
 * Each problem is written beside the field it belongs to; the store itself refuses an oversell.
 * With `account`, the trade is saved to the signed-in reader's own log. That log takes buys only, so no side is offered.
 */
export function LogTradeForm({
  onLogged,
  names = {},
  onBusy,
  symbol: startSymbol = '',
  account = false,
  onDone,
  onOpenLog,
}: {
  onLogged?: (result: LoggedTrade) => void;
  names?: Record<string, string>;
  onBusy?: (busy: boolean) => void;
  /** The ticker to start with, as when Portfolio's opened holding asks to log a trade in it. */
  symbol?: string;
  /** Signed in: save to the account's log, not this device's. */
  account?: boolean;
  /** The reader has read what was said after a save with no day. */
  onDone?: () => void;
  /** Shows the trade log, when it could not be told whether the trade was saved. */
  onOpenLog?: () => void;
}) {
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [symbol, setSymbol] = useState(startSymbol);
  const [shares, setShares] = useState('');
  const [price, setPrice] = useState('');
  const [day, setDay] = useState('');
  const dayBox = useRef<HTMLInputElement>(null);
  /** The answer was lost: the trade may be saved, so it is not offered again. */
  const [unsure, setUnsure] = useState(false);
  const wayOut = useRef<HTMLDivElement>(null);
  // On a short phone the notice pushes its button below the sheet's edge, and the button is the only way on.
  useEffect(() => { if (unsure) wayOut.current?.scrollIntoView?.({ block: 'nearest' }); }, [unsure]);
  /** Saved to the account with no day. */
  const [undated, setUndated] = useState<{ symbol: string; shares: number; price: string; holdingHasDay: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [errors, setErrors] = useState<Errors>({});
  const [fix, setFix] = useState<AccountRefusal['fix']>();
  const [done, setDone] = useState<LoggedTrade | null>(null);
  const [preview, setPreview] = useState<{ key: string; cash: CashPreview } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const sh = Number(shares);
    const pr = Number(price);
    const sym = symbol.trim().toUpperCase();
    const found: Errors = {};
    if (!sym) found.symbol = 'Enter a ticker.';
    if (!(sh > 0)) found.shares = 'Enter a number of shares above zero.';
    else if (!PLAIN_NUMBER.test(shares)) found.shares = 'Write the number of shares in digits, such as 1000 or 2.5.';
    if (!(pr > 0)) found.price = 'Enter a price above zero.';
    else if (!PLAIN_NUMBER.test(price)) found.price = 'Write the price in digits, such as 120.50.';
    if (account && unfinishedDay(dayBox.current)) found.day = UNFINISHED_DAY;
    else if (account && day > readersToday()) found.day = NOT_YET;
    else if (account && tooEarly(day)) found.day = TOO_EARLY;
    setDone(null);
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }
    // The preview already says this buy is more than the saved cash, and the button points there.
    // The store refuses it too, so a tap before the preview settles is still caught on the save.
    if (overCash) return;
    // A ref, not the state: a second tap before the re-render would still see busy as false.
    if (busyRef.current || unsure) return;
    busyRef.current = true;
    setBusy(true);
    onBusy?.(true);
    setErrors({});
    setFix(undefined);
    const refused: Errors = {};
    let notice = '';
    let log;
    let holdingHasDay = true;
    try {
      if (account) {
        const saved = await logAccountBuy({ symbol: sym, shares: sh, price: pr, day });
        if (saved.ok) {
          log = saved.log;
          holdingHasDay = saved.log.holdingHasDay;
        } else if (saved.unsure) {
          setUnsure(true);
          return;
        } else {
          refused.form = saved.reason;
          setFix(saved.fix);
        }
      } else {
        log = await addLocalTradeLog({
          side,
          symbol: sym,
          notional: sh * pr,
          shares: sh,
          price: pr,
          source: 'form',
          onRefused: (reason, field) => {
            refused[field ?? 'form'] = reason;
          },
          onNotice: (words) => {
            notice = words;
          },
        });
      }
    } catch {
      setErrors({ form: 'Check your trade log before retrying this unconfirmed entry.' });
      return;
    } finally {
      busyRef.current = false;
      setBusy(false);
      onBusy?.(false);
    }
    if (!log) {
      setErrors(Object.keys(refused).length > 0 ? refused : { form: 'Could not log this. Check the ticker is one Lyra can read.' });
      return;
    }
    const result: LoggedTrade = {
      id: log.id,
      ...(account && !day ? { stay: true } : {}),
      ...(account ? { lines: ['No order was placed.'] } : {}),
      message: account
        ? `Saved to your trade log: ${sh} ${sym} you bought at ${moneyNamed(pr, log.currency)}.`
        : `Logged: ${side === 'buy' ? 'bought' : 'sold'} ${sh} ${sym} at ${moneyNamed(pr, log.currency)}.${notice ? ` ${notice}` : ''} Undo it from the list below.`,
    };
    setDone(result);
    if (account && !day) setUndated({ symbol: sym, shares: sh, price: moneyNamed(pr, log.currency), holdingHasDay });
    setShares('');
    setPrice('');
    setDay('');
    onLogged?.(result);
  }

  const fields = [
    { key: 'symbol', label: 'Ticker', placeholder: 'e.g. NVDA', value: symbol, change: setSymbol },
    { key: 'shares', label: 'Shares', placeholder: 'e.g. 10', value: shares, change: setShares },
    { key: 'price', label: 'Price per share', placeholder: 'e.g. 120.50', value: price, change: setPrice },
  ] as const;
  const ticker = symbol.trim().toUpperCase();
  const validPair = PLAIN_NUMBER.test(shares) && PLAIN_NUMBER.test(price) && isTypedPair(Number(shares), Number(price));
  const amount = Number(shares) * Number(price);
  const tradeIn = ticker ? tradeCurrency(ticker) : null;
  const tradeInWords = currencyWords(tradeIn);
  const previewKey = validPair && ticker ? `${side}|${ticker}|${shares}|${price}` : '';
  // What the saved cash will do, read once the typing settles, so the reader sees it before confirming.
  useEffect(() => {
    // The device's preview reads the cash saved on this device, which is not the account's.
    if (!previewKey || account) return;
    let live = true;
    const timer = setTimeout(() => {
      previewTradeCash({ side, symbol: ticker, shares: Number(shares), price: Number(price) })
        .then((cash) => { if (live) setPreview({ key: previewKey, cash }); })
        .catch(() => { if (live) setPreview(null); });
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [previewKey, account, side, ticker, shares, price]);
  const cash = preview && preview.key === previewKey ? preview.cash : null;
  // Only a trade the store will not log waits: a buy the preview has read as over the saved cash, or a refused sale. No saved cash, or no rate, logs as today.
  const overCash = cash?.kind === 'too-big' || cash?.kind === 'refused';

  const box = ({ key, label, placeholder, value, change }: (typeof fields)[number]) => {
    const described = [errors[key] ? `log-trade-${key}-error` : undefined, key === 'price' && ticker && (!account || !tradeInWords) ? PRICE_CURRENCY_ID : undefined].filter(Boolean).join(' ') || undefined;
    return (
      <label className="block min-w-0">
        <span className={fieldLabelClass}>{label}</span>
        <input
          className={`w-full min-h-[44px] rounded-control border bg-panel px-[12px] text-body text-ink focus:border-blue focus:ring-4 focus:ring-blue-tint ${errors[key] ? 'border-negative' : 'border-line-strong'} ${key === 'symbol' ? 'uppercase placeholder:normal-case' : ''}`}
          value={value}
          disabled={busy}
          onChange={(event) => change(event.target.value)}
          placeholder={placeholder}
          inputMode={key === 'symbol' ? 'text' : 'decimal'}
          autoCapitalize={key === 'symbol' ? 'characters' : undefined}
          aria-invalid={errors[key] ? true : undefined}
          aria-describedby={described}
        />
        {key === 'symbol' && names[ticker] && <span className="mt-1 block text-xs text-ink-3">{names[ticker]}</span>}
        {errors[key] && <span id={`log-trade-${key}-error`} className="mt-1 block text-xs text-negative-soft">{errors[key]}</span>}
      </label>
    );
  };

  const dayError = errors.day ?? (day > readersToday() ? NOT_YET : undefined);
  const dayField = (
    <label className="block min-w-0">
      <span className={fieldLabelClass}>Day you bought</span>
      <span className="relative block">
        {/* The browser's own date words show while it is being typed in; otherwise the day is written out over them. */}
        <input
          ref={dayBox}
          type="date"
          className={`peer block min-h-[44px] w-full appearance-none rounded-control border bg-panel px-[12px] text-left text-body text-transparent focus:border-blue focus:text-ink focus:ring-4 focus:ring-blue-tint [&::-webkit-calendar-picker-indicator]:opacity-0 ${dayError ? 'border-negative' : 'border-line-strong'}`}
          value={day}
          disabled={busy}
          onChange={(event) => { setDay(event.target.value); setErrors((now) => ({ ...now, day: undefined })); }}
          onBlur={(event) => {
            const wrong = unfinishedDay(event.target) ? UNFINISHED_DAY : tooEarly(event.target.value) ? TOO_EARLY : undefined;
            if (wrong) setErrors((now) => ({ ...now, day: wrong }));
          }}
          aria-invalid={dayError ? true : undefined}
          aria-describedby={DAY_NOTE_ID}
        />
        <span aria-hidden className={`pointer-events-none absolute inset-y-0 left-[13px] flex items-center text-body peer-focus:hidden ${day ? 'text-ink' : 'text-ink-3'}`}>
          {day ? writtenDay(day) : 'Choose a day'}
        </span>
        <Calendar aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="pointer-events-none absolute right-[12px] top-1/2 -translate-y-1/2 text-ink-3" />
      </span>
      <span id={DAY_NOTE_ID} role={dayError ? 'alert' : undefined} className={`mt-1 block text-xs ${dayError ? 'text-negative-soft' : 'text-ink-3'}`}>
        {dayError ?? (day && !tooEarly(day) ? 'Your return and tax date count from this day.' : "Leave it empty if you don't know.")}
      </span>
    </label>
  );

  if (undated) {
    return (
      <div className="grid gap-[12px]">
        <Notice
          kind="good"
          headline="Saved to your trade log"
          lines={[`${undated.shares} ${undated.symbol} at ${undated.price}.`, 'The day you bought is not known.', ...(undated.holdingHasDay ? ['Your holding keeps the day it already had.'] : [])]}
        />
        {!undated.holdingHasDay && (
          <>
            <p className="text-sub text-ink-2">Lyra leaves this holding out of your return against the index until it has a day.</p>
            <HandsOver to="purchase-date" symbol={undated.symbol}>
              <Action wide href={ADD_PURCHASE_DATE_HREF}>Add the day</Action>
            </HandsOver>
          </>
        )}
        <Action wide quiet={!undated.holdingHasDay} onClick={() => { setUndated(null); setDone(null); onDone?.(); }}>Done</Action>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-[12px]" aria-label="Log a trade">
      {account ? (
        <p className="text-sub text-ink-2">
          Log shares you already bought.
          <br />
          It is a record only, so no order is placed.
        </p>
      ) : (
        <Chips<'buy' | 'sell'>
          label="Side"
          options={[{ value: 'buy', label: 'Bought' }, { value: 'sell', label: 'Sold' }]}
          value={side}
          onChange={(value) => { if (!busy) { setSide(value); setErrors({}); } }}
        />
      )}
      {box(fields[0])}
      <div className="grid grid-cols-2 items-start gap-[8px]">
        {box(fields[1])}
        {box(fields[2])}
      </div>
      {/* The price's currency is said under the boxes, outside the label, so the box keeps its name. */}
      {ticker && (!account || !tradeInWords) && (
        <p id={PRICE_CURRENCY_ID} className="-mt-[8px] text-xs text-ink-3">
          {tradeInWords ? `In ${tradeInWords}, as ${ticker} trades.` : `Lyra can't tell which currency ${ticker} trades in.`}
        </p>
      )}
      {account && dayField}
      {account && validPair && (
        <div className="text-sub" aria-live="polite"><KeyValueLine label="Cash out" value={ticker ? moneyNamed(amount, tradeIn) : amount.toFixed(2)} /></div>
      )}
      {!account && validPair && (
        <p className="text-sub text-ink-2" aria-live="polite">
          Cash {side === 'buy' ? 'out' : 'in'} <b>{ticker ? moneyNamed(amount, tradeIn) : amount.toFixed(2)}</b>.
          {cash ? <><br /><span id={overCash ? TOO_BIG_ID : undefined}>{cashWords(cash, side)}</span></> : null}
          <br />Your Portfolio updates when you log it.
        </p>
      )}
      {errors.form && <p role="alert" className="text-sub text-negative-soft">{errors.form}</p>}
      {errors.form && fix && <Action quiet wide href={fix.href}>{fix.label}</Action>}
      {unsure ? (
        <div ref={wayOut} className="grid scroll-mb-[16px] gap-[12px]">
          <Notice kind="trouble" headline="Lyra can't tell if this saved" lines={['Check your trade log before you log it again.']} />
          <Action wide {...(onOpenLog ? { onClick: onOpenLog } : { href: '/trades' })}>Open your trade log</Action>
        </div>
      ) : (
        <Action wide type="submit" disabled={busy} waits={overCash ? TOO_BIG_ID : undefined}>
          {busy ? 'Logging...' : 'Log trade'}
        </Action>
      )}
      {account && !unsure && <p className="text-center text-xs text-ink-3">Your Portfolio updates when you log it.</p>}
      {done && <p role="status" className="text-sub text-positive"><LoggedWords trade={done} /></p>}
    </form>
  );
}
