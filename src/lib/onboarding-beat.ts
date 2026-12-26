/**
 * Saving ONE setup question answered later (`/onboarding?beat=...`). The person may already have a
 * saved setup, and the questionnaire behind a single question holds defaults, not their answers - so
 * only the answered section is written, and a book is added to, never replaced.
 */
import { accountSave } from '@/lib/account-save';
import { hasStoredAlertPrefs, resolveOnboardingAlertMode, saveAlertPrefsWithStatus } from '@/lib/alert-prefs';
import { loadDemoCarryover, saveDemoCarryover } from '@/lib/demo-carryover';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalWatchlist, saveLocalWatchlist } from '@/lib/local-watchlist';
import type { AlertPreferences, OnboardingState } from '@/lib/onboarding';
import { capitalAnswered, classifySaveResponse, heldOnDevice, holdingsToSave, noCountFailure, profileAnswered, strategyAnswered, type MoneyFigure } from '@/lib/onboarding-save';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';
import { saveDeviceProfile } from '@/lib/preferences/device';
import { syncOperatorProfile } from '@/lib/sync-onboarding';

/**
 * One setup question that can be answered on its own. Every question in setup is one (rows 514,
 * 523, 451): each can be skipped on the first run and answered later from home or Change my setup.
 */
export type Beat = 'profile' | 'markets' | 'watchlist' | 'holdings' | 'strategy' | 'capital' | 'alerts';

/**
 * Where setup stands, by the numbers a setup left half done has saved. What you own and the goal keep the numbers they
 * had when setup asked nine questions; the last screen takes one past them all. The questions that had the others wait
 * under "Finish setting up" on Home.
 */
export const OWN_AT = 7;
export const GOAL_AT = 10;
export const LAST_AT = 11;

/** The place a saved setup opens on: the one it was left at, or what you own where that question is no longer asked. */
export const placeOf = (saved: number, account: boolean): number =>
  saved === LAST_AT || saved === OWN_AT ? saved : saved === GOAL_AT ? (account ? GOAL_AT : LAST_AT) : OWN_AT;

const STEP_BEATS: Partial<Record<number, Beat>> = { 2: 'profile', 3: 'markets', 4: 'watchlist', 5: 'holdings', 6: 'strategy', 8: 'alerts' };

/**
 * The questions this run has answers to: brought from the device, or answered before setup was five screens. A part
 * answered only in part counts, so nothing the reader said is cleared.
 */
export function answeredBeats(state: OnboardingState): Beat[] {
  const beats = new Set<Beat>([...(state.have ?? []), ...state.completedSteps.flatMap((step) => STEP_BEATS[step] ?? [])]);
  if (profileAnswered(state.profile)) beats.add('profile');
  if (state.capTiers?.length) beats.add('markets');
  if (state.watchlist.length) beats.add('watchlist');
  if (state.portfolio.length) beats.add('holdings');
  if (strategyAnswered(state.strategy)) beats.add('strategy');
  // Not by its step: the AUD that Money opens on is no answer, and must not go over the account's own currency.
  if (capitalAnswered(state.capital)) beats.add('capital');
  return [...beats];
}

/** Tickers typed in the markets question, upper-cased, without ones already on the watchlist. */
export function typedMarketTickers(state: OnboardingState): string[] {
  const watched = new Set(state.watchlist.map((w) => w.symbol.toUpperCase().trim()));
  const typed = (state.marketUniverse?.customTickers ?? []).map((t) => t.toUpperCase().trim()).filter(Boolean);
  return Array.from(new Set(typed.filter((t) => !watched.has(t))));
}

interface SaveBeatOptions {
  /** No account to write to: Solo, or the signed-out demo tour. */
  localMode: boolean;
  demoTour: boolean;
  /** Holdings already added by an earlier attempt, so a retry does not add them twice. */
  added: Set<string>;
  /**
   * The Money or Alerts question was left exactly as it opened on a saved answer (or on one that
   * could not be read): nothing is written, so Continue cannot put blanks or defaults over it.
   */
  untouched?: boolean;
  /**
   * Money figures blanked on this visit. An account is told to clear them: left out, it keeps the saved
   * ones. A device needs no telling, since its whole money answer is replaced.
   */
  cleared?: MoneyFigure[];
  /** The alert choices as the question opened, to tell whether this visit moved the alert mode. */
  openedAlerts?: AlertPreferences;
  /** Told the saved status word when the account kept a muted, quiet, custom or briefs-only choice: no mode is sent to the account then. */
  onKeptAlertChoice?: (status: string) => void;
}

const upper = (symbol: string) => symbol.toUpperCase().trim();

