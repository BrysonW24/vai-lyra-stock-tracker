'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { CapitalContext } from '@/lib/onboarding';
import { Coins, Cpu, GraduationCap, PiggyBank, Shield, TrendingUp } from 'lucide-react';
import { Action, GroupLabel } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { formatCurrency } from '@/lib/format';
import { Chips, ChoiceList, Sheet, SwitchRow } from '@/components/ScreenKitForms';
import { AnswerRow, SetupAnswerFrame } from './SetupAnswerFrame';
import { Toggle } from '@/components/Toggle';

interface CapitalContextFormProps {
  capital: CapitalContext;
  onChange: (capital: CapitalContext) => void;
  onNext: () => void;
  onClose?: () => void;
  /**
   * The saved currency could not be read, so none is shown until the reader picks one. `ask` says so
   * beside it; `blank` says nothing, for a visit whose saved answers could not be read at all.
   */
  currencyUnread?: 'ask' | 'blank';
  /** An amount typed here has no currency beside it yet: Continue asks for one instead of going on. */
  needsCurrency?: boolean;
  saving?: boolean;
  deviceOnly?: boolean;
}

/** The most a money box takes. Past this a figure is a slip of the hand, not a balance. */
export const MONEY_CEILING = 1_000_000_000;

const grouped = (n?: number) => (n == null ? '' : n.toLocaleString('en-US', { maximumFractionDigits: 2 }));
const plain = (n?: number) => (n == null ? '' : String(n));

/**
 * What one edit of a money box means. The box keeps exactly what is typed, so nothing changes under
 * the reader's hands: it used to strip everything but digits, which turned 12.345 into 12,345, 1,5
 * into 15 and -100 into 100 without a word (audit V5-022). An edit that cannot be an amount is
 * refused, and the reason is said beside the box.
 */
export function readMoney(typed: string): { ok: true; text: string; value: number | undefined } | { ok: false; why: string } {
  let text = typed.replace(/[\s$£€]/g, '');
  if (text === '') return { ok: true, text: '', value: undefined };
  // A whole grouped figure, as pasted: 12,345 or 1,234,567.50.
  if (/^\d{1,3}(,\d{3})+(\.\d{0,2})?$/.test(text)) text = text.replace(/,/g, '');
  if (text.includes('-')) return { ok: false, why: 'An amount cannot be negative.' };
  if (!/^[\d.,]*$/.test(text)) return { ok: false, why: 'Numbers only.' };
  if (text.includes(',')) return { ok: false, why: 'Leave out commas: they are added for you. Use a full stop for cents.' };
  if (!/^\d*\.?\d{0,2}$/.test(text)) return { ok: false, why: 'Amounts go to two decimal places.' };
  const value = text === '.' ? undefined : Number(text);
  if (value !== undefined && value > MONEY_CEILING) return { ok: false, why: `The most this box takes is ${grouped(MONEY_CEILING)}.` };
  return { ok: true, text, value };
}

const CURRENCY_SIGN: Record<string, string> = { GBP: '£', EUR: '€' };

/** The currency's own sign, as the money render writes a figure: A$5,000, $500, £20. None ('') has no sign. */
const signFor = (currency?: string) => (currency === '' ? '' : currency && /^[A-Z]{3}$/.test(currency) ? formatCurrency(0, currency).replace(/[\d.,\s]/g, '') : '$');

const labelClass = 'text-xs font-semibold uppercase tracking-[0.14em] text-ink-3';
const moneyInputClass =
  'h-11 lg:h-8 w-full rounded-cell border border-line-strong bg-panel pl-16 pr-3 font-mono text-[13px] tabular-nums text-ink-title placeholder:text-ink-dim outline-none focus:border-accent/50';

/**
 * Money input. While it has focus it shows what was typed; on leaving it the figure is grouped in
 * thousands. The code and sign in front follow the account currency. A setup question (`question`)
 * draws it as onboarding-money.html does: an empty box shows only its example, and a figure carries its
 * currency's sign once the box is left ("A$5,000").
 */
