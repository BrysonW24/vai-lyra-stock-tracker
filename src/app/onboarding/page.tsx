'use client';

import { JoinSteps } from '@/components/onboarding/JoinSteps';
import { AlertsKeptNotice } from '@/components/onboarding/AlertsKeptNotice';

import { Fragment, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  createInitialOnboardingState,
  OnboardingState,
  DEFAULT_ALERTS,
  type AlertPreferences,
  type CapitalContext,
  WatchlistItem,
  calculateSetupCompleteness,
  setupQuestionStepsFor,
  resumeSetupQuestionStep,
} from '@/lib/onboarding';
import { accountSave, onDemoTour } from '@/lib/account-save';
import { hasNewAmount, openMoneyFresh, openMoneyOn, savedCurrencyOf } from '@/lib/money-currency';
import { loadSavedProfile, loadSavedSetup, type SavedAnswer } from '@/lib/saved-profile';
import { holdTimeOf } from '@/lib/hold-time';
import { getPushSupportStatus } from '@/lib/push/client';
import { syncOperatorProfile } from '@/lib/sync-onboarding';
import { saveLocalHoldings, loadLocalHoldings } from '@/lib/local-portfolio';
import { saveLocalWatchlist, loadLocalWatchlist } from '@/lib/local-watchlist';
import { hasStoredAlertPrefs, saveAlertPrefsOnDevice, saveAlertPrefsWithStatus, resolveOnboardingAlertMode, type AlertMode } from '@/lib/alert-prefs';
import {
  alertsAnswered,
  alreadyHeldNotice,
  heldGoOnNotice,
  notWatchedNotice,
  answeredProfile,
  capitalAnswered,
  classifySaveResponse,
  mergeCapital,
  holdingsToSave,
  noCountFailure,
  holdingsToAdd,
  heldOnDevice,
  loadHeldTickers,
  pushIsGranted,
  profileAnswered,
  shouldBlockCompletion,
  strategyAnswered,
  clearedFigures,
  notCleared,
} from '@/lib/onboarding-save';
import { answeredBeats, LAST_AT, merged, OWN_AT, placeOf, saveOnboardingBeat, type Beat } from '@/lib/onboarding-beat';
import { loadOnboardingSummary, markSetupAnswered, saveOnboardingSummary } from '@/lib/onboarding-summary';
import { markProductTourSeen } from '@/lib/product-tour';
import Link from 'next/link';
import { broughtByVisitor, clearOnboardingProgress, loadOnboardingProgress, saveOnboardingProgress, settleBrought } from '@/lib/onboarding-progress';
import { isSupabaseConfigured, createSupabaseBrowserClient } from '@/lib/supabase/client';
import { ChangeSetupMenu } from '@/components/onboarding/ChangeSetupMenu';
import { OnboardingShell } from '@/components/onboarding/OnboardingShell';
import { OperatorProfileForm } from '@/components/onboarding/OperatorProfileForm';
import { MarketUniverseSelector } from '@/components/onboarding/MarketUniverseSelector';
import { InterestChecklist } from '@/components/preferences/InterestChecklist';
import { loadDeviceProfile, saveDeviceProfile } from '@/lib/preferences/device';
import type { CapTier } from '@/lib/preferences/profile';
import { WatchlistBuilder } from '@/components/onboarding/WatchlistBuilder';
import { PortfolioBuilderTable } from '@/components/onboarding/PortfolioBuilderTable';
import { CapitalContextForm } from '@/components/onboarding/CapitalContextForm';
import { AlertPreferencePanel } from '@/components/onboarding/AlertPreferencePanel';
import { SetupSummaryCard } from '@/components/onboarding/SetupSummaryCard';
import { TickerConstellation } from '@/components/onboarding/TickerConstellation';
import { GlassPortfolioStack } from '@/components/onboarding/GlassPortfolioStack';
import { StrategyPicker, type StrategyValue } from '@/components/onboarding/StrategyPicker';
import { SceneSlider } from '@/components/activation/SceneSlider';
import { SetupCompleteBeat } from '@/components/activation/SetupCompleteBeat';
import { AddToHomeScreenStep } from '@/components/onboarding/AddToHomeScreenStep';
import { DemoCarryoverConfirm } from '@/components/onboarding/DemoCarryoverConfirm';
import { addDeviceLists, clearDemoCarryover, haveFromDevice, loadDemoCarryover, saveDemoCarryover, withDeviceLists } from '@/lib/demo-carryover';

/** Fire-and-forget activation beacon (closed slug set; not sent without an account, server no-ops anon). */
/**
 * Deep-linkable beats, by the name the Simple-view checklist uses. Step numbers are the
 * questionnaire's own case labels (2 Operator Profile, 4 Watchlist, 5 Holdings, 7 Capital,
 * 8 Alerts) - keep this map in step with those cases if they are ever renumbered.
 */
const BEAT_STEPS: Record<Beat, number> = {
  profile: 2,
  markets: 3,
  watchlist: 4,
  holdings: 5,
  strategy: 10,
  capital: 7,
  alerts: 8,
};

/**
 * Rows 514, 523, 451 (founder, 11 Dec): the first run is the setup questions and nothing else - no
 * reveal, no feature tour, no path picker, no explainer, no summary, no install lesson. Every real
 * question is asked up front, in this order, each with "Skip for now", and the last one lands home.
 */
const FIRST_QUESTION = 2;
const STEP_BEAT: Record<number, Beat> = { 2: 'profile', 3: 'markets', 4: 'watchlist', 5: 'holdings', 10: 'strategy', 7: 'capital', 8: 'alerts' };
/** The summary step, kept only so a checkpoint saved on it before this change can still finish. */
const OLD_SUMMARY_STEP = 9;
/** "Your money". */
const MONEY_STEP = 7;
/** How long Money waits for the saved currency before it asks for one instead. */
const CURRENCY_WAIT_MS = 5_000;

/** The question after each one, in the order the setup checklist lists them. None means home. */
const NEXT_BEAT: Partial<Record<Beat, Beat>> = { holdings: 'watchlist', watchlist: 'profile' };

/** One answer as text that ignores key order and unset fields, to tell "left as it opened" from "changed". */
const fingerprint = (answer: object | undefined) =>
  JSON.stringify(
    Object.entries(answer ?? {})
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => a.localeCompare(b)),
  );

/** What the Money or Alerts question opened on. `firstAnswer`: nothing was saved, so Continue saves what is shown. */
interface OpenedAnswer {
  beat: Beat;
  firstAnswer: boolean;
  shown: string;
  alerts?: AlertPreferences;
  /** The saved answer could not be read. Continue is refused: it would write this screen's defaults over it. */
  unread: boolean;
  /** Push is saved on, and shows off only because this browser has not granted it. Written back as saved. */
  savedPush?: boolean;
  /** The money answer it opened on, to tell an amount typed on this visit from one already saved. */
  capital?: CapitalContext;
  /** The saved currency could not be read: none is shown, and an amount typed here waits for one. */
  currencyUnread?: boolean;
}

/** What was not saved, and how to try it again. */
const notSaved = (what: string[], how: string) => `We could not save ${what.join(', ')}. Your entries are kept - check your connection and ${how}.`;

const UNREAD_SAVED = 'Could not read your saved answers. Try again.';