async function post(url: string, body: unknown, duplicatePattern?: RegExp): Promise<boolean> {
  try {
    const res = await accountSave(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const answer = await res.json().catch(() => ({}));
    return classifySaveResponse({ ok: res.ok, body: answer, duplicatePattern }) !== 'failed';
  } catch {
    return false;
  }
}

async function saveToAccount(beat: Beat, state: OnboardingState, { added, cleared = [] }: SaveBeatOptions, onKept?: (status: string) => void): Promise<string[]> {
  if (beat === 'profile' || beat === 'capital' || beat === 'alerts' || beat === 'strategy') {
    const result = await syncOperatorProfile(beat === 'profile' ? state.profile : undefined, undefined, {
      capital: beat === 'capital' ? { ...state.capital, ...Object.fromEntries(cleared.map((figure) => [figure, null])) } : undefined,
      alerts: beat === 'alerts' ? state.alerts : undefined,
      strategy: beat === 'strategy' ? state.strategy : undefined,
    });
    if (beat === 'alerts' && result.ok && result.keptAlertChoice) onKept?.(result.alertStatus ?? '');
    const named = beat === 'alerts' ? 'alert preferences' : beat === 'strategy' ? 'strategy' : beat;
    return result.ok || result.demo ? [] : [`your ${named}`];
  }

  if (beat === 'markets') {
    // Company sizes go with the account; tickers typed here join the watchlist, as on the first run.
    const failed: string[] = [];
    if (state.capTiers) {
      try {
        const res = await accountSave('/api/preferences', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ capTiers: state.capTiers }),
        });
        if (!res.ok) failed.push('your company sizes');
      } catch {
        failed.push('your company sizes');
      }
    }
    const missed: string[] = [];
    for (const symbol of typedMarketTickers(state)) {
      if (!(await post('/api/watchlist', { symbol }, /already in your watchlist/i))) missed.push(symbol);
    }
    return missed.length ? [...failed, `${missed.join(', ')} on your watchlist`] : failed;
  }

  const failed: string[] = [];
  if (beat === 'watchlist') {
    for (const item of state.watchlist) {
      const ok = await post(
        '/api/watchlist',
        {
          symbol: item.symbol,
          targetPrice: item.targetBuyPrice,
          targetSignalScore: item.targetSignalScore,
          referencePrice: item.lastPrice,
          movementAlertPcts: item.alertPcts,
          notes: item.notes,
        },
        /already in your watchlist/i,
      );
      if (!ok) failed.push(upper(item.symbol));
    }
    return failed.length ? [`${failed.join(', ')} on your watchlist`] : [];
  }

  const { ready, noCount } = holdingsToSave(state.portfolio);
  for (const holding of ready) {
    const symbol = upper(holding.symbol);
    if (added.has(symbol)) continue;
    // No duplicate tolerance: the lot index also covers removed rows, so a refusal can mean the
    // holding is not in the book.
    const ok = await post('/api/portfolio', {
      symbol,
      quantity: holding.quantity,
      // A blank price is sent as no price: the account keeps the holding with no cost saved. Left
      // out, the API refused the whole row as missing a field.
      averageBuyPrice: holding.averageBuyPrice && holding.averageBuyPrice > 0 ? holding.averageBuyPrice : null,
      purchaseDate: holding.purchaseDate,
      notes: holding.notes,
    });
    if (ok) added.add(symbol);
    else failed.push(symbol);
  }
  return [...(failed.length ? [`holdings for ${failed.join(', ')}`] : []), ...noCountFailure(noCount)];
}

/** Entered rows replace the same ticker; every other row stays. Setup adds to a book, never replaces it. */
export function merged<T extends { symbol: string }>(kept: T[], entered: T[]): T[] {
  const symbols = new Set(entered.map((row) => upper(row.symbol)));
  return [...kept.filter((row) => !symbols.has(upper(row.symbol))), ...entered];
}

