'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Upload } from 'lucide-react';
import { accountSave } from '@/lib/account-save';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { mergeImported, parseBrokerCsv, type Broker, type ImportRow, type ParseResult } from '@/lib/portfolio-import/parse';

/**
 * Upload a broker file, check the rows, save. Nothing is written until Save, and only the rows Lyra
 * read from the chosen file are ever shown - there is no sample content here.
 */

const BROKER_NAMES: Record<Broker, string> = {
  commsec: 'Read as a CommSec file.',
  stake: 'Read as a Stake file.',
  ibkr: 'Read as an Interactive Brokers file.',
  unknown: 'Read by its column names.',
};
const MAX_BYTES = 1_000_000;
const names = (count: number) => `${count} name${count === 1 ? '' : 's'}`;

type Parsed = Extract<ParseResult, { ok: true }>;

interface Outcome {
  saved: number;
  skipped: string[];
  failed: { symbol: string; reason: string }[];
}

export function ImportHoldings({ heldSymbols }: { heldSymbols: string[] }) {
  const router = useRouter();
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [unticked, setUnticked] = useState<string[]>([]);
  const [replace, setReplace] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [dragging, setDragging] = useState(false);

  const reset = () => {
    setParsed(null);
    setUnticked([]);
    setReplace(false);
    setError(null);
    setOutcome(null);
  };

  const read = async (file: File | undefined) => {
    if (!file) return;
    reset();
    try {
      if (file.size > MAX_BYTES) {
        setError(`Could not read ${file.name}: it is over 1 MB. Export a shorter date range.`);
        return;
      }
      const result = parseBrokerCsv(await file.text());
      if (result.ok) setParsed(result);
      else setError(`Could not read ${file.name}. ${result.error}`);
    } catch {
      setError(`Could not read ${file.name}. Try choosing it again.`);
    }
  };

  const byName = new Map<string, ImportRow[]>();
  for (const row of parsed?.rows ?? []) byName.set(row.symbol, [...(byName.get(row.symbol) ?? []), row]);
  const chosen = (parsed?.rows ?? []).filter((row) => !unticked.includes(row.symbol));
  const chosenNames = [...new Set(chosen.map((row) => row.symbol))];
  const alreadyHeld = chosenNames.filter((symbol) => heldSymbols.includes(symbol));

  const save = async () => {
    setSaving(true);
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
      } else if (!result.ok && !result.failed) {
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
    }
  };

  const small = 'font-mono text-[11px] max-md:text-xs leading-snug';

  return (
    <div className="min-w-0 space-y-3">
      <p className="text-xs leading-5 text-ink-2">
        Upload a CSV export from CommSec, Stake or Interactive Brokers. You check the rows before anything is saved.
      </p>
      <p className={`${small} text-ink-3`} data-import-note="privacy">
        Your file is read on this device. Only the rows you tick are sent, and only when you press Save; the file itself is never uploaded.
      </p>
      <label
        data-dropzone
        data-dragging={dragging ? 'true' : 'false'}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void read(event.dataTransfer?.files?.[0]);
        }}
        className="relative flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-cell border border-line-strong bg-panel px-3 text-xs font-semibold uppercase tracking-[0.12em] text-accent transition hover:bg-line/30 focus-within:ring-1 focus-within:ring-blue-focus/50 border-dashed data-[dragging=true]:border-accent data-[dragging=true]:bg-accent-tint"
      >
        <Upload size={14} />
        Choose CSV file or drop it here
        <input
          type="file"
          accept=".csv,text/csv"
          // Not a 1px sr-only box (row 597): the invisible input covers the whole 44px label, so a touch
          // lands on a control the label's full size. A drop still reaches the label's handler.
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onChange={(event) => {
            void read(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </label>
      <p className={`${small} text-ink-3`} data-import-note="tax">
        This records what you bought, as the file shows it. It is not tax advice: for tax, use your broker&apos;s own statements.
      </p>
      <p className={`${small} text-ink-3`} data-import-note="pilot">
        Lyra is in pilot. Check each row against your broker before you rely on it.
      </p>

      {error && (
        <p role="alert" className={`${small} rounded-cell border border-negative/40 bg-negative/10 p-2 text-negative`}>
          {error}
        </p>
      )}

      {parsed && (
        <div className="space-y-3">
          <div className={`${small} space-y-1 text-ink-3`}>
            <p>{BROKER_NAMES[parsed.broker]}</p>
            {parsed.notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>

          {byName.size === 0 ? (
            <p className={`${small} text-accent`}>Nothing in this file can be saved.</p>
          ) : (
            <ul className="divide-y divide-line rounded-cell border border-line">
              {[...byName].map(([symbol, lots]) => (
                <li key={symbol}>
                  <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 px-2.5 py-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-5 w-5 shrink-0 accent-accent"
                      checked={!unticked.includes(symbol)}
                      onChange={() =>
                        setUnticked((current) =>
                          current.includes(symbol) ? current.filter((s) => s !== symbol) : [...current, symbol],
                        )
                      }
                    />
                    <span className="min-w-0 flex-1 font-mono">
                      <span className="block text-sm font-semibold text-ink">{symbol}</span>
                      {lots.map((lot) => (
                        <span key={`${lot.purchaseDate}-${lot.averageBuyPrice}`} className="block break-words text-[11px] max-md:text-xs text-ink-3">
                          {lot.quantity.toLocaleString('en-AU', { maximumFractionDigits: 4 })} at{' '}
                          {lot.averageBuyPrice.toLocaleString('en-AU', { maximumFractionDigits: 4 })}
                          {lot.purchaseDate ? ` on ${lot.purchaseDate}` : ''}
                          {lot.brokerageFee ? `, brokerage ${lot.brokerageFee.toFixed(2)}` : ''}
                        </span>
                      ))}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}

          {parsed.issues.length > 0 && (
            <div className="rounded-cell border border-accent-border/60 bg-accent-tint/40 p-2.5">
              <p className="text-[10px] max-md:text-xs font-semibold uppercase tracking-[0.14em] text-accent">Left out</p>
              <ul className={`${small} mt-1 space-y-1 break-words text-ink-2`}>
                {parsed.issues.map((issue, index) => (
                  <li key={`${issue.line}-${index}`}>
                    {issue.line ? `Line ${issue.line}: ` : ''}
                    {issue.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {alreadyHeld.length > 0 && (
            <label className={`${small} flex min-h-[44px] cursor-pointer items-start gap-2.5 text-ink-2`}>
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-accent" checked={replace} onChange={() => setReplace(!replace)} />
              <span className="min-w-0 break-words">
                You already hold {alreadyHeld.join(', ')}. Replace with what this file shows. Left unticked, those stay as they are.
              </span>
            </label>
          )}

          {/* Save waits for at least one holding; it says what to do, tied to the button (row 583). */}
          {chosen.length === 0 && (
            <p id="import-save-why" className={`${small} text-ink-3`}>
              {parsed.rows.length === 0 ? 'Nothing in this file reads as a holding yet - fix the lines above or pick another file.' : 'Tick at least one holding above to save it.'}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (chosen.length > 0) void save();
              }}
              disabled={saving}
              aria-disabled={chosen.length === 0}
              aria-describedby={chosen.length === 0 ? 'import-save-why' : undefined}
              className="min-h-[44px] flex-1 rounded-cell border border-accent-border bg-accent-tint px-3 text-xs font-semibold uppercase tracking-[0.12em] text-accent transition hover:brightness-110 disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            >
              {saving ? 'Saving...' : `Save ${names(chosenNames.length)}`}
            </button>
            <button
              type="button"
              onClick={reset}
              className="min-h-[44px] rounded-cell border border-line-strong bg-panel px-3 text-xs font-semibold uppercase tracking-[0.12em] text-ink-2"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {outcome && (
        <div role="status" className={`${small} space-y-1 break-words text-ink-2`}>
          <p className={outcome.saved ? 'text-positive' : 'text-accent'}>Saved {names(outcome.saved)}.</p>
          {outcome.skipped.length > 0 && <p>Left as they were, already held: {outcome.skipped.join(', ')}.</p>}
          {outcome.failed.map((failure) => (
            <p key={failure.symbol} className="text-negative">
              {failure.symbol} was not saved. {failure.reason}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
