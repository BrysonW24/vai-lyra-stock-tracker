'use client';

/**
 * "Check a trade first": type a buy or a sell and see its cost, its share of the book and the tax date
 * together, before doing anything at a broker. It logs nothing and sends nothing but the exchange-rate read.
 */
import { CGT_SOURCE_LINES, cgtRuleLines } from '@/lib/cgt';
import { useEffect, useRef, useState } from 'react';
import { holdInView } from '@/components/hold-in-view';
import { ClipboardCheck } from 'lucide-react';
import { KeyValueLine } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { Chips, OpeningRow, TextArea, TextField } from '@/components/ScreenKitForms';
import { dayLabel, localDayIso } from '@/lib/local-day';
import { RATES_CREDIT } from '@/lib/market/aud-per-usd';
import { moneyNamed } from '@/lib/money-named';
import { currencyOf, isPriced } from '@/lib/portfolio-totals';
import type { OneNameLimit } from '@/lib/size-limit';
import { takeHandOver } from '@/lib/hand-over';
import { askedTradeCheck, checkTrade, plannedReason, savePlannedReason, type TradeCheck } from '@/lib/trade-check';
import { REASON_MAX } from '@/lib/trade-journal';
import { dayWords } from '@/lib/track-record';
import type { PortfolioHolding } from '@/types/scanner';

const PLAIN_NUMBER = /^\s*(\d+(\.\d*)?|\.\d+)\s*$/;
const typed = (text: string) => (PLAIN_NUMBER.test(text) && Number(text) > 0 ? Number(text) : null);
const percent = (value: number) => `${value.toFixed(1)}%`;

/** The words under the figures: only what applies to this trade. */
export function checkLines(check: TradeCheck, base: string, limit: OneNameLimit): string[] {
  const lines: string[] = [];
  // A rise to break even is a buyer's question: someone selling has nothing left to wait for.
  if (check.cost && !check.sale) lines.push(`The price would have to rise ${percent(check.cost.pct)} just to cover buying and selling.`);
  if (!check.cost) lines.push(`Lyra has no exchange rate from this stock's currency to ${base}, so it can't work out the cost.`);
  if (check.share?.overLimit) lines.push(limit.own ? `That is over the ${limit.pct}% you chose as the most to hold in one name.` : `That is over the ${limit.pct}% in one name that Lyra's trade plans use as a limit.`);
  if (!check.share) lines.push("One of your holdings has no checked price or exchange rate, so Lyra can't work out its share.");
  const sale = check.sale;
  if (sale?.moreThanHeld) lines.push(`You hold ${sale.held.toLocaleString('en-AU', { maximumFractionDigits: 6 })} shares in Lyra, fewer than this sale.`);
  if (sale?.taxDate && !sale.taxDate.past) {
    // The date is a year after the purchase, so the purchase day is the same date a year back.
    const bought = `${Number(sale.taxDate.day.slice(0, 4)) - 1}${sale.taxDate.day.slice(4)}`;
    // The rule changes on 1 July 2027, so no discount is promised on gain made after it.
    lines.push(...cgtRuleLines(bought), `You reach 12 months after ${dayWords(sale.taxDate.day)}${sale.taxDate.daysLeft > 0 ? `, ${sale.taxDate.daysLeft} day${sale.taxDate.daysLeft === 1 ? '' : 's'} away` : ''}.`, ...CGT_SOURCE_LINES);
  }
  if (sale?.taxDate && sale.severalLots) lines.push('You bought on more than one day, so that date is only for your first shares.');
  return lines;
}

