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
import { tradeCurrency, normaliseSymbol } from '@/lib/symbols';
import { accountSave, onDemoTour } from '@/lib/account-save';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import {
  mergeImported, mergeLots, parseBrokerFiles,
  type Broker, type BrokerFile, type ImportIssue, type ImportRow, type Market, type ParseResult, type ReadChoices, type Unmatched,
} from '@/lib/portfolio-import/parse';
import { openBrokerFiles } from '@/lib/portfolio-import/read-file';
import { lotSplit, lotToday, type SplitHistory } from '@/lib/portfolio-import/splits';
import { knownSplits, longDate } from '@/lib/holding-splits';
import { holdingsKey, requestHoldingActions } from '@/lib/request-holding-actions';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { soldLots, type FileSale } from '@/lib/true-return/sold-lots';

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
const unread = (file: string, why: string) => `Could not read ${file}. ${why}`;
const sold = (count: number) => `${count} sale${count === 1 ? '' : 's'}`;
const names = (count: number) => `${count} name${count === 1 ? '' : 's'}`;

/** The split history is not waited for longer than this. */
const SPLITS_MS = 10_000;

/** Splits for every share in the files, by share code alone. A share whose market is not said yet is asked for on both. */
async function splitsFor(result: ParseResult): Promise<SplitHistory> {
  if (!result.ok) return {};
  const symbols = result.traded.flatMap((symbol) => (result.unplaced?.includes(symbol) ? [symbol, `${symbol.replace(/\.AX$/, '')}.AX`] : [symbol]));
  if (!symbols.length) return {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), SPLITS_MS); });
  const found = await Promise.race([
    requestHoldingActions(holdingsKey(symbols.map((symbol) => ({ symbol }))), isSupabaseConfigured()).catch(() => null),
    late,
  ]).finally(() => clearTimeout(timer));
  return Object.fromEntries(symbols.map((symbol) => [symbol, knownSplits(found?.[symbol])]));
}

type Parsed = Extract<ParseResult, { ok: true }>;

interface Outcome {
  /** Names sent with a holding. None from a file where every share was sold. */
  holdings: number;
  /** A sold share was ticked too, so the names saved are not all the names that were ticked. */
  withSold: boolean;
  /** Ticked shares the file shows all sold that the reader's own holdings still have. Nothing changes them. */
  stillHeld: string[];
  saved: number;
  skipped: string[];
  failed: { symbol: string; reason: string }[];
  /** Names that failed and may have changed all the same, so the reader is sent to look. */
  checkHoldings: string[];
  /** Replaced names whose lots had different levels, so none was carried over. */
  checkLevels: string[];
  /** Names bought on several days, on a device that keeps one record a name. */
  undated: string[];
  /** What became of the sales in the file. Null on this device, which has no place for them. */
  sales: (KeptSales & { unmatched: string[] }) | null;
  /** The file has sales and this device is the book, so they were not saved. */
  salesNeedAccount: boolean;
}
interface KeptSales {
  added: number;
  already: number;
  /** Names whose sales were not saved. */
  lost: string[];
  /** Names that have a sale kept with no purchase, now that this file is saved. */
  noPurchase?: string[];
}

const money = (value: number) => value.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 10 });
const count = (quantity: number) => quantity.toLocaleString('en-AU', { maximumFractionDigits: 10 });
const checkbox = 'h-5 w-5 shrink-0 accent-blue';