function saveToDevice(beat: Beat, state: OnboardingState, demoTour: boolean): string[] {
  // A row with no share count is refused. saveToAccount has already said so, except on the tour,
  // where it does not run.
  const refused: string[] = [];
  if (beat === 'holdings' && state.portfolio.length > 0) {
    // A ticker already on this device is left alone: the book has one row per ticker, so writing
    // it would replace the saved shares and price. Its row said so; it is changed in Portfolio.
    const book = loadLocalHoldings();
    const held = heldOnDevice(book);
    const { ready, noCount } = holdingsToSave(state.portfolio.filter((h) => !held.has(upper(h.symbol))));
    if (demoTour) refused.push(...noCountFailure(noCount));
    const entered = ready.map((h) => ({
      symbol: h.symbol,
      quantity: h.quantity,
      // On this device 0 is how a holding with no cost is stored (Portfolio reads it as "No cost saved").
      averageBuyPrice: h.averageBuyPrice || 0,
      purchaseDate: h.purchaseDate,
      notes: h.notes,
    }));
    if (entered.length > 0 && !saveLocalHoldings(merged(book, entered))) return ['your portfolio on this device'];
  }
  if (beat === 'markets') {
    if (state.capTiers) saveDeviceProfile({ capTiers: state.capTiers });
    const typed = typedMarketTickers(state).map((symbol) => ({ symbol }));
    if (typed.length > 0 && !saveLocalWatchlist(merged(loadLocalWatchlist(), typed))) return ['your watchlist on this device'];
  }
  if (beat === 'watchlist' && state.watchlist.length > 0) {
    const entered = state.watchlist.map((w) => ({ symbol: w.symbol, targetBuyPrice: w.targetBuyPrice, notes: w.notes }));
    if (!saveLocalWatchlist(merged(loadLocalWatchlist(), entered))) return ['your watchlist on this device'];
  }

  const summary = loadOnboardingSummary() ?? { onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0 };
  const saved = saveOnboardingSummary({
    ...summary,
    portfolioCount: loadLocalHoldings().length,
    watchlistCount: loadLocalWatchlist().length,
    ...(beat === 'profile'
      ? {
          tradedBefore: state.profile?.tradedBefore === 'no' ? ('no' as const) : ('yes' as const),
          experienceLevel: state.profile?.experienceLevel,
          riskComfort: state.profile?.riskComfort,
          profile: state.profile,
        }
      : {}),
    ...(beat === 'capital' ? { capital: state.capital } : {}),
    ...(beat === 'strategy' && state.strategy?.strategyId ? { strategy: state.strategy } : {}),
  });

  // A demo visitor's full setup, if they built one, takes this answer with it to sign-up.
  const carried = demoTour ? loadDemoCarryover() : null;
  if (carried) {
    const fields = ({
      profile: ['profile'],
      markets: ['marketUniverse', 'capTiers'],
      watchlist: ['watchlist'],
      holdings: ['portfolio'],
      strategy: ['strategy'],
      capital: ['capital'],
      alerts: ['alerts'],
    } as const)[beat];
    const update: Partial<OnboardingState> = {};
    for (const field of fields) Object.assign(update, { [field]: state[field] });
    // Answered now, so sign-up saves it and does not ask again, even where setup skipped it.
    const step = Object.keys(STEP_BEATS).map(Number).find((number) => STEP_BEATS[number] === beat);
    update.skipped = carried.skipped?.filter((left) => left !== beat);
    if (step) update.completedSteps = [...new Set([...carried.completedSteps, step])];
    saveDemoCarryover({ ...carried, ...update }, new Date().toISOString());
  }
  return saved ? refused : [...refused, 'your setup summary on this device'];
}

/** Returns what did not save, in the words shown to the user. Empty means it all landed. */
export async function saveOnboardingBeat(beat: Beat, state: OnboardingState, options: SaveBeatOptions): Promise<string[]> {
  if (options.untouched && (beat === 'capital' || beat === 'alerts')) return [];
  let kept = false;
  const failed = options.demoTour ? [] : await saveToAccount(beat, state, options, (status) => {
    kept = true;
    options.onKeptAlertChoice?.(status);
  });
  if (options.localMode) failed.push(...saveToDevice(beat, state, options.demoTour));

  if (beat === 'alerts' && state.alerts) {
    const modeOf = (alerts: AlertPreferences) =>
      resolveOnboardingAlertMode({
        localMode: options.localMode,
        strongSetupAlerts: alerts.strongSetupAlerts,
        watchlistTriggerAlerts: alerts.watchlistTriggerAlerts,
        portfolioRiskAlerts: alerts.portfolioRiskAlerts,
        dailyDigest: alerts.dailyDigest,
      });
    const mode = modeOf(state.alerts);
    // A mode already on this device (Muted from the top bar, say) stands unless this visit's choices
    // move the alerts to a different one. Solo's screen offers no choice, so it never moves it.
    const keepsSavedMode = hasStoredAlertPrefs() && modeOf(options.openedAlerts ?? state.alerts) === mode;
    // A choice the account kept is not written over, by this visit or on this device.
    if (!keepsSavedMode && !kept && !saveAlertPrefsWithStatus({ mode }) && options.localMode) failed.push('your alert preferences on this device');
  }
  return failed;
}

/**
 * Where "Change my setup" goes. Plain /onboarding sends anyone who has finished setup back home
 * (middleware), so the button needs the replay address; the page then opens on the reader's own
 * saved answers and book.
 */
export const CHANGE_SETUP_HREF = '/onboarding?replay=1';
/** Home, at the row that lists what setup did not ask. The row opens itself for whoever comes to it this way. */
export const FINISH_SETUP_ID = 'finish-setting-up';
export const FINISH_SETUP_HREF = `/#${FINISH_SETUP_ID}`;
