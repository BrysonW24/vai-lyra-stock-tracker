/**
 * "What Lyra knows about you" in plain words. Pure: the API route builds sections from the account's
 * rows and the screen builds the same ones from this device, so both read the same way. A read that
 * failed is `unavailable` - never an empty list, which would read as "Lyra holds nothing".
 */
import { HOLD_WORDS, holdTimeOf } from '@/lib/hold-time';
import type { KeptGroup } from '@/lib/knows/coverage';
import { NOTICED_DAYS, SIZE_TICKS, type PreferenceProfile } from '@/lib/preferences/profile';
import { WEEK } from '@/lib/preferences/schedule-settings';

export type Home = 'account' | 'device';
export type ClearItem = 'setup' | 'noticed' | 'capture';

/** Something the reader can do to a section where it sits, asked for twice. */
export interface Action {
  item: ClearItem;
  label: string;
  confirm: string;
}

export interface Fact {
  label: string;
  value: string;
}

export interface KnowsSection {
  id: 'setup' | 'book' | 'messages' | 'noticed' | 'records' | 'ai';
  title: string;
  home: Home;
  state: 'ok' | 'unavailable';
  facts: Fact[];
  /** Said when there are no facts. */
  empty: string;
  /** Where to correct it. */
  links: Array<{ href: string; label: string }>;
  actions?: Action[];
}

const unavailable = (section: Omit<KnowsSection, 'state' | 'facts'>): KnowsSection => ({
  ...section,
  state: 'unavailable',
  facts: [],
  actions: undefined,
});

const words = (value: string) => value.replaceAll('_', ' ');
const money = (value: number, currency?: string) => `${currency ? `${currency} ` : ''}${value.toLocaleString('en-AU')}`;

function fact(label: string, value: unknown, format: (value: never) => string = words as never): Fact[] {
  if (value === undefined || value === null || value === '') return [];
  return [{ label, value: format(value as never) }];
}

export interface SetupAnswers {
  displayName?: string | null;
  baseCurrency?: string | null;
  tradedBefore?: string | null;
  experienceLevel?: string | null;
  investingStyle?: string | null;
  preferredTimeframe?: string | null;
  riskComfort?: string | null;
  primaryGoal?: string | null;
  beginnerMotivation?: string | null;
  beginnerKnowledge?: string | null;
  beginnerInvolvement?: string | null;
  beginnerLearningStyle?: string | null;
  beginnerHorizon?: string | null;
  cashAvailable?: number | null;
  monthlyContribution?: number | null;
  maxPositionSizePct?: number | null;
  defaultTradeAmount?: number | null;
  primaryOutcome?: string | null;
  goalTarget?: number | null;
}

export function setupSection(answers: SetupAnswers | null, home: Home): KnowsSection {
  const base = {
    id: 'setup' as const,
    title: 'Setup answers',
    home,
    empty: 'You have not answered any setup questions.',
    links: [
      // The one question, which opens on the saved answers; plain /onboarding sends a finished account home.
      { href: '/onboarding?beat=profile&only=1', label: 'Answer again' },
      { href: '/account/profile', label: 'Name and currency' },
    ],
  };
  if (answers === null) return unavailable(base);
  const currency = answers.baseCurrency ?? undefined;
  // One answer kept in two values. An older pair that is none of the answers offered now is still shown as it was given.
  const hold = holdTimeOf(answers);
  const cash = (value: number) => money(value, currency);
  const facts = [
    ...fact('Name', answers.displayName, (v: string) => v),
    ...fact('Currency', answers.baseCurrency, (v: string) => v),
    // This device keeps that one answer when the rest are cleared, so it is not offered as clearable.
    ...(home === 'device' ? fact('Traded before', answers.tradedBefore) : []),
  ];
  const clearable = [
    ...(home === 'account' ? fact('Traded before', answers.tradedBefore) : []),
    ...fact('Experience', answers.experienceLevel),
    ...(hold ? fact('You hold for', HOLD_WORDS[hold].label, (v: string) => v) : fact('Style', answers.investingStyle)),
    ...(hold && hold !== 'unsure' ? [] : fact('Time frame', answers.preferredTimeframe)),
    ...fact('Comfort with risk', answers.riskComfort),
    ...fact('Main goal', answers.primaryGoal),
    ...fact('Why you are here', answers.beginnerMotivation),
    ...fact('What you know', answers.beginnerKnowledge),
    ...fact('How involved', answers.beginnerInvolvement),
    ...fact('How you learn', answers.beginnerLearningStyle),
    ...fact('How long you will hold', answers.beginnerHorizon),
    ...fact('Cash available', answers.cashAvailable, cash),
    ...fact('Monthly contribution', answers.monthlyContribution, cash),
    ...fact('Largest position', answers.maxPositionSizePct, (v: number) => `${v}% of the book`),
    ...fact('Usual trade size', answers.defaultTradeAmount, cash),
    ...fact('Outcome you want', answers.primaryOutcome),
    ...fact('Money goal', answers.goalTarget, cash),
  ];
  return {
    ...base,
    state: 'ok',
    facts: [...facts, ...clearable],
    actions: clearable.length
      ? [{ item: 'setup', label: 'Clear my answers', confirm: home === 'account'
        ? 'This removes your setup answers and money figures. Your name and currency stay.'
        : 'This removes your setup answers and money figures. Your name and whether you have traded before stay.' }]
      : [],
  };
}

