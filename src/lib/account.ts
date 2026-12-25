/**
 * Local account & preferences for Lyra.
 *
 * IMPORTANT: this is browser-local storage for a personal/research tool - it is NOT
 * server-side authentication. The optional PIN is a light convenience lock for THIS
 * browser only; we store a SHA-256 hash (never the raw PIN) and always provide a
 * reset escape so a user can never be permanently locked out. A bring-your-own AI
 * key, if entered, also stays in this browser and overrides the hosted server key.
 */

import { OWN_NAMES, isVisitor, ownKey, readOwn, removeOwn, writeOwn, type OwnName } from '@/lib/device-owner';

/**
 * 'hosted' = Lyra's server-side OpenAI beta key; 'free' = a free/open provider selected by the
 * user; 'byo' = the user's own key. 'off' is legacy and migrates to the hosted default.
 */
export type AiMode = 'free' | 'byo' | 'off' | 'hosted';
/** Kept in sync with the gateway's provider union (src/lib/ai/gateway.ts). */
export type AiProvider = 'anthropic' | 'openai' | 'google' | 'openrouter' | 'xai';

export interface AccountProfile {
  displayName: string;
  /** Emoji used as the user's avatar/icon across the app (header menu, greetings). */
  avatarEmoji: string;
  email: string;
  baseCurrency: string;
  /** Set when the reader picked the currency. Needed only for AUD, which older saves wrote as a default. */
  baseCurrencyChosen?: boolean;
  region: string;
}

/** Curated avatar emojis - a quick, personal "pick your icon" set (markets + characters). */
export const AVATAR_EMOJIS = [
  '🦎', '📈', '📊', '💹', '🪙', '💎', '🎯', '🚀', '⚡',
  '🔥', '🧠', '🐂', '🐻', '🦊', '🦉', '🦅', '🦈',
  '🐉', '🌊', '🌙', '⭐', '🏆', '♟️', '🧭', '🤖',
] as const;

export interface AiSettings {
  mode: AiMode;
  provider: AiProvider;
  apiKey: string;
  /** Bring your own model. Blank = the gateway's default model for the chosen provider. */
  model: string;
}

export interface LockSettings {
  enabled: boolean;
  pinHash: string | null;
}

export interface NotificationSettings {
  telegramEnabled: boolean;
  /** Telegram chat ID is NOT a secret - it just says where to deliver. The bot TOKEN
   * stays server-side in the worker's env and is never entered here. */
  telegramChatId: string;
  /** WhatsApp number in international format (e.g. +61400000000). Also not a secret. */
  whatsappPhone: string;
  /** The user's OWN Slack incoming-webhook URL. Unlike the ids above this IS a secret;
   * like a BYOK AI key it lives only in this browser's localStorage (demo fallback) or
   * the user's RLS-scoped notification_channels row - never in shared/server env. */
  slackWebhook: string;
}

export const CURRENCIES = ['USD', 'AUD', 'EUR', 'GBP', 'CAD', 'NZD', 'JPY', 'SGD'] as const;
export const REGIONS = ['Australia', 'United States', 'United Kingdom', 'Europe', 'Canada', 'New Zealand', 'Asia', 'Other'] as const;

export const DEFAULT_PROFILE: AccountProfile = {
  displayName: '',
  avatarEmoji: '🦎',
  email: '',
  // Empty means never chosen. It was 'AUD', which read as a choice everywhere it was shown and was written
  // back on every save of a name. A currency already stored on a device stays as it is: AUD there may be a
  // choice or the old default, and this cannot tell which.
  baseCurrency: '',
  region: 'Australia',
};

export const DEFAULT_AI: AiSettings = {
  mode: 'hosted',
  provider: 'openai',
  apiKey: '',
  model: '',
};

export const DEFAULT_LOCK: LockSettings = {
  enabled: false,
  pinHash: null,
};

export const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  telegramEnabled: false,
  telegramChatId: '',
  whatsappPhone: '',
  slackWebhook: '',
};

const KEYS = {
  profile: 'lyra.account.profile',
  ai: 'lyra.account.ai',
  lock: 'lyra.account.lock',
  notifications: 'lyra.account.notifications',
  agent: 'lyra.account.agent',
} as const;

export const UNLOCK_FLAG = 'lyra.account.unlocked';

const isOwn = (key: string): key is OwnName => (OWN_NAMES as readonly string[]).includes(key);

