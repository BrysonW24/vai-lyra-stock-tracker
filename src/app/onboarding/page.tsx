'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  createInitialOnboardingState,
  SETUP_PATHS,
  OnboardingState,
  DEFAULT_ALERTS,
  type AlertPreferences,
  type CapitalContext,
  SetupPath,
  WatchlistItem,
  calculateSetupCompleteness,
  effectiveStepsFor,
} from '@/lib/onboarding';
import { accountSave, onDemoTour } from '@/lib/account-save';
import { loadSavedProfile, loadSavedSetup } from '@/lib/saved-profile';
import { getPushSupportStatus } from '@/lib/push/client';
import { syncOperatorProfile } from '@/lib/sync-onboarding';
import { saveLocalHoldings, loadLocalHoldings } from '@/lib/local-portfolio';
import { saveLocalWatchlist, loadLocalWatchlist } from '@/lib/local-watchlist';
import { saveAlertPrefsWithStatus, resolveOnboardingAlertMode, type AlertMode } from '@/lib/alert-prefs';
import { classifySaveResponse, shouldBlockCompletion } from '@/lib/onboarding-save';
import Link from 'next/link';
import { saveOnboardingBeat, type Beat } from '@/lib/onboarding-beat';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';
import { loadOnboardingProgress, saveOnboardingProgress, clearOnboardingProgress } from '@/lib/onboarding-progress';
import { isSupabaseConfigured, createSupabaseBrowserClient } from '@/lib/supabase/client';
import { ChangeSetupMenu } from '@/components/onboarding/ChangeSetupMenu';
import { OnboardingShell } from '@/components/onboarding/OnboardingShell';
import { WelcomeHero } from '@/components/onboarding/WelcomeHero';
import { OperatorProfileForm } from '@/components/onboarding/OperatorProfileForm';
import { MarketUniverseSelector } from '@/components/onboarding/MarketUniverseSelector';
import { InterestChecklist } from '@/components/preferences/InterestChecklist';
import { saveDeviceProfile } from '@/lib/preferences/device';
import { WatchlistBuilder } from '@/components/onboarding/WatchlistBuilder';
import { PortfolioBuilderTable } from '@/components/onboarding/PortfolioBuilderTable';
import { CapitalContextForm } from '@/components/onboarding/CapitalContextForm';
import { AlertPreferencePanel } from '@/components/onboarding/AlertPreferencePanel';
import { SetupSummaryCard } from '@/components/onboarding/SetupSummaryCard';
import { TradeSnapshotExplainer } from '@/components/onboarding/TradeSnapshotExplainer';
import { MomentumPulse } from '@/components/onboarding/MomentumPulse';
import { TickerConstellation } from '@/components/onboarding/TickerConstellation';
import { GlassPortfolioStack } from '@/components/onboarding/GlassPortfolioStack';
import { StrategyPicker, type StrategyValue } from '@/components/onboarding/StrategyPicker';
import { ActivationSequence } from '@/components/activation/ActivationSequence';
import { LyraReveal } from '@/components/activation/LyraReveal';
import { SceneSlider } from '@/components/activation/SceneSlider';
import { SetupCompleteBeat } from '@/components/activation/SetupCompleteBeat';
import { AddToHomeScreenStep } from '@/components/onboarding/AddToHomeScreenStep';
import { DemoCarryoverConfirm } from '@/components/onboarding/DemoCarryoverConfirm';
import { saveDemoCarryover, loadDemoCarryover, clearDemoCarryover } from '@/lib/demo-carryover';

/** Fire-and-forget activation beacon (closed slug set; not sent without an account, server no-ops anon). */
/**
 * Deep-linkable beats, by the name the Simple-view checklist uses. Step numbers are the
 * questionnaire's own case labels (2 Operator Profile, 4 Watchlist, 5 Holdings, 7 Capital,
 * 8 Alerts) - keep this map in step with those cases if they are ever renumbered.
 */