export function TradeCheckRow({ holdings, base, limit }: { holdings: PortfolioHolding[]; base: 'AUD' | 'USD'; limit: OneNameLimit }) {
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [symbol, setSymbol] = useState('');
  const [shares, setShares] = useState('');
  const [price, setPrice] = useState('');
  const [reason, setReason] = useState('');
  const [kept, setKept] = useState<boolean | null>(null);
  const [rate, setRate] = useState<number | null | 'unread'>('unread');
  /** The trading day of the rate, when the read gave one. */
  const [rateDay, setRateDay] = useState<string | null>(null);

  const ticker = symbol.trim().toUpperCase();
  const [count, each] = [typed(shares), typed(price)];
  const ready = ticker !== '' && count !== null && each !== null;

  // An address made by tradeCheckHref opens this row, on the name the link handed over, with the price Lyra last read for
  // it. Opened in a new tab, no name comes with it: the row opens empty.
  const body = useRef<HTMLDivElement>(null);
  const held = useRef(holdings);
  held.current = holdings;
  useEffect(() => {
    let release = () => {};
    const open = () => {
      const side = askedTradeCheck(window.location.hash);
      const row = body.current?.closest('details');
      if (!side || !row) return;
      const name = takeHandOver('trade-check') ?? '';
      const holding = held.current.find((one) => one.symbol.toUpperCase() === name);
      setSide(side);
      setSymbol(name);
      setShares('');
      setPrice(holding && isPriced(holding) && !holding.splitCheck ? String(Number(holding.currentPrice.toFixed(4))) : '');
      setReason(name ? plannedReason(name) : '');
      setKept(null);
      row.open = true;
      // Used once: a refresh opens the page as usual. null, not the entry's own state, as the add form does it.
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      row.querySelector<HTMLInputElement>(name ? 'input[name="check-shares"]' : 'input')?.focus({ preventScroll: true });
      // The row is near the foot of the page, under every card that is still filling in.
      release();
      release = holdInView(row);
    };
    open();
    window.addEventListener('hashchange', open);
    return () => {
      release();
      window.removeEventListener('hashchange', open);
    };
  }, []);

  // Read once, when there is first something to work out.
  useEffect(() => {
    if (!ready || rate !== 'unread') return;
    let live = true;
    fetch('/api/portfolio/frame')
      .then(async (res) => (await res.json()) as { audPerUsd?: number | null; rateSession?: string | null })
      .then((body) => {
        if (!live) return;
        setRate(body?.audPerUsd ?? null);
        setRateDay(body?.rateSession ?? null);
      })
      .catch(() => live && setRate(null));
    return () => {
      live = false;
    };
  }, [ready, rate]);

  const check = ready && rate !== 'unread' ? checkTrade({ side, symbol: ticker, shares: count, price: each, holdings, base, audPerUsd: rate, today: localDayIso(new Date()), limitPct: limit.pct }) : null;

  // Said only when a figure shown was converted: the trade's own currency, or another holding's behind the share.
  const converted = check !== null && typeof rate === 'number' && rate > 0
    && ((check.cost !== null && check.currency !== base) || (check.share !== null && holdings.some((holding) => currencyOf(holding) !== base)));

  return (
    <OpeningRow name="Check a trade first" second="Its cost, its size and your tax date" icon={ClipboardCheck} chevron="right">
      <div ref={body} className="grid gap-[12px]">
        <Chips<'buy' | 'sell'> label="Side" options={[{ value: 'buy', label: 'Buying' }, { value: 'sell', label: 'Selling' }]} value={side} onChange={setSide} />
        <TextField
          label="Ticker"
          value={symbol}
          onChange={(value) => {
            setSymbol(value);
            setReason(plannedReason(value));
            setKept(null);
          }}
          placeholder="e.g. NVDA"
          input={{ autoCapitalize: 'characters' }}
        />
        <div className="grid grid-cols-2 items-start gap-[8px]">
          <TextField label="Shares" value={shares} onChange={setShares} placeholder="e.g. 10" inputMode="decimal" input={{ name: 'check-shares' }} />
          <TextField label="Price per share" value={price} onChange={setPrice} placeholder="e.g. 120.50" inputMode="decimal" />
        </div>
        {ready && !check && <p role="status" className="text-sub text-ink-3">Working it out.</p>}
        {check && (
          <section aria-label="What this trade would do" className="grid gap-[6px] text-sub text-ink">
            <KeyValueLine label={side === 'buy' ? 'You pay' : 'You get'} value={moneyNamed(check.amount, check.currency)} />
            {check.cost && <KeyValueLine label={side === 'buy' ? 'Cost to buy and sell' : 'Cost to sell'} value={`About ${moneyNamed(check.cost.amount, base)}`} />}
            {check.share && <KeyValueLine label={`${ticker} in your holdings`} value={`${percent(check.share.beforePct)} to ${percent(check.share.afterPct)}`} />}
            {check.sale && check.sale.gain !== null && <KeyValueLine label={`${check.sale.gain < 0 ? 'Loss' : 'Gain'} ${check.sale.afterCosts ? 'after costs, before tax' : 'before costs and tax'}`} value={moneyNamed(Math.abs(check.sale.gain), check.currency)} />}
            {check.sale?.taxDate?.past && <KeyValueLine label="Held over 12 months" value="Yes" />}
            {checkLines(check, base, limit).map((line) => (
              <p key={line} className="text-ink-2">{line}</p>
            ))}
            {converted && <div className="text-xs text-ink-3">
              <p data-rate-from>Converted at {rate} AUD per USD ({RATES_CREDIT.name}{rateDay ? `, ${dayLabel(rateDay)}` : ''})</p>
              <p>{RATES_CREDIT.workedShort}</p>
            </div>}
          </section>
        )}
        {ticker !== '' && (
          <TextArea
            label="Why this trade?"
            value={reason}
            onChange={(value) => {
              setReason(value);
              setKept(savePlannedReason(ticker, value));
            }}
            hint={kept === false ? 'This browser would not save it.' : 'Kept on this device, and offered as your reason when you log the trade.'}
            input={{ maxLength: REASON_MAX }}
          />
        )}
        <p className="text-xs text-ink-3">
          <Sentences plain headline="Costs are Lyra's estimate for a small account, not your broker's quote." lines={['This logs nothing, and it is research, not advice.']} />
        </p>
      </div>
    </OpeningRow>
  );
}
