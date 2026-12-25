import { BRIEFINGS_ONLY } from '@/lib/notifications/briefing-mode';
import { randomUUID } from 'node:crypto';
import { accountReadsOn, marketReadsOf } from '@/lib/preferences/market-reads';
import { NextRequest, NextResponse } from 'next/server';
import { readSave, SETTINGS_SAVE_BYTES } from '@/lib/api/body';
import { saveRefused } from '@/lib/api/save-refused';
import { createSupabaseServerClient, createSupabaseServiceClient } from '@/lib/supabase/server';
import { voiceFirstName } from '@/lib/notifications/voice';
import { chatProofAvailable, withProvenTelegram } from '@/lib/notifications/chat-proof';
import { readMovesUsed } from '@/lib/notifications/moves-used';
import { DEFAULT_NOTIFICATION_PREFERENCES, isVoiceId, type NotificationPreferences } from '@/lib/notifications/types';
import { record } from '@/lib/messaging/ledger';
import { sendTelegramMessage } from '@/lib/notifications/telegram';
import { sendWhatsAppMessage } from '@/lib/notifications/whatsapp';
import { isValidSlackWebhook, sendSlackMessage } from '@/lib/notifications/slack';
import { validTimezone } from '@/lib/timezone';
import { unlinkChat } from '@/lib/people/link';

/**
 * Notification-channel write API. Saves where a user wants alerts delivered (Telegram
 * chat id, WhatsApp number, or the user's own Slack incoming-webhook URL) into
 * notification_channels, scoped to the signed-in user via RLS so the destination is
 * only ever visible to that user. The Telegram bot token / WhatsApp Business
 * credentials live server-side in the worker, never here; the Slack webhook is the
 * user's own secret and is only ever POSTed to hooks.slack.com.
 */

type ChannelType = 'telegram' | 'whatsapp' | 'slack';
const CHANNEL_TYPES: readonly ChannelType[] = ['telegram', 'whatsapp', 'slack'];
const isChannelType = (value: unknown): value is ChannelType => CHANNEL_TYPES.includes(value as ChannelType);

interface SaveChannelRequest {
  channelType: ChannelType;
  destination: string;
  label?: string;
}

interface PreferenceRow {
  alerts_enabled?: boolean | null;
  digest_enabled?: boolean | null;
  weekly_digest_enabled?: boolean | null;
  push_enabled?: boolean | null;
  telegram_enabled?: boolean | null;
  whatsapp_enabled?: boolean | null;
  slack_enabled?: boolean | null;
  voice_preset?: string | null;
  quiet_hours_enabled?: boolean | null;
  quiet_start?: string | null;
  quiet_end?: string | null;
  timezone?: string | null;
  min_signal_score?: number | null;
  paper_bot_alerts?: boolean | null;
  order_approval_alerts?: boolean | null;
  strong_setup_enabled?: boolean | null;
  watchlist_movement_alerts?: boolean | null;
  level_alerts?: boolean | null;
  portfolio_movement_alerts?: boolean | null;
  macro_alerts?: boolean | null;
  theme_alerts?: boolean | null;
  mute_all?: boolean | null;
  muted_until?: string | null;
  muted_symbols?: string[] | null;
  muted_themes?: string[] | null;
  alert_mode?: string | null;
  max_alerts_per_hour?: number | null;
}

interface PreferencePatchBody {
  preferences?: Partial<NotificationPreferences>;
}

const demoResponse = () =>
  NextResponse.json(
    { ok: false, demo: true, error: 'Supabase not configured - running in demo mode.' },
    { status: 200 },
  );

const unauthenticated = () =>
  NextResponse.json({ ok: false, error: 'Sign in to set up notifications.' }, { status: 401 });

interface ChannelVerificationResult {
  /** Real outcome of the first send - the source of truth for whether the channel works. */
  status: 'sent' | 'demo_logged' | 'failed';
  /** True only when the destination was actually reached; gates dispatch + the enabled flag. */
  verified: boolean;
  /** UI-facing line explaining what happened, in plain language. */
  message: string;
  /** Provider error (redacted by the adapter) when the send failed. */
  error?: string;
}