const BEAT_STEPS: Record<Beat, number> = {
  profile: 2,
  watchlist: 4,
  holdings: 5,
  capital: 7,
  alerts: 8,
};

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
  /** The saved currency could not be read: the one shown is a stand-in, written only if the reader picks one. */
  currencyUnread?: boolean;
}

const UNREAD_SAVED = 'Could not read your saved answers. Try again.';

// The Money and Alerts questions open on the saved answer, never on blank defaults, and remember
// what they opened on so an untouched Continue writes nothing over it.
async function openOnSaved(beat: Beat, base: OnboardingState, opened: { current: OpenedAnswer | null }): Promise<OnboardingState> {
  if (beat !== 'capital' && beat !== 'alerts') return base;
  const saved = await loadSavedSetup(onDemoTour());
  if (beat === 'capital') {
    const capital: CapitalContext = { ...(saved.capital.state === 'saved' ? saved.capital.value : (base.capital ?? {})) };
    // The account's currency can be saved while every money figure is unanswered, so it is read on its
    // own. AUD is the default only when the account has none. When it cannot be read, AUD is shown as
    // a stand-in and is not written (the form commits AUD itself when the field is empty).
    const known = saved.currency.state === 'saved' ? saved.currency.value : saved.capital.state === 'saved' ? saved.capital.value.baseCurrency : undefined;
    const currencyUnread = !known && saved.currency.state === 'unknown';
    capital.baseCurrency = known ?? (currencyUnread ? 'AUD' : capital.baseCurrency || 'AUD');
    opened.current = { beat, firstAnswer: saved.capital.state === 'none', shown: fingerprint(capital), unread: saved.capital.state === 'unknown', currencyUnread };
    return { ...base, capital };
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
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [phase, setPhase] = useState<'reveal' | 'primer' | 'questionnaire' | 'homescreen' | 'complete' | 'carryover'>('reveal');
  const [isSaving, setIsSaving] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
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
  const opened = useRef<OpenedAnswer | null>(null);
  /** The saved Money or Alerts answer could not be read, so this visit can save nothing until it is. */
  const [unreadSaved, setUnreadSaved] = useState(false);
  /** Counts reads of the saved answer, so the question is drawn afresh on what a retry found. */
  const [readAttempt, setReadAttempt] = useState(0);
  const [rereading, setRereading] = useState(false);
  const retryButton = useRef<HTMLButtonElement | null>(null);
  /** Whether the reader moved the Push switch, or picked a currency, on this visit. */
  const pushTouched = useRef(false);
  const currencyPicked = useRef(false);

  const addedHoldings = useRef(new Set<string>());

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
      const resumed = loadOnboardingProgress();
      const base = resumed?.state ?? createInitialOnboardingState('full_setup');
      const show = (loaded: OnboardingState) => {
        setState(loaded);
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

    const saved = loadOnboardingProgress();
    const carried = isSupabaseConfigured() ? loadDemoCarryover() : null;
    if (saved) {
      setState(saved.state);
      setCurrentStep(saved.currentStep);
      setPhase(saved.phase);
    } else if (carried) {
      // Post-signup demo carryover: the visitor built a FULL setup in the read-only demo tour.
      // Rehydrate all of it and fast-path - skip the reveal + primer they already saw and land on
      // a one-tap "save your demo setup to your account" confirmation, instead of replaying the
      // whole questionnaire from scratch.
      setState(carried);
      setPhase('carryover');
      logActivation('demo_carryover_resumed');
    } else {
      const fresh = createInitialOnboardingState('full_setup');
      // Legacy fallback: an older demo visitor may carry local holdings/watchlist but no full
      // carryover snapshot. Prefill those two so finishing still uploads them to the account.
      if (isSupabaseConfigured()) {
        const localHoldings = loadLocalHoldings();
        if (localHoldings.length > 0) {
          fresh.portfolio = localHoldings.map((holding) => ({
            symbol: holding.symbol,
            quantity: holding.quantity,
            averageBuyPrice: holding.averageBuyPrice,
            purchaseDate: holding.purchaseDate,
            notes: holding.notes,
          }));
        }
        const localWatch = loadLocalWatchlist();
        if (localWatch.length > 0) {
          fresh.watchlist = localWatch.map((item) => ({
            symbol: item.symbol,
            targetBuyPrice: item.targetBuyPrice,
            notes: item.notes,
          }));
        }
      }
      setState(fresh);
      logActivation('onboarding_started');
    }
    setHydrated(true);
  }, []);

  // Checkpoint progress on every change so it's resumable; cleared on completion. The 'carryover'
  // fast-path is deliberately NOT checkpointed - its source of truth is the demo-carryover snapshot
  // (which drives the branch on mount), so persisting it to the resume checkpoint would be redundant
  // and could resurrect the confirm screen after the user has moved into the questionnaire.
  useEffect(() => {
    if (hydrated && state && phase !== 'complete' && phase !== 'carryover') {
      saveOnboardingProgress({ state, currentStep, phase, savedAt: new Date().toISOString() });
    }
  }, [hydrated, state, currentStep, phase]);

  if (hydrated && changing) {
    return <ChangeSetupMenu soloMode={!isSupabaseConfigured()} />;
  }
  if (!hydrated || !state) {
    return null;
  }

  // Grand-opening Lyra reveal, then the feature primer, then the setup questionnaire.
  if (phase === 'reveal') {
    return <LyraReveal onDone={() => setPhase('primer')} />;
  }
  if (phase === 'primer') {
    return <ActivationSequence mode="intro" onDone={() => setPhase('questionnaire')} />;
  }
  if (phase === 'homescreen') {
    // Final beat: put Lyra on the Home Screen (functional on iPhone - push alerts need it).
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
  const effectiveSteps = effectiveStepsFor(state.path, neverTraded);

  const stepIndex = effectiveSteps.indexOf(currentStep);
  const totalStepsInPath = effectiveSteps.length;

  const handleChoosePath = (path: SetupPath) => {
    const steps = SETUP_PATHS[path].steps;
    // Mark Welcome (steps[0]) complete and advance to the first real step of the chosen path.
    setState({ ...createInitialOnboardingState(path), completedSteps: [steps[0]] });
    setCurrentStep(steps[1] ?? steps[0]);
    logActivation('path_chosen', { path });
  };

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
    }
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

  const markOnboarded = async (demoTour: boolean): Promise<boolean> => {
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
      setSaveError('Your setup saved, but we could not mark it complete. Tap Finish to retry.');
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
    if (beat === 'capital' && state.capital && was?.currencyUnread && !currencyPicked.current) {
      const capital = { ...state.capital };
      delete capital.baseCurrency;
      toSave = { ...state, capital };
    }
    const failed = await saveOnboardingBeat(beat, toSave, {
      localMode,
      demoTour,
      added: addedHoldings.current,
      untouched: Boolean(was && !was.firstAnswer && was.shown === shownNow),
      openedAlerts: was?.alerts,
    });
    if (shouldBlockCompletion(failed)) {
      setSaveError(`We could not save ${failed.join(', ')}. Your entries are kept - check your connection and tap Continue to retry.`);
      return;
    }
    if (!(await markOnboarded(demoTour))) return;
    if (localMode) stampDeviceOnboarded();
    clearOnboardingProgress();
    logActivation('beat_completed', { step: currentStep });
    const next = onlyThisBeat.current ? undefined : NEXT_BEAT[beat];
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
      currencyPicked.current = false;
      setUnreadSaved(Boolean(opened.current?.unread));
      setState(loaded);
      setReadAttempt((attempt) => attempt + 1);
    } finally {
      setRereading(false);
    }
  };

  const handleFinish = async () => {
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
        }
        return outcome;
      } catch (error) {
        console.error(`Failed to add ${item.symbol} to watchlist:`, error);
        return 'failed';
      }
    };

    try {
      // Sync operator profile + capital + strategy + alerts so AI can ground on user constraints.
      if (isSupabaseConfigured() && !demoTour && state.profile) {
        const completeness = calculateSetupCompleteness(state);
        const result = await syncOperatorProfile(state.profile, completeness.percentage, {
          capital: state.capital,
          alerts: state.alerts,
          strategy: state.strategy,
        });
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

      // Submit portfolio holdings using the atomic REPLACE endpoint, capturing the result.
      // Skipped on the session-less demo tour (would 401); saveLocalHoldings below is its truth.
      if (state.portfolio.length > 0 && !demoTour) {
        try {
          const res = await accountSave('/api/portfolio', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              holdings: state.portfolio.map(h => ({
                symbol: h.symbol,
                quantity: h.quantity || 1, // Will be validated by UI and API
                averageBuyPrice: h.averageBuyPrice || 0, // Will be validated by UI and API
                purchaseDate: h.purchaseDate,
                notes: h.notes,
              })),
            }),
          });
          const body = await res.json().catch(() => ({}));
          if (classifySaveResponse({ ok: res.ok, body }) === 'failed') {
            console.error('Failed to replace portfolio:', body?.error || `HTTP ${res.status}`);
            realFailures.push('your portfolio holdings');
          } else if (Array.isArray(body.skipped) && body.skipped.length > 0) {
            // The server saved the rest; these never landed, so say which.
            realFailures.push(`holdings for ${body.skipped.join(', ')} (check the ticker, quantity and price)`);
          }
        } catch (error) {
          console.error('Failed to replace portfolio:', error);
          realFailures.push('your portfolio holdings');
        }
      }

      // Demo mode has no DB, so /api/portfolio above no-ops. Persist the entered holdings
      // locally so the command centre surfaces the user's real book, not the demo one.
      if (
        localMode &&
        !saveLocalHoldings(
          state.portfolio.map((holding) => ({
            symbol: holding.symbol,
            quantity: holding.quantity || 1,
            averageBuyPrice: holding.averageBuyPrice || 0,
            purchaseDate: holding.purchaseDate,
            notes: holding.notes,
          })),
        )
      ) {
        realFailures.push('your portfolio on this device');
      }

      // Same demo fallback for the watchlist (including typed universe tickers) - without
      // this, /api/watchlist answered {demo:true} and DROPPED every item while the banner
      // showed "Watchlist done". Live mode ignores it: the DB rows above are the truth.
      if (
        localMode &&
        !saveLocalWatchlist([
          ...state.watchlist.map((item) => ({
            symbol: item.symbol,
            targetBuyPrice: item.targetBuyPrice,
            notes: item.notes,
          })),
          ...dedupedCustomTickers.map((symbol) => ({ symbol })),
        ])
      ) {
        realFailures.push('your watchlist on this device');
      }

      // Seed the in-app alert controls from the onboarding alert choices - previously the
      // panel choices went nowhere in demo mode and the alert badge ignored them entirely.
      if (state.alerts) {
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
        const alertPrefsSaved = saveAlertPrefsWithStatus({ mode });
        if (localMode && !alertPrefsSaved) realFailures.push('your alert preferences on this device');
      }

      // Company sizes, last and never blocking: optional, kept on this device, and with the account
      // once there is somewhere to put them.
      if (state.capTiers) {
        saveDeviceProfile({ capTiers: state.capTiers });
        if (isSupabaseConfigured() && !demoTour) {
          await fetch('/api/preferences', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ capTiers: state.capTiers }),
          }).catch((error) => console.warn('[onboarding] company sizes did not save to the account:', error));
        }
      }

      // Any real save failure: do NOT advance to the success beat and do NOT clear the resumable
      // checkpoint. Surface an inline retry message so the user can press Finish again - their
      // entered data is still in state and still checkpointed.
      if (shouldBlockCompletion(realFailures)) {
        setSaveError(
          `We could not save ${realFailures.join(', ')}. Your entries are kept - check your connection and tap Finish to retry.`,
        );
        return;
      }

      // Mark the account onboarded LAST: this releases the mandatory-onboarding gate, so it must
      // only happen once the profile, watchlist and portfolio have all landed.
      if (!(await markOnboarded(demoTour))) return;

      // Snapshot the choices so the command centre personalises (no perpetual "New here?").
      const summarySaved = saveOnboardingSummary({
        onboarded: true,
        tradedBefore: state.profile?.tradedBefore === 'no' ? 'no' : 'yes',
        portfolioCount: state.portfolio.length,
        watchlistCount: new Set([
          ...state.watchlist.map((item) => item.symbol.toUpperCase().trim()),
          ...dedupedCustomTickers,
        ]).size,
        experienceLevel: state.profile?.experienceLevel,
        riskComfort: state.profile?.riskComfort,
        profile: state.profile,
        capital: state.capital,
      });
      if (localMode && !summarySaved) {
        setSaveError(
          'We could not save your setup summary on this device. Your entries are kept - check browser storage permissions and tap Finish to retry.',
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
          saveDemoCarryover(state, new Date().toISOString());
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

      // Saves done - one last beat teaches Add-to-Home-Screen (alerts on iPhone depend on it),
      // then the success beat hands off to the command centre.
      setPhase('homescreen');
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
        onSave={handleFinish}
        onReview={() => {
          const steps = SETUP_PATHS[state.path].steps;
          setCurrentStep(steps[1] ?? steps[0]);
          setPhase('questionnaire');
        }}
      />
    );
  }

  const renderStep = () => {
    switch (currentStep) {
      case 1: // Welcome
        return (
          <WelcomeHero onChoosePath={handleChoosePath} />
        );

      case 2: // Operator Profile
        return (
          <OperatorProfileForm
            profile={state.profile!}
            onChange={(profile) => setState({ ...state, profile })}
            onNext={handleNext}
            nextLabel={singleBeat ? 'Save answers' : undefined}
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
            value={state.strategy! as StrategyValue}
            onChange={(strategy) => setState({ ...state, strategy })}
            onNext={handleNext}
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
          />
        );

      case 6: // Trade Snapshots
        return <TradeSnapshotExplainer onNext={handleNext} />;

      case 7: // Capital Context
        return (
          <CapitalContextForm
            capital={state.capital || {}}
            onChange={(capital) => {
              if (capital.baseCurrency !== state.capital?.baseCurrency) currencyPicked.current = true;
              setState({ ...state, capital });
            }}
            onNext={handleNext}
          />
        );

      case 8: // Alerts
        return (
          <AlertPreferencePanel
            alerts={state.alerts!}
            onChange={(alerts) => {
              if (alerts.pushEnabled !== state.alerts?.pushEnabled) pushTouched.current = true;
              setState({ ...state, alerts });
            }}
            onNext={handleNext}
          />
        );

      case 9: // Summary / Ready
        return (
          <div className="space-y-3">
            <SetupSummaryCard state={state} onFinish={handleFinish} isSaving={isSaving} />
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
      case 1:
        return <MomentumPulse />;
      case 3:
        return <TickerConstellation />;
      case 5:
        return <GlassPortfolioStack />;
      default:
        return undefined;
    }
  };

  return (
    <OnboardingShell
      currentStep={currentStep}
      stepNumber={stepIndex + 1}
      totalSteps={totalStepsInPath}
      canGoBack={true}
      onBack={handleBack}
      single={singleBeat !== null}
      notice={unsavedNotice ? <NotSignedInNotice /> : undefined}
      visual={getVisual()}
      mobileVisual={currentStep === 1 || currentStep === 3 /* Welcome + Market Universe have headroom for a compact strip */}
    >
      <SceneSlider sceneIndex={stepIndex}>
        {singleBeat === 'holdings' && !isSupabaseConfigured() && (
          <p className="mb-3 text-sm leading-snug text-ink-2">Adding a ticker you already hold replaces its shares and price.</p>
        )}
        {singleBeat && unreadSaved && (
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
        )}
        <Fragment key={readAttempt}>{renderStep()}</Fragment>
        {singleBeat && saveError && (
          <p role="alert" className="mt-3 rounded-cell border border-negative/40 bg-negative/10 px-3 py-2 text-[12px] leading-snug text-negative-soft">
            {saveError}
          </p>
        )}
      </SceneSlider>
    </OnboardingShell>
  );
}
