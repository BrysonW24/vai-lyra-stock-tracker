/**
 * Onboarding save-orchestration decisions, extracted pure so they can be tested (audit V7). The
 * onboarding handleFinish must NEVER swallow a real save failure: a 401 (a server-side cookie that
 * is no longer valid) or a 5xx has to keep the resumable checkpoint and block the "You're all set"
 * beat, or a user sees success while their book silently dropped. A demo-mode response ({demo:true})
 * is expected and never a failure; an "already in your watchlist" duplicate is a soft success.
 *
 * This is the exact classification handleFinish applies to every /api/watchlist and /api/portfolio
 * response - the highest-stakes branch in the vertical, previously inline and untested.
 */
import { formatCurrency } from '@/lib/format';
import { DEFAULT_ALERTS, DEFAULT_STRATEGY, type AlertPreferences, type CapitalContext, type OperatorProfile, type StrategySelection } from '@/lib/onboarding';

export type SaveOutcome = 'ok' | 'demo' | 'failed';

export interface SaveResponseShape {
  ok?: boolean;
  demo?: boolean;
  error?: string;
}

/**
 * Classify one onboarding save API response. `ok` is res.ok (the HTTP status class); `body` is the
 * parsed JSON (or null/{} when unparseable). A demo body never fails, even on a non-ok HTTP status.
 * A body.error matching `duplicatePattern` is a soft success. Anything that is not a genuine ok+ok
 * is a real failure - so a 401 or 5xx returns 'failed' and cannot be mistaken for a save.
 */
export function classifySaveResponse(opts: {
  ok: boolean;
  body: SaveResponseShape | null | undefined;
  duplicatePattern?: RegExp;
}): SaveOutcome {
  const body = opts.body ?? {};
  if (body.demo) return 'demo';
  if (opts.duplicatePattern && typeof body.error === 'string' && opts.duplicatePattern.test(body.error)) {
    return 'ok';
  }
  if (opts.ok && body.ok) return 'ok';
  return 'failed';
}

/** True when at least one REAL (non-demo) save failed - the flow must not advance to the success beat. */
export function shouldBlockCompletion(realFailures: readonly string[]): boolean {
  return realFailures.length > 0;
}

/*
 * Running setup again (board row 494). Someone who already has a saved setup must never have it
 * replaced by a later run's blanks: only what they answered in THIS run is written. These decide
 * what counts as answered, since the questionnaire starts every run from the same blank defaults.
 */

const given = (value: unknown) => value !== undefined && value !== null && value !== '';

/** The profile questions answered in this run, and nothing else. */
export function answeredProfile(profile: OperatorProfile | undefined): OperatorProfile {
  return Object.fromEntries(Object.entries(profile ?? {}).filter(([, value]) => given(value))) as OperatorProfile;
}

export function profileAnswered(profile: OperatorProfile | undefined): boolean {
  return Object.keys(answeredProfile(profile)).length > 0;
}

/**
 * Whether this run gave a money answer. The form fills in AUD by itself and the simulations switch
 * starts off, so neither of those alone is an answer. A cleared outcome (null) is one: it clears the
 * saved outcome, on an account and on a device.
 */
export function capitalAnswered(capital: CapitalContext | undefined): boolean {
  if (!capital) return false;
  const typed = [capital.cashAvailable, capital.monthlyContribution, capital.maxPositionSizePct, capital.defaultTradeAmount, capital.primaryOutcome];
  return typed.some(given) || capital.primaryOutcome === null || capital.simulationEnabled === true || (capital.baseCurrency ?? 'AUD') !== 'AUD';
}

/** Whether this run picked a strategy: another one than the step opens on, or a setting changed on it. */
export function strategyAnswered(strategy: StrategySelection | undefined): boolean {
  if (!strategy) return false;
  return strategy.strategyId !== DEFAULT_STRATEGY.strategyId || Object.keys(strategy.overrides ?? {}).length > 0;
}

