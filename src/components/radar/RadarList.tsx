'use client';

import { MoversStrip } from '@/components/radar/MoversStrip';
import { ScanCard, ScanCardPending, type ScanGroup, type ScanView } from '@/components/radar/ScanDots';
import { UpTheListRow } from '@/components/radar/UpTheList';
import { WhyItScored, type StatusRecord } from '@/components/radar/WhyItScored';
import { allDaily, rowMove, scannedWords, scoredLabel } from '@/components/radar/words';
import type { StockDots } from '@/lib/market/dot-plot';
import type { UpTheList } from '@/lib/market/up-the-list';
import type { TrackRecordGroup } from '@/lib/track-record';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { CircleAlert, FlaskConical, RotateCw, Search, SlidersHorizontal } from 'lucide-react';
import { Action, GroupLabel, HeadlineFigure, ICON, ListCard, Notice, SourceLine, TickerRow } from '@/components/ScreenKit';
import { ChoiceList, Chips, PageHeader, Sheet, SwitchRow } from '@/components/ScreenKitForms';
import { HourlyBarsMark } from '@/components/HourlyBarsMark';
import { DataMark } from '@/components/phone/DataLabel';
import { isStoredRead } from '@/lib/bar-basis';
import { formatNumber } from '@/lib/format';
import { setupSymbols } from '@/lib/prime-setups';
import { NEAR_LOW_PCT, RSI_BAND } from '@/lib/reading-words';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { priceText, type TickerPageMode } from '@/lib/ticker-screen';
import { panelClass } from '@/lib/ui';
import { bySizeChoice } from '@/lib/company-size';
import { loadDeviceProfile } from '@/lib/preferences/device';
import { isPennyPrice } from '@/lib/preferences/penny';
import type { CapTier } from '@/lib/preferences/profile';
import { useCompanyTiers } from '@/lib/use-company-tiers';
import type { SignalRow } from '@/types/scanner';
import { byChangeDesc, byScoreDesc, isKnown, NO_SCORE_YET } from '@/lib/score-words';
import { parseScoreBand, scoreBandEdge, scoreBandOf, type BandEdges, type ScoreBand } from '@/lib/score-bands';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

/**
 * Today's scan (/radar), drawn to its render (mockups/explore-radar.html): every scanned name by score,
 * the render's five chips, the indicator filters and the sort in one sheet, and the top rows first. A
 * row opens why it scored as its own view, and Open there goes to the ticker page. The engine decides
 * every score and status; this list only filters and orders them.
 *
 * One thing is not as the render draws it. A row leads with the price and the day's move, not the
 * score chip (the founder, 24 Dec 2026: "every single data point is useful like the stock price or
 * something and the movement not this random score thing, we can show that if it's clicked"). The list
 * is still in score order, and the score is the first thing on the opened name.
 */

type Show = 'all' | 'strong' | 'forming' | 'your_list' | 'portfolio';
// Prime setups (Home's card) is its own on/off in the sheet, not one of these choices, so it stacks with any of them
// and with Which names. The render's chip row has five chips.
type Only = 'any' | 'eased' | 'turning' | 'near_low' | 'above_200' | 'score_up' | 'weakening';
type Sort = 'score' | 'change' | 'ticker' | 'size' | 'low' | 'volume' | 'mine';

const SHOW: Array<{ value: Show; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'strong', label: 'Strong' },
  { value: 'forming', label: 'Forming' },
  { value: 'your_list', label: 'Your list' },
  { value: 'portfolio', label: 'Portfolio' },
];

const ONLY: Array<{ value: Only; label: string }> = [
  { value: 'any', label: 'Any' },
  { value: 'eased', label: 'Selling has eased' },
  { value: 'turning', label: 'Momentum turning up' },
  { value: 'near_low', label: 'Near its 60-day low' },
  { value: 'above_200', label: 'Above its 200-day average' },
  { value: 'score_up', label: 'Score up 8 or more' },
  { value: 'weakening', label: 'Weakening' },
];

const SORT: Array<{ value: Sort; label: string }> = [
  { value: 'score', label: 'Score, highest first' },
  { value: 'change', label: 'Biggest score change' },
  { value: 'ticker', label: 'Ticker, A to Z' },
  { value: 'size', label: 'Company size, largest first' },
  { value: 'low', label: 'Closest to its low' },
  { value: 'volume', label: 'Volume against usual' },
];

