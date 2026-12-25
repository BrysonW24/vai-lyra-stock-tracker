'use client';

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { currencyLabel } from '@/lib/money-named';
import { useRouter } from 'next/navigation';
import { ChevronDown, FileCheck2, Upload } from 'lucide-react';
import { Action, ICON, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { Chips } from '@/components/ScreenKitForms';
import { BrokerSteps } from '@/components/portfolio/BrokerSteps';
import { CorrectLots } from '@/components/portfolio/CorrectLots';
import { HoldingSubmit } from '@/components/portfolio/HoldingSubmit';
import { MatchColumns } from '@/components/portfolio/MatchColumns';
import { useBrokerFile, type Trouble, type Wait } from '@/components/portfolio/use-broker-file';
import { tradeCurrency } from '@/lib/symbols';
import type { Broker, ImportIssue, Market } from '@/lib/portfolio-import/parse';
import { lotSplit } from '@/lib/portfolio-import/splits';
import { longDate } from '@/lib/holding-splits';

/**
 * Upload a broker file, check the rows, save. Nothing is written until Save, and only the rows Lyra
 * read from the chosen file are ever shown - there is no sample content here.
 */

const BROKER_NAMES: Record<Broker, string> = {
  commsec: 'Read as a CommSec file.',
  stake: 'Read as a Stake file.',
  ibkr: 'Read as an Interactive Brokers file.',
  unknown: 'Read by its column names.',
  several: 'Read as files from more than one broker.',
};
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const place = ({ file, sheet, line }: ImportIssue) => {
  const where = [file, sheet].filter(Boolean).join(', ');
  if (!line) return where && `${where}: `;
  return where ? `${where}, line ${line}: ` : `Line ${line}: `;
};
const title = (files: string[]) => (files.length === 1 ? files[0] : `${files.length} files`);
const unread = (file: string, why: string) => `Could not read ${file}. ${why}`;
/** What stopped it, in this screen's words. */
export function troubleWords(trouble: Trouble): string {
  switch (trouble.kind) {
    case 'large': return `Could not read ${trouble.file}: it is over 1 MB. Export a shorter date range.`;
    case 'unread': return trouble.file ? unread(trouble.file, trouble.why) : trouble.why;
    case 'unopened': return `Could not read ${title(trouble.files)}. Try choosing again.`;
    case 'device': return 'Could not save on this device. Check browser storage permissions and try again.';
    case 'refused': return trouble.why || 'Nothing was saved. Try again.';
    case 'unreachable': return 'Could not reach Lyra, so check your holdings before trying again.';
  }
}
function waitWords(wait: Wait, holdings: boolean): string {
  switch (wait.kind) {
    case 'correcting': return `Finish correcting ${wait.symbol} first.`;
    case 'market': return 'Choose which market these codes are on.';
    case 'untick': return `Tick at least one ${holdings ? 'holding' : 'name'} above to save it.`;
    case 'empty': return 'Nothing in this file reads as a holding yet - fix the lines above or pick another file.';
  }
}
const sold = (count: number) => `${count} sale${count === 1 ? '' : 's'}`;
const names = (count: number) => `${count} name${count === 1 ? '' : 's'}`;

const money = (value: number) => value.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 10 });
const count = (quantity: number) => quantity.toLocaleString('en-AU', { maximumFractionDigits: 10 });
const checkbox = 'h-5 w-5 shrink-0 accent-blue';

/** Replacing is a choice for each share, beside both quantities: a file can cover only part of a holding. */
export function ReplaceChoice({ symbol, now, file, checked, disabled, onChange }: {
  symbol: string;
  /** Left out where the screen only knows that the share is held, as setup does on an account. */
  now?: number;
  file: number;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="mb-3 flex min-h-11 cursor-pointer items-start gap-3 rounded-control bg-accent-tint p-3 text-sub text-ink-2">
      <input type="checkbox" className={`${checkbox} mt-0.5`} disabled={disabled} checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="min-w-0">
        <b className="block text-ink">Replace your {symbol}</b>
        <span className="block">{now === undefined ? `The file shows ${count(file)}` : `You have ${count(now)} now and the file shows ${count(file)}`}</span>
        {now === undefined ? <span className="block">Check that it covers every trade</span> : file < now && <span className="block">The file shows fewer, so check that it covers every trade</span>}
      </span>
    </label>
  );
}