const MONEY_FIGURES = ['cashAvailable', 'monthlyContribution', 'maxPositionSizePct', 'defaultTradeAmount'] as const;
export type MoneyFigure = (typeof MONEY_FIGURES)[number];

/** A money answer as an account is sent it. A figure left out keeps the saved one, and null clears it. */
export type CapitalToSave = Omit<CapitalContext, MoneyFigure> & { [Figure in MoneyFigure]?: number | null };

/** The figures blanked on this visit: there when the question opened (`opened`), and empty now. */
export function clearedFigures(opened: CapitalContext | undefined, now: CapitalContext | undefined): MoneyFigure[] {
  return MONEY_FIGURES.filter((key) => given(opened?.[key]) && !given(now?.[key]));
}

const FIGURE_WORDS: Record<MoneyFigure, string> = {
  cashAvailable: 'cash available',
  monthlyContribution: 'the amount added each month',
  maxPositionSizePct: 'maximum position size',
  defaultTradeAmount: 'default trade amount',
};

/** What is said when blanked figures did not clear: each one, with the figure still saved ("cash available is still A$25,000"). */
export function notCleared(figures: MoneyFigure[], saved: CapitalContext): string {
  const said = figures.map((key) => {
    const value = saved[key] ?? 0;
    return `${FIGURE_WORDS[key]} is still ${key === 'maxPositionSizePct' ? `${value}%` : formatCurrency(value, saved.baseCurrency ?? '').replace(/\.00$/, '')}`;
  });
  const list = said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0];
  return `That did not save, so ${list} - check your connection and tap Done again.`;
}

/**
 * The money answers this run gave, and nothing else: a figure typed, an outcome chosen (or cleared), the
 * simulations switch turned on, or a currency other than the AUD the form fills in by itself. The same
 * test as capitalAnswered, field by field.
 */
export function answeredCapital(capital: CapitalContext | undefined): CapitalContext {
  if (!capital) return {};
  const answered: CapitalContext = {};
  for (const key of MONEY_FIGURES) if (given(capital[key])) answered[key] = capital[key];
  // An outcome chosen, or cleared (null): the one empty value the form sends on purpose.
  if (given(capital.primaryOutcome) || capital.primaryOutcome === null) answered.primaryOutcome = capital.primaryOutcome;
  if (capital.simulationEnabled === true) answered.simulationEnabled = true;
  if ((capital.baseCurrency ?? 'AUD') !== 'AUD') answered.baseCurrency = capital.baseCurrency;
  return answered;
}

/**
 * A second run's money answer on a device, over the saved one (Lyra-comms, 21 Dec): what this run
 * answered replaces the saved value and everything else stays as saved, so a figure the reader did not
 * touch survives, as an account's save writes only the answered fields. The form's own AUD fills a
 * currency that was never saved, and never replaces one that was.
 *
 * `settled`: the run's currency has been through openMoneyOn against the saved one, so it is either that
 * one or the reader's own pick, and an AUD in it is a real one.
 */
export function mergeCapital(saved: CapitalContext | undefined, run: CapitalContext | undefined, settled = false): CapitalContext | undefined {
  if (!saved) return run;
  const answered = answeredCapital(run);
  const baseCurrency = (settled ? run?.baseCurrency : answered.baseCurrency) ?? saved.baseCurrency ?? run?.baseCurrency;
  return { ...saved, ...answered, ...(baseCurrency ? { baseCurrency } : {}) };
}

/**
 * Whether this run changed the alert choices from the ones the step opens on. Push counts only where
 * this browser has granted it: elsewhere the step switches it off by itself, which is not an answer.
 * `changed` is the reader moving the Push switch on this visit (turning it on is what grants it, so
 * the switch then matches the default and would otherwise read as untouched).
 */
export function alertsAnswered(alerts: AlertPreferences | undefined, push: { granted: boolean; changed?: boolean } = { granted: false }): boolean {
  if (!alerts) return false;
  if (push.changed) return true;
  const comparable = (value: AlertPreferences) =>
    JSON.stringify(
      Object.entries({ ...value, pushEnabled: push.granted ? value.pushEnabled : false })
        .filter(([, field]) => field !== undefined)
        .sort(([a], [b]) => a.localeCompare(b)),
    );
  return comparable(alerts) !== comparable(DEFAULT_ALERTS);
}

