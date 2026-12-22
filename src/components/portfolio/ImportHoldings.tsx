'use client';

import { useRef, useState } from 'react';
import { currencyLabel } from '@/lib/money-named';
import { useRouter } from 'next/navigation';
import { FileCheck2, Upload } from 'lucide-react';
import { Action, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { HoldingSubmit } from '@/components/portfolio/HoldingSubmit';
import { tradeCurrency, normaliseSymbol } from '@/lib/symbols';
import { accountSave } from '@/lib/account-save';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { mergeImported, type Broker, type ImportIssue, type ImportRow, type ParseResult } from '@/lib/portfolio-import/parse';
import { readBrokerFiles } from '@/lib/portfolio-import/read-file';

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
const MAX_BYTES = 1_000_000;
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const place = ({ file, sheet, line }: ImportIssue) => {
  const where = [file, sheet].filter(Boolean).join(', ');
  if (!line) return where && `${where}: `;
  return where ? `${where}, line ${line}: ` : `Line ${line}: `;
};
const title = (files: string[]) => (files.length === 1 ? files[0] : `${files.length} files`);
const names = (count: number) => `${count} name${count === 1 ? '' : 's'}`;

type Parsed = Extract<ParseResult, { ok: true }>;

interface Outcome {
  saved: number;
  skipped: string[];
  failed: { symbol: string; reason: string }[];
}

export function ImportHoldings({ heldSymbols, onView, onSaving }: {
  heldSymbols: string[];
  onView?: () => void;
  onSaving?: (saving: boolean) => void;
}) {
  const router = useRouter();
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [unticked, setUnticked] = useState<string[]>([]);
  // Replacement consent belongs to the exact file and duplicate names on screen.
  const [replaceKey, setReplaceKey] = useState('');
  const readId = useRef(0);
  const [reading, setReading] = useState(false);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [dragging, setDragging] = useState(false);

  const reset = () => {
    readId.current += 1;
    setFileNames([]);
    setReading(false);
    setParsed(null);
    setUnticked([]);
    setReplaceKey('');
    setError(null);
    setOutcome(null);
  };

  const read = async (list: FileList | undefined | null) => {
    // The picker empties its own list as soon as it is cleared, so the files are copied first.
    const files = Array.from(list ?? []);
    if (!files.length || saving) return;
    reset();
    const id = readId.current;
    setFileNames(files.map((file) => file.name));
    setReading(true);
    try {
      const large = files.find((file) => file.size > MAX_BYTES);
      if (large) {
        setError(`Could not read ${large.name}: it is over 1 MB. Export a shorter date range.`);
        return;
      }
      const result = await readBrokerFiles(files);
      if (id !== readId.current) return;
      if (result.ok) setParsed(result);
      else setError(result.file ? `Could not read ${result.file}. ${result.error}` : result.error);
    } catch {
      if (id === readId.current) setError(`Could not read ${title(files.map((file) => file.name))}. Try choosing again.`);
    } finally {
      if (id === readId.current) setReading(false);
    }
  };

  const byName = new Map<string, ImportRow[]>();
  for (const row of parsed?.rows ?? []) byName.set(row.symbol, [...(byName.get(row.symbol) ?? []), row]);
  const chosen = (parsed?.rows ?? []).filter((row) => !unticked.includes(row.symbol));
  const chosenNames = [...new Set(chosen.map((row) => row.symbol))];
  const heldNames = new Set(heldSymbols.map(normaliseSymbol));
  const alreadyHeld = chosenNames.filter((symbol) => heldNames.has(symbol));
  const duplicateKey = alreadyHeld.join(',');
  const replace = !!duplicateKey && replaceKey === duplicateKey;
  const wait = chosen.length > 0 ? undefined : parsed?.rows.length
    ? 'Tick at least one holding above to save it.'
    : 'Nothing in this file reads as a holding yet - fix the lines above or pick another file.';

  const save = async () => {
    if (saving || reading || wait) return;
    setSaving(true);
    onSaving?.(true);
    setError(null);
    const ifHeld = replace ? ('replace' as const) : ('skip' as const);
    try {
      const response = await accountSave('/api/portfolio/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ holdings: chosen, ifHeld }),
      });
      const result = (await response.json()) as {
        ok: boolean;
        demo?: boolean;
        held?: string[];
        failed?: Outcome['failed'];
        error?: string;
      };
      let held = result.held ?? [];
      let failed = result.failed ?? [];
      if (result.demo) {
        // No account to write to: this device is the book.
        const merged = mergeImported(loadLocalHoldings(), chosen, ifHeld);
        if (!saveLocalHoldings(merged.holdings)) {
          setError('Could not save on this device. Check browser storage permissions and try again.');
          return;
        }
        held = merged.held;
        failed = [];
      } else if (!result.ok && !result.failed?.length) {
        setError(result.error || 'Nothing was saved. Try again.');
        return;
      }
      const skipped = replace ? [] : held;
      const missed = new Set([...skipped, ...failed.map((f) => f.symbol)]);
      setOutcome({ saved: chosenNames.filter((symbol) => !missed.has(symbol)).length, skipped, failed });
      setParsed(null);
      router.refresh();
    } catch {
      setError('Could not reach Lyra, so check your holdings before trying again.');
    } finally {
      setSaving(false);
      onSaving?.(false);
    }
  };

  const small = 'text-xs leading-relaxed text-ink-3';
  const checkbox = 'h-5 w-5 shrink-0 accent-blue';
  return (
    <div className="grid min-w-0 gap-3 [overflow-wrap:anywhere]">
      <p className="text-sub text-ink-2">
        Choose a file from CommSec, Stake or Interactive Brokers. Check the rows before saving.
      </p>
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
          <span className="text-xs text-ink-3">CSV or Excel, one or several, up to 1 MB each</span>
        </span>
        <input
          type="file" multiple disabled={saving}
          accept={`.csv,text/csv,.xlsx,${XLSX}`}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onChange={(event) => {
            void read(event.target.files);
            event.target.value = '';
          }}
        />
      </label>
      <p className={small} data-import-note="privacy">
        Your file is read on this device. Only the rows you tick are sent when you press Save in an account. The file itself is never uploaded.
      </p>
      {reading && (
        <div className="flex items-center justify-between gap-2">
          <p role="status" className="text-sub text-ink-2">Reading {title(fileNames)}…</p>
          <TextAction label="Cancel" onClick={reset} />
        </div>
      )}
      {error && <p role="alert" className="rounded-control bg-negative-tint p-3 text-sub text-negative-soft">{error}</p>}
      {parsed && (
        <form className="grid min-w-0 gap-3" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <div className="flex min-w-0 items-center gap-3">
            <FileCheck2 size={22} className="shrink-0 text-blue-info" aria-hidden />
            <div className="min-w-0">
              <h2 className="text-body font-semibold text-ink">{title(fileNames)}</h2>
              {fileNames.length > 1 && <p className={small}>{fileNames.join(', ')}</p>}
              <p className={small}>{BROKER_NAMES[parsed.broker]}</p>
            </div>
          </div>
          {!!parsed.notes.length && (
            <div className={`${small} space-y-1`}>
              {parsed.notes.map((note) => <p key={note}>{note}</p>)}
            </div>
          )}

          {byName.size === 0 ? (
            <p className="text-sub text-ink-2">Nothing in this file can be saved.</p>
          ) : (
            <section className="terminal-panel min-w-0 rounded-panel px-3" aria-label="Review holdings">
              <div className="flex flex-wrap items-center justify-between gap-x-2 border-b border-line">
                <h3 className="text-sub font-semibold text-ink" aria-live="polite">{chosenNames.length} of {names(byName.size)} selected</h3>
                <TextAction
                  label={chosen.length ? 'Clear all' : 'Select all'} disabled={saving}
                  onClick={() => { setUnticked(chosen.length ? [...byName.keys()] : []); setReplaceKey(''); }}
                />
              </div>
              <ul className="divide-y divide-line">
                {[...byName].map(([symbol, lots]) => (
                  <li key={symbol}>
                    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-3">
                      <input
                        type="checkbox"
                        className={`${checkbox} mt-0.5`}
                        disabled={saving}
                        checked={!unticked.includes(symbol)}
                        onChange={() => {
                          setReplaceKey('');
                          setUnticked((current) => current.includes(symbol) ? current.filter((s) => s !== symbol) : [...current, symbol]);
                        }}
                      />
                      <span className="grid min-w-0 flex-1 gap-2">
                        <span className="flex flex-wrap items-center justify-between gap-x-2">
                          <span className="text-body font-semibold text-ink">{symbol}</span>
                          {heldNames.has(symbol) && <span className="text-xs font-medium text-ink-2">Already held</span>}
                        </span>
                        {lots.map((lot) => (
                          <span key={`${lot.purchaseDate}-${lot.averageBuyPrice}`} className="block tabular-nums">
                            <span className="block text-sub text-ink">
                              {lot.quantity.toLocaleString('en-AU', { maximumFractionDigits: 10 })} at {currencyLabel(tradeCurrency(symbol))}{' '}
                              {lot.averageBuyPrice.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 10 })}
                            </span>
                            <span className={small}>
                              {lot.purchaseDate || 'No purchase date'}
                              {lot.brokerageFee > 0 && ` · Brokerage ${lot.brokerageFee.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 10 })}`}
                            </span>
                          </span>
                        ))}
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
          {alreadyHeld.length > 0 && (
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control bg-accent-tint p-3 text-sub text-ink-2">
              <input type="checkbox" className={`${checkbox} mt-0.5`} disabled={saving} checked={replace} onChange={(event) => setReplaceKey(event.target.checked ? duplicateKey : '')} />
              <span>
                <b className="block text-ink">Replace {alreadyHeld.join(', ')} with the file&apos;s entries</b>
                Leave this unticked to keep your existing holdings.
              </span>
            </label>
          )}
          <HoldingSubmit busy={saving} label={`Save ${names(chosenNames.length)}`} wait={wait} />
          <Action quiet wide disabled={saving} onClick={reset}>Cancel</Action>
        </form>
      )}

      {outcome && (
        <div className="grid gap-3">
          <div role="status" className="space-y-1 text-sub text-ink-2">
            <p className="text-body font-semibold text-ink">Saved {names(outcome.saved)}.</p>
            {outcome.skipped.length > 0 && <p>Left as they were, already held: {outcome.skipped.join(', ')}.</p>}
            {outcome.failed.map((failure, index) => (
              <p key={`${failure.symbol}-${index}`} className="text-negative-soft">
                {failure.symbol} was not saved. {failure.reason}
              </p>
            ))}
          </div>
          {onView && <Action wide onClick={onView}>View holdings</Action>}
        </div>
      )}
      <div className={`${small} space-y-1`}>
        <p data-import-note="pilot">Lyra is in pilot. Check each row against your broker before you rely on it.</p>
        <p data-import-note="tax">This is not tax advice. For tax, use your broker&apos;s own statements.</p>
      </div>
    </div>
  );
}