// The Money and Alerts questions open on the saved answer, never on blank defaults, and remember
// what they opened on so an untouched Continue writes nothing over it.
async function openOnSaved(beat: Beat, base: OnboardingState, opened: { current: OpenedAnswer | null }): Promise<OnboardingState> {
  if (beat === 'watchlist') {
    // The watchlist opens on the names already kept: this device's list, or the account's when signed in.
    let kept: WatchlistItem[] = loadLocalWatchlist().map((w) => ({ symbol: w.symbol, targetBuyPrice: w.targetBuyPrice, notes: w.notes }));
    if (isSupabaseConfigured() && !onDemoTour()) {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data, error } = supabase ? await supabase.from('watchlist_items').select('symbol, target_price').eq('is_active', true) : { data: null, error: true };
        if (!error && Array.isArray(data)) {
          kept = data.map((row: { symbol: string; target_price: number | null }) => ({ symbol: row.symbol, targetBuyPrice: row.target_price ?? undefined }));
        }
      } catch {
        /* the device copy stays */
      }
    }
    const have = new Set(base.watchlist.map((w) => w.symbol.toUpperCase()));
    return { ...base, watchlist: [...base.watchlist, ...kept.filter((w) => !have.has(w.symbol.toUpperCase()))] };
  }
  if (beat === 'markets') {
    // Company sizes open on what was saved: this device's record, or the account's when signed in.
    let sizes: CapTier[] = loadDeviceProfile().capTiers;
    if (isSupabaseConfigured() && !onDemoTour()) {
      try {
        const res = await fetch('/api/preferences', { cache: 'no-store' });
        const body = await res.json();
        if (res.ok && body?.ok && Array.isArray(body.profile?.capTiers)) sizes = body.profile.capTiers as CapTier[];
      } catch {
        /* the device copy stays */
      }
    }
    return sizes.length ? { ...base, capTiers: sizes } : base;
  }
  if (beat !== 'capital' && beat !== 'alerts' && beat !== 'strategy') return base;
  const [saved, profile] = await Promise.all([
    loadSavedSetup(onDemoTour()),
    beat === 'strategy' ? loadSavedProfile() : null,
  ]);
  // The strategy question opens on the one chosen, never on the blank starting choice.
  if (beat === 'strategy') {
    opened.current = { beat, firstAnswer: saved.strategy.state !== 'saved', shown: '', unread: saved.strategy.state === 'unknown' };
    return { ...base, profile: profile ?? base.profile, strategy: saved.strategy.state === 'saved' ? saved.strategy.value : base.strategy };
  }
  if (beat === 'capital') {
    // On the saved figures, or on what a run left unfinished here, in the saved currency. AUD is the
    // default only when there is none; when it cannot be read, no currency is shown at all.
    const currency = savedCurrencyOf(saved);
    const answer = saved.capital.state === 'saved' ? { ...base, capital: { ...saved.capital.value, baseCurrency: undefined } } : base;
    const loaded = openMoneyOn(answer, currency);
    const capital: CapitalContext = { ...loaded.capital };
    if (currency.state === 'none') capital.baseCurrency ||= 'AUD';
    opened.current = {
      beat,
      firstAnswer: saved.capital.state === 'none',
      shown: fingerprint(capital),
      capital,
      unread: saved.capital.state === 'unknown',
      currencyUnread: currency.state === 'unknown',
    };
    return { ...loaded, capital };
  }
  const alerts: AlertPreferences = { ...(saved.alerts.state === 'saved' ? saved.alerts.value : (base.alerts ?? DEFAULT_ALERTS)) };
  // The panel turns Push off when this browser has not granted it; same reason. The saved choice is
  // kept aside, so saving another switch does not write this browser's "off" over it.
  const savedPush = saved.alerts.state === 'saved' && alerts.pushEnabled && getPushSupportStatus().permission !== 'granted';
  if (alerts.pushEnabled && getPushSupportStatus().permission !== 'granted') alerts.pushEnabled = false;
  opened.current = {
    beat,
    firstAnswer: saved.alerts.state === 'none',
    shown: fingerprint(alerts),
    alerts,
    unread: saved.alerts.state === 'unknown',
    ...(savedPush ? { savedPush: true } : {}),
  };
  return { ...base, alerts };
}

/**
 * Whether this person already has a saved setup, so this is a second run of the questionnaire.
 * On a device: its setup snapshot. On an account: the "finished setup" mark, or saved answers. If
 * neither can be read this is treated as a first run, which is what it nearly always is.
 */
async function alreadySetUp(localMode: boolean): Promise<boolean> {
  if (localMode) return Boolean(loadOnboardingSummary()?.onboarded);
  try {
    const session = await createSupabaseBrowserClient()?.auth.getSession?.();
    if (session?.data.session?.user.user_metadata?.onboarded) return true;
  } catch {
    /* fall through to the saved answers */
  }
  return (await loadSavedProfile()) !== null;
}

/**
 * The saved currency the whole setup's Money step opens on. `none` on a first run, which opens on AUD.
 * An account that could not be read at all may be a second run, so it is `unknown`, and so is one that
 * takes too long: Money then asks for a currency instead of leaving the reader waiting.
 */