function load<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = isOwn(key) ? readOwn(key) : window.localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    return fallback;
  }
}

function save<T>(key: string, value: T): boolean {
  if (typeof window === 'undefined') return false;
  if (isOwn(key)) return writeOwn(key, JSON.stringify(value));
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const loadProfile = () => load<AccountProfile>(KEYS.profile, DEFAULT_PROFILE);
export const saveProfile = (value: AccountProfile) => save(KEYS.profile, value);

/**
 * The currency the reader chose in this device's profile, or null. A default is not a choice: AUD was
 * the default before it was empty, so a stored AUD counts only when the reader picked it (the marker).
 * Any other code could not have been a default. Reads only; nothing is written or changed.
 */
export function chosenProfileCurrency(): string | null {
  if (readOwn(KEYS.profile) === null) return null;
  const profile = loadProfile();
  const code = (profile.baseCurrency ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return null;
  return code === 'AUD' && profile.baseCurrencyChosen !== true ? null : code;
}

export const loadAi = (): AiSettings => {
  // Only a signed-in person can choose these on a site with accounts, so a visitor has none.
  if (isVisitor()) return DEFAULT_AI;
  const ai = load<AiSettings>(KEYS.ai, DEFAULT_AI);
  // AI is always on now. Legacy "off" migrates to hosted OpenAI unless a user key was already
  // stored, in which case preserve that provider and mark it BYO.
  if (ai.mode === 'off') {
    return ai.apiKey ? { ...ai, mode: 'byo' } : DEFAULT_AI;
  }
  return ai;
};
export const saveAi = (value: AiSettings) => save(KEYS.ai, value);

/** Return the same AI configuration with its browser-held credential removed. */
export function withoutAiKey(value: AiSettings): AiSettings {
  return { ...value, apiKey: '' };
}

/** For Sign out: the reader's own AI key leaves this browser. Their other AI choices stay with their account. */
export function removeAiKey(): void {
  const ai = loadAi();
  if (ai.apiKey && !saveAi(withoutAiKey(ai))) removeOwn(KEYS.ai);
}

export const loadLock = () => load<LockSettings>(KEYS.lock, DEFAULT_LOCK);
export const saveLock = (value: LockSettings) => save(KEYS.lock, value);

export const loadNotifications = () => load<NotificationSettings>(KEYS.notifications, DEFAULT_NOTIFICATIONS);
export const saveNotifications = (value: NotificationSettings) => save(KEYS.notifications, value);

/** AI actions opt-in: when on, Lyra may PROPOSE reversible app actions (you still confirm each one). */
export interface AgentSettings {
  actionsEnabled: boolean;
}
const DEFAULT_AGENT: AgentSettings = { actionsEnabled: false };
export const loadAgent = () => load<AgentSettings>(KEYS.agent, DEFAULT_AGENT);
export const saveAgent = (value: AgentSettings) => save(KEYS.agent, value);

/** The button that does it, named the same wherever the reader is told to press it. */
export const CLEAR_LOCAL_LABEL = 'Clear this device';

/** Every key Lyra owns in this browser starts this way. The clear goes by it; the copy goes by LOCAL_COPY_KEYS. */
const LYRA_KEY = /^lyra[._:-]/;

/**
 * What the clear button removes, in the reader's words. The confirm sheet prints this list, so a
 * new kind of thing kept in this browser is added here when it is added to the app.
 */
export const CLEAR_LOCAL_REMOVES = [
  'Your holdings',
  'Your watchlist',
  'Your plan for each holding',
  'Your trade log and the reasons you wrote',
  'Your profile (name, email, currency, region)',
  'Your PIN lock',
  'Any AI key you entered',
  'Your community voting key',
  'The tickers you recently opened or searched',
  'Your preferences, alert settings and screen layout',
  'Saved prompts, research notes and setup answers',
  'Your lesson progress',
  'Your reflections on your trades',
  'The list of feedback you posted (the posts stay on GitHub)',
] as const;

/** What a copy leaves out, said in the sheet and in the file itself. */
export const LOCAL_COPY_LEAVES_OUT = 'Your PIN, any AI key, any Slack link and your community voting key are left out of the copy.';

/**
 * What a copy may carry: each key by its name and, for a key that holds a secret beside ordinary
 * settings, the fields that may go. Anything not named here is left out, so a new key or field
 * that identifies the reader or unlocks something stays out of the file until it is added here on
 * purpose. The clear still goes by the prefix: it removes everything, named here or not.
 */
const LOCAL_COPY_KEYS: Readonly<Record<string, 'all' | readonly string[]>> = {
  'lyra.portfolio.holdings': 'all',
  'lyra.watchlist.items': 'all',
  'lyra.holding.plans': 'all',
  'lyra.trades.logs': 'all',
  'lyra.trade.reasons': 'all',
  'lyra.changes': 'all',
  'lyra.recent.tickers.v1': 'all',
  'lyra.recent.off': 'all',
  // Learn's lesson progress (src/lib/learn-progress.ts): lessons and the days they were finished.
  'lyra.learn.progress': 'all',
  // The level chosen on Your learning path (src/lib/learn-level.ts): one of three words.
  'lyra.learn.level': 'all',
  // Practice's reflections on logged trades (src/lib/trade-reflections.ts): the reader's own answers.
  'lyra.trade.reflections': 'all',
  // Your feedback (src/lib/feedback/device.ts): each public issue's number, link, kind and first words.
  'lyra.feedback.issues': 'all',
  [KEYS.profile]: 'all',
  // Not apiKey.
  [KEYS.ai]: ['mode', 'provider', 'model'],
  // Not slackWebhook.
  [KEYS.notifications]: ['telegramEnabled', 'telegramChatId', 'whatsappPhone'],
  [KEYS.agent]: 'all',
  'lyra.preferences.v1': 'all',
  'lyra.alertPrefs': 'all',
  'lyra.notificationPrefs.v1': 'all',
  'lyra.chartIndicators.v2': 'all',
  'lyra.commandLayout.v1': 'all',
  'lyra.commandLayout.v2': 'all',
  'lyra.insightMode.v1': 'all',
  'lyra.metricStripOrder.v1': 'all',
  'lyra.momentumSlots': 'all',
  'lyra.nav.primaries.v1': 'all',
  'lyra.savedPrompts.v1': 'all',
  'lyra.researchQueue.v1': 'all',
  'lyra.onboarding.summary': 'all',
  'lyra.onboarding.progress': 'all',
};

export interface LocalCopy {
  app: 'lyra';
  kind: 'local-copy';
  savedAt: string;
  note: string;
  /** Each thing this browser held, under the name it is stored by. */
  data: Record<string, unknown>;
}

/**
 * One file of what the reader keeps in this browser: their book, profile, settings and notes.
 * It is built from LOCAL_COPY_KEYS, so the PIN hash, the AI key, the Slack link, the community
 * voting key and any key nobody has named are not in it. A value that is not JSON is kept as text.
 */
export function buildLocalCopy(storage: Storage, now: Date = new Date()): LocalCopy {
  const data: Record<string, unknown> = {};
  for (const [key, allowed] of Object.entries(LOCAL_COPY_KEYS)) {
    // The reader's own values, never another account's, under the plain name.
    const at = isOwn(key) ? ownKey(key) : key;
    const raw = at && storage.getItem(at);
    if (!raw) continue;
    let value: unknown = raw;
    try {
      value = JSON.parse(raw);
    } catch {
      /* kept as text */
    }
    if (allowed !== 'all') {
      // Only the named fields of a stored object go. Anything else under this key goes nowhere.
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const fields = value as Record<string, unknown>;
      value = Object.fromEntries(allowed.filter((field) => field in fields).map((field) => [field, fields[field]]));
    }
    data[key] = value;
  }
  return { app: 'lyra', kind: 'local-copy', savedAt: now.toISOString(), note: LOCAL_COPY_LEAVES_OUT, data };
}

/** Hand the reader the copy as one JSON file. False when this browser would not allow it. */
export function downloadLocalCopy(now: Date = new Date()): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const copy = buildLocalCopy(window.localStorage, now);
    const url = URL.createObjectURL(new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `lyra-copy-${now.toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

/** Wipe every Lyra-owned localStorage key (account, prefs, board slots, banners…). */
export function clearAllLocalData(): void {
  if (typeof window === 'undefined') return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && LYRA_KEY.test(key)) toRemove.push(key);
    }
    toRemove.forEach((key) => window.localStorage.removeItem(key));
    window.sessionStorage.removeItem(UNLOCK_FLAG);
  } catch {
    /* ignore */
  }
}

/** SHA-256 of the PIN with a fixed app prefix. Never store or log the raw PIN. */
export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`lyra:pin:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