/** Offered only to a reader who ticked sizes at setup. */
const SORT_MINE: { value: Sort; label: string } = { value: 'mine', label: 'My sizes first' };

/**
 * The engine's own bands: an RSI inside the 35-50 reset band (both ends count, as signal_engine.py
 * scores it), the MACD histogram up since the last scan, within 10% of the 60-period low, and a
 * score up 8 or more (8 counts). A reading the scan does not have (NaN: a name too new for a 60-bar
 * low or a 200-bar average) passes no test here, so the name is left out of that choice.
 */
const KEEPS: Record<Only, (signal: SignalRow) => boolean> = {
  any: () => true,
  eased: (signal) => signal.rsi >= RSI_BAND.low && signal.rsi <= RSI_BAND.high,
  turning: (signal) => signal.histDelta > 0,
  near_low: (signal) => signal.distanceFromLow <= NEAR_LOW_PCT,
  above_200: (signal) => signal.priceVsSma200 >= 0,
  score_up: (signal) => isKnown(signal.scoreDelta) && signal.scoreDelta >= 8,
  weakening: (signal) => signal.status === 'weakening' || signal.status === 'invalidated' || signal.status === 'overextended',
};

/** What the first screen shows before Show all. */
const TOP = 6;

/** The opened name is in the address (/radar?name=NVDA), so a link to the list itself, the menu's included, closes it. */
const NAME = 'name';
const nameInAddress = (): string | null => new URLSearchParams(window.location.search).get(NAME);

/** True for a history entry this page pushed when a row was opened: Back from it lands on the list. */
function pushedHere(state: unknown): boolean {
  return typeof (state as { radarName?: unknown } | null)?.radarName === 'string';
}

/** The list's choices. They are kept on the list's own history entry, and on the entry of a name opened from it. */
interface Choices {
  show: Show;
  only: Only;
  prime: boolean;
  setupsFromHome: boolean;
  sort: Sort;
  band: ScoreBand | null;
  all: boolean;
  /** The List and Dots switch, and the dot last pressed. */
  view: ScanView;
  dot: string | null;
}
const CHOICES: ReadonlyArray<keyof Choices> = ['show', 'only', 'prime', 'setupsFromHome', 'sort', 'band', 'all', 'view', 'dot'];

/** The choices a history entry carries, or null when it carries none that this list offers. */
function choicesIn(state: unknown): Choices | null {
  const kept = (state as { radarList?: Partial<Record<keyof Choices, unknown>> | null } | null)?.radarList;
  if (!kept || typeof kept !== 'object') return null;
  const show = SHOW.find((choice) => choice.value === kept.show)?.value;
  const only = ONLY.find((choice) => choice.value === kept.only)?.value;
  const sort = [...SORT, SORT_MINE].find((choice) => choice.value === kept.sort)?.value;
  if (!show || !only || !sort) return null;
  return { show, only, sort, prime: kept.prime === true, setupsFromHome: kept.setupsFromHome === true, band: parseScoreBand(kept.band), all: kept.all === true, view: kept.view === 'dots' ? 'dots' : 'list', dot: typeof kept.dot === 'string' ? kept.dot : null };
}

/** Where on the list a name was opened from: its row and how far the page was scrolled. Kept on the name's history entry too. */
interface Place {
  row: number;
  top: number;
}

function placeIn(state: unknown): Place | null {
  const kept = (state as { radarFrom?: Partial<Record<keyof Place, unknown>> | null } | null)?.radarFrom;
  if (!kept || typeof kept !== 'object') return null;
  const { row, top } = kept;
  return typeof row === 'number' && Number.isInteger(row) && row >= 0 && typeof top === 'number' && Number.isFinite(top) && top >= 0 ? { row, top } : null;
}

/** Smallest first. A figure the scan does not have goes after every one it has. */
const knownFirst = (a: number, b: number) => (isKnown(a) && isKnown(b) ? a - b : isKnown(a) ? -1 : isKnown(b) ? 1 : 0);

/** A test DOM without scrolling skips it. */
const scrollPage = (top: number) => document.documentElement.scrollTo?.({ top, behavior: 'instant' });