/** Replacing is a choice for each share, beside both quantities: a file can cover only part of a holding. */
function ReplaceChoice({ symbol, now, file, checked, disabled, onChange }: {
  symbol: string;
  now: number;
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
        <span className="block">You have {count(now)} now and the file shows {count(file)}</span>
        {file < now && <span className="block">The file shows fewer, so check that it covers every trade</span>}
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
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [unticked, setUnticked] = useState<string[]>([]);
  // Consent to replace is given name by name, and only for the files on screen.
  const [replace, setReplace] = useState<string[]>([]);
  const readId = useRef(0);
  // The file box moves out of view once a file is read, so someone on a keyboard goes on from the file's name.
  const fileHead = useRef<HTMLHeadingElement>(null);
  // "Import another file" gives way to the file box, so a keyboard goes on from there.
  const fileBox = useRef<HTMLInputElement>(null);
  const hasRead = parsed !== null;
  useEffect(() => {
    if (hasRead && document.activeElement === document.body) fileHead.current?.focus({ preventScroll: true });
  }, [hasRead]);
  // The opened files stay here so a choice below can be applied without choosing them again.
  const [opened, setOpened] = useState<BrokerFile[]>([]);
  const [choices, setChoices] = useState<ReadChoices>({});
  const [unmatched, setUnmatched] = useState<Unmatched | null>(null);
  const [asked, setAsked] = useState<Unmatched[]>([]);
  const [correcting, setCorrecting] = useState<string | null>(null);
  const [corrected, setCorrected] = useState<string[]>([]);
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
    setReplace([]);
    setOpened([]);
    setChoices({});
    setUnmatched(null);
    setAsked([]);
    setCorrecting(null);
    setCorrected([]);
    setError(null);
    setOutcome(null);
  };

  /** Reads the opened files with what the reader has said about them so far. */
  const show = (files: BrokerFile[], next: ReadChoices) => {
    const result = parseBrokerFiles(files, next);
    setChoices(next);
    setUnticked([]);
    setReplace([]);
    setCorrecting(null);
    setCorrected([]);
    setError(null);
    setParsed(result.ok ? result : null);
    const table = result.ok ? null : (result.unmatched ?? null);
    setUnmatched(table);
    if (table) setAsked((current) => [...current.filter(({ file }) => file !== table.file), table]);
    else if (!result.ok) setError(result.file ? unread(result.file, result.error) : result.error);
    return result;
  };

  /** A file is shown once its shares have been checked for splits, as a split changes how many are left. */
  const check = async (files: BrokerFile[], next: ReadChoices, id = ++readId.current) => {
    setReading(true);
    const splits = await splitsFor(parseBrokerFiles(files, next));
    if (id !== readId.current) return;
    setReading(false);
    show(files, { ...next, splits });
  };

  /** The market can add .AX to a code. A share that was unticked stays unticked under its new code. */
  const sayMarket = (market: Market) => {
    if (saving) return;
    const bare = (symbol: string) => symbol.replace(/\.AX$/, '');
    const left = new Set(unticked.map(bare));
    const result = show(opened, { ...choices, market });
    if (result.ok) setUnticked([...new Set(result.rows.map(({ symbol }) => symbol))].filter((symbol) => left.has(bare(symbol))));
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
      const got = await openBrokerFiles(files);
      if (id !== readId.current) return;
      if (Array.isArray(got)) {
        setOpened(got);
        await check(got, {}, id);
      } else setError(unread(got.file, got.error));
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
  // A share the file shows all sold has sales and no row. It is offered where its sales can be saved: in an account.
  const savesSales = isSupabaseConfigured() && !onDemoTour();
  const soldOut = new Map<string, FileSale[]>();
  if (savesSales) for (const sale of parsed?.sales ?? []) if (!byName.has(sale.symbol)) soldOut.set(sale.symbol, [...(soldOut.get(sale.symbol) ?? []), sale]);
  // A share the file sells more of than it shows bought: its sales are saved whole, with no purchase.
  const noPurchase = new Map<string, FileSale[]>();
  if (savesSales) for (const sale of parsed?.salesWithNoPurchase ?? []) noPurchase.set(sale.symbol, [...(noPurchase.get(sale.symbol) ?? []), sale]);
  // One the file also shows held is already listed, and its sales go with that tick.
  const soldBare = [...noPurchase].filter(([symbol]) => !byName.has(symbol));
  const offered = [...byName.keys(), ...soldOut.keys(), ...soldBare.map(([symbol]) => symbol)];
  const ticked = offered.filter((symbol) => !unticked.includes(symbol));
  const heldNow = new Map<string, number>();
  for (const lot of held) heldNow.set(normaliseSymbol(lot.symbol), (heldNow.get(normaliseSymbol(lot.symbol)) ?? 0) + lot.quantity);
  const today = (lot: ImportRow) => lotToday(lot, choices.splits).quantity;
  const replacing = chosenNames.filter((symbol) => replace.includes(symbol));
  // Asked only while a share it matters to is ticked.
  const soldUnplaced = savesSales && !!parsed?.unplaced?.some((symbol) => !byName.has(symbol) && !unticked.includes(symbol));
  const askMarket = !choices.market && (soldUnplaced || chosen.some(({ symbol }) => parsed?.unplaced?.includes(symbol)));
  const wait = correcting ? `Finish correcting ${correcting} first.`
    : askMarket ? 'Choose which market these codes are on.'
    : ticked.length > 0 ? undefined : offered.length
    ? `Tick at least one ${byName.size ? 'holding' : 'name'} above to save it.`
    : 'Nothing in this file reads as a holding yet - fix the lines above or pick another file.';

  const correct = (symbol: string, lots: ImportRow[]) => {
    if (!parsed) return;
    const at = parsed.rows.findIndex((row) => row.symbol === symbol);
    const others = (rows: ImportRow[]) => rows.filter((row) => row.symbol !== symbol);
    const code = lots[0].symbol;
    setParsed({
      ...parsed,
      rows: mergeLots([...others(parsed.rows.slice(0, at)), ...lots, ...others(parsed.rows.slice(at))]),
      // Its sales were matched to the purchases as the file had them, under the file's code.
      sales: parsed.sales.filter((sale) => sale.symbol !== symbol),
      salesWithNoPurchase: parsed.salesWithNoPurchase.filter((sale) => sale.symbol !== symbol),
      unkeptSales: [...parsed.sales, ...parsed.salesWithNoPurchase].some((sale) => sale.symbol === symbol) ? [...new Set([...parsed.unkeptSales, symbol])] : parsed.unkeptSales,
    });
    setCorrected((current) => [...current.filter((name) => name !== symbol && name !== code), code]);
    // What was agreed for the old code or quantity is asked again.
    setReplace((current) => current.filter((name) => name !== symbol && name !== code));
    setUnticked((current) => current.filter((name) => name !== symbol && name !== code));
    setCorrecting(null);
  };

  const save = async () => {
    if (saving || reading || wait) return;
    setSaving(true);
    onSaving?.(true);
    setError(null);
    // Only a ticked name's sales are sent. After the save, one that was left out is named and one the reader unticked is not.
    const inFile = parsed?.sales ?? [];
    const wanted = (symbol: string) => !unticked.includes(symbol);
    const sales = soldLots(inFile.filter(({ symbol }) => ticked.includes(symbol)), [...noPurchase.values()].flat().filter(({ symbol }) => ticked.includes(symbol)));
    const unmatched = [...noPurchase.keys()].filter(wanted);
    const unsent = (parsed?.unkeptSales ?? []).filter(wanted);
    try {
      const response = await accountSave('/api/portfolio/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ holdings: chosen, ifHeld: 'skip', replace: replacing, ...(sales.length ? { sales } : {}) }),
      }, 'device');
      const result = (await response.json()) as {
        ok: boolean;
        demo?: boolean;
        held?: string[];
        failed?: Outcome['failed'];
        checkLevels?: string[];
        checkHoldings?: string[];
        sales?: KeptSales;
        error?: string;
      };
      let inBook = result.held ?? [];
      let failed = result.failed ?? [];
      let undated: string[] = [];
      if (result.demo) {
        // No account to write to: this device is the book.
        const merged = mergeImported(loadLocalHoldings(), chosen, replacing, choices.splits);
        if (!saveLocalHoldings(merged.holdings)) {
          setError('Could not save on this device. Check browser storage permissions and try again.');
          return;
        }
        inBook = merged.held;
        undated = merged.holdings.filter(({ symbol, purchaseDate }) => !purchaseDate && chosen.some((row) => row.symbol === symbol && row.purchaseDate)).map(({ symbol }) => symbol);
        failed = [];
      } else if (!result.ok && !result.failed?.length) {
        setError(result.error || 'Nothing was saved. Try again.');
        return;
      }
      const skipped = inBook.filter((symbol) => !replacing.includes(symbol));
      // An answer that says nothing of the sales it was sent did not save them.
      const got = result.sales ?? { added: 0, already: 0, lost: sales.map(({ symbol }) => symbol) };
      const keptSales = { ...got, lost: [...new Set([...got.lost, ...unsent])], unmatched: unmatched.filter((symbol) => got.noPurchase?.includes(symbol)) };
      const missed = new Set([...skipped, ...failed.map((f) => f.symbol)]);
      setOutcome({ holdings: chosenNames.length, withSold: ticked.length > chosenNames.length, stillHeld: ticked.filter((symbol) => soldOut.has(symbol) && heldNow.has(symbol)), saved: chosenNames.filter((symbol) => !missed.has(symbol)).length, skipped, failed, checkLevels: result.checkLevels ?? [], checkHoldings: result.checkHoldings ?? [], undated: undated.filter((symbol) => !missed.has(symbol)), sales: result.demo ? null : keptSales, salesNeedAccount: Boolean(result.demo) && inFile.length + (parsed?.unmatchedSales ?? []).filter(wanted).length + unsent.length > 0 });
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
      {error && <p role="alert" className="rounded-control bg-negative-tint p-3 text-sub text-negative-soft">{error}</p>}
      {unmatched && (
        <MatchColumns
          key={unmatched.file}
          table={unmatched}
          picks={choices.matches?.find(({ file }) => file === unmatched.file)?.picks}
          onMatch={(match) => void check(opened, { ...choices, matches: [...(choices.matches ?? []).filter(({ file }) => file !== match.file), match] })}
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
                  onClick={() => { setParsed(null); setUnmatched(table); }}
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
                  onClick={() => { setUnticked(ticked.length ? offered : []); setReplace([]); }}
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
                        onChange={() => {
                          setReplace((current) => current.filter((s) => s !== symbol));
                          setUnticked((current) => current.includes(symbol) ? current.filter((s) => s !== symbol) : [...current, symbol]);
                        }}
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
                        onChange={(checked) => setReplace((current) => checked ? [...current, symbol] : current.filter((s) => s !== symbol))}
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
                        onChange={() => setUnticked((current) => current.includes(symbol) ? current.filter((s) => s !== symbol) : [...current, symbol])}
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
                        onChange={() => setUnticked((current) => current.includes(symbol) ? current.filter((s) => s !== symbol) : [...current, symbol])}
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
          <HoldingSubmit busy={saving} label={`Save ${names(ticked.length)}`} wait={wait} />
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