export interface BookCounts {
  holdings: number;
  watchlist: number;
  levels: number;
  trades: number;
  /** Null while the account has nowhere to keep them, so they stay on the device that wrote them. */
  plans: number | null;
  reasons: number | null;
}

export function bookSection(counts: BookCounts | null, home: Home): KnowsSection {
  const base = {
    id: 'book' as const,
    title: 'Holdings and watchlist',
    home,
    empty: 'No holdings, watched names or logged trades.',
    links: [
      { href: '/portfolio', label: 'Edit holdings' },
      { href: '/watchlist', label: 'Edit watchlist' },
      { href: '/trades', label: 'Edit trades' },
    ],
  };
  if (counts === null) return unavailable(base);
  const written = (n: number | null, page: string) => (n === null ? 'kept on the device you wrote them on' : n ? `${n}, shown on ${page}` : '0');
  const facts: Fact[] = [
    { label: 'Holdings', value: String(counts.holdings) },
    { label: 'Names you watch', value: String(counts.watchlist) },
    { label: 'Price levels you set', value: String(counts.levels) },
    { label: 'Trades you logged', value: String(counts.trades) },
    { label: 'Holding plans you wrote', value: written(counts.plans, 'Portfolio') },
    { label: 'Reasons you wrote for trades', value: written(counts.reasons, 'Trade Log') },
  ];
  const any = [counts.holdings, counts.watchlist, counts.levels, counts.trades, counts.plans, counts.reasons].some(Boolean);
  return { ...base, state: 'ok', facts: any ? facts : [] };
}

export interface MessageFacts {
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  timezone?: string | null;
  alertMode?: string | null;
  /** Channel names only, never an address. */
  channels?: string[];
  /** A Telegram channel is saved but whether this account confirmed the chat cannot be read. */
  telegramUnconfirmed?: boolean;
  mutedSymbols?: string[];
  mutedThemes?: string[];
  dailyDigest?: boolean;
  weeklyDigest?: boolean;
  /** Null while no schedule has been saved. */
  schedule: { morning: string | null; evening: string | null; days: number[]; morningDays: number[] } | null;
}