/** The reader's held and saved names: the account's lists, or this device's in Solo. */
function useOwnNames(solo: boolean, portfolioSymbols: string[], watchlistSymbols: string[]) {
  const [held, setHeld] = useState(portfolioSymbols);
  const [saved, setSaved] = useState(watchlistSymbols);
  useEffect(() => {
    if (!solo) {
      setHeld(portfolioSymbols);
      setSaved(watchlistSymbols);
      return undefined;
    }
    const readHeld = () => setHeld(loadLocalHoldings().map((item) => item.symbol));
    const readSaved = () => setSaved(loadLocalWatchlist().map((item) => item.symbol));
    readHeld();
    readSaved();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, readHeld);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, readSaved);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, readHeld);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, readSaved);
    };
  }, [solo, portfolioSymbols, watchlistSymbols]);
  return useMemo(() => ({ held: new Set(held), saved: new Set(saved) }), [held, saved]);
}

function noMatchLine(show: Show, only: Only, band: string | null, prime: boolean): string {
  if (prime && only === 'any' && show === 'all' && !band) return "No name in today's scan is prime or closing in.";
  if (prime || only !== 'any' || (band && show !== 'all')) return "Nothing in today's scan fits these choices.";
  if (band) return `No name in today's scan scores ${band}.`;
  if (show === 'portfolio') return "Nothing in your portfolio is in today's scan.";
  if (show === 'your_list') return "Nothing on your list is in today's scan.";
  if (show === 'strong') return "No name in today's scan is strong.";
  return "No name in today's scan is forming.";
}

/** A list opened from a Home card says so, with one tap back to every name, until the reader picks again. */
function FromHome({ words, clear, onClear, mark }: { words: string; clear: string; onClear: () => void; mark: 'band' | 'setups' }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm text-ink-2" data-band-note={mark === 'band' ? '' : undefined} data-setups-note={mark === 'setups' ? '' : undefined}>
      <p>{words}</p>
      <button
        type="button"
        onClick={onClear}
        className="inline-flex min-h-11 items-center font-medium text-blue-info underline underline-offset-2 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11"
      >
        {clear}
      </button>
    </div>
  );
}