/** What is said about a holding row that has no share count, on the row and when a save refuses it. */
export const NO_SHARE_COUNT = 'Enter how many shares you hold, or remove this row.';

/**
 * Splits holding rows into those that can be saved and the tickers of those with no share count.
 * A share count is never made up: the save paths used to send `quantity || 1`, so a row left blank
 * became a holding of one share that nobody entered (board row 503).
 */
export function holdingsToSave<T extends { symbol: string; quantity?: number }>(rows: T[]): { ready: Array<T & { quantity: number }>; noCount: string[] } {
  const ready: Array<T & { quantity: number }> = [];
  const noCount: string[] = [];
  for (const row of rows) {
    if (typeof row.quantity === 'number' && row.quantity > 0) ready.push({ ...row, quantity: row.quantity });
    else noCount.push(row.symbol.toUpperCase().trim());
  }
  return { ready, noCount };
}

/** The words for rows a save refused for want of a share count; empty when there are none. */
export function noCountFailure(noCount: string[]): string[] {
  return noCount.length ? [`holdings for ${noCount.join(', ')} (no share count entered)`] : [];
}

/**
 * Whether this browser has granted Push. Asked while saving, so it reads only the permission and
 * never throws: a browser missing any part of Push has not granted it.
 */
export function pushIsGranted(): boolean {
  try {
    return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Notification.permission === 'granted';
  } catch {
    return false;
  }
}

const upperSymbol = (symbol: string) => symbol.toUpperCase().trim();

/**
 * The tickers the account holds now. Setup only adds to a book: a ticker already held is left alone,
 * every lot of it, and is changed in Portfolio. Null when the book could not be read; the save
 * endpoint applies the same rule, so an unread book still loses nothing.
 */
export async function loadHeldTickers(): Promise<Set<string> | null> {
  try {
    const res = await fetch('/api/portfolio', { cache: 'no-store' });
    const body = await res.json();
    if (!res.ok || !body?.ok || !Array.isArray(body.held)) return null;
    return new Set((body.held as unknown[]).map((symbol) => upperSymbol(String(symbol))));
  } catch {
    return null;
  }
}

/**
 * The tickers in a book kept on this device. A device keeps one row per ticker, so setup cannot add
 * a second lot there: a typed ticker already on the device is left alone, as on an account.
 */
export function heldOnDevice(book: ReadonlyArray<{ symbol: string }>): Set<string> {
  return new Set(book.map((holding) => upperSymbol(holding.symbol)));
}

/** The typed holdings setup may send: not a ticker already held, and not one an earlier try of this run added. */
export function holdingsToAdd<T extends { symbol: string }>(typed: T[], held: Set<string> | null, added: Set<string>): T[] {
  return typed.filter((holding) => !held?.has(upperSymbol(holding.symbol)) && !added.has(upperSymbol(holding.symbol)));
}

/** "You already hold NVDA, so it was left as it is. Change it in Portfolio." for one ticker or several. */
export function alreadyHeldNotice(symbols: string[]): string {
  const one = symbols.length === 1;
  return `You already hold ${symbols.join(', ')}, so ${one ? 'it was left as it is' : 'they were left as they are'}. Change ${one ? 'it' : 'them'} in Portfolio.`;
}

/** The same, part way through setup: Portfolio cannot be opened from there yet, and the same button goes on. */
export function heldGoOnNotice(symbols: string[]): string {
  return `You already hold ${symbols.join(', ')}, so press the button again to go on without changing ${symbols.length === 1 ? 'it' : 'them'}.`;
}

/** Names the watchlist would not take, said once before setup goes on without them. */
export function notWatchedNotice(symbols: string[]): string {
  return `Lyra could not add ${symbols.join(', ')} to your watchlist, so ${symbols.length === 1 ? 'it was' : 'they were'} left out.`;
}
