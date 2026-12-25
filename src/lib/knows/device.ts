/** The same sections, built from what this browser holds - and the erasing of them. */
import { chosenProfileCurrency, loadAi, loadProfile } from '@/lib/account';
import { readOwn } from '@/lib/device-owner';
import { hasStoredAlertPrefs, loadAlertPrefs } from '@/lib/alert-prefs';
import { loadDevicePlans } from '@/lib/holding-plans';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalTradeLogs } from '@/lib/local-trades';
import { loadLocalWatchlist } from '@/lib/local-watchlist';
import { loadDeviceReasons } from '@/lib/trade-journal';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';
import { loadDeviceProfile, saveDeviceProfile } from '@/lib/preferences/device';
import { clearLocalRecent, loadLocalRecent } from '@/lib/recent-tickers';
import { aiSection, bookSection, messageSection, noticedSection, setupSection, type ClearItem, type KnowsSection } from './sections';

/** Whether the reader ever saved something under this key. A default is not a fact about them. */
function saved(key: string): boolean {
  try {
    return window.localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

export function deviceAiSection(): KnowsSection {
  const ai = loadAi();
  return aiSection(Boolean(ai.apiKey.trim()), ai.provider);
}

export function deviceSections(): KnowsSection[] {
  const summary = loadOnboardingSummary();
  const account = readOwn('lyra.account.profile') !== null ? loadProfile() : null;
  const watchlist = loadLocalWatchlist();
  const alerts = loadAlertPrefs();
  const preference = saved('lyra.preferences.v1') ? loadDeviceProfile() : null;
  const messages = messageSection(
    {
      quietHoursEnabled: alerts.quietHoursEnabled,
      quietStart: alerts.quietStart,
      quietEnd: alerts.quietEnd,
      schedule: preference?.schedule ?? null,
      timezone: preference?.schedule.timezone,
    },
    'device',
  );
  return [
    setupSection(
      {
        displayName: account?.displayName,
        baseCurrency: summary?.capital?.baseCurrency ?? chosenProfileCurrency(),
        tradedBefore: summary?.tradedBefore,
        experienceLevel: summary?.experienceLevel,
        riskComfort: summary?.riskComfort,
        cashAvailable: summary?.capital?.cashAvailable,
        monthlyContribution: summary?.capital?.monthlyContribution,
        maxPositionSizePct: summary?.capital?.maxPositionSizePct,
        defaultTradeAmount: summary?.capital?.defaultTradeAmount,
        primaryOutcome: summary?.capital?.primaryOutcome,
      },
      'device',
    ),
    bookSection(
      {
        holdings: loadLocalHoldings().length,
        watchlist: watchlist.length,
        levels: watchlist.filter((item) => item.targetBuyPrice !== undefined).length,
        trades: loadLocalTradeLogs().length,
        plans: loadDevicePlans(null).length,
        reasons: loadDeviceReasons(null).length,
      },
      'device',
    ),
    // Lyra's own defaults are not a choice this reader made.
    hasStoredAlertPrefs() || preference ? messages : { ...messages, facts: [] },
    noticedSection({ profile: preference, opened: loadLocalRecent(Infinity).length }, 'device'),
    deviceAiSection(),
  ];
}

/** False when the browser would not keep the change. */
export function clearOnDevice(item: ClearItem): boolean {
  // Solo's own switch for keeping what you open is on Data and privacy, so this page never offers it.
  if (item === 'capture') return true;
  if (item === 'noticed') {
    clearLocalRecent();
    // Only when there is something to clear: a save would leave a set of default choices nobody made.
    if (loadDeviceProfile().noticed.length > 0) saveDeviceProfile({ noticed: [] });
    return loadDeviceProfile().noticed.length === 0 && loadLocalRecent().length === 0;
  }
  const summary = loadOnboardingSummary();
  if (!summary) return true;
  // The finished-setup flag and counts stay, so the app does not ask them to start again.
  const { onboarded, tradedBefore, portfolioCount, watchlistCount } = summary;
  return saveOnboardingSummary({ onboarded, tradedBefore, portfolioCount, watchlistCount });
}