export function RadarList({
  signals,
  dots,
  topEight,
  groups,
  portfolioSymbols,
  watchlistSymbols,
  solo,
  mode = solo ? 'solo' : 'supabase',
  unavailable = false,
  readAt,
  readToday,
  initialShow,
  initialBand,
  bandEdges,
}: {
  signals: SignalRow[];
  /** The same names on two measures at once, still being read when the list is drawn. Leave out where Lyra's own scan is not running. */
  dots?: { scan: Promise<StockDots | null>; sub: string; source: string };
  /** The top eight over five closes, still being worked out when the list is drawn. Leave out where no name has a daily score. */
  topEight?: Promise<UpTheList | null>;
  /** Each scanned name's group from the scan list, by its group name. A name without one shows its company alone. */
  groups: Record<string, string>;
  portfolioSymbols: string[];
  watchlistSymbols: string[];
  /** No account: Your list and Portfolio are this device's lists. */
  solo: boolean;
  /** The dashboard's own mode. Built-in examples show their made-up price only in 'demo'; beside real rows they show none. */
  mode?: TickerPageMode;
  /** The live read failed. Nothing is drawn in its place. */
  unavailable?: boolean;
  /** The newest time a figure in the list was read; null when every row is an example. */
  readAt: string | null;
  /** Whether that read is from today. */
  readToday: boolean;
  /** Home's "See all" on Prime setups opens the list already on Setups. */
  initialShow?: 'setups';
  /** Home's "Scores at a glance" row: the list opens on that band's names alone. */
  initialBand?: ScoreBand;
  /** The scan's lines, the same ones Home counts its bands with. */
  bandEdges?: BandEdges;
}) {
  const router = useRouter();
  const [show, setShow] = useState<Show>('all');
  // Home's "See all" on Prime setups opens the list on Prime setups, with a line saying where it came from.
  const [only, setOnly] = useState<Only>('any');
  // Prime setups is its own switch, checked before the Show only choice, so it stacks with every one of them.
  const [prime, setPrime] = useState(initialShow === 'setups');
  const [setupsFromHome, setSetupsFromHome] = useState(initialShow === 'setups');
  const choosePrime = (on: boolean) => {
    setPrime(on);
    if (!on) setSetupsFromHome(false);
  };
  const sortId = useId();
  const [sort, setSort] = useState<Sort>('score');
  // A score band from Home. It applies on top of "Which names" (both must hold) and has its own clear.
  const [band, setBand] = useState<ScoreBand | null>(bandEdges ? initialBand ?? null : null);
  // Opened from Home's total, the whole list is out, so the count it opened with is the count in front of the reader.
  const [all, setAll] = useState(initialShow === 'setups' || Boolean(bandEdges && initialBand));
  const [scanView, setScanView] = useState<ScanView>('list');
  const [dot, setDot] = useState<string | null>(null);
  // A count pressed on the chart opens the list at that group.
  const [group, setGroup] = useState<ScanGroup | null>(null);
  const inSetups = useMemo(() => setupSymbols(signals), [signals]);
  const [sheetOpen, setSheetOpen] = useState(false);
  // How names with the same status did before: read once, when the first name is opened, never on load.
  const [record, setRecord] = useState<StatusRecord | null>(null);
  const readRecord = useCallback((again = false) => {
    // Solo keeps no outcomes, so there is nothing to read; a retry reads again after a failed read.
    if (solo || (record && !(again && record.kind === 'error'))) return;
    setRecord({ kind: 'loading' });
    fetch('/api/track-record')
      .then((reply) => (reply.ok ? reply.json() : Promise.reject(new Error(`track record ${reply.status}`))))
      .then((json: { demo?: boolean; provenance?: string; groups?: TrackRecordGroup[]; window?: { to: string } | null }) => {
        if (!json || !Array.isArray(json.groups)) throw new Error('track record unreadable');
        setRecord({ kind: 'ready', measured: json.provenance === 'measured' && !json.demo, groups: json.groups, to: json.window?.to ?? null });
      })
      .catch(() => setRecord({ kind: 'error' }));
  }, [record, solo]);
  // A name opens as a history entry of its own, with the name in the address. Back (the button or the phone's own)
  // returns to the list as it was, and a link to the list itself, as the menu's is, leaves the name.
  const params = useSearchParams();
  const [opened, setOpened] = useState<string | null>(() => params.get(NAME));
  const from = useRef<Place | null>(null);
  const view = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The address says which name is open. It moves when a row opens one, on Back, on a reload, and when a link
    // leads to this page again; every one of those lands here.
    const read = () => setOpened(nameInAddress());
    read();
    // A page restored from the back/forward cache shows what its address names.
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) read();
    };
    // Forward to a name opened earlier brings its place on the list with it, for the Back that follows.
    const onPop = (event: PopStateEvent) => {
      from.current = placeIn(event.state) ?? from.current;
      read();
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pageshow', onShow);
    };
  }, [params]);
  useEffect(() => {
    if (opened) readRecord();
  }, [opened, readRecord]);
  useEffect(() => {
    if (opened) {
      scrollPage(0);
      view.current?.focus({ preventScroll: true });
      return;
    }
    if (!from.current) return;
    scrollPage(from.current.top);
    list.current?.querySelectorAll<HTMLButtonElement>('li > button')[from.current.row]?.focus({ preventScroll: true });
    from.current = null;
  }, [opened]);
  // Back from the ticker page draws this list afresh. The entry it lands on still carries the choices the reader
  // had made and the row they opened, so the next Back returns to the list as they left it. This runs after the
  // effect above, which would otherwise spend the place before the name is drawn.
  const restored = useRef(false);
  // Whether this entry already carried the reader's choices when the list was drawn: a return, not a first visit.
  const returned = useRef(false);
  const [canKeep, setCanKeep] = useState(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    setCanKeep(true);
    if (!from.current) from.current = placeIn(window.history.state);
    const kept = choicesIn(window.history.state);
    if (!kept) return;
    returned.current = true;
    setShow(kept.show);
    setOnly(kept.only);
    setPrime(kept.prime);
    setSetupsFromHome(kept.setupsFromHome);
    setSort(kept.sort);
    setBand(bandEdges ? kept.band : null);
    setAll(kept.all);
    setScanView(kept.view);
    setDot(kept.dot);
  }, [bandEdges]);
  // The list's own entry carries the choices too, so leaving for another page and pressing Back returns to the
  // list as it was, not only after a name was opened. It waits for the restore above, so a return is never
  // overwritten by the choices the list starts with, and it leaves a name's entry as it was opened. It looks
  // after every draw and writes only on a difference, because a refresh of the page drops what an entry carried.
  useEffect(() => {
    if (!canKeep || opened || nameInAddress()) return;
    const radarList: Choices = { show, only, prime, setupsFromHome, sort, band, all, view: scanView, dot };
    const kept = choicesIn(window.history.state);
    if (kept && CHOICES.every((choice) => kept[choice] === radarList[choice])) return;
    window.history.replaceState({ ...(window.history.state as Record<string, unknown> | null), radarList }, '');
  });
  const openName = (symbol: string, row: number) => {
    const place: Place = { row, top: document.documentElement.scrollTop };
    from.current = place;
    const address = new URL(window.location.href);
    address.searchParams.set(NAME, symbol);
    const choices: Choices = { show, only, prime, setupsFromHome, sort, band, all, view: scanView, dot };
    window.history.pushState({ radarName: symbol, radarList: choices, radarFrom: place }, '', address);
    setOpened(symbol);
  };
  const backToList = () => {
    // A name this page opened goes back to the entry it came from.
    if (pushedHere(window.history.state)) {
      window.history.back();
      return;
    }
    // A name reached by its address has no such entry, so the list takes this entry's place.
    const address = new URL(window.location.href);
    address.searchParams.delete(NAME);
    window.history.replaceState(null, '', address);
    setOpened(null);
  };
  // A link to this list with a name open, as the menu's Today's scan is, is a move to the page already drawn. The
  // router asks the server for the page again before it changes the address, and when that answer does not come
  // the tap does nothing (seen in the browser tests, 21 Dec 2026). The list is already here, and a drawn list
  // takes nothing the server reads from the address, so the address changes in the browser instead, as the
  // graph's does (findings/stack.ts). The link's own tap handler still runs, so the menu closes.
  useEffect(() => {
    if (!opened) return;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const to = new URL(link.href, window.location.href);
      // Only this page, with no name and no place on it: any other link is the router's.
      if (to.origin !== window.location.origin || to.pathname !== window.location.pathname || to.searchParams.has(NAME) || to.hash) return;
      event.preventDefault();
      window.history.pushState(null, '', to);
      setOpened(null);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [opened]);
  const { held, saved } = useOwnNames(solo, portfolioSymbols, watchlistSymbols);
  const own = useMemo(() => new Set([...held, ...saved]), [held, saved]);
  // The sizes ticked at setup, kept on this device. Someone who ticked penny sees shares under US$5 first.
  const [chosenSizes, setChosenSizes] = useState<CapTier[]>([]);
  useEffect(() => {
    const chosen = loadDeviceProfile().capTiers;
    setChosenSizes(chosen);
    // On a first visit only: a reader who comes back keeps the sort they had chosen.
    if (chosen.includes('penny') && !returned.current) setSort('mine');
  }, []);
  // Sizes come from the weekly reference list, asked for only when the reader sorts by them.
  const { tiers, usdPer } = useCompanyTiers(sort === 'size' || sort === 'mine' ? signals.map((signal) => signal.symbol) : []);
  // The time is Sydney's on the first paint (server and browser agree), then the reader's own.
  const [zone, setZone] = useState('Australia/Sydney');
  useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Australia/Sydney'), []);

  const rows = useMemo(() => {
    const shown = signals.filter((signal) => {
      if (show === 'strong' && signal.status !== 'strong_setup') return false;
      if (show === 'forming' && signal.status !== 'watchlist_setup') return false;
      if (show === 'your_list' && !saved.has(signal.symbol)) return false;
      if (show === 'portfolio' && !held.has(signal.symbol)) return false;
      if (band && bandEdges && scoreBandOf(signal.score, bandEdges) !== band) return false;
      if (prime && !inSetups.has(signal.symbol)) return false;
      return KEEPS[only](signal);
    });
    // By ticker first, so names level on the chosen sort always come out in the same order, however the scan listed them.
    const sorted = shown.sort((a, b) => a.symbol.localeCompare(b.symbol)).sort((a, b) => {
      // Biggest rise first; a first scan has no change, so it goes last.
      if (sort === 'change') return byChangeDesc(a, b);
      if (sort === 'ticker') return a.symbol.localeCompare(b.symbol);
      if (sort === 'low') return knownFirst(a.distanceFromLow, b.distanceFromLow);
      if (sort === 'volume') return b.volumeRatio - a.volumeRatio;
      if (sort === 'size') return (tiers.get(b.symbol)?.marketCapUsdM ?? -1) - (tiers.get(a.symbol)?.marketCapUsdM ?? -1) || byScoreDesc(a, b);
      return byScoreDesc(a, b);
    });
    return sort === 'mine' ? bySizeChoice(sorted, (row) => row.symbol, tiers, chosenSizes, (row) => isPennyPrice(row.symbol, row.close, usdPer)) : sorted;
  }, [band, bandEdges, chosenSizes, held, inSetups, only, prime, saved, show, signals, sort, tiers, usdPer]);

  const header = <PageHeader title="Today's scan" sub={dots?.sub ?? 'Every scanned name, by score'} backHref="/" />;

  if (unavailable) {
    return (
      <div className="mx-auto max-w-3xl space-y-3 pb-28 xl:max-w-none xl:pb-6">
        {header}
        <Notice kind="trouble" icon={CircleAlert} headline="Data unavailable" lines={["Lyra could not read today's scan.", 'Nothing is shown in its place.']} />
        <Action quiet wide onClick={() => router.refresh()}>
          <RotateCw aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
          Try again
        </Action>
      </div>
    );
  }

  const examples = signals.length > 0 && signals.every((signal) => signal.sample);
  const openedSignal = opened ? signals.find((signal) => signal.symbol === opened) : undefined;
  if (openedSignal) {
    return (
      <div ref={view} tabIndex={-1} role="group" aria-label={`Why ${openedSignal.symbol} ${isKnown(openedSignal.score) ? `scored ${Math.round(openedSignal.score)}` : `has ${NO_SCORE_YET}`}`} className="mx-auto max-w-3xl space-y-3 pb-28 outline-none xl:pb-6">
        <WhyItScored
          signal={openedSignal}
          group={groups[openedSignal.symbol]}
          record={record}
          solo={solo}
          example={examples || openedSignal.sample === true}
          zone={zone}
          onRetry={() => readRecord(true)}
          onBack={backToList}
        />
      </div>
    );
  }
  const strong = signals.filter((signal) => signal.status === 'strong_setup').length;
  const forming = signals.filter((signal) => signal.status === 'watchlist_setup').length;
  const visible = all ? rows : rows.slice(0, TOP);
  const total = formatNumber(signals.length, 0);
  const showEverything = () => {
    setShow('all');
    setOnly('any');
    choosePrime(false);
    setBand(null);
    setAll(true);
  };
  const more = !all && rows.length > TOP;
  const bandWords = band && bandEdges ? scoreBandEdge(band, bandEdges) : null;
  // A list opened from Home keeps the names it was opened for first. The strip is on both views, so the switch under it
  // stays where it was pressed.
  const cameFor = Boolean(bandWords || (setupsFromHome && prime));
  const strip = cameFor ? null : <MoversStrip signals={signals} own={own} waits={solo} />;
  const card = dots ? (
    <Suspense fallback={<ScanCardPending view={scanView} />}>
      <ScanCard
        scan={dots.scan}
        source={dots.source}
        signals={signals}
        mode={mode}
        held={held}
        view={scanView}
        onView={(next) => {
          setGroup(null);
          setScanView(next);
        }}
        group={group}
        onGroup={(next) => {
          setGroup(next);
          setScanView('list');
        }}
        picked={dot}
        onPick={setDot}
        short={cameFor}
      />
    </Suspense>
  ) : null;
  if (card && scanView === 'dots') {
    return (
      <div className="mx-auto max-w-3xl space-y-3 pb-28 xl:max-w-none xl:pb-6">
        {header}
        {strip}
        {card}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-3 pb-28 xl:max-w-none xl:pb-6">
      {header}
      {strip}
      {card}
      {examples ? (
        <Notice kind="caution" icon={FlaskConical} headline="Sample data" lines={['No live scan is connected.', 'These are built-in examples.']} />
      ) : signals.length > 0 ? (
        <div className={`${panelClass} p-4`}>
          <HeadlineFigure label={scoredLabel(signals, readToday)} value={total} note={`${strong} strong · ${forming} forming`} />
          <ScoreLabel />
        </div>
      ) : null}

      {signals.length === 0 ? (
        <Notice headline="No names in today's scan" lines={['The scan has not scored any names yet.']} />
      ) : (
        <>
          <Chips label="Which names" value={show} onChange={setShow} options={SHOW} />
          {bandWords ? (
            <FromHome
              mark="band"
              words={`Scores ${bandWords.toLowerCase()}, from Home: ${formatNumber(rows.length, 0)} ${rows.length === 1 ? 'name' : 'names'}`}
              clear="Show every score"
              onClear={() => setBand(null)}
            />
          ) : null}
          {setupsFromHome && prime ? (
            <FromHome
              mark="setups"
              words={`Prime setups, from Home: ${formatNumber(rows.length, 0)} ${rows.length === 1 ? 'name' : 'names'}`}
              clear="Show every name"
              onClear={() => choosePrime(false)}
            />
          ) : null}
          {rows.length === 0 ? (
            <>
              <Notice icon={Search} headline="No names match" lines={[noMatchLine(show, only, bandWords?.toLowerCase() ?? null, prime)]} />
              <Action quiet wide onClick={showEverything}>
                Show all {total}
              </Action>
            </>
          ) : (
            <>
              <div ref={list}>
                <ListCard>
                  {visible.map((signal, row) => {
                    // Price over the day's move. The score is on the opened name, with why.
                    const move = rowMove(signal, mode);
                    return (
                      <TickerRow
                        key={signal.symbol}
                        symbol={signal.symbol}
                        company={groups[signal.symbol] ? `${signal.companyName} · ${groups[signal.symbol]}` : signal.companyName}
                        value={priceText(signal, mode)}
                        sub={move?.text}
                        subTone={move?.tone ?? 'flat'}
                        onOpen={() => openName(signal.symbol, row)}
                        note={
                          <>
                            {!examples && signal.sample ? <DataMark kind="sample" /> : isStoredRead(signal, solo) ? <HourlyBarsMark /> : null}
                            {chosenSizes.includes('penny') && isPennyPrice(signal.symbol, signal.close, usdPer) ? <span className="text-xs font-medium text-ink-2">Under US$5</span> : null}
                          </>
                        }
                      />
                    );
                  })}
                </ListCard>
              </div>
              {/* Side by side, as drawn; Filter and sort keeps the width when the whole list is out. */}
              <div className={more ? 'grid grid-cols-2 gap-2' : undefined}>
                <Action quiet wide onClick={() => setSheetOpen(true)}>
                  <SlidersHorizontal aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0" />
                  Filter and sort
                </Action>
                {more ? (
                  <Action quiet wide onClick={() => setAll(true)}>
                    Show all {formatNumber(rows.length, 0)}
                  </Action>
                ) : null}
              </div>
            </>
          )}
        </>
      )}

      {/* One tap from the list in score order, which is the order it is about. */}
      {topEight && sort === 'score' && signals.length > 0 ? <UpTheListRow list={topEight} /> : null}

      {/* The render's own words; examples have no price source, so they keep the kit's line. */}
      <SourceLine words={!examples && readAt ? `Prices: Yahoo Finance, ${allDaily(signals) ? 'read' : 'scanned'} ${scannedWords(readAt, zone)}` : undefined} />

      <Sheet open={sheetOpen} title="Filter and sort" onClose={() => setSheetOpen(false)}>
        <div className="space-y-3">
          <GroupLabel>Show only</GroupLabel>
          <Chips label="Show only" value={only} onChange={setOnly} options={ONLY} />
          <ul><SwitchRow name="Prime setups" second="Names that are prime or closing in." checked={prime} onChange={choosePrime} /></ul>
          <GroupLabel id={sortId}>Sort by</GroupLabel>
          {/* One choice, a check on the chosen line, as the render's Sort by draws it. */}
          <ChoiceList label="Sort by" labelledBy={sortId} mark="check" choices={chosenSizes.length ? [...SORT, SORT_MINE] : SORT} value={sort} onChange={setSort} />
          <Action wide onClick={() => setSheetOpen(false)}>
            Show {formatNumber(rows.length, 0)} {rows.length === 1 ? 'name' : 'names'}
          </Action>
        </div>
      </Sheet>
    </div>
  );
}