/**
 * Attempt a real first send to a freshly-saved chat destination and report the truth. This is the
 * verification probe behind Fix 1: a raw chat id / phone number is only proven once a send to it
 * actually lands. Never throws - the adapters return a status instead of raising. A 'demo_logged'
 * result means no provider is configured server-side, so the destination genuinely cannot be
 * verified yet (not a silent success). This probe is chat-only; it never touches web push.
 */
async function verifyChatChannel(channelType: ChannelType, destination: string): Promise<ChannelVerificationResult> {
  const probeKey = `verify:${channelType}:${destination}:${randomUUID()}`;
  const probeText =
    'Lyra is confirming this channel. You are now set up to receive Lyra alerts here. Research, not advice.';

  const result =
    channelType === 'telegram'
      ? await sendTelegramMessage(destination, probeText, probeKey)
      : channelType === 'slack'
        ? await sendSlackMessage(destination, probeText, probeKey)
        : await sendWhatsAppMessage(destination, probeText, probeKey);

  if (result.status === 'sent') {
    return { status: 'sent', verified: true, message: 'Channel verified - we reached this chat. Alerts are on.' };
  }
  if (result.status === 'demo_logged') {
    return {
      status: 'demo_logged',
      verified: false,
      message:
        channelType === 'telegram'
          ? 'Saved, but not verified yet - the Telegram bot is not configured in this environment, so we could not confirm delivery. Open the bot and send /start, then save again.'
          : 'Saved, but not verified yet - WhatsApp is not configured in this environment, so we could not confirm delivery.',
    };
  }
  return {
    status: 'failed',
    verified: false,
    message:
      channelType === 'telegram'
        ? 'We could not reach this chat yet - open the bot and send /start, then save again.'
        : channelType === 'slack'
          ? 'We could not reach this Slack webhook - check the URL (it must start with https://hooks.slack.com/services/) and that the webhook still exists.'
          : 'We could not reach this number yet - check it and try again, and make sure you have messaged the business number first.',
    error: result.errorMessage,
  };
}

function hhmm(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : fallback;
}