export function messageSection(prefs: MessageFacts | null, home: Home): KnowsSection {
  const base = {
    id: 'messages' as const,
    title: 'How Lyra messages you',
    home,
    empty: 'No message choices saved.',
    links: [
      { href: '/account/schedule', label: 'Edit schedule' },
      { href: '/account/notifications', label: 'Edit alerts' },
    ],
  };
  if (prefs === null) return unavailable(base);
  const onOff = (value: boolean) => (value ? 'on' : 'off');
  const dayNames = (ids: number[]) => WEEK.filter((day) => ids.includes(day.id)).map((day) => day.short).join(', ') || 'none';
  const list = (values: string[] | undefined) => (values?.length ? values.join(', ') : undefined);
  return {
    ...base,
    state: 'ok',
    facts: [
      ...(home === 'account' ? [{ label: 'Channels', value: list(prefs.channels) ?? (prefs.telegramUnconfirmed ? 'none confirmed' : 'none connected') }] : []),
      ...(prefs.telegramUnconfirmed ? [{ label: 'Telegram', value: 'the connection cannot be confirmed' }] : []),
      ...fact('Alert mode', prefs.alertMode),
      { label: 'Quiet hours', value: prefs.quietHoursEnabled ? `${prefs.quietStart} to ${prefs.quietEnd}` : 'off' },
      ...fact('Time zone', prefs.timezone),
      ...(prefs.dailyDigest === undefined ? [] : [{ label: 'Daily summary', value: onOff(prefs.dailyDigest) }]),
      ...(prefs.weeklyDigest === undefined ? [] : [{ label: 'Weekly report', value: onOff(prefs.weeklyDigest) }]),
      ...fact('Muted names', list(prefs.mutedSymbols), (v: string) => v),
      ...fact('Muted themes', list(prefs.mutedThemes)),
      ...(prefs.schedule
        ? [
            { label: 'Morning time', value: prefs.schedule.morning ?? 'off' },
            { label: 'Morning days', value: dayNames(prefs.schedule.morningDays) },
            { label: 'Evening time', value: prefs.schedule.evening ?? 'off' },
            { label: 'Evening days', value: dayNames(prefs.schedule.days) },
          ]
        : []),
    ],
  };
}

export interface NoticedFacts {
  /** Null when no profile is saved, or there is nowhere to keep one yet. */
  profile: PreferenceProfile | null;
  /** Account only: whether Lyra keeps what you open and ask, and how much it holds. */
  capture?: { on: boolean; activity: number; chat: number };
  /** Solo only: how many names this browser remembers being opened or searched. */
  opened?: number;
}

export function noticedSection(noticed: NoticedFacts | null, home: Home): KnowsSection {
  const base = {
    id: 'noticed' as const,
    title: 'What Lyra noticed',
    home,
    empty: 'Lyra has not noticed anything about you.',
    links: home === 'account' ? [{ href: '/twin', label: 'What it adds up to' }] : [],
  };
  if (noticed === null) return unavailable(base);
  const { profile, capture, opened = 0 } = noticed;
  const sizes = profile?.capTiers.map((id) => SIZE_TICKS.find((tier) => tier.id === id)?.label ?? id) ?? [];
  const lapses = (at: string) => new Date(Date.parse(at) + NOTICED_DAYS * 86_400_000).toISOString().slice(0, 10);
  const noticedFacts = (profile?.noticed ?? []).map((item) => ({
    label: `You asked about ${item.symbol}`,
    value: `forgotten after ${lapses(item.at)}`,
  }));
  const captured: Fact[] = capture
    ? [
        { label: 'Keeping what you open and ask', value: capture.on ? 'on' : 'off' },
        ...(capture.activity ? [{ label: 'Things you opened, kept', value: String(capture.activity) }] : []),
        ...(capture.chat ? [{ label: 'Chat messages kept', value: String(capture.chat) }] : []),
      ]
    : opened
      ? [{ label: 'Names you opened or searched, kept', value: String(opened) }]
      : [];
  const something = noticedFacts.length > 0 || opened > 0 || Boolean(capture && capture.activity + capture.chat > 0);
  return {
    ...base,
    state: 'ok',
    facts: [...(sizes.length ? [{ label: 'Company sizes you ticked', value: sizes.join(', ') }] : []), ...captured, ...noticedFacts],
    actions: [
      ...(something
        ? [{ item: 'noticed' as const, label: 'Clear what was noticed', confirm: 'This deletes what Lyra kept about what you opened and asked. It cannot be undone.' }]
        : []),
      ...(capture?.on
        ? [{ item: 'capture' as const, label: 'Stop keeping it', confirm: 'Lyra will stop keeping what you open and ask. What is already kept stays until you clear it.' }]
        : []),
    ],
  };
}

/** What the download finds by a confirmed Telegram chat or a confirmed email. Null means that read failed. */
export interface LinkedCounts {
  signups: number | null;
  circle: { members: number; messages: number; requests: number; notes: number; ratings: number } | null;
}

