'use client';

import { type FormEvent, type ReactNode, useState } from 'react';
import { ArrowUpRight, Coins, Percent } from 'lucide-react';
import { Action, CompareTable, HeadlineFigure, IconTile, ListCard, NOTICE_LINK, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { TextField } from '@/components/ScreenKitForms';
import type { AfterTax } from '@/lib/true-return/after-tax';
import {
  aud, BOUGHT_BACK, ESTIMATE, forTaxYear, HIGHER_RATE, heldCard, lessSold, lossesTyped, ONE_HOLDING, openedRules, rateTyped, ruleSource, soldCard, sumSteps, sumTable,
} from '@/lib/true-return/after-tax-words';

/** The cards of portfolio-after-tax-v3.html. Each is given its figures: none works one out, and none keeps what is typed. */

export const CARD = 'terminal-panel rounded-panel';
const LINE = 'text-sub text-ink-2';

/** One bar, 20px high: kept in blue, tax in grey. Never green or red, which would read as good or bad. */
function Bar({ keptPct }: { keptPct: number | null }) {
  const label = keptPct === null ? 'No tax worked out yet' : `Kept ${keptPct} percent, tax ${100 - keptPct} percent`;
  return (
    <div role="img" aria-label={label} className="mb-[8px] mt-[12px] flex h-[20px] gap-[2px] overflow-hidden rounded-full bg-track">
      {keptPct ? <span data-part="kept" className="block bg-series-1" style={{ width: `${keptPct}%` }} /> : null}
      {keptPct !== null && keptPct < 100 ? <span data-part="tax" className="block flex-1 bg-ink-3" /> : null}
    </div>
  );
}

function Keys({ kept, tax }: { kept?: number; tax: number }) {
  const key = (dot: string, words: string, figure?: number) => (
    <li className="flex items-center gap-[6px] text-sub text-ink-2">
      <span aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-full ${dot}`} />
      <span>{words}{figure === undefined ? null : <> <b className="whitespace-nowrap font-semibold tabular-nums text-ink">{aud(figure)}</b></>}</span>
    </li>
  );
  return (
    <ul className="flex flex-wrap gap-x-[16px] gap-y-[4px]">
      {key('bg-series-1', kept === undefined ? 'Kept' : 'Kept, about', kept)}
      {key('bg-ink-3', 'Tax, about', tax)}
    </ul>
  );
}

export function WorthCard({ worth }: { worth: number }) {
  return (
    <section aria-label="Worth today" className={`${CARD} p-4`}>
      <HeadlineFigure label="Worth today" value={aud(Math.round(worth))} />
      <Bar keptPct={null} />
      <p className={LINE}>Type your tax rate to see how much you would keep.</p>
    </section>
  );
}

/** Said wherever a figure is, one sentence to a line. */
export function Caveats({ estimate = false, higher = true }: { estimate?: boolean; higher?: boolean }) {
  return (
    <div className="grid gap-[8px]">
      {estimate ? <p className={LINE}>{ESTIMATE}</p> : null}
      <p className={LINE}>{ONE_HOLDING}</p>
      {higher ? <p className={LINE}>{HIGHER_RATE}</p> : null}
    </div>
  );
}

export function BoughtBack() {
  return (
    <div data-bought-back>
      <p className={LINE}>{BOUGHT_BACK.line}</p>
      <p className="mt-[4px] text-xs">
        <a href={BOUGHT_BACK.url} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>
          {BOUGHT_BACK.page}
          <ArrowUpRight aria-hidden size={12} className="ml-[2px] inline align-[-1px]" />
        </a>
      </p>
    </div>
  );
}

export function AnswerCard({ answer, missing }: { answer: AfterTax; /** What is not in the figures, a line each. */ missing: string[] }) {
  const card = heldCard(answer)!;
  return (
    <section aria-label="Sold today, you keep about" data-after-tax-answer className={`${CARD} grid gap-[12px] p-4`}>
      <div>
        <HeadlineFigure label="Sold today, you keep about" value={aud(card.kept)} note={ESTIMATE} />
        <Bar keptPct={card.keptPct} />
        <Keys tax={card.tax} />
        <p className={`mt-[4px] ${LINE}`}>Worth today {aud(card.whole)}</p>
        <p className={`mt-[4px] ${LINE}`}>{forTaxYear(answer)}</p>
        {card.off > 0 ? <p className={`mt-[4px] ${LINE}`}>Would take about {aud(card.off)} off this year&apos;s tax</p> : null}
        {card.lossesLeft > 0 ? <p className={`mt-[4px] ${LINE}`}>{aud(card.lossesLeft)} of losses left to use in a later year</p> : null}
        {missing.map((line) => <p key={line} className={`mt-[4px] ${LINE}`}>{line}</p>)}
      </div>
      {card.off > 0 ? <BoughtBack /> : null}
      <Caveats higher={card.off === 0} />
    </section>
  );
}

/** This tax year's sales. With no rate typed it says what came in and no tax. */
export function SoldCard({ answer, taxed, missing }: { answer: AfterTax; taxed: boolean; missing: string[] }) {
  const card = soldCard(answer)!;
  return (
    <section aria-label={`Sold this tax year, ${answer.taxYear}`} data-after-tax-sold className={`${CARD} p-4`}>
      <h2 className="text-body font-[650] text-ink">Sold this tax year, {answer.taxYear}</h2>
      <Bar keptPct={taxed ? card.keptPct : null} />
      {taxed ? <Keys kept={card.kept} tax={card.tax} /> : null}
      <p className={`mt-[4px] ${LINE}`}>Received {aud(card.whole)}</p>
      {taxed ? null : <p className={`mt-[4px] ${LINE}`}>Type your tax rate to see the tax on it.</p>}
      {missing.map((line) => <p key={line} className={`mt-[4px] ${LINE}`}>{line}</p>)}
    </section>
  );
}

export interface Typed {
  rate: number;
  losses: number;
}

/**
 * The two boxes. They have no `name`, so a form sent before the app has started puts nothing in the address, and the
 * browser is asked not to keep them.
 */
export function RateForm({ typed, onWork }: { typed: Typed | null; onWork: (typed: Typed) => void }) {
  const [rate, setRate] = useState(typed ? String(typed.rate) : '');
  const [losses, setLosses] = useState(typed?.losses ? String(typed.losses) : '');
  const [asked, setAsked] = useState(false);
  const [rateRead, lossesRead] = [rateTyped(rate), lossesTyped(losses)];
  const rateHint = 'The rate on your next dollar of income, with the Medicare levy if you pay it.';
  const lossesHint = 'From your last tax return, if you have any left to use.';
  const wrong = (words: string, hint: string): ReactNode => (
    <>
      <span className="block">{words}</span>
      <span className="mt-[4px] block text-ink-3">{hint}</span>
    </>
  );
  const work = (event: FormEvent) => {
    event.preventDefault();
    setAsked(true);
    if (rateRead !== null && lossesRead !== null) onWork({ rate: rateRead, losses: lossesRead });
  };
  return (
    <form onSubmit={work} noValidate autoComplete="off" aria-label="Your tax rate" className={`${CARD} grid gap-[12px] p-4`}>
      <TextField
        label="Your tax rate"
        value={rate}
        onChange={setRate}
        inputMode="decimal"
        input={{ autoComplete: 'off', maxLength: 12 }}
        suffix={<span className="pr-[12px] text-ink-3">%</span>}
        hint={rateHint}
        error={asked && rateRead === null ? wrong('Type a number from 0 to 100.', rateHint) : undefined}
      />
      <TextField
        label="Losses from earlier years in A$, if any"
        value={losses}
        onChange={setLosses}
        inputMode="decimal"
        input={{ autoComplete: 'off', maxLength: 20 }}
        hint={lossesHint}
        error={asked && lossesRead === null ? wrong('Type an amount, A$0 or more.', lossesHint) : undefined}
      />
      <Action wide type="submit">Work it out</Action>
    </form>
  );
}

export function TypedCard({ typed, onChange }: { typed: Typed; onChange: () => void }) {
  const row = (icon: typeof Percent, name: string, value: string) => (
    <li className="flex min-h-[60px] items-center gap-[12px] border-b border-line py-[8px] last:border-b-0">
      <IconTile icon={icon} row />
      <span className="min-w-0 flex-1">
        <b className="block break-words text-body font-semibold text-ink">{name}</b>
        <span className="block text-xs text-ink-3">You typed this</span>
      </span>
      <b className="min-w-0 break-words text-right text-body font-semibold tabular-nums text-ink">{value}</b>
      <TextAction label="Change" ariaLabel={`Change ${name.charAt(0).toLowerCase()}${name.slice(1)}`} onClick={onChange} />
    </li>
  );
  return (
    <ListCard label="What you typed">
      {row(Percent, 'Your tax rate', `${typed.rate}%`)}
      {typed.losses > 0 ? row(Coins, 'Losses from earlier years', aud(Math.round(typed.losses))) : null}
    </ListCard>
  );
}

export function NotCountedCard({ rows }: { rows: Array<{ name: string; why: string }> }) {
  return (
    <ListCard title="Not counted">
      {rows.map(({ name, why }) => (
        <li key={`${name} ${why}`} className="min-h-[52px] border-b border-line py-[6px] last:border-b-0">
          <b className="block break-words text-body font-semibold text-ink">{name}</b>
          <span className="block text-xs text-ink-3">{why}</span>
        </li>
      ))}
    </ListCard>
  );
}

export function SumsCard({ answer, typed, missing }: { answer: AfterTax; typed: Typed; missing: string[] }) {
  const year = answer.held?.year ?? answer.sold;
  if (!year) return null;
  const less = lessSold(answer);
  const { names, rows } = sumTable(answer, typed.rate, typed.losses);
  return (
    <section aria-label="How the tax is worked out" className={`${CARD} grid gap-[12px] p-4`}>
      <div>
        <h2 className="text-body font-[650] text-ink">How the tax is worked out</h2>
        <p className={LINE}>{answer.held ? 'If you sold everything today, an estimate' : 'On what you sold this tax year, an estimate'}</p>
        <p className={LINE}>{forTaxYear(answer)}</p>
      </div>
      <ul className="grid gap-[8px]">
        {sumSteps(year, typed.rate, typed.losses).map(({ label, value, from, length, off }) => (
          <li key={label}>
            <span className="flex items-baseline justify-between gap-[12px] text-sub text-ink-2">
              <span className="min-w-0">{label}</span>
              <b className="shrink-0 font-semibold tabular-nums text-ink">{value}</b>
            </span>
            <span aria-hidden className="relative mt-[4px] block h-[14px]">
              {length > 0 ? <span className={`absolute inset-y-0 min-w-[4px] rounded-[4px] ${off ? 'border-2 border-ink-3' : 'bg-series-1'}`} style={{ left: `${from}%`, width: `${length}%` }} /> : null}
            </span>
          </li>
        ))}
      </ul>
      {less ? <p className={LINE}>{less}</p> : null}
      {missing.map((line) => <p key={line} className={LINE}>{line}</p>)}
      <CompareTable tight caption="The sums for this tax year" names={names} rows={rows} />
    </section>
  );
}

/** Sentences, each on a row of its own. */
export function LinesCard({ title, lines, children }: { title: string; lines: string[]; children?: ReactNode }) {
  return (
    <ListCard title={title}>
      {lines.map((line) => <li key={line} className="border-b border-line py-[10px] text-sub text-ink last:border-b-0">{line}</li>)}
      {children ? <li className="py-[10px]">{children}</li> : null}
    </ListCard>
  );
}

export function RulesCard() {
  return (
    <ListCard title="The rules">
      {openedRules().map((rule) => (
        <li key={rule.url} className="border-b border-line py-[10px] last:border-b-0">
          {rule.rule.map((line) => <span key={line} className="block text-sub text-ink">{line}</span>)}
          <span className="mt-[4px] block text-xs">
            <a href={rule.url} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>
              {ruleSource(rule)}
              <ArrowUpRight aria-hidden size={12} className="ml-[2px] inline align-[-1px]" />
            </a>
          </span>
        </li>
      ))}
    </ListCard>
  );
}

export const GroupName = ({ children }: { children: string }) => <h2 className={kitLabelClass}>{children}</h2>;