function coercePrefs(
  row: PreferenceRow | null | undefined,
  channels: Array<{ channel_type: string; is_verified?: boolean | null }>,
  activePushCount: number,
): NotificationPreferences {
  // Only VERIFIED chat channels count as "on" - an unverified row exists but does not deliver
  // (dispatch filters on is_verified), so the toggle must not claim it is active. Null is_verified
  // (legacy rows) is treated as verified so pre-existing working channels are not regressed.
  const hasTelegram = channels.some((channel) => channel.channel_type === 'telegram' && channel.is_verified !== false);
  const hasWhatsApp = channels.some((channel) => channel.channel_type === 'whatsapp' && channel.is_verified !== false);
  const hasSlack = channels.some((channel) => channel.channel_type === 'slack' && channel.is_verified !== false);
  const prefs = row || {};

  return {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    instantAlerts: prefs.alerts_enabled ?? DEFAULT_NOTIFICATION_PREFERENCES.instantAlerts,
    dailyDigest: prefs.digest_enabled ?? DEFAULT_NOTIFICATION_PREFERENCES.dailyDigest,
    weeklyDigest: prefs.weekly_digest_enabled ?? DEFAULT_NOTIFICATION_PREFERENCES.weeklyDigest,
    pushEnabled: Boolean((prefs.push_enabled ?? DEFAULT_NOTIFICATION_PREFERENCES.pushEnabled) && activePushCount > 0),
    telegramEnabled: Boolean((prefs.telegram_enabled ?? false) || hasTelegram),
    whatsappEnabled: Boolean((prefs.whatsapp_enabled ?? false) || hasWhatsApp),
    slackEnabled: Boolean((prefs.slack_enabled ?? false) || hasSlack),
    voice: isVoiceId(prefs.voice_preset) ? prefs.voice_preset : DEFAULT_NOTIFICATION_PREFERENCES.voice,
    quietHoursEnabled: prefs.quiet_hours_enabled ?? DEFAULT_NOTIFICATION_PREFERENCES.quietHoursEnabled,
    quietStart: hhmm(prefs.quiet_start, DEFAULT_NOTIFICATION_PREFERENCES.quietStart),
    quietEnd: hhmm(prefs.quiet_end, DEFAULT_NOTIFICATION_PREFERENCES.quietEnd),
    timezone: prefs.timezone || DEFAULT_NOTIFICATION_PREFERENCES.timezone,
    minRelevanceScore: prefs.min_signal_score ?? DEFAULT_NOTIFICATION_PREFERENCES.minRelevanceScore,
    paperTradeAlerts: prefs.paper_bot_alerts ?? DEFAULT_NOTIFICATION_PREFERENCES.paperTradeAlerts,
    orderApprovalAlerts: prefs.order_approval_alerts ?? DEFAULT_NOTIFICATION_PREFERENCES.orderApprovalAlerts,
    strongSetupAlerts: prefs.strong_setup_enabled ?? true,
    watchlistMovementAlerts: prefs.watchlist_movement_alerts ?? DEFAULT_NOTIFICATION_PREFERENCES.watchlistMovementAlerts,
    levelAlerts: prefs.level_alerts ?? DEFAULT_NOTIFICATION_PREFERENCES.levelAlerts,
    portfolioMovementAlerts: prefs.portfolio_movement_alerts ?? DEFAULT_NOTIFICATION_PREFERENCES.portfolioMovementAlerts,
    macroAlerts: prefs.macro_alerts ?? DEFAULT_NOTIFICATION_PREFERENCES.macroAlerts,
    themeAlerts: prefs.theme_alerts ?? DEFAULT_NOTIFICATION_PREFERENCES.themeAlerts,
    // muteAll resolves the same way the dispatch loader does: the indefinite mode OR an
    // unexpired timed snooze. The client hydrates its badge from this.
    muteAll:
      Boolean(prefs.mute_all) ||
      (prefs.muted_until ? new Date(prefs.muted_until).getTime() > Date.now() : false),
    mutedSymbols: prefs.muted_symbols ?? DEFAULT_NOTIFICATION_PREFERENCES.mutedSymbols,
    mutedThemes: prefs.muted_themes ?? DEFAULT_NOTIFICATION_PREFERENCES.mutedThemes,
    // The same test the dispatcher makes: the column default is not a choice.
    perStockPings: ['live', 'quiet', 'custom'].includes(prefs.alert_mode ?? ''),
    alertMode:
      prefs.alert_mode === 'quiet' || prefs.alert_mode === 'muted' || prefs.alert_mode === 'custom'
        ? prefs.alert_mode
        : DEFAULT_NOTIFICATION_PREFERENCES.alertMode,
    maxAlertsPerHour:
      typeof prefs.max_alerts_per_hour === 'number' && Number.isFinite(prefs.max_alerts_per_hour)
        ? prefs.max_alerts_per_hour
        : DEFAULT_NOTIFICATION_PREFERENCES.maxAlertsPerHour,
  };
}

function runningSnooze(row: PreferenceRow | null): string | null {
  return row?.muted_until && new Date(row.muted_until).getTime() > Date.now() ? row.muted_until : null;
}

function hasOwn<T extends object>(object: T, key: keyof NotificationPreferences | 'mutedUntil'): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