async function currencyForMoney(): Promise<SavedAnswer<string>> {
  const demoTour = onDemoTour();
  const read = async (): Promise<SavedAnswer<string>> => {
    const [saved, again] = await Promise.all([loadSavedSetup(demoTour), alreadySetUp(!isSupabaseConfigured() || demoTour)]);
    return again || saved.strategy.state === 'unknown' ? savedCurrencyOf(saved) : { state: 'none' };
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<SavedAnswer<string>>((resolve) => {
    timer = setTimeout(() => resolve({ state: 'unknown' }), CURRENCY_WAIT_MS);
  });
  return Promise.race([read(), late]).finally(() => clearTimeout(timer));
}

/** The answers a replayed question can change, as one string to compare. */
function answersOf(s: OnboardingState): string {
  return JSON.stringify([s.profile, s.marketUniverse, s.capTiers, s.strategy, s.capital, s.alerts, s.watchlist, s.portfolio]);
}

function logActivation(event: string, detail: { step?: number; path?: string } = {}): void {
  try {
    void accountSave('/api/activation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, ...detail }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* telemetry must never break the flow */
  }
}

/** On the tour nothing reaches an account. Say so up front, with the way to change that. */
function NotSignedInNotice() {
  return (
    <div className="rounded-cell border border-line-strong bg-panel px-3 pt-2 text-sm leading-snug text-ink-2">
      <p>You are not signed in, so these answers are saved on this device only.</p>
      <Link href="/auth/signup" className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2">
        Sign up to save them to an account
      </Link>
    </div>
  );
}

export default function OnboardingPage() {
  const router = useRouter();
  const [state, setState] = useState<OnboardingState | null>(null);
  const [currentStep, setCurrentStep] = useState<number>(FIRST_QUESTION);
  const [phase, setPhase] = useState<'questionnaire' | 'homescreen' | 'complete' | 'carryover'>('questionnaire');
  const [isSaving, setIsSaving] = useState(false);
  // Set when the save met an alert choice the reader already made and left it alone: the finish says so before Home.
  const [alertsKept, setAlertsKept] = useState<string | null>(null);
  /** Read once on mount, where the effect runs a single time. */
  const goHome = useRef(() => router.replace('/'));
  const goToNotifications = useRef(() => router.replace('/account/notifications'));
  const [hydrated, setHydrated] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** Names the watchlist turned down that the reader has been told about, so the next press goes on without them. */
  const saidLeftOut = useRef(new Set<string>());
  /**
   * Single-beat mode: the user came from the Simple-view setup checklist to answer ONE
   * thing, not to replay the whole flow (founder brief 2026-09-09 - stop front-loading;
   * offer the beats "once they've had a look around"). Saves that beat, moves to the next
   * checklist question, and returns home after the last one.
   */
  const [singleBeat, setSingleBeat] = useState<Beat | null>(null);
  /** `?replay=1` ("Change my setup"): pick one answer to change, never the whole flow from blanks. */
  const [changing, setChanging] = useState(false);
  /** Opened from "Change my setup": the visit ends after this one question instead of moving on to the next. */
  const onlyThisBeat = useRef(false);
  // What the question opened on, so leaving with changes not yet saved asks once (row 424).
  const openedAnswers = useRef<string | null>(null);
  const opened = useRef<OpenedAnswer | null>(null);
  /** The saved Money or Alerts answer could not be read, so this visit can save nothing until it is. */
  const [unreadSaved, setUnreadSaved] = useState(false);
  /** Counts reads of the saved answer, so the question is drawn afresh on what a retry found. */
  const [readAttempt, setReadAttempt] = useState(0);
  const [rereading, setRereading] = useState(false);
  const retryButton = useRef<HTMLButtonElement | null>(null);
  /** Whether the reader moved the Push switch on this visit. */
  const pushTouched = useRef(false);
  /** The saved currency the whole setup's Money step opened on; null while it is read. */
  const [moneyCurrency, setMoneyCurrency] = useState<SavedAnswer<string> | null>(null);

  const addedHoldings = useRef(new Set<string>());
  /**
   * The tickers the account already holds; null until read, or when it cannot be. The whole setup
   * only adds to a book: a held ticker is left alone and its row says so.
   */
  const [heldTickers, setHeldTickers] = useState<Set<string> | null>(null);
  /** The book is kept on this device (Solo, or the demo tour): one row per ticker, so no second lot. */
  const [bookOnDevice, setBookOnDevice] = useState(false);
  /** The reader moved the Push switch on this visit, on a browser that has granted Push. */
  const pushChanged = useRef(false);

  // Read once which tickers the account already holds, so the holdings step can say so beside one.
  // Leaving a replayed question with a change not yet saved asks once whether to keep it.
  useEffect(() => {
    if (!singleBeat || !state) return;
    const dirty = openedAnswers.current !== null && openedAnswers.current !== answersOf(state);
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (openedAnswers.current === null) return; // saved: nothing to keep
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [singleBeat, state]);

  useEffect(() => {
    const demoTour = typeof document !== 'undefined' && /(?:^|;\s*)lyra_demo=1(?:;|$)/.test(document.cookie);
    if (!isSupabaseConfigured() || demoTour) {
      // On a device the book is read where it lives. Setup leaves a ticker already in it alone.
      setBookOnDevice(true);
      setHeldTickers(heldOnDevice(loadLocalHoldings()));
      return;
    }
    let live = true;
    void loadHeldTickers().then((held) => {
      if (live && held) setHeldTickers((known) => new Set([...(known ?? []), ...held]));
    });
    return () => {
      live = false;
    };
  }, []);

  /** Counts openings: a setup that came along with a new account is settled first, then the page opens on it. */
  const [opening, setOpening] = useState(0);

  // Mount: resume from a saved checkpoint if one exists (so a returning user picks up where they
  // left off), otherwise start a fresh setup. Done in an effect (client-only) to avoid an SSR/
  // hydration mismatch from reading localStorage.
  useEffect(() => {
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    // ?fresh=1 (the /api/demo reset switch) replays the journey from the very first beat:
    // drop the resume checkpoint so the reveal plays again instead of resuming mid-flow.
    if (params?.get('fresh') === '1') {
      clearOnboardingProgress();
    }
    // ?replay=1 is "Change my setup". The questionnaire starts from blank defaults, and finishing
    // it writes those over a saved book and saved answers - so a returning reader gets the list of
    // single questions instead, each of which saves only its own answer.
    if (params?.get('replay') === '1' && !params.get('beat')) {
      markProductTourSeen();
      setChanging(true);
      setHydrated(true);
      return;
    }
    // ?beat=homescreen deep-links straight to the Add-to-Home-Screen beat - for reviewing,
    // demos and screenshots without replaying the questionnaire. Preview-only: its onDone just
    // advances homescreen -> complete and clears the checkpoint; it does NOT run handleFinish, so
    // no cloud save or onboarded metadata is written (a configured deploy re-gates back to /onboarding).
    if (params?.get('beat') === 'homescreen') {
      setState(createInitialOnboardingState('full_setup'));
      setPhase('homescreen');
      setHydrated(true);
      return;
    }
    // Checklist deep-links: ?beat=profile|watchlist|holdings jump straight to that beat,
    // carrying any saved answers so the user never re-enters what they already gave.
    const beat = params?.get('beat');
    const beatStep = beat ? BEAT_STEPS[beat as Beat] : undefined;
    if (beatStep !== undefined) {
      // Old Solo links can still name Alerts, but there is no delivery question to answer here.
      if (beat === 'alerts' && !isSupabaseConfigured()) {
        goToNotifications.current();
        return;
      }
      const resumed = loadOnboardingProgress();
      const base = resumed?.state ?? createInitialOnboardingState('full_setup');
      const show = (loaded: OnboardingState) => {
        setState(loaded);
        openedAnswers.current = answersOf(loaded);
        setCurrentStep(beatStep);
        setPhase('questionnaire');
        setSingleBeat(beat as Beat);
        setHydrated(true);
      };
      onlyThisBeat.current = params?.get('only') === '1';
      // The profile question opens on the saved answers, so Next cannot replace them unseen.
      if (beat === 'profile') {
        void loadSavedProfile().then((saved) => show(saved ? { ...base, profile: saved } : base));
      } else {
        void openOnSaved(beat as Beat, base, opened).then((loaded) => {
          setUnreadSaved(Boolean(opened.current?.unread));
          show(loaded);
        });
      }
      return;
    }

    if (opening === 0 && broughtByVisitor()) {
      let live = true;
      void settleBrought().then(() => live && setOpening(1));
      return () => {
        live = false;
      };
    }
    const saved = loadOnboardingProgress();
    const carried = isSupabaseConfigured() ? loadDemoCarryover() : null;
    // On an account the holdings kept on this device come along. On Look around they stay where they are.
    const onAccount = isSupabaseConfigured() && !onDemoTour();
    if (saved) {
      // A checkpoint saved before the questions-only first run: the tour and the welcome open on the
      // first question, the trade-snapshot explainer on the question after it, and a finished setup
      // waiting on the install lesson goes home.
      const finishedPhase = saved.phase === 'homescreen' || saved.phase === 'complete';
      // Row 595: on a device whose setup is not marked done, that old checkpoint is not a finished
      // setup - going home left "Set up my console" with nowhere to go. It opens the questions.
      if (finishedPhase && (isSupabaseConfigured() || loadOnboardingSummary()?.onboarded)) {
        clearOnboardingProgress();
        goHome.current();
        return;
      }
      if (finishedPhase) clearOnboardingProgress();
      const steps = setupQuestionStepsFor(saved.state.path, saved.state.profile?.tradedBefore === 'no', !isSupabaseConfigured());
      const step = finishedPhase ? steps[0] : saved.currentStep === OLD_SUMMARY_STEP ? OLD_SUMMARY_STEP : resumeSetupQuestionStep(saved.currentStep, steps);
      const answers = onAccount ? addDeviceLists(saved.state) : saved.state;
      const left = saved.state.firstQuestion;
      if (left === undefined) {
        setState(answers);
        setCurrentStep(step);
      } else {
        // Setup is what you own, the goal and your line now. One left at another question opens on what you own with its
        // answers kept, and so does one that came along to a new account, which has not saved those holdings yet.
        setState({ ...answers, firstQuestion: saved.phase === 'brought' ? OWN_AT : placeOf(left, onAccount) });
        setCurrentStep(BEAT_STEPS.holdings);
      }
      setPhase('questionnaire');
    } else if (carried) {
      // Post-signup demo carryover: the visitor built a FULL setup in the read-only demo tour.
      // Rehydrate all of it and fast-path - skip the reveal + primer they already saw and land on
      // a one-tap "save your demo setup to your account" confirmation, instead of replaying the
      // whole questionnaire from scratch.
      // Its amounts were typed beside its own currency, which they keep whatever the account holds.
      const setup = onAccount ? withDeviceLists(carried) : carried;
      setState(setup.capital ? openMoneyFresh(setup) : setup);
      setPhase('carryover');
      logActivation('demo_carryover_resumed');
    } else {
      // A visitor who kept holdings or names without running setup: they are in the lists, so finishing saves them.
      // look-around-v3.html, frame 8: what came from the device is not asked for again.
      const blank = createInitialOnboardingState('full_setup');
      const fresh = onAccount ? haveFromDevice(addDeviceLists(blank)) : blank;
      if (!onAccount) {
        const localHoldings = loadLocalHoldings();
        if (localHoldings.length > 0) {
          fresh.portfolio = localHoldings.map((holding) => ({
            symbol: holding.symbol,
            quantity: holding.quantity,
            averageBuyPrice: holding.averageBuyPrice,
            brokerageFee: holding.brokerageFee,
            purchaseDate: holding.purchaseDate,
            notes: holding.notes,
          }));
        }
        const localWatch = isSupabaseConfigured() ? loadLocalWatchlist() : [];
        if (localWatch.length > 0) {
          fresh.watchlist = localWatch.map((item) => ({
            symbol: item.symbol,
            targetBuyPrice: item.targetBuyPrice,
            targetSignalScore: item.targetSignalScore,
            notes: item.notes,
          }));
        }
      }
      fresh.firstQuestion = OWN_AT;
      setState(fresh);
      setCurrentStep(BEAT_STEPS.holdings);
      logActivation('onboarding_started');
    }
    setHydrated(true);
  }, [opening]);

  // Money opens on the currency already saved, or on AUD where none is, so an amount is typed beside the
  // one it is kept in. Read each time the step opens. The form waits for it, so the run holds the currency
  // on screen before anything can be typed.
  const onMoneyStep = hydrated && !singleBeat && currentStep === MONEY_STEP;
  useEffect(() => {
    if (!onMoneyStep) return;
    let live = true;
    void currencyForMoney().then((saved) => {
      if (!live) return;
      setState((now) => now && (saved.state === 'none' ? openMoneyFresh(now) : openMoneyOn(now, saved)));
      setMoneyCurrency(saved);
    });
    return () => {
      live = false;
      setMoneyCurrency(null);
    };
  }, [onMoneyStep]);

  // Checkpoint progress on every change so it's resumable; cleared on completion. The 'carryover'
  // fast-path is deliberately NOT checkpointed - its source of truth is the demo-carryover snapshot
  // (which drives the branch on mount), so persisting it to the resume checkpoint would be redundant
  // and could resurrect the confirm screen after the user has moved into the questionnaire.
  useEffect(() => {
    if (hydrated && state && phase !== 'complete' && phase !== 'carryover') {
      saveOnboardingProgress({ state, currentStep, phase, savedAt: new Date().toISOString() });
    }
  }, [hydrated, state, currentStep, phase]);

  if (alertsKept !== null) return <AlertsKeptNotice status={alertsKept} onDone={() => router.replace('/')} />;

  if (hydrated && changing) {
    return <ChangeSetupMenu soloMode={!isSupabaseConfigured()} />;
  }
  if (!hydrated || !state) {
    return null;
  }

  if (phase === 'homescreen') {
    // Preview only (?beat=homescreen): the first run no longer ends here. Final beat: put Lyra on the Home Screen (functional on iPhone - push alerts need it).
    // Clears the checkpoint on the way out so a later visit starts clean.
    return (
      <AddToHomeScreenStep
        onDone={() => {
          clearOnboardingProgress();
          setPhase('complete');
        }}
      />
    );
  }
  if (phase === 'complete') {
    return <SetupCompleteBeat />;
  }

  // Disqualifier: a user who has never traded skips the portfolio (5) and
  // trade-snapshot (6) steps, since they have no holdings to enter.
  const neverTraded = state.profile?.tradedBefore === 'no';
  const effectiveSteps = [
    ...setupQuestionStepsFor(state.path, neverTraded, !isSupabaseConfigured()),
    ...(currentStep === OLD_SUMMARY_STEP ? [OLD_SUMMARY_STEP] : []),
  ];

  const stepIndex = effectiveSteps.indexOf(currentStep);
  const totalStepsInPath = effectiveSteps.length;


  // Nothing is known of the saved answer, so what is on screen is this page's defaults: saving one
  // changed switch would write every default over the saved row. Continue points at "Try again".
  const refusedUnread = () => {
    if (!singleBeat || opened.current?.beat !== singleBeat || !opened.current.unread) return false;
    retryButton.current?.focus();
    retryButton.current?.scrollIntoView?.({ block: 'center' });
    return true;
  };

  const handleNext = () => {
    if (refusedUnread()) return;
    // Position-based within the effective (possibly disqualifier-trimmed) step list.
    const idx = effectiveSteps.indexOf(currentStep);
    const next = idx >= 0 ? effectiveSteps[idx + 1] ?? null : null;

    setState({ ...state, completedSteps: Array.from(new Set([...state.completedSteps, currentStep])) });
    logActivation('step_completed', { step: currentStep, path: state.path });
    // One beat, one answer, straight back to the app - never roll on into the rest of the
    // questionnaire the user deliberately deferred.
    if (singleBeat) {
      void handleFinish();
      return;
    }
    if (next !== null) {
      setCurrentStep(next);
      return;
    }
    // The last question: save and go home. No summary screen in between.
    void handleFinish();
  };

  /**
   * "Skip for now": this question's answer goes back to blank, is not saved, and is listed on home
   * under "Make Lyra yours" (and in Change my setup) until it is answered. The last one lands home.
   */
  /** The state with these questions' answers back to blank and listed as skipped. */
  const skipBeats = (beats: Beat[]): OnboardingState => {
    const blank = createInitialOnboardingState(state.path);
    const cleared: Record<Beat, Partial<OnboardingState>> = {
      profile: { profile: blank.profile },
      markets: { marketUniverse: blank.marketUniverse, capTiers: undefined },
      watchlist: { watchlist: [] },
      holdings: { portfolio: [] },
      strategy: { strategy: blank.strategy },
      capital: { capital: undefined },
      alerts: { alerts: blank.alerts },
    };
    return {
      ...beats.reduce((next, beat) => ({ ...next, ...cleared[beat] }), state),
      completedSteps: state.completedSteps.filter((step) => !beats.includes(STEP_BEAT[step] as Beat)),
      skipped: Array.from(new Set([...(state.skipped ?? []), ...beats])),
    };
  };

  const handleSkip = () => {
    const beat = STEP_BEAT[currentStep];
    if (!beat || isSaving) return;
    const skippedState = skipBeats([beat]);
    setState(skippedState);
    logActivation('step_skipped', { step: currentStep, path: state.path });
    // Skipping the experience question leaves "never traded" unknown, so every later question stays.
    const steps = setupQuestionStepsFor(skippedState.path, skippedState.profile?.tradedBefore === 'no', !isSupabaseConfigured());
    const next = steps[steps.indexOf(currentStep) + 1];
    if (next !== undefined) {
      setCurrentStep(next);
      return;
    }
    void handleFinish(skippedState);
  };

  /** "Skip setup": leave now. This question and every unanswered one after it wait on home. */
  const handleSkipSetup = () => {
    if (isSaving) return;
    const steps = setupQuestionStepsFor(state.path, state.profile?.tradedBefore === 'no', !isSupabaseConfigured());
    const left = steps.slice(steps.indexOf(currentStep)).filter((step) => step === currentStep || !state.completedSteps.includes(step));
    const skippedState = skipBeats(left.flatMap((step) => STEP_BEAT[step] ?? []));
    setState(skippedState);
    logActivation('step_skipped', { step: currentStep, path: state.path });
    void handleFinish(skippedState);
  };

  const handleBack = () => {
    // A question opened on its own has no earlier step to go back to.
    if (singleBeat) {
      router.replace('/');
      return;
    }
    const idx = effectiveSteps.indexOf(currentStep);
    const prevStep = idx > 0 ? effectiveSteps[idx - 1] : null;
    if (prevStep !== null) {
      setCurrentStep(prevStep);
    } else {
      // First step: go back to the landing page we came from.
      router.push('/welcome');
    }
  };

  const markOnboarded = async (demoTour: boolean, again = 'Continue'): Promise<boolean> => {
    if (!isSupabaseConfigured() || demoTour) return true;
    let markError: string | null = null;
    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) markError = 'no client';
      else markError = (await supabase.auth.updateUser({ data: { onboarded: true } })).error?.message ?? null;
    } catch (error) {
      markError = error instanceof Error ? error.message : String(error);
    }
    if (markError) {
      console.warn('Failed to mark account onboarded:', markError);
      setSaveError(`Your setup saved, but we could not mark it complete. Tap ${again} to retry.`);
      return false;
    }
    return true;
  };

  const stampDeviceOnboarded = () => {
    document.cookie = 'lyra_onboarded=1; path=/; max-age=31536000; samesite=lax';
    document.cookie = 'lyra_demo_toured=1; path=/; max-age=31536000; samesite=lax';
  };

  // One deferred question: save that answer only, then on to the next question, or home after the
  // last one - no Add-to-Home-Screen lesson, no success interstitial.
  const finishBeat = async (beat: Beat, demoTour: boolean, localMode: boolean) => {
    const was = opened.current?.beat === beat ? opened.current : null;
    if (refusedUnread()) return;
    const shownNow = beat === 'capital' ? fingerprint(state.capital) : beat === 'alerts' ? fingerprint(state.alerts) : '';
    let toSave = state;
    if (beat === 'alerts' && state.alerts && was?.savedPush && !pushTouched.current) {
      toSave = { ...state, alerts: { ...state.alerts, pushEnabled: true } };
    }
    const kept: { word: string | null } = { word: null };
    const cleared = beat === 'capital' ? clearedFigures(was?.capital, state.capital) : [];
    const failed = await saveOnboardingBeat(beat, toSave, {
      cleared,
      onKeptAlertChoice: (status) => { kept.word = status; },
      localMode,
      demoTour,
      added: addedHoldings.current,
      untouched: Boolean(was && !was.firstAnswer && was.shown === shownNow),
      openedAlerts: was?.alerts,
    });
    if (shouldBlockCompletion(failed)) {
      // A figure that is still saved is named, with what is saved, so a blank box never says it has gone.
      // The box stays blank: it is on the screen before this one, so a second Done sends the clear again.
      // Asked again first: an account clears its figures before it saves the currency.
      const after = cleared.length > 0 ? (await loadSavedSetup(demoTour)).capital : null;
      const still = after?.state === 'none' ? [] : cleared.filter((figure) => after?.state !== 'saved' || after.value[figure] != null);
      if (was?.capital && still.length > 0) {
        setSaveError(notCleared(still, was.capital));
        return;
      }
      setSaveError(`We could not save ${failed.join(', ')}. Your entries are kept - check your connection and tap Continue to retry.`);
      return;
    }
    if (!(await markOnboarded(demoTour))) return;
    if (localMode) stampDeviceOnboarded();
    clearOnboardingProgress();
    openedAnswers.current = null;
    markSetupAnswered(beat);
    logActivation('beat_completed', { step: currentStep });
    const next = onlyThisBeat.current ? undefined : NEXT_BEAT[beat];
    if (kept.word !== null) {
      setAlertsKept(kept.word);
      return;
    }
    if (!next) {
      router.replace('/');
      return;
    }
    // The profile question opens on the saved answers, as it does when deep-linked.
    if (next === 'profile') {
      const saved = await loadSavedProfile();
      if (saved) setState((current) => current && { ...current, profile: saved });
    }
    window.history.replaceState(null, '', `/onboarding?beat=${next}`);
    setSingleBeat(next);
    setCurrentStep(BEAT_STEPS[next]);
  };

  // Reads the saved answer again after a failed read. What the reader typed stays only if the read
  // fails again; once it works the question opens on the saved answer, as it would have.
  const retryRead = async () => {
    if (!singleBeat || !state || rereading) return;
    setRereading(true);
    try {
      const loaded = await openOnSaved(singleBeat, state, opened);
      pushTouched.current = false;
      setUnreadSaved(Boolean(opened.current?.unread));
      setState(loaded);
      setReadAttempt((attempt) => attempt + 1);
    } finally {
      setRereading(false);
    }
  };

  /**
   * Adds these holdings to the book, an account's or this device's. A name already held is left alone and named back.
   * `failures` says what was not saved, in the words shown to the reader.
   */
  const addToBook = async (portfolio: OnboardingState['portfolio'], demoTour: boolean, localMode: boolean) => {
    const failures: string[] = [];
    let leftAlone: string[] = [];
    // Submit the typed holdings. The endpoint only adds: it never drops a holding that was not
    // typed here and never changes one already held. An empty list is not sent at all.
    // Skipped on the session-less demo tour (would 401); saveLocalHoldings below is its truth.
    // A ticker already held is not sent: setup only adds, and the endpoint leaves a held ticker
    // alone as well, naming it back when this page did not know it was held.
    const notHeld = holdingsToAdd(portfolio, heldTickers, addedHoldings.current);
    // A row with no share count is not saved and is named, never saved as one share.
    const { ready: readyHoldings, noCount } = holdingsToSave(notHeld);
    failures.push(...noCountFailure(noCount));
    if (readyHoldings.length > 0 && !demoTour) {
      try {
        const res = await accountSave('/api/portfolio', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            holdings: readyHoldings.map(h => ({
              symbol: h.symbol,
              quantity: h.quantity,
              // A blank price is sent as no price, never as 0: the account keeps the holding with
              // no cost saved. (It used to send 0, which the API refused as a free position.)
              averageBuyPrice: h.averageBuyPrice && h.averageBuyPrice > 0 ? h.averageBuyPrice : null,
              brokerageFee: h.brokerageFee,
              purchaseDate: h.purchaseDate,
              notes: h.notes,
            })),
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (classifySaveResponse({ ok: res.ok, body }) === 'failed') {
          console.error('Failed to save holdings:', body?.error || `HTTP ${res.status}`);
          failures.push('your portfolio holdings');
        } else {
          for (const symbol of Array.isArray(body.added) ? (body.added as string[]) : []) addedHoldings.current.add(symbol.toUpperCase().trim());
          if (Array.isArray(body.alreadyHeld) && body.alreadyHeld.length > 0) {
            leftAlone = (body.alreadyHeld as string[]).map((symbol) => symbol.toUpperCase().trim());
            setHeldTickers((known) => new Set([...(known ?? []), ...leftAlone]));
          }
          if (Array.isArray(body.skipped) && body.skipped.length > 0) {
            // The server saved the rest; these never landed, so say which.
            failures.push(`holdings for ${body.skipped.join(', ')} (check the ticker, quantity and price)`);
          }
        }
      } catch (error) {
        console.error('Failed to save holdings:', error);
        failures.push('your portfolio holdings');
      }
    }

    // Demo mode has no DB, so /api/portfolio above no-ops. Persist the entered holdings
    // locally so the command centre surfaces the user's real book, not the demo one.
    // They are ADDED to the book on this device (a ticker already on it is left alone); nothing
    // typed means nothing written. This used to write the questionnaire's list as the whole book,
    // so finishing with nothing typed emptied a saved book.
    const typedHoldings = readyHoldings.map((holding) => ({
      symbol: holding.symbol,
      quantity: holding.quantity,
      // On this device 0 is how a holding with no cost is stored (Portfolio reads it as "No cost saved").
      averageBuyPrice: holding.averageBuyPrice || 0,
      purchaseDate: holding.purchaseDate,
      notes: holding.notes,
    }));
    if (localMode && typedHoldings.length > 0) {
      // Read again at the moment of saving: a ticker put on this device since the step was drawn
      // (another tab) is left alone too, and named before finishing like one on an account.
      const book = loadLocalHoldings();
      const onDevice = heldOnDevice(book);
      const fresh = typedHoldings.filter((holding) => !onDevice.has(holding.symbol.toUpperCase().trim()));
      const kept = typedHoldings.filter((holding) => onDevice.has(holding.symbol.toUpperCase().trim())).map((holding) => holding.symbol.toUpperCase().trim());
      if (kept.length > 0) {
        leftAlone = [...leftAlone, ...kept];
        setHeldTickers((known) => new Set([...(known ?? []), ...kept]));
      }
      if (fresh.length > 0) {
        if (saveLocalHoldings(merged(book, fresh))) for (const holding of fresh) addedHoldings.current.add(holding.symbol.toUpperCase().trim());
        else failures.push('your portfolio on this device');
      }
    }
    return { failures, leftAlone };
  };

  /** "These are mine": the holdings are saved there and then, so the last screen shows what is really in the book. */
  const saveHoldings = async (portfolio: OnboardingState['portfolio']): Promise<boolean> => {
    if (isSaving) return false;
    setIsSaving(true);
    setSaveError(null);
    try {
      const demoTour = onDemoTour();
      const { failures, leftAlone } = await addToBook(portfolio, demoTour, !isSupabaseConfigured() || demoTour);
      if (failures.length > 0) setSaveError(notSaved(failures, 'try again'));
      else if (leftAlone.length > 0) setSaveError(heldGoOnNotice(leftAlone));
      return failures.length === 0 && leftAlone.length === 0;
    } finally {
      setIsSaving(false);
    }
  };

  const onScreen = state;
  /**
   * `given`: the answers as they stand after a skip, which this render's state does not hold yet. `to` is where the reader
   * goes once everything is saved, and `then` runs just before that.
   */
  const handleFinish = async (given?: OnboardingState, to = '/', then?: () => void) => {
    const run = given ?? onScreen;
    // The button a failed save is tried again with.
    const onLast = run.firstQuestion === LAST_AT && phase === 'questionnaire';
    const again = phase === 'carryover' ? 'Save to my account' : onLast ? 'Open Home' : 'Continue';
    if (isSaving) return;
    setIsSaving(true);
    setSaveError(null);

    // Demo tour on a CONFIGURED deploy: the visitor has the lyra_demo cookie but NO session, so
    // every cloud save would 401 - which used to block Finish forever with a retry error. The
    // demo tour skips cloud writes entirely (the local persistence below is the demo's truth)
    // and completes like the unconfigured demo does. A signed-in user never carries this cookie
    // through onboarding, so live saves are unaffected.
    const demoTour = onDemoTour();
    const localMode = !isSupabaseConfigured() || demoTour;

    if (singleBeat) {
      try {
        await finishBeat(singleBeat, demoTour, localMode);
      } finally {
        setIsSaving(false);
      }
      return;
    }

    // Collect REAL (non-demo) save failures. A 401 (server-side cookie not valid) or a 5xx must
    // NOT be swallowed - if any real failure lands we keep the resumable checkpoint and let the
    // user retry, instead of showing "You're all set" while their book silently dropped. Demo-mode
    // ({demo:true}) responses are expected and never count as failures.
    const realFailures: string[] = [];

    // The last screen has no list of names to change, so one the server turns down there is said once and then left
    // out. A failed read, a lost sign-in or a server fault still stops the finish, as anywhere else.
    const turnedDown: string[] = [];

    // Post one watchlist item; returns 'ok' | 'demo' | 'failed'. Demo never blocks completion.
    const postWatchlist = async (item: WatchlistItem): Promise<'ok' | 'demo' | 'failed'> => {
      if (demoTour) return 'demo'; // session-less tour: the local watchlist below is the truth
      try {
        const res = await accountSave('/api/watchlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: item.symbol,
            targetPrice: item.targetBuyPrice,
            targetSignalScore: item.targetSignalScore,
            referencePrice: item.lastPrice,
            movementAlertPcts: item.alertPcts,
            notes: item.notes,
          }),
        });
        const body = await res.json().catch(() => ({}));
        const outcome = classifySaveResponse({ ok: res.ok, body, duplicatePattern: /already in your watchlist/i });
        if (outcome === 'failed') {
          console.error(`Failed to add ${item.symbol} to watchlist:`, body?.error || `HTTP ${res.status}`);
          if (onLast && res.status === 400) {
            turnedDown.push(item.symbol);
            return 'ok';
          }
        }
        return outcome;
      } catch (error) {
        console.error(`Failed to add ${item.symbol} to watchlist:`, error);
        return 'failed';
      }
    };

    try {
      // Running setup AGAIN (board row 494): someone who already has a saved setup keeps it. Only what
      // they answered in this run is written, never this run's blank defaults, and a book is added to.
      const returning = await alreadySetUp(localMode);
      // A skipped question writes nothing: no blank and no default goes over what is saved.
      const skipped = new Set<Beat>(run.skipped ?? []);
      // An amount with no currency beside it is not saved: Money asks which one it is in.
      if (!skipped.has('capital') && hasNewAmount(run.capital) && !run.capital?.baseCurrency) {
        setPhase('questionnaire');
        setCurrentStep(MONEY_STEP);
        setSaveError('Choose the currency your amounts are in.');
        return;
      }
      // A first run left at a later step before Money kept its currency: kept now, since a save that stops
      // half way makes the next try read as a second run.
      if (!returning && run.capital && run.openedCurrency === undefined) setState((now) => now && { ...now, openedCurrency: 'AUD' });
      const savedCurrency: SavedAnswer<string> = returning && run.capital ? savedCurrencyOf(await loadSavedSetup(demoTour)) : { state: 'none' };
      const state = openMoneyOn(run, savedCurrency);
      // The currency goes with the money answer only when it differs from the saved one.
      const currencySaved = savedCurrency.state === 'saved' && state.capital?.baseCurrency === savedCurrency.value;
      const money = currencySaved ? { ...state.capital, baseCurrency: undefined } : state.capital;
      const currencyChanged = savedCurrency.state !== 'none' && Boolean(money?.baseCurrency);
      const keepProfile = (returning && !profileAnswered(state.profile)) || skipped.has('profile');
      const keepCapital = (returning && !currencyChanged && !capitalAnswered(money)) || skipped.has('capital');
      const pushGranted = pushIsGranted();
      // Solo never asked the Alerts question. Keep any earlier device preference untouched.
      const keepAlerts = !isSupabaseConfigured() || (returning && !alertsAnswered(state.alerts, { granted: pushGranted, changed: pushChanged.current })) || skipped.has('alerts');
      const profileToSave = keepProfile ? undefined : returning ? answeredProfile(state.profile) : state.profile;
      const capitalToSave = keepCapital ? undefined : money;
      // On a browser that has not granted Push the step shows it off by itself. A second run sends the
      // other choices without it, so that "off" is never written over a saved "on".
      const alertsToSave = keepAlerts
        ? undefined
        : state.alerts && ((state.firstQuestion !== undefined && !state.alerts.pushEnabled) ||
          (returning && !pushGranted && !pushChanged.current))
          ? ({ ...state.alerts, pushEnabled: undefined } as unknown as AlertPreferences)
          : state.alerts;
      const strategyToSave = (returning && !strategyAnswered(state.strategy)) || skipped.has('strategy') ? undefined : state.strategy;

      // True when the account already holds a muted, quiet, custom or briefs-only choice that this save left as it was.
      let keptAlertChoice = false;
      let keptWord = '';
      // Sync operator profile + capital + strategy + alerts so AI can ground on user constraints.
      if (isSupabaseConfigured() && !demoTour && state.profile && (profileToSave || capitalToSave || alertsToSave || strategyToSave)) {
        const completeness = calculateSetupCompleteness(state);
        // A second run starts from blanks, so its completeness figure would lower the saved one.
        const result = await syncOperatorProfile(profileToSave, returning ? undefined : completeness.percentage, {
          capital: capitalToSave,
          alerts: alertsToSave,
          firstAlerts: state.firstQuestion !== undefined && alertsToSave ? true : undefined,
          strategy: strategyToSave,
        });
        if (result.ok && result.keptAlertChoice) { keptAlertChoice = true; keptWord = result.alertStatus ?? ''; }
        if (!result.ok && !result.demo) {
          console.error('[onboarding] profile/capital/alerts did not save to the cloud:', result.error);
          realFailures.push('your profile and preferences');
        }
      }

      // Submit watchlist items, capturing each HTTP result so a 401 is not swallowed.
      let watchlistFailures = 0;
      for (const item of state.watchlist) {
        const outcome = await postWatchlist(item);
        if (outcome === 'failed') watchlistFailures += 1;
      }
      if (watchlistFailures > 0) {
        realFailures.push(`${watchlistFailures} watchlist ${watchlistFailures === 1 ? 'ticker' : 'tickers'}`);
      }

      // Persist the tickers the user TYPED in the market-universe step. These were collected but
      // never saved anywhere - convert them into watchlist inserts (deduped against tickers already
      // in the watchlist) using the same endpoint above so they are not silently lost.
      // NOTE: selectedCategories are intentionally NOT wired to a radar filter yet (deferred).
      const alreadyWatched = new Set(state.watchlist.map((w) => w.symbol.toUpperCase().trim()));
      const customTickers = (state.marketUniverse?.customTickers ?? [])
        .map((t) => t.toUpperCase().trim())
        .filter(Boolean)
        .filter((t) => !alreadyWatched.has(t));
      const dedupedCustomTickers = Array.from(new Set(customTickers));
      let customFailures = 0;
      for (const symbol of dedupedCustomTickers) {
        const outcome = await postWatchlist({ symbol });
        if (outcome === 'failed') customFailures += 1;
      }
      if (customFailures > 0) {
        realFailures.push(`${customFailures} typed ${customFailures === 1 ? 'ticker' : 'tickers'}`);
      }

      const book = await addToBook(state.portfolio, demoTour, localMode);
      realFailures.push(...book.failures);
      const { leftAlone } = book;

      // Same demo fallback for the watchlist (including typed universe tickers) - without
      // this, /api/watchlist answered {demo:true} and DROPPED every item while the banner
      // showed "Watchlist done". Live mode ignores it: the DB rows above are the truth.
      // Added to the saved list in the same way, for the same reason.
      // Setup never asks for a score trigger, so one already set on this device for the same name is kept:
      // the row written here replaces the device's row.
      const scoreOnDevice = new Map(loadLocalWatchlist().map((item) => [item.symbol.toUpperCase().trim(), item.targetSignalScore]));
      const typedWatchlist = [
        ...state.watchlist.map((item) => ({
          symbol: item.symbol,
          targetBuyPrice: item.targetBuyPrice,
          targetSignalScore: item.targetSignalScore ?? scoreOnDevice.get(item.symbol.toUpperCase().trim()),
          notes: item.notes,
        })),
        ...dedupedCustomTickers.map((symbol) => ({ symbol, targetSignalScore: scoreOnDevice.get(symbol.toUpperCase().trim()) })),
      ];
      if (localMode && typedWatchlist.length > 0 && !saveLocalWatchlist(merged(loadLocalWatchlist(), typedWatchlist))) {
        realFailures.push('your watchlist on this device');
      }

      // Seed the in-app alert controls from the onboarding alert choices - previously the
      // panel choices went nowhere in demo mode and the alert badge ignored them entirely.
      // A second run that left the alert choices as they opened keeps the saved alert mode.
      // A saved choice that was kept is not written to the device either, or this device would say live.
      if (state.alerts && !keepAlerts && !keptAlertChoice) {
        const mode: AlertMode = resolveOnboardingAlertMode({
          localMode,
          strongSetupAlerts: state.alerts.strongSetupAlerts,
          watchlistTriggerAlerts: state.alerts.watchlistTriggerAlerts,
          portfolioRiskAlerts: state.alerts.portfolioRiskAlerts,
          dailyDigest: state.alerts.dailyDigest,
        });
        // Only the mode is a real, enforced preference now (the dead frequency/scope fields were
        // removed in the 2026-07-27 audit V6 fix). Onboarding's digest choices already drive the
        // server digest prefs separately; the alert mode is what the dispatch router reads.
        const alertPrefsSaved = state.firstQuestion !== undefined
          ? saveAlertPrefsOnDevice({ mode }) : saveAlertPrefsWithStatus({ mode });
        if (localMode && !alertPrefsSaved) realFailures.push('your alert preferences on this device');
      }
      // Solo cannot deliver background alerts. Seed a truthful device mode once, while leaving a
      // mode the reader already chose on this device exactly as it was.
      if (!isSupabaseConfigured() && !hasStoredAlertPrefs() && !saveAlertPrefsOnDevice({ mode: 'muted' })) {
        realFailures.push('your alert preferences on this device');
      }

      // Once selected, company sizes must survive a reload too.
      if (state.capTiers) {
        const stored = saveDeviceProfile({ capTiers: state.capTiers });
        if (localMode && stored === false) realFailures.push('your company sizes');
        if (isSupabaseConfigured() && !demoTour) {
          const saved = await accountSave('/api/preferences', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ capTiers: state.capTiers }),
          }).catch(() => null);
          if (!saved?.ok || !(await saved.json().catch(() => null))?.ok) realFailures.push('your company sizes');
        }
      }

      // Any real save failure: do NOT advance to the success beat and do NOT clear the resumable
      // checkpoint. Surface an inline retry message so the user can press Continue again - their
      // entered data is still in state and still checkpointed.
      if (shouldBlockCompletion(realFailures)) {
        setSaveError(notSaved(realFailures, `tap ${again} to retry`));
        return;
      }
      // The book could not be read when the holdings were typed, so the reader was never told a ticker
      // was already held. Say it once before finishing; the next tap does not send it again.
      const news = turnedDown.filter((symbol) => !saidLeftOut.current.has(symbol));
      for (const symbol of news) saidLeftOut.current.add(symbol);
      const toSay = [...(leftAlone.length ? [alreadyHeldNotice(leftAlone)] : []), ...(news.length ? [notWatchedNotice(news)] : [])];
      if (toSay.length > 0) {
        setSaveError(`${toSay.join(' ')} Everything else is saved - tap ${again} to carry on.`);
        return;
      }

      // Mark the account onboarded LAST: this releases the mandatory-onboarding gate, so it must
      // only happen once the profile, watchlist and portfolio have all landed.
      if (!(await markOnboarded(demoTour, again))) return;

      // Snapshot the choices so the command centre personalises (no perpetual "New here?").
      // On a second run the saved snapshot is the base, and this run's answers go over it.
      const kept = returning ? loadOnboardingSummary() : null;
      const profileNow = kept ? { ...kept.profile, ...answeredProfile(state.profile) } : state.profile;
      const typedWatchCount = new Set([
        ...state.watchlist.map((item) => item.symbol.toUpperCase().trim()),
        ...dedupedCustomTickers,
      ]).size;
      const summarySaved = saveOnboardingSummary({
        onboarded: true,
        tradedBefore: profileNow?.tradedBefore ? (profileNow.tradedBefore === 'no' ? 'no' : 'yes') : (kept?.tradedBefore ?? 'yes'),
        // The book is added to, so on this device the count is what is now saved.
        portfolioCount: localMode ? loadLocalHoldings().length : Math.max(kept?.portfolioCount ?? 0, new Set(state.portfolio.map((item) => item.symbol.toUpperCase().trim())).size),
        watchlistCount: localMode ? loadLocalWatchlist().length : Math.max(kept?.watchlistCount ?? 0, typedWatchCount),
        experienceLevel: profileNow?.experienceLevel ?? kept?.experienceLevel,
        riskComfort: profileNow?.riskComfort ?? kept?.riskComfort,
        profile: profileNow,
        // Money as the profile above: this run's answers over the saved answer, so a figure the reader
        // did not touch survives a second run (it used to be replaced by this run's blanks).
        capital: keepCapital && kept ? kept.capital : kept ? mergeCapital(kept.capital, state.capital, savedCurrency.state === 'saved') : state.capital,
        // Still to answer: skipped now, or skipped before and not answered on this run.
        skipped: Array.from(
          new Set([
            ...(kept?.skipped ?? []).filter((beat) => !state.completedSteps.includes(BEAT_STEPS[beat])),
            // The joining screens ask only what you own, so a question answered on an earlier run is not put back on the list.
            ...[...skipped].filter((beat) => !kept || state.firstQuestion !== LAST_AT || kept.skipped?.includes(beat)),
          ]),
        ),
      });
      if (localMode && !summarySaved) {
        setSaveError(
          `We could not save your setup summary on this device. Your entries are kept - check browser storage permissions and tap ${again} to retry.`,
        );
        return;
      }

      if (localMode) {
        // Only stamp completion after every required browser write succeeds. Otherwise a private-
        // mode/quota failure would bypass onboarding on the next visit while silently losing data.
        stampDeviceOnboarded();
        // Demo tour on a CONFIGURED deploy: snapshot the FULL setup (profile, strategy, universe,
        // watchlist, portfolio, capital, alerts) so signing up later rehydrates everything in one
        // tap - not just holdings/watchlist - instead of replaying the whole questionnaire.
        if (demoTour && isSupabaseConfigured()) {
          // A second run on the tour adds to the setup already carried, for the same reason.
          const carried = returning ? loadDemoCarryover() : null;
          saveDemoCarryover(
            carried
              ? {
                  ...carried,
                  ...state,
                  profile: { ...carried.profile, ...answeredProfile(state.profile) },
                  // As on a device: this run's answered money fields go over the carried answer, so
                  // the figures and currency left alone survive (Money reopens on them; sign-up loads them).
                  capital: keepCapital ? carried.capital : mergeCapital(carried.capital, state.capital, savedCurrency.state === 'saved'),
                  alerts: keepAlerts ? carried.alerts : state.alerts,
                  strategy: strategyAnswered(state.strategy) ? state.strategy : carried.strategy,
                  portfolio: merged(carried.portfolio, state.portfolio),
                  watchlist: merged(carried.watchlist, state.watchlist),
                }
              : state,
            new Date().toISOString(),
          );
        }
      }

      // Onboarding done - drop the resumable checkpoint so a re-visit starts clean. (The
      // homescreen beat re-checkpoints itself so a closed tab resumes there; its onDone clears.)
      clearOnboardingProgress();
      // A real account save (live mode, not the session-less demo tour) has consumed any demo
      // carryover snapshot - drop it so it cannot rehydrate a future fresh onboarding on this device.
      if (isSupabaseConfigured() && !demoTour) {
        clearDemoCarryover();
      }
      logActivation('onboarding_finished', { path: state.path });

      // Saves done: straight home, which shows the names they chose (rows 514, 523, 451). Add to
      // Home Screen is offered where push needs it - the alerts question and notification settings -
      // not as a lesson after the last question.
      then?.();
      if (keptAlertChoice) {
        setAlertsKept(keptWord);
      } else {
        router.replace(to);
      }
    } finally {
      setIsSaving(false);
    }
  };

  // Fast-path for a post-signup demo visitor: one tap saves the setup they built in the demo to
  // their new account, no questionnaire replay. Rendered here (after handleFinish is defined)
  // because it wires straight into it; "Review & edit" drops into the normal prefilled flow.
  if (phase === 'carryover') {
    return (
      <DemoCarryoverConfirm
        state={state}
        saving={isSaving}
        error={saveError}
        onSave={() => void handleFinish()}
        onReview={() => {
          setState({ ...state, firstQuestion: OWN_AT });
          setCurrentStep(BEAT_STEPS.holdings);
          setPhase('questionnaire');
        }}
      />
    );
  }

  const renderStep = () => {
    switch (currentStep) {
      case 2: // Operator Profile
        return (
          <OperatorProfileForm
            profile={state.profile!}
            onChange={(profile) => setState({ ...state, profile })}
            onNext={handleNext}
            nextLabel={singleBeat ? 'Save answers' : undefined}
            revisiting={singleBeat === 'profile'}
            holdPictures
          />
        );

      case 3: // Market Universe
        return (
          <>
            <InterestChecklist value={state.capTiers ?? []} onChange={(capTiers) => setState({ ...state, capTiers })} />
            <MarketUniverseSelector
              selection={state.marketUniverse!}
              onChange={(selection) => setState({ ...state, marketUniverse: selection })}
              onNext={handleNext}
            />
          </>
        );

      case 10: // Trading Strategy
        return (
          <StrategyPicker
            onClose={singleBeat && onlyThisBeat.current ? handleBack : undefined}
            hasSavedStrategy={opened.current?.beat === 'strategy' && !opened.current.firstAnswer}
            saving={isSaving}
            riskComfort={state.profile?.riskComfort}
            hold={holdTimeOf(state.profile)}
            value={state.strategy! as StrategyValue}
            onChange={(strategy) => setState({ ...state, strategy })}
            onNext={handleNext}
            beginner={state.profile?.tradedBefore === 'no' || state.profile?.experienceLevel === 'beginner'}
          />
        );

      case 4: // Watchlist - dedicated step
        return (
          <WatchlistBuilder
            watchlist={state.watchlist}
            onChange={(watchlist) => setState({ ...state, watchlist })}
            onNext={handleNext}
          />
        );

      case 5: // Holdings / portfolio - dedicated step (auto-skipped for never-traded)
        return (
          <PortfolioBuilderTable
            portfolio={state.portfolio}
            onChange={(portfolio) => setState({ ...state, portfolio })}
            onNext={handleNext}
            held={singleBeat && !bookOnDevice ? null : heldTickers}
            showSavedHoldings={singleBeat === 'holdings' && bookOnDevice}
          />
        );

      case MONEY_STEP: // Capital Context
        if (!singleBeat && !moneyCurrency) return <p role="status" className="text-sm text-ink-2">Reading your saved currency</p>;
        return (
          <CapitalContextForm
            onClose={singleBeat && onlyThisBeat.current ? handleBack : undefined}
            saving={isSaving}
            currencyUnread={
              singleBeat ? (unreadSaved ? 'blank' : opened.current?.currencyUnread ? 'ask' : undefined)
                : moneyCurrency?.state === 'unknown' ? 'ask' : undefined
            }
            // Where nothing saved could be read, Continue points at "Try again" instead.
            needsCurrency={!unreadSaved && !state.capital?.baseCurrency && hasNewAmount(state.capital, singleBeat ? opened.current?.capital : undefined)}
            deviceOnly={!isSupabaseConfigured() || onDemoTour()}
            capital={state.capital || {}}
            onChange={(capital) => setState({ ...state, capital })}
            onNext={handleNext}
          />
        );

      case 8: // Alerts
        return (
          <AlertPreferencePanel
            alerts={state.alerts!}
            onChange={(alerts) => {
              if (alerts.pushEnabled !== state.alerts?.pushEnabled) pushTouched.current = true;
              // The step switches Push off by itself where it is not granted; with it granted (turning
              // it on is what grants it) a move of the switch is the reader's own.
              if (alerts.pushEnabled !== state.alerts?.pushEnabled && pushIsGranted()) pushChanged.current = true;
              setState({ ...state, alerts });
            }}
            onNext={handleNext}
          />
        );

      case OLD_SUMMARY_STEP: // Only for a checkpoint saved on the old summary screen
        return (
          <div className="space-y-3">
            <SetupSummaryCard state={state} onFinish={() => void handleFinish()} isSaving={isSaving} />
            {saveError && (
              <p
                role="alert"
                className="rounded-cell border border-negative/40 bg-negative/10 px-3 py-2 text-[12px] leading-snug text-negative-soft"
              >
                {saveError}
              </p>
            )}
          </div>
        );

      default:
        return <div>Unknown step</div>;
    }
  };

  // Said before the answers are given, not after the save (audit V4-020). Read after mount so the
  // server and the first client paint agree.
  const unsavedNotice = hydrated && isSupabaseConfigured() && onDemoTour();

  const getVisual = () => {
    switch (currentStep) {
      case 3:
        return <TickerConstellation />;
      case 5:
        return <GlassPortfolioStack />;
      default:
        return undefined;
    }
  };

  const retry = singleBeat && unreadSaved && (
          <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-cell border border-negative/40 bg-negative/10 px-3 py-2 text-sm leading-snug text-negative-soft">
            <span>{UNREAD_SAVED}</span>
            <button
              ref={retryButton}
              type="button"
              onClick={() => void retryRead()}
              disabled={rereading}
              className="min-h-[44px] rounded-cell border border-negative/40 px-3 text-sm font-semibold text-ink-title disabled:opacity-60"
            >
              {rereading ? 'Reading' : 'Try again'}
            </button>
          </div>
  );
  const error = saveError && currentStep !== OLD_SUMMARY_STEP && (
          <p role="alert" className="mt-3 rounded-cell border border-negative/40 bg-negative/10 px-3 py-2 text-[12px] leading-snug text-negative-soft">
            {saveError}
          </p>
  );

  if (onlyThisBeat.current && (singleBeat === 'strategy' || singleBeat === 'capital')) {
    return (
      <main>
        {unsavedNotice && <NotSignedInNotice />}
        {retry}
        {error}
        <Fragment key={readAttempt}>{renderStep()}</Fragment>
      </main>
    );
  }

  if (!singleBeat && state.firstQuestion !== undefined && phase === 'questionnaire') {
    const account = isSupabaseConfigured() && !onDemoTour();
    return (
      <JoinSteps
        state={state}
        account={account}
        held={heldTickers}
        saved={(symbol) => Boolean(heldTickers?.has(symbol) || addedHoldings.current.has(symbol))}
        busy={isSaving}
        notice={unsavedNotice ? <NotSignedInNotice /> : undefined}
        error={error}
        update={(next) => {
          if (state.firstQuestion === OWN_AT && next.firstQuestion !== OWN_AT) {
            logActivation(next.portfolio.length ? 'step_completed' : 'step_skipped', { step: currentStep, path: next.path });
          }
          setSaveError(null);
          setState(next);
        }}
        saveHoldings={saveHoldings}
        fileSaved={(symbols) => {
          for (const symbol of symbols) addedHoldings.current.add(symbol.toUpperCase().trim());
        }}
        finish={(to, then) => {
          // The questions setup no longer asks wait on Home, under "Finish setting up". One already answered does not.
          const had = answeredBeats(state);
          const asks: Beat[] = ['profile', 'markets', 'watchlist', 'holdings', ...(isSupabaseConfigured() ? ['alerts' as const] : [])];
          const final = skipBeats([...asks.filter((beat) => !had.includes(beat)), 'strategy', 'capital']);
          setState(final);
          void handleFinish(final, to, then);
        }}
      />
    );
  }

  return (
    <OnboardingShell
      currentStep={currentStep}
      stepNumber={stepIndex + 1}
      totalSteps={totalStepsInPath}
      totalKnown={currentStep !== FIRST_QUESTION}
      canGoBack={true}
      onBack={handleBack}
      single={singleBeat !== null}
      notice={unsavedNotice ? <NotSignedInNotice /> : undefined}
      visual={getVisual()}
      mobileVisual={currentStep === 3 /* Market Universe has headroom for a compact strip */}
    >
      <SceneSlider sceneIndex={stepIndex}>
        {retry}
        <Fragment key={readAttempt}>{renderStep()}</Fragment>
        {((!singleBeat && STEP_BEAT[currentStep]) || (singleBeat === 'holdings' && onlyThisBeat.current)) && (
          <button
            type="button"
            onClick={singleBeat ? handleBack : handleSkip}
            disabled={isSaving}
            className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-cell text-sm font-medium text-ink-2 underline underline-offset-2 transition hover:text-ink disabled:opacity-60"
          >
            Skip for now
          </button>
        )}
        {!singleBeat && STEP_BEAT[currentStep] && (
          <button
            type="button"
            onClick={handleSkipSetup}
            disabled={isSaving}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-cell text-sm font-medium text-ink-3 underline underline-offset-2 transition hover:text-ink disabled:opacity-60"
          >
            Skip setup
          </button>
        )}
        {error}
      </SceneSlider>
    </OnboardingShell>
  );
}