function linkedFacts({ signups, circle }: LinkedCounts): Fact[] {
  const kept = (label: string, count: number, where: string): Fact[] =>
    count ? [{ label, value: `${count} kept in ${where}, in the download` }] : [];
  const store = "Lyra's Telegram circle store";
  return [
    ...(signups === null
      ? [{ label: 'Evening briefing sign-ups', value: 'data unavailable' }]
      : kept('Evening briefing sign-ups, also ones made signed out', signups, "Lyra's database")),
    ...(circle === null
      ? [{ label: 'Telegram circle', value: 'data unavailable' }]
      : [
          ...kept('Telegram circle membership: name, topics and holdings', circle.members, store),
          ...kept('Telegram circle chat messages from the last 7 days', circle.messages, store),
          ...kept('Telegram circle ticker requests', circle.requests, store),
          ...kept('Telegram circle notes you sent', circle.notes, store),
          ...kept('Your thumbs up or down on Telegram circle reads', circle.ratings, store),
        ]),
  ];
}

/** Everything else kept, counted by kind. A null list means a read failed. */
export function recordsSection(kept: Array<{ group: KeptGroup; count: number }> | null, linked: LinkedCounts): KnowsSection {
  const base = {
    id: 'records' as const,
    title: 'Also kept about you',
    home: 'account' as const,
    // Not "nothing is kept": a circle chat that was never connected cannot be matched to this account.
    empty: 'Nothing else was found for your account, connected chats or confirmed email.',
    links: [] as KnowsSection['links'],
  };
  if (kept === null) return unavailable(base);
  const some = kept.filter(({ count }) => count > 0);
  return {
    ...base,
    state: 'ok',
    facts: [
      ...some.map(({ group, count }) => ({ label: group.label, value: `${count} kept, ${group.page ? `shown on ${group.page.label}` : 'in the download'}` })),
      ...linkedFacts(linked),
    ],
    links: some.flatMap(({ group }) => (group.page ? [group.page] : [])),
  };
}

export function aiSection(hasKey: boolean, provider: string): KnowsSection {
  return {
    id: 'ai',
    title: 'Your AI key',
    home: 'device',
    state: 'ok',
    facts: hasKey ? [{ label: 'Your own key', value: `saved for ${provider}, never shown here` }] : [],
    empty: 'No AI key of your own is saved.',
    links: [{ href: '/account/ai', label: 'Change or remove' }],
  };
}

/** The facts "Name and currency" speaks for, on its own row; the rest of that section is the setup answers. */
const NAMED = ['Name', 'Currency'];
/** What an account's message section holds only once a choice was saved: quiet hours and summaries have defaults. */
const CHOSEN = ['Alert mode', 'Time zone', 'Telegram', 'Muted names', 'Muted themes', 'Morning time'];

/** Whether a section holds something of the reader's. A default nobody chose, or an on/off switch, is not. */
export function holdsSomething(section: KnowsSection): boolean {
  const { facts } = section;
  switch (section.id) {
    case 'setup':
      return facts.some((item) => !NAMED.includes(item.label));
    case 'messages':
      if (section.home === 'device') return facts.length > 0;
      return facts.some((item) => CHOSEN.includes(item.label) || (item.label === 'Channels' && !['none connected', 'none confirmed'].includes(item.value)));
    case 'noticed':
      return Boolean(section.actions?.some((action) => action.item === 'noticed')) || facts.some((item) => item.label === 'Company sizes you ticked');
    case 'records':
      return facts.some((item) => item.value !== 'data unavailable');
    default:
      return facts.length > 0;
  }
}

export interface Held {
  account: number;
  device: number;
  /** Something could not be read, so there may be more than these. */
  unsure: boolean;
}

/**
 * How many things Lyra holds and where each is kept: one for each row of the page that holds something.
 * A row that could not be read is never counted as empty; it makes the count "at least".
 */
export function heldThings(sections: KnowsSection[], facts: { held: boolean; unsure: boolean }): Held {
  const held: Held = { account: facts.held ? 1 : 0, device: 0, unsure: facts.unsure };
  for (const section of sections) {
    if (section.state === 'unavailable' || section.facts.some((item) => item.value === 'data unavailable')) held.unsure = true;
    if (section.state === 'unavailable') continue;
    held[section.home] += Number(holdsSomething(section));
    if (section.id === 'setup') held[section.home] += Number(section.facts.some((item) => NAMED.includes(item.label)));
  }
  return held;
}
