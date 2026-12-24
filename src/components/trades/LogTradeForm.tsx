'use client';

import { useEffect, useRef, useState } from 'react';
import { Action, TextAction } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { Chips, fieldLabelClass } from '@/components/ScreenKitForms';
import { formatSessionDay } from '@/lib/format';
import { currencyWords, moneyNamed } from '@/lib/money-named';
import { tradeCurrency } from '@/lib/symbols';
import { isTypedPair } from '@/lib/trading/trade-intent';
import { addLocalTradeLog, previewTradeCash, rateWords, type CashPreview } from '@/lib/local-trades';
import { logAccountBuy, type AccountRefusal } from '@/lib/account-trade';

type FieldName = 'symbol' | 'shares' | 'price';
type Errors = Partial<Record<FieldName | 'form', string>>;

/** Digits with at most one point. `Number` alone also reads "1e3" and "0x10", which nobody means as a trade. */
const PLAIN_NUMBER = /^\s*(\d+(\.\d*)?|\.\d+)\s*$/;

/** The line that says a buy is more than the saved cash: Log trade points to it as the reason it waits. */
const TOO_BIG_ID = 'log-trade-cash-too-big';
const PRICE_CURRENCY_ID = 'log-trade-price-currency';

/** What the preview says about the saved cash, before the reader confirms: what comes off, at which rate and day, or why nothing does. */
function cashWords(preview: CashPreview, side: 'buy' | 'sell'): string {
  if (preview.kind === 'left') return `Your saved cash will not change, since ${preview.why}.`;
  if (preview.kind === 'too-big') {
    return `That is ${moneyNamed(preview.amount, preview.cashIn)}, more than the cash you have saved in Lyra, so it cannot be logged.`;
  }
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
}: {
  onLogged?: (result: LoggedTrade) => void;
  names?: Record<string, string>;
  onBusy?: (busy: boolean) => void;
  /** The ticker to start with, as when Portfolio's opened holding asks to log a trade in it. */
  symbol?: string;
  /** Signed in: save to the account's log, not this device's. */
  account?: boolean;
}) {
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [symbol, setSymbol] = useState(startSymbol);
  const [shares, setShares] = useState('');
  const [price, setPrice] = useState('');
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
    setDone(null);
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }
    // The preview already says this buy is more than the saved cash, and the button points there.
    // The store refuses it too, so a tap before the preview settles is still caught on the save.
    if (overCash) return;
    // A ref, not the state: a second tap before the re-render would still see busy as false.
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    onBusy?.(true);
    setErrors({});
    setFix(undefined);
    const refused: Errors = {};
    let notice = '';
    let log;
    try {
      if (account) {
        const saved = await logAccountBuy({ symbol: sym, shares: sh, price: pr });
        if (saved.ok) log = saved.log;
        else {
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
      ...(account ? { lines: ['No order was placed.'] } : {}),
      message: account
        ? `Saved to your trade log: ${sh} ${sym} you bought at ${moneyNamed(pr, log.currency)}.`
        : `Logged: ${side === 'buy' ? 'bought' : 'sold'} ${sh} ${sym} at ${moneyNamed(pr, log.currency)}.${notice ? ` ${notice}` : ''} Undo it from the list below.`,
    };
    setDone(result);
    setShares('');
    setPrice('');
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
  // Only a buy the preview has read as over the saved cash waits. No saved cash, or no rate, logs as today.
  const overCash = cash?.kind === 'too-big';

  const box = ({ key, label, placeholder, value, change }: (typeof fields)[number]) => {
    const described = [errors[key] ? `log-trade-${key}-error` : undefined, key === 'price' && ticker ? PRICE_CURRENCY_ID : undefined].filter(Boolean).join(' ') || undefined;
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

  return (
    <form onSubmit={submit} noValidate className="grid gap-[12px]" aria-label="Log a trade">
      {account ? (
        <div className="text-sub text-ink-2">
          <p>
            Log shares you already bought.
            <br />
            It is a record only, so no order is placed with a broker.
            <br />
            A new holding is dated today, not the day you bought it.
            <br />
            To set the day you bought it, or to record a sale, change the holding.
          </p>
          <TextAction href="/holdings" label="Change a holding" />
        </div>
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
      {ticker && (
        <p id={PRICE_CURRENCY_ID} className="-mt-[8px] text-xs text-ink-3">
          {tradeInWords ? `In ${tradeInWords}, as ${ticker} trades.` : `Lyra can't tell which currency ${ticker} trades in.`}
        </p>
      )}
      {validPair && (
        <p className="text-sub text-ink-2" aria-live="polite">
          Cash {side === 'buy' ? 'out' : 'in'} <b>{ticker ? moneyNamed(amount, tradeIn) : amount.toFixed(2)}</b>.
          {account ? <><br />It comes off the cash saved in your account.</> : null}
          {cash ? <><br /><span id={overCash ? TOO_BIG_ID : undefined}>{cashWords(cash, side)}</span></> : null}
          <br />Your Portfolio updates when you log it.
        </p>
      )}
      {errors.form && <p role="alert" className="text-sub text-negative-soft">{errors.form}</p>}
      {errors.form && fix && <Action quiet wide href={fix.href}>{fix.label}</Action>}
      <Action wide type="submit" disabled={busy} waits={overCash ? TOO_BIG_ID : undefined}>
        {busy ? 'Logging...' : 'Log trade'}
      </Action>
      {done && <p role="status" className="text-sub text-positive"><LoggedWords trade={done} /></p>}
    </form>
  );
}