export function ImportHoldings({ held, onView, onSaving }: {
  /** What is in the book now, one entry a lot. */
  held: { symbol: string; quantity: number }[];
  onView?: () => void;
  onSaving?: (saving: boolean) => void;
}) {
  const router = useRouter();
  const {
    parsed, fileNames, reading, saving, trouble, outcome, wait, choices,
    unmatched, asked, match, matchAgain,
    askMarket, sayMarket,
    byName, soldOut, soldBare, offered, ticked, unticked, tick, tickAll,
    heldNow, today, replace, agreeToReplace, savesSales,
    correcting, setCorrecting, corrected, correct,
    read, reset, save,
  } = useBrokerFile({ held, onSaving, onSaved: () => router.refresh() });
  // The file box moves out of view once a file is read, so someone on a keyboard goes on from the file's name.
  const fileHead = useRef<HTMLHeadingElement>(null);
  // "Import another file" gives way to the file box, so a keyboard goes on from there.
  const fileBox = useRef<HTMLInputElement>(null);
  const hasRead = parsed !== null;
  useEffect(() => {
    if (hasRead && document.activeElement === document.body) fileHead.current?.focus({ preventScroll: true });
  }, [hasRead]);
  const [dragging, setDragging] = useState(false);

  const small = 'text-xs leading-relaxed text-ink-3';
  const toCheck = parsed?.notes.filter((note) => !parsed.explains.includes(note)) ?? [];
  const sentLine = <p>When you press Save in an account, the names you tick are sent, with their sales in this file.</p>;
  /** How to get a file, where to put it and what is done with it. Once a file is read this is one tap down, under the rows. */
  const start = (
    <>
        <p className="text-sub text-ink-2">
          Choose a file from CommSec, Stake or Interactive Brokers. Check the rows before saving.
        </p>
        <BrokerSteps />
        <label
          data-dropzone
          data-dragging={dragging ? 'true' : 'false'}
          onDragOver={(event) => {
            event.preventDefault();
            if (!saving) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void read(event.dataTransfer?.files);
          }}
          className="relative flex min-h-[44px] cursor-pointer items-center justify-center gap-3 rounded-control border border-dashed border-line-strong bg-panel px-3 py-4 text-left text-sub text-blue-info transition hover:bg-well focus-within:ring-2 focus-within:ring-blue-focus data-[dragging=true]:border-blue data-[dragging=true]:bg-blue-tint"
        >
          <Upload size={22} aria-hidden className="shrink-0" />
          <span>
            <span className="block font-semibold">Choose a file or drop it here</span>
            <span className="text-xs text-ink-3">CSV, Excel or PDF, one or several, up to 1 MB each</span>
          </span>
          <input
            ref={fileBox} type="file" multiple disabled={saving}
            accept={`.csv,text/csv,.xlsx,${XLSX},.pdf,application/pdf`}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            onChange={(event) => {
              void read(event.target.files);
              event.target.value = '';
            }}
          />
        </label>
        <div className={small} data-import-note="privacy">
          <p>Your file is read on this device and is never uploaded.</p>
          <p>Its share codes are looked up for share splits, with no quantity, price or date.</p>
          {!parsed && sentLine}
        </div>
    </>
  );
  const smallPrint = (
    <div className={`${small} space-y-1`}>
      <p data-import-note="pilot">Lyra is in pilot. Check each row against your broker before you rely on it.</p>
      <p data-import-note="tax">This is not tax advice. For tax, use your broker&apos;s own statements.</p>
    </div>
  );
  return (
    <div className="grid min-w-0 gap-3 [overflow-wrap:anywhere]">
      {outcome && (
        <div className="terminal-panel grid gap-3 rounded-panel p-4">
          <div role="status" className="space-y-1 text-sub text-ink-2 [&>p:first-child]:text-body [&>p:first-child]:font-semibold [&>p:first-child]:text-ink">
            {outcome.holdings > 0 && <p>Saved {outcome.withSold ? `${outcome.saved} holding${outcome.saved === 1 ? '' : 's'}` : names(outcome.saved)}.</p>}
            {outcome.skipped.length > 0 && <p>Left as they were, already held: {outcome.skipped.join(', ')}.</p>}
            {outcome.checkLevels.length > 0 && (
              <p>Your lots of {outcome.checkLevels.join(', ')} had different targets or stops, so set those again.</p>
            )}
            {outcome.undated.length > 0 && (
              <p>{outcome.undated.join(', ')} saved with no purchase date, as this device keeps one record for each share and you bought on several days.</p>
            )}
            {outcome.sales && outcome.sales.added > 0 && <p>Saved {sold(outcome.sales.added)} from the file.</p>}
            {outcome.sales && outcome.sales.already > 0 && <p>{sold(outcome.sales.already)} {outcome.sales.already === 1 ? 'was already saved, so it is' : 'were already saved, so each is'} counted once.</p>}
            {outcome.sales && outcome.sales.unmatched.length > 0 && (
              <>
                <p>The file sells more {outcome.sales.unmatched.join(', ')} than it shows bought.</p>
                <p>A sale Lyra has no purchase for is saved without one, and is in no gain or tax figure.</p>
                <p>Import the earlier files to add the purchases.</p>
              </>
            )}
            {outcome.sales && outcome.sales.lost.length > 0 && (
              <p>Your sales of {outcome.sales.lost.join(', ')} could not be saved.</p>
            )}
            {outcome.sales && outcome.sales.lost.length > 0 && outcome.holdings > 0 && outcome.saved === outcome.holdings && <p>Your holdings were.</p>}
            {outcome.stillHeld.length > 0 && (
              <>
                <p>{outcome.stillHeld.join(', ')} {outcome.stillHeld.length === 1 ? 'is' : 'are'} still in your holdings.</p>
                <p>Check {outcome.stillHeld.length === 1 ? 'it' : 'them'} there.</p>
              </>
            )}
            {outcome.salesNeedAccount && <p>Sales are saved only in an account.</p>}
            {outcome.failed.map((failure, index) => (
              <p key={`${failure.symbol}-${index}`} className="text-negative-soft">
                {failure.symbol} was not saved. {failure.reason}
              </p>
            ))}
          </div>
          {outcome.saved > 0 || outcome.skipped.length > 0 || outcome.stillHeld.length > 0 || outcome.checkHoldings.length > 0
            ? onView && <Action wide onClick={onView}>View holdings</Action>
            : !!outcome.sales && outcome.sales.added + outcome.sales.already > 0 && <Action wide href="/portfolio/sold">View sales</Action>}
          <Action quiet wide onClick={() => { flushSync(reset); fileBox.current?.focus(); }}>Import another file</Action>
        </div>
      )}
      {!parsed && !outcome && start}
      {reading && (
        <div className="flex items-center justify-between gap-2">
          <p role="status" className="text-sub text-ink-2">Reading {title(fileNames)}…</p>
          <TextAction label="Cancel" onClick={reset} />
        </div>
      )}
      {trouble && <p role="alert" className="rounded-control bg-negative-tint p-3 text-sub text-negative-soft">{troubleWords(trouble)}</p>}
      {unmatched && (
        <MatchColumns
          key={unmatched.file}
          table={unmatched}
          picks={choices.matches?.find(({ file }) => file === unmatched.file)?.picks}
          onMatch={match}
          onCancel={reset}
        />
      )}
      {parsed && (
        <form className="grid min-w-0 gap-3" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <div className="flex min-w-0 items-center gap-3">
            <FileCheck2 size={22} className="shrink-0 text-blue-info" aria-hidden />
            <div className="min-w-0">
              <h2 ref={fileHead} tabIndex={-1} className="text-body font-semibold text-ink outline-none">{title(fileNames)}</h2>
              {fileNames.length > 1 && <p className={small}>{fileNames.join(', ')}</p>}
              <p className={small}>{asked.length ? 'Read by the columns you matched.' : BROKER_NAMES[parsed.broker]}</p>
              {asked.map((table) => (
                <TextAction
                  key={table.file} label={asked.length > 1 ? `Change the columns in ${table.file}` : 'Change the columns'} disabled={saving}
                  onClick={() => matchAgain(table)}
                />
              ))}
            </div>
          </div>
          {(askMarket || (choices.market && parsed.unplaced)) && !corrected.length && (
            <div className="grid gap-2">
              <p className="text-sub text-ink">Which market are these codes on?</p>
              <Chips<Market>
                label="Market" value={choices.market ?? null} options={[{ value: 'ASX', label: 'ASX' }, { value: 'US', label: 'US' }]}
                onChange={sayMarket}
              />
              <p className={small}>If one is on the other market, use Correct on it afterwards.</p>
            </div>
          )}
          {toCheck.length > 0 && (
            <div className={`${small} space-y-1`}>
              {toCheck.map((note) => <p key={note}>{note}</p>)}
            </div>
          )}
          <p className={small}>Check each quantity against your broker.</p>

          {offered.length === 0 ? !askMarket && (
            <div className="space-y-1 text-sub text-ink-2">
              <p>Nothing in this file can be saved.</p>
              {!savesSales && parsed.sales.length > 0 && <p>Sales are saved only in an account.</p>}
            </div>
          ) : (
            <section className="terminal-panel min-w-0 rounded-panel px-3" aria-label="Review holdings">
              <div className="flex flex-wrap items-center justify-between gap-x-2 border-b border-line">
                <h3 className="text-sub font-semibold text-ink" aria-live="polite">{ticked.length} of {names(offered.length)} selected</h3>
                <TextAction
                  label={ticked.length ? 'Clear all' : 'Select all'} disabled={saving}
                  onClick={tickAll}
                />
              </div>
              <ul className="divide-y divide-line">
                {[...byName].map(([symbol, lots]) => (
                  <li key={symbol}>
                    <div className="flex items-start gap-3">
                    <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3 py-3">
                      <input
                        type="checkbox"
                        className={`${checkbox} mt-0.5`}
                        disabled={saving}
                        checked={!unticked.includes(symbol)}
                        onChange={() => tick(symbol)}
                      />
                      <span className="grid min-w-0 flex-1 gap-2">
                        <span className="flex flex-wrap items-center justify-between gap-x-2">
                          <span className="text-body font-semibold text-ink">{symbol}</span>
                          {corrected.includes(symbol) && <span className="text-xs font-medium text-ink-2">Corrected by you</span>}
                          {heldNow.has(symbol) && <span className="text-xs font-medium text-ink-2">Already held</span>}
                        </span>
                        {lots.map((lot) => (
                          <span key={`${lot.purchaseDate}-${lot.averageBuyPrice}`} className="block tabular-nums">
                            <span className="block text-sub text-ink">
                              {count(lot.quantity)} at {currencyLabel(tradeCurrency(symbol))}{' '}
                              {money(lot.averageBuyPrice)}
                            </span>
                            <span className={small}>
                              {lot.purchaseDate ? longDate(lot.purchaseDate) : 'No purchase date'}
                              {!!lot.purchaseDate && today(lot) !== lot.quantity && ` · ${count(today(lot))} shares today, after a share split`}
                              {!!lot.purchaseDate && lotSplit(lot, choices.splits)?.state === 'unknown' && ' · Split since, and this price does not show which shares it counts'}
                              {lot.brokerageFee > 0 && ` · Brokerage ${money(lot.brokerageFee)}`}
                            </span>
                          </span>
                        ))}
                      </span>
                    </label>
                    {!correcting && !askMarket && (
                      <TextAction label="Correct" ariaLabel={`Correct ${symbol}`} disabled={saving} onClick={() => setCorrecting(symbol)} />
                    )}
                    </div>
                    {correcting === symbol && <CorrectLots symbol={symbol} lots={lots} onDone={(next) => correct(symbol, next)} onCancel={() => setCorrecting(null)} />}
                    {heldNow.has(symbol) && !unticked.includes(symbol) && correcting !== symbol && (
                      <ReplaceChoice
                        symbol={symbol}
                        now={heldNow.get(symbol)!}
                        file={lots.reduce((sum, lot) => sum + today(lot), 0)}
                        checked={replace.includes(symbol)}
                        disabled={saving}
                        onChange={(checked) => agreeToReplace(symbol, checked)}
                      />
                    )}
                  </li>
                ))}
                {[...soldOut].map(([symbol, sales]) => (
                  <li key={symbol}>
                    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-3">
                      <input
                        type="checkbox"
                        className={`${checkbox} mt-0.5`}
                        disabled={saving}
                        checked={!unticked.includes(symbol)}
                        onChange={() => tick(symbol)}
                      />
                      <span className="grid min-w-0 flex-1 gap-2">
                        <span className="flex flex-wrap items-center justify-between gap-x-2">
                          <span className="text-body font-semibold text-ink">{symbol}</span>
                          <span className="text-xs font-medium text-ink-2">All sold</span>
                        </span>
                        {sales.map((sale, index) => (
                          <span key={`${sale.soldOn}-${index}`} className="block tabular-nums">
                            <span className="block text-sub text-ink">{count(sale.shares)} sold at {currencyLabel(sale.currency)} {money(sale.price)}</span>
                            <span className={small}>
                              {longDate(sale.soldOn)}
                              {sale.fee > 0 && ` · Brokerage ${money(sale.fee)}`}
                            </span>
                          </span>
                        ))}
                        {heldNow.has(symbol) && <span className="block text-xs font-medium text-ink-2">Still in your holdings</span>}
                      </span>
                    </label>
                  </li>
                ))}
                {soldBare.map(([symbol, sales]) => (
                  <li key={symbol}>
                    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-3">
                      <input
                        type="checkbox"
                        className={`${checkbox} mt-0.5`}
                        disabled={saving}
                        checked={!unticked.includes(symbol)}
                        onChange={() => tick(symbol)}
                      />
                      <span className="grid min-w-0 flex-1 gap-2">
                        <span className="flex flex-wrap items-center justify-between gap-x-2">
                          <span className="text-body font-semibold text-ink">{symbol}</span>
                          <span className="text-xs font-medium text-ink-2">Sold, purchase not in the file</span>
                        </span>
                        {sales.map((sale, index) => (
                          <span key={`${sale.soldOn}-${index}`} className="block tabular-nums">
                            <span className="block text-sub text-ink">{count(sale.shares)} sold at {currencyLabel(sale.currency)} {money(sale.price)}</span>
                            <span className={small}>
                              {longDate(sale.soldOn)}
                              {sale.fee > 0 && ` · Brokerage ${money(sale.fee)}`}
                            </span>
                          </span>
                        ))}
                        {heldNow.has(symbol) && <span className="block text-xs font-medium text-ink-2">Still in your holdings</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {parsed.issues.length > 0 && (
            <div className="rounded-control bg-accent-tint p-3">
              <p className={kitLabelClass}>Left out</p>
              <ul className="mt-1 space-y-1 text-sub text-ink-2">
                {parsed.issues.map((issue, index) => (
                  <li key={`${issue.file}-${issue.sheet}-${issue.line}-${index}`}>
                    {place(issue)}
                    {issue.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className={small}>{sentLine}</div>
          <HoldingSubmit busy={saving} label={`Save ${names(ticked.length)}`} wait={wait ? waitWords(wait, byName.size > 0) : undefined} />
          <Action quiet wide disabled={saving} onClick={reset}>Cancel</Action>
        </form>
      )}

      {/* Its own group name: an OpeningRow here would turn the arrows of the broker rows inside it. */}
      {parsed ? (
        <details className="group/how">
          <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 text-body font-semibold text-ink [&::-webkit-details-marker]:hidden">
            How this works
            <ChevronDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3 transition-transform group-open/how:rotate-180" />
          </summary>
          <div className="grid min-w-0 gap-3">
            {parsed.explains.length > 0 && (
              <div className={`${small} space-y-1`}>
                {parsed.explains.map((note) => <p key={note}>{note}</p>)}
              </div>
            )}
            {start}
            {smallPrint}
          </div>
        </details>
      ) : !outcome && smallPrint}
    </div>
  );
}