function MoneyInput({ value, onChange, onValidityChange, currency, question }: { question?: string; value?: number; onChange: (v?: number) => void; onValidityChange: (invalid: boolean) => void; currency?: string }) {
  const noteId = useId();
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(plain(value));
  const [why, setWhy] = useState<string | null>(null);

  // A figure set from outside (a saved answer arriving) shows as soon as the box is not being typed in.
  useEffect(() => {
    if (!focused) setText(plain(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div>
      <div className="relative">
        {!question && currency !== '' && (
          <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[13px] text-ink-dim">
            {currency ?? 'AUD'} {CURRENCY_SIGN[currency ?? ''] ?? '$'}
          </span>
        )}
        <input
          aria-label={question}
          type="text"
          inputMode="decimal"
          className={question
            ? `h-[48px] w-full min-w-0 rounded-control bg-panel px-[12px] text-body tabular-nums text-ink outline-none focus:border-[1.5px] focus:border-blue focus:ring-4 focus:ring-blue-tint ${why ? 'border-[1.5px] border-negative' : 'border border-line-strong'}`
            : moneyInputClass}
          placeholder={question === 'Added each month' ? 'e.g. 500' : 'e.g. 5000'}
          aria-invalid={why ? true : undefined}
          aria-describedby={why ? noteId : undefined}
          value={why ? text : focused ? text : question && value != null ? `${signFor(currency)}${grouped(value)}` : grouped(value)}
          onFocus={() => {
            if (!why) setText(plain(value));
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
          }}
          onChange={(e) => {
            const read = readMoney(e.target.value);
            setText(e.target.value);
            if (!read.ok) {
              setWhy(read.why);
              onValidityChange(true);
              return;
            }
            setText(read.text);
            setWhy(null);
            onValidityChange(false);
            onChange(read.value);
          }}
        />
      </div>
      {why && (
        <p id={noteId} role="alert" className="mt-[4px] text-xs leading-snug text-negative">
          {why}
        </p>
      )}
    </div>
  );
}

const CURRENCIES = [
  ['AUD', 'Australian dollar'], ['USD', 'US dollar'], ['GBP', 'British pound'],
  ['EUR', 'Euro'], ['CAD', 'Canadian dollar'], ['NZD', 'New Zealand dollar'],
];

const OUTCOMES = [
  // The render folds these six into four rows and says to keep all six when they cannot be mapped
  // cleanly: each is a stored answer the AI and What Lyra knows read back. Icons as it draws them.
  { value: 'portfolio_growth', label: 'Portfolio growth', icon: TrendingUp },
  { value: 'income_from_trading', label: 'Income from trading', icon: Coins },
  { value: 'dividend_income', label: 'Dividend income', icon: PiggyBank },
  { value: 'capital_preservation', label: 'Keeping what I have', icon: Shield },
  { value: 'learning_discipline', label: 'Learning and discipline', icon: GraduationCap },
  { value: 'high_growth_tech', label: 'High-growth tech exposure', icon: Cpu },
];

export function CapitalContextForm(props: CapitalContextFormProps) {
  const { capital, onChange, currencyUnread } = props;
  const [limits, setLimits] = useState(false);
  // The outcome list takes its name from the heading above it, so "What you want most" is said once.
  const outcomeHeading = useId();
  const [currencies, setCurrencies] = useState(false);
  const [invalidFields, setInvalidFields] = useState<Record<string, boolean>>({});
  const onValidityChange = (field: string) => (invalid: boolean) =>
    setInvalidFields((current) => ({ ...current, [field]: invalid }));
  const hasInvalidField = Object.values(invalidFields).some(Boolean);
  const handleChange = <K extends keyof CapitalContext>(key: K, value: CapitalContext[K]) => {
    onChange({ ...capital, [key]: value });
  };

  /** What the amounts are shown in: '' while the saved currency is unread and none is picked. */
  const currency = capital.baseCurrency || (currencyUnread ? '' : 'AUD');

  // Presses of Continue that were turned back for want of a currency. Each one moves focus to the choice.
  const [asked, setAsked] = useState(0);
  const chooser = useRef<HTMLDivElement | null>(null);
  const currencyNote = useId();
  useEffect(() => {
    if (asked) chooser.current?.querySelector<HTMLElement>('select, button')?.focus();
  }, [asked]);
  const onNext = () => {
    if (!props.needsCurrency) return props.onNext();
    setLimits(false);
    setAsked((times) => times + 1);
  };
  const note = currencyUnread === 'ask' && !currency && (
    <p key={asked} id={currencyNote} role={asked ? 'alert' : undefined} className={`text-xs leading-snug ${asked ? 'text-negative' : 'text-ink-2'}`}>
      Your saved currency could not be read, so choose the one your amounts are in.
    </p>
  );

  // Commit the AUD default on mount so an untouched select still persists a base currency (the
  // trade guard reads it). Without this, an unchanged select would leave it undefined -> stuck at USD.
  // Never where the saved currency could not be read: that AUD would stand for one nobody knows.
  useEffect(() => {
    if (!capital.baseCurrency && !currencyUnread) onChange({ ...capital, baseCurrency: 'AUD' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (props.onClose) {
    const { onClose, saving } = props;
    const more = !currency || currency === 'AUD' || currency === 'USD';
    function pick(code: string) {
      handleChange('baseCurrency', code);
      setCurrencies(false);
    }
    const money = (key: 'cashAvailable' | 'monthlyContribution' | 'defaultTradeAmount', label: string) => (
      <label className="grid min-w-0 gap-[4px]">
        <span className="text-sub font-semibold text-ink">{label}</span>
        <MoneyInput question={label} currency={currency} value={capital[key]}
          onChange={(v) => handleChange(key, v)} onValidityChange={onValidityChange(key)} />
      </label>
    );
    const title = limits ? 'The most in one holding?' : 'How much to invest?';
    const invalid = limits ? invalidFields.defaultTradeAmount && capital.simulationEnabled : invalidFields.cashAvailable || invalidFields.monthlyContribution;
    return (
      <SetupAnswerFrame label="Your money" title={title} step={limits ? 2 : 1} total={2}
        back={limits ? () => setLimits(false) : onClose} close={onClose} saving={saving}
        // The render draws this line under Continue on screen 1 only; screen 2 is one Back away from it.
        note={limits ? undefined : `Lyra never moves money · ${props.deviceOnly ? 'Saved on this device' : 'Saved to your account'}`}
        action={
          // A box to fix turns Continue quiet, as the render draws it: the one gradient waits for a usable answer.
          <Action block quiet={!!invalid} disabled={!!invalid || saving} onClick={limits || props.needsCurrency ? onNext : () => setLimits(true)}>
            {saving ? 'Saving…' : limits ? 'Done' : 'Continue'}
          </Action>
        }>
        <div hidden={limits}>
          <div className="grid min-w-0 gap-[12px]">
            <p className="text-sub text-ink-2"><Sentences plain headline="Optional." lines={['Used for what-if sums only.']} /></p>
            <div className="grid gap-[4px]">
              <div ref={chooser} className="flex flex-wrap items-center gap-2" role="group" aria-label="Account currency" aria-describedby={note ? currencyNote : undefined}>
                <Chips label="Currency" value={currency} options={[{ value: 'AUD', label: 'AUD' }, { value: 'USD', label: 'USD' }]} onChange={pick} />
                <button type="button" aria-haspopup="dialog" aria-pressed={!more} onClick={() => setCurrencies(true)}
                  className={`min-h-11 rounded-full border px-4 text-sm ${more ? 'border-line-strong bg-panel text-ink-2' : 'border-transparent bg-blue-tint font-semibold text-blue-info'}`}>
                  {more ? '4 more' : currency}
                </button>
              </div>
              {note}
            </div>
            <Sheet open={currencies} title="Currency" onClose={() => setCurrencies(false)}>
              <ul>
                {CURRENCIES.map(([code, name]) =>
                  <AnswerRow key={code} name={code} second={name} picked={currency === code} onClick={() => pick(code)} />)}
              </ul>
            </Sheet>
            {money('cashAvailable', 'Cash available')}
            {money('monthlyContribution', 'Added each month')}
          </div>
        </div>
        <div hidden={!limits}>
          <div className="grid min-w-0 gap-[12px]">
            {/* True: Lyra marks a holding over this share of the book "concentrated" (portfolio-actions.ts). */}
            <p className="text-sub text-ink-2">Lyra flags a holding that grows past this.</p>
            <Chips label="Maximum position size" value={String(capital.maxPositionSizePct ?? '')}
              options={[5, 10, 15, 20].map((pct) => ({ value: String(pct), label: `${pct}%` }))}
              onChange={(pct) => handleChange('maxPositionSizePct', capital.maxPositionSizePct === Number(pct) ? undefined : Number(pct))} />
            <div className="mt-[12px] flex flex-wrap items-center justify-between gap-1">
              <GroupLabel id={outcomeHeading}>What you want most</GroupLabel>
              {/* null, not undefined: a cleared outcome has to reach the save, or the saved one comes back. */}
              {capital.primaryOutcome && <button type="button" className="min-h-11 text-sub text-blue-info"
                onClick={() => handleChange('primaryOutcome', null)}>Clear outcome</button>}
            </div>
            <div className="terminal-panel overflow-hidden rounded-card">
              <ChoiceList label="What you want most" labelledBy={outcomeHeading} choices={OUTCOMES} mark="pick"
                value={capital.primaryOutcome ?? null} onChange={(outcome) => handleChange('primaryOutcome', outcome)} />
            </div>
            <ul className="terminal-panel rounded-card px-[16px]">
              <SwitchRow name="Enable portfolio simulations" checked={!!capital.simulationEnabled} onChange={(enabled) => {
                if (!enabled) onValidityChange('defaultTradeAmount')(false);
                handleChange('simulationEnabled', enabled);
              }} />
            </ul>
            {capital.simulationEnabled && money('defaultTradeAmount', 'Default trade amount')}
          </div>
        </div>
      </SetupAnswerFrame>
    );
  }

  return (
    <div data-setup-form className="space-y-2.5">
      <p className="text-xs leading-snug text-ink-2">Optional - these personalise your portfolio simulations.</p>

      {/* 2-up grid: fills the horizontal space and halves the vertical footprint. */}
      <div className="grid gap-2.5 md:grid-cols-2">
        <div ref={chooser} className="grid content-start gap-1">
          <label className="grid content-start gap-1">
            <span className={labelClass}>
              Account currency <span className="font-normal lowercase tracking-normal text-ink-dim">· your cash is held in this</span>
            </span>
            <select
              className="h-11 lg:h-8 rounded-cell border border-line-strong bg-panel px-3 text-[13px] text-ink-title outline-none focus:border-accent/50"
              value={currency}
              aria-describedby={note ? currencyNote : undefined}
              onChange={(e) => handleChange('baseCurrency', e.target.value)}
            >
              {!currency && <option value="" disabled>Choose a currency</option>}
              {/* A saved currency outside these six is shown as it is: with no option of its own the box would read AUD. */}
              {currency && !CURRENCIES.some(([code]) => code === currency) && <option value={currency}>{currency}</option>}
              <option value="AUD">AUD - Australian dollar</option>
              <option value="USD">USD - US dollar</option>
              <option value="GBP">GBP - British pound</option>
              <option value="EUR">EUR - Euro</option>
              <option value="CAD">CAD - Canadian dollar</option>
              <option value="NZD">NZD - New Zealand dollar</option>
            </select>
          </label>
          {note}
        </div>

        <label className="grid content-start gap-1">
          <span className={labelClass}>Cash available</span>
          <MoneyInput value={capital.cashAvailable} onChange={(v) => handleChange('cashAvailable', v)} onValidityChange={onValidityChange('cashAvailable')} currency={currency} />
        </label>

        <label className="grid content-start gap-1">
          <span className={labelClass}>Monthly contribution</span>
          <MoneyInput value={capital.monthlyContribution} onChange={(v) => handleChange('monthlyContribution', v)} onValidityChange={onValidityChange('monthlyContribution')} currency={currency} />
        </label>

        <div className="grid content-start gap-1">
          <span className={labelClass}>
            Max position size <span className="font-normal lowercase tracking-normal text-ink-dim">· most per stock</span>
          </span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {[5, 10, 15, 20].map((pct) => (
              <button
                key={pct}
                onClick={() => handleChange('maxPositionSizePct', pct)}
                type="button"
                className={`h-11 lg:h-8 rounded-cell text-[13px] font-semibold transition ${
                  capital.maxPositionSizePct === pct
                    ? 'border border-accent bg-accent-tint/80 text-accent'
                    : 'border border-line-strong bg-panel text-ink-3 hover:border-line-hair'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        <label className="grid content-start gap-1">
          <span className={labelClass}>Primary outcome</span>
          <select
            className="h-11 lg:h-8 rounded-cell border border-line-strong bg-panel px-3 text-[13px] text-ink-title outline-none focus:border-accent/50"
            value={capital.primaryOutcome || ''}
            onChange={(e) => handleChange('primaryOutcome', e.target.value || null)}
          >
            <option value="">Select an outcome...</option>
            <option value="portfolio_growth">Portfolio growth</option>
            <option value="income_from_trading">Income from trading</option>
            <option value="dividend_income">Dividend income</option>
            <option value="capital_preservation">Capital preservation</option>
            <option value="learning_discipline">Learning &amp; discipline</option>
            <option value="high_growth_tech">High-growth tech exposure</option>
          </select>
        </label>
      </div>

      <div className="overflow-hidden rounded-cell border border-line-strong bg-panel">
        <div className="flex items-center justify-between gap-3 px-3 py-2">
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-ink">Enable portfolio simulations</p>
            <p data-sim-note className="text-xs leading-snug text-ink-3">Run what-if scenarios with trade amounts.</p>
          </div>
          <Toggle
            checked={Boolean(capital.simulationEnabled)}
            onChange={(v) => handleChange('simulationEnabled', v)}
            label="Enable portfolio simulations"
          />
        </div>

        {capital.simulationEnabled && (
          <label className="grid gap-1 border-t border-line px-3 py-2">
            <span className={labelClass}>Default trade amount</span>
            <MoneyInput value={capital.defaultTradeAmount} onChange={(v) => handleChange('defaultTradeAmount', v)} onValidityChange={onValidityChange('defaultTradeAmount')} currency={currency} />
          </label>
        )}
      </div>

      <button
        data-setup-primary
        type="button"
        onClick={onNext}
        disabled={hasInvalidField}
        className="min-h-[44px] w-full rounded-cell bg-[image:var(--lyra-cta-gradient)] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-10px_rgba(67,209,139,0.55)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Continue
      </button>
    </div>
  );
}