/** PostgREST / Postgres codes for a table that is not there. */
const NO_TABLE = new Set(['42P01', 'PGRST205']);

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const [{ data: prefRow, error: prefError }, { data: channels, error: channelError }, { count: activePushCount, error: pushError }, { data: profile }, movesUsed] = await Promise.all([
      supabase.from('user_alert_preferences').select('*').eq('user_id', user.id).maybeSingle(),
      supabase
        .from('notification_channels')
        .select('id, channel_type, destination, is_active, is_verified, verified_at, channel_label')
        .eq('user_id', user.id)
        .eq('is_active', true),
      supabase
        .from('push_subscriptions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_active', true),
      supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
      readMovesUsed(supabase, user.id),
    ]);

    // A failed read is said, never answered with the defaults: a screen that saves the settings back would
    // write them over the real ones. A table that is not there (an un-migrated database) holds nothing, so
    // its defaults are the truth. The name below is only for the greeting, so without it there is none.
    const missing = (error: { code?: string } | null) => !error || NO_TABLE.has(String(error.code ?? ''));
    if (!missing(prefError) || !missing(channelError) || !missing(pushError)) {
      return NextResponse.json({ ok: false, readFailed: true, error: 'Your alert settings could not be read just now.' }, { status: 503 });
    }

    // The proof is server-only, so it is read with the service key.
    const server = createSupabaseServiceClient();
    const connected = await withProvenTelegram(server, user.id, channels || []);

    // Only offered once the reads are being sent. A failed read hides the switch rather than guess it.
    let marketReads: { on: boolean } | null = null;
    if (accountReadsOn()) {
      const { data: profileRow, error: profileError } = await supabase.from('preference_profiles').select('profile').eq('user_id', user.id).maybeSingle();
      if (!profileError) marketReads = { on: marketReadsOf(profileRow?.profile).on };
    }

    return NextResponse.json({
      ok: true,
      marketReads,
      // Null when it could not be read. The settings above are still true, so that alone does not fail the answer.
      movesUsed,
      ...(prefRow?.frequency === BRIEFINGS_ONLY ? { briefingsOnly: true } : {}),
      voiceFirstName: voiceFirstName(profile),
      preferences: coercePrefs(prefRow as PreferenceRow | null, connected, activePushCount || 0),
      // Kept apart from the preferences, so a screen that saves them all back never writes it.
      snoozedUntil: runningSnooze(prefRow as PreferenceRow | null),
      channels: connected,
      telegramConnect: server ? await chatProofAvailable(server) : false,
      push: {
        activeSubscriptions: activePushCount || 0,
        vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '',
        configured: Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
      },
    });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const sent = await readSave<PreferencePatchBody | Partial<NotificationPreferences>>(request, SETTINGS_SAVE_BYTES);
    if (sent.refusal) return sent.refusal;
    const body = sent.body;
    const preferences = 'preferences' in body && body.preferences ? body.preferences : (body as Partial<NotificationPreferences>);
    const patch: Record<string, unknown> = { user_id: user.id, updated_at: new Date().toISOString() };

    if (hasOwn(preferences, 'instantAlerts')) patch.alerts_enabled = Boolean(preferences.instantAlerts);
    if (hasOwn(preferences, 'dailyDigest')) patch.digest_enabled = Boolean(preferences.dailyDigest);
    if (hasOwn(preferences, 'weeklyDigest')) patch.weekly_digest_enabled = Boolean(preferences.weeklyDigest);
    if (hasOwn(preferences, 'pushEnabled')) patch.push_enabled = Boolean(preferences.pushEnabled);
    if (hasOwn(preferences, 'telegramEnabled')) patch.telegram_enabled = Boolean(preferences.telegramEnabled);
    if (hasOwn(preferences, 'whatsappEnabled')) patch.whatsapp_enabled = Boolean(preferences.whatsappEnabled);
    if (hasOwn(preferences, 'slackEnabled')) patch.slack_enabled = Boolean(preferences.slackEnabled);
    // A value that is missing, null or not one of the known ones is ignored: it never turns into a default or
    // into 'live', so a saved choice (a muted account, a voice, a quiet time) survives a blank or odd request.
    if (isVoiceId(preferences.voice)) patch.voice_preset = preferences.voice;
    if (hasOwn(preferences, 'quietHoursEnabled')) patch.quiet_hours_enabled = Boolean(preferences.quietHoursEnabled);
    if (typeof preferences.quietStart === 'string' && preferences.quietStart.trim()) patch.quiet_start = preferences.quietStart;
    if (typeof preferences.quietEnd === 'string' && preferences.quietEnd.trim()) patch.quiet_end = preferences.quietEnd;
    const timezone = validTimezone(preferences.timezone);
    if (timezone) patch.timezone = timezone;
    if (typeof preferences.minRelevanceScore === 'number' && Number.isFinite(preferences.minRelevanceScore)) {
      // Fall back to the schema default (40), not a stray 75 - the literal divergence the audit
      // flagged (V6): a PATCH that clears the field used to write a different value than the default.
      patch.min_signal_score = Math.min(Math.max(preferences.minRelevanceScore, 0), 100);
    }
    if (hasOwn(preferences, 'paperTradeAlerts')) patch.paper_bot_alerts = Boolean(preferences.paperTradeAlerts);
    if (hasOwn(preferences, 'orderApprovalAlerts')) patch.order_approval_alerts = Boolean(preferences.orderApprovalAlerts);
    if (typeof preferences.strongSetupAlerts === 'boolean') patch.strong_setup_enabled = preferences.strongSetupAlerts;
    if (hasOwn(preferences, 'watchlistMovementAlerts')) patch.watchlist_movement_alerts = Boolean(preferences.watchlistMovementAlerts);
    if (hasOwn(preferences, 'levelAlerts')) patch.level_alerts = Boolean(preferences.levelAlerts);
    if (hasOwn(preferences, 'portfolioMovementAlerts')) patch.portfolio_movement_alerts = Boolean(preferences.portfolioMovementAlerts);
    if (hasOwn(preferences, 'macroAlerts')) patch.macro_alerts = Boolean(preferences.macroAlerts);
    if (hasOwn(preferences, 'themeAlerts')) patch.theme_alerts = Boolean(preferences.themeAlerts);
    // Mutes - the server-enforced half of the AccountMenu mute controls (migration 051). muteAll is
    // the indefinite "Muted" mode; mutedUntil a timed snooze (null clears it; an unparseable value
    // stores null - failing OPEN mirrors the dispatch loader, which never lets a bad value mute
    // everything forever). Symbol/theme lists are capped + normalised, never trusted raw.
    // Only a real true or false: a null or odd value never lifts a mute.
    if (typeof (preferences as { muteAll?: unknown }).muteAll === 'boolean') patch.mute_all = (preferences as { muteAll: boolean }).muteAll;
    if (hasOwn(preferences, 'mutedUntil')) {
      const raw = (preferences as { mutedUntil?: unknown }).mutedUntil;
      const parsed = typeof raw === 'string' || typeof raw === 'number' ? new Date(raw) : null;
      patch.muted_until = parsed && Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
    }
    const normaliseList = (value: unknown): string[] =>
      Array.isArray(value)
        ? Array.from(
            new Set(
              value
                .filter((item): item is string => typeof item === 'string')
                .map((item) => item.trim().toUpperCase())
                .filter((item) => item.length > 0 && item.length <= 24),
            ),
          ).slice(0, 100)
        : [];
    {
      const mode = (preferences as { alertMode?: unknown }).alertMode;
      if (mode === 'live' || mode === 'quiet' || mode === 'muted' || mode === 'custom') patch.alert_mode = mode;
      const cap = (preferences as { maxAlertsPerHour?: unknown }).maxAlertsPerHour;
      if (typeof cap === 'number' && Number.isFinite(cap)) patch.max_alerts_per_hour = Math.max(0, Math.min(60, Math.round(cap)));
    }
    if (hasOwn(preferences, 'mutedSymbols')) patch.muted_symbols = normaliseList(preferences.mutedSymbols);
    if (hasOwn(preferences, 'mutedThemes')) {
      // Themes are matched case-insensitively by the router; store lowercase for readability.
      patch.muted_themes = normaliseList(preferences.mutedThemes).map((item) => item.toLowerCase());
    }

    const { error } = await supabase.from('user_alert_preferences').upsert(patch, { onConflict: 'user_id' });
    if (error) return NextResponse.json({ ok: false, error: saveRefused(error, 'notifications.preferences', 'Lyra could not save your alert choices, try again.') }, { status: 400 });
    if (patch.mute_all === true || (typeof patch.muted_until === 'string' && Date.parse(patch.muted_until) > Date.now())) await record({ type: 'alert', channel: 'app', metric: 'paused' });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const body = (await request.json()) as SaveChannelRequest;
    const channelType = body.channelType;
    if (!isChannelType(channelType)) {
      return NextResponse.json({ ok: false, error: 'channelType must be telegram, whatsapp, or slack' }, { status: 400 });
    }

    // Telegram connects by link only (telegram/pair).
    if (channelType === 'telegram') {
      return NextResponse.json({ ok: false, error: 'Telegram connects with the Connect Telegram button, not a typed chat ID.' }, { status: 400 });
    }

    const destination = (body.destination || '').trim();
    if (!destination) {
      return NextResponse.json({ ok: false, error: 'A destination is required' }, { status: 400 });
    }
    if (channelType === 'whatsapp') {
      const cleaned = destination.replace(/[^\d+]/g, '');
      if (!/^\+?\d{7,15}$/.test(cleaned)) {
        return NextResponse.json({ ok: false, error: 'Enter a valid phone number in international format, e.g. +61400000000' }, { status: 400 });
      }
    }
    // SSRF fence: a Slack destination is a URL this server will POST to, so it must be a
    // real hooks.slack.com incoming webhook - nothing else is ever accepted or stored.
    if (channelType === 'slack' && !isValidSlackWebhook(destination)) {
      return NextResponse.json(
        { ok: false, error: 'Enter a Slack incoming-webhook URL (it starts with https://hooks.slack.com/services/).' },
        { status: 400 },
      );
    }

    // One active channel per type: deactivate existing, then upsert the chosen one. The row is saved
    // UNVERIFIED (is_verified=false): a raw chat id / phone number is not proof we can actually reach
    // that chat, so it must not deliver until a real send confirms it. dispatch only sends to verified
    // chat channels (loadActiveChannels filters is_verified), so an unconfirmed destination can no
    // longer silently black-hole alerts while the UI claims "saved".
    await supabase.from('notification_channels').update({ is_active: false }).eq('user_id', user.id).eq('channel_type', channelType);

    const { data, error } = await supabase
      .from('notification_channels')
      .upsert(
        {
          user_id: user.id,
          channel_type: channelType,
          destination,
          // Kept as saved when the request names none: a reconnect of the same destination never clears the label.
          ...(typeof body.label === 'string' ? { channel_label: body.label } : {}),
          is_active: true,
          is_verified: false,
          verified_at: null,
        },
        { onConflict: 'user_id,channel_type,destination' },
      )
      .select()
      .single();

    if (error) {
      return NextResponse.json({ ok: false, error: saveRefused(error, 'notifications.channel', 'Lyra could not save where your alerts go, try again.') }, { status: 400 });
    }

    // Attempt a real first send to confirm the destination actually works, and report the truth.
    // - 'sent'        => destination confirmed; mark the channel verified and enable the preference.
    // - 'demo_logged' => no provider configured server-side; we genuinely cannot verify, so the
    //                    channel stays unverified and the UI is told so (not a false "saved").
    // - 'failed'      => the provider rejected the destination (e.g. wrong chat id, bad number);
    //                    stays unverified and the real error is surfaced.
    const verification = await verifyChatChannel(channelType, destination);

    if (verification.status === 'sent') {
      await supabase
        .from('notification_channels')
        .update({ is_verified: true, verified_at: new Date().toISOString() })
        .eq('user_id', user.id)
        .eq('channel_type', channelType)
        .eq('destination', destination);

      await supabase.from('user_alert_preferences').upsert(
        {
          user_id: user.id,
          [`${channelType}_enabled`]: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      );
    }

    return NextResponse.json({ ok: true, data, verification });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const body = (await request.json()) as { channelType: ChannelType };
    if (!isChannelType(body.channelType)) {
      return NextResponse.json({ ok: false, error: 'channelType must be telegram, whatsapp, or slack' }, { status: 400 });
    }

    // The chat is read first: once the channel is off, nothing here says which chat it was.
    const chats =
      body.channelType === 'telegram'
        ? (((await supabase.from('notification_channels').select('destination').eq('user_id', user.id).eq('channel_type', 'telegram')).data as { destination?: unknown }[] | null) ?? [])
            .map((row) => String(row.destination ?? '').trim())
            .filter(Boolean)
        : [];

    const { error } = await supabase
      .from('notification_channels')
      .update({ is_active: false })
      .eq('user_id', user.id)
      .eq('channel_type', body.channelType);

    if (error) {
      return NextResponse.json({ ok: false, error: saveRefused(error, 'notifications.remove', 'Lyra could not turn this off, try again.') }, { status: 400 });
    }

    // STOP takes the chat off the person's record; disconnecting here does the same. It never fails the disconnect.
    for (const chat of new Set(chats)) await unlinkChat(chat).catch(() => false);

    await supabase.from('user_alert_preferences').upsert(
      {
        user_id: user.id,
        [`${body.channelType}_enabled`]: false,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
  }
}
