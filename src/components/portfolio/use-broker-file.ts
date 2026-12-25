import { useRef, useState } from 'react';
import { accountSave, onDemoTour } from '@/lib/account-save';
import { knownSplits } from '@/lib/holding-splits';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import {
  mergeImported, mergeLots, parseBrokerFiles,
  type BrokerFile, type ImportRow, type Market, type Match, type ParseResult, type ReadChoices, type Unmatched,
} from '@/lib/portfolio-import/parse';
import { openBrokerFiles } from '@/lib/portfolio-import/read-file';
import { lotToday, type SplitHistory } from '@/lib/portfolio-import/splits';
import { holdingsKey, requestHoldingActions } from '@/lib/request-holding-actions';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { normaliseSymbol } from '@/lib/symbols';
import { soldLots, type FileSale } from '@/lib/true-return/sold-lots';

const MAX_BYTES = 1_000_000;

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

export interface Outcome {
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
export interface KeptSales {
  added: number;
  already: number;
  /** Names whose sales were not saved. */
  lost: string[];
  /** Names that have a sale kept with no purchase, now that this file is saved. */
  noPurchase?: string[];
}

/** What stopped a read or a save. Each screen says it in its own words. */
export type Trouble =
  | { kind: 'large'; file: string }
  /** The reader's own reason, with the file it is about when there is one. */
  | { kind: 'unread'; file?: string; why: string }
  | { kind: 'unopened'; files: string[] }
  /** This device could not keep it. */
  | { kind: 'device' }
  /** The account answered and saved nothing. */
  | { kind: 'refused'; why?: string }
  /** No answer came, so it may have been saved. */
  | { kind: 'unreachable' };

/** Why Save has to wait. */
export type Wait = { kind: 'correcting'; symbol: string } | { kind: 'market' } | { kind: 'untick' } | { kind: 'empty' };

/**
 * Reading a broker file, what the reader says about it, and saving it. Used by every screen that takes one.
 * The file is read on this device. Nothing is written until `save`, and only the shares left ticked are sent.
 */
export function useBrokerFile({ held, onSaving, onSaved }: {
  /** What is in the book now, one entry a lot. */
  held: { symbol: string; quantity: number }[];
  onSaving?: (saving: boolean) => void;
  /** The save was answered. `outcome` says what became of each share, and some may not have been saved. */
  onSaved?: () => void;
}) {
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [unticked, setUnticked] = useState<string[]>([]);
  // Consent to replace is given name by name, and only for the files on screen.
  const [replace, setReplace] = useState<string[]>([]);
  const readId = useRef(0);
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
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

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
    setTrouble(null);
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
    setTrouble(null);
    setParsed(result.ok ? result : null);
    const table = result.ok ? null : (result.unmatched ?? null);
    setUnmatched(table);
    if (table) setAsked((current) => [...current.filter(({ file }) => file !== table.file), table]);
    else if (!result.ok) setTrouble({ kind: 'unread', file: result.file, why: result.error });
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
        setTrouble({ kind: 'large', file: large.name });
        return;
      }
      const got = await openBrokerFiles(files);
      if (id !== readId.current) return;
      if (Array.isArray(got)) {
        setOpened(got);
        await check(got, {}, id);
      } else setTrouble({ kind: 'unread', file: got.file, why: got.error });
    } catch {
      if (id === readId.current) setTrouble({ kind: 'unopened', files: files.map((file) => file.name) });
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
  const wait: Wait | null = correcting ? { kind: 'correcting', symbol: correcting }
    : askMarket ? { kind: 'market' }
    : ticked.length > 0 ? null
    : offered.length ? { kind: 'untick' } : { kind: 'empty' };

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
    setTrouble(null);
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
          setTrouble({ kind: 'device' });
          return;
        }
        inBook = merged.held;
        undated = merged.holdings.filter(({ symbol, purchaseDate }) => !purchaseDate && chosen.some((row) => row.symbol === symbol && row.purchaseDate)).map(({ symbol }) => symbol);
        failed = [];
      } else if (!result.ok && !result.failed?.length) {
        setTrouble({ kind: 'refused', why: result.error });
        return;
      }
      const skipped = inBook.filter((symbol) => !replacing.includes(symbol));
      // An answer that says nothing of the sales it was sent did not save them.
      const got = result.sales ?? { added: 0, already: 0, lost: sales.map(({ symbol }) => symbol) };
      const keptSales = { ...got, lost: [...new Set([...got.lost, ...unsent])], unmatched: unmatched.filter((symbol) => got.noPurchase?.includes(symbol)) };
      const missed = new Set([...skipped, ...failed.map((f) => f.symbol)]);
      setOutcome({ holdings: chosenNames.length, withSold: ticked.length > chosenNames.length, stillHeld: ticked.filter((symbol) => soldOut.has(symbol) && heldNow.has(symbol)), saved: chosenNames.filter((symbol) => !missed.has(symbol)).length, skipped, failed, checkLevels: result.checkLevels ?? [], checkHoldings: result.checkHoldings ?? [], undated: undated.filter((symbol) => !missed.has(symbol)), sales: result.demo ? null : keptSales, salesNeedAccount: Boolean(result.demo) && inFile.length + (parsed?.unmatchedSales ?? []).filter(wanted).length + unsent.length > 0 });
      setParsed(null);
      onSaved?.();
    } catch {
      setTrouble({ kind: 'unreachable' });
    } finally {
      setSaving(false);
      onSaving?.(false);
    }
  };

  /** A share unticked and ticked again is asked about replacing again. */
  const tick = (symbol: string) => {
    setReplace((current) => current.filter((s) => s !== symbol));
    setUnticked((current) => current.includes(symbol) ? current.filter((s) => s !== symbol) : [...current, symbol]);
  };
  const tickAll = () => {
    setUnticked(ticked.length ? offered : []);
    setReplace([]);
  };
  const agreeToReplace = (symbol: string, agreed: boolean) =>
    setReplace((current) => agreed ? [...current, symbol] : current.filter((s) => s !== symbol));
  const match = (said: Match) =>
    void check(opened, { ...choices, matches: [...(choices.matches ?? []).filter(({ file }) => file !== said.file), said] });
  const matchAgain = (table: Unmatched) => {
    setParsed(null);
    setUnmatched(table);
  };

  return {
    parsed, fileNames, reading, saving, trouble, outcome, wait, choices,
    unmatched, asked, match, matchAgain,
    askMarket, sayMarket,
    byName, soldOut, soldBare, offered, ticked, unticked, tick, tickAll,
    heldNow, today, replace, agreeToReplace, savesSales,
    correcting, setCorrecting, corrected, correct,
    read, reset, save,
  };
}
