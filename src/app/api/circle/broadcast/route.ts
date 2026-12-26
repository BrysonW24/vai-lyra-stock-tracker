import { NextRequest, NextResponse } from 'next/server';
import { readTextCapped } from '@/lib/api/size-limit';
import { getBriefings } from '@/lib/briefing-live';
import { cuesOn, eventsFromBriefing } from '@/lib/circle/cues';
import { z } from 'zod';
import { sendAccountReads } from '@/lib/circle/account-reads';
import { holdWithMemory } from '@/lib/circle/account-hold';
import { durableReadClaims } from '@/lib/circle/read-claims';
import { sendCircleRead, type ReadStep } from '@/lib/circle/broadcast';
import { ClaimUnanswered, confirmedEmail, goalChecks } from '@/lib/circle/goal-checks';
import { goalCard } from '@/lib/circle/goal-own-price';
import { drawGoalPicture } from '@/lib/circle/goal-picture';
import { readGoalIdeaRows, readStanding } from '@/lib/circle/goal-read';
import { goalPage, sendGoalMessages } from '@/lib/circle/goal-send';
import { shortReadsIo } from '@/lib/circle/short-reads';
import { getDashboardData } from '@/lib/data';
import { circleConfigFromEnv, circleIsOn } from '@/lib/circle/handle';
import { sydneyDate } from '@/lib/circle/reads';
import { CircleStore, CircleStoreUnavailable, CircleStoreUnreachable, circleStoreConfigured } from '@/lib/circle/store';
import { storeAwayAnswer } from '@/lib/circle/store-away';
import { record } from '@/lib/messaging/ledger';
import { sendWeeklyLoopReport } from '@/lib/messaging/loop-report';
import { sendTelegramMessage } from '@/lib/notifications/telegram';
import { sendTelegramPhoto } from '@/lib/notifications/telegram-photo';
import { GOAL_RULE_STANDS } from '@/lib/preferences/goal-message';
import { readSecFilings } from '@/lib/sec/filings-live';
import { createSupabaseServiceClient } from '@/lib/supabase/server';
import { paperBotHref, readPaperBotStart } from '@/lib/trading/paper-bot-link';
import { SIGNATURE_HEADER, publishSecret, verifySignature } from '@/lib/updates/publish-auth';
import { describeHoldings, getWorldSnapshot } from '@/lib/world/fetch';
import { ipoCalendar, marketHeadlines } from '@/lib/world/news';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
// The board (about forty quotes), one shared note from the free pool, and a handful of sends.
export const maxDuration = 60;

/**
 * Send the circle's scheduled read. Called by .github/workflows/circle-reads.yml twice a day, never
 * by a browser.
 *
 * The request must be the writer's: signed with UPDATES_PUBLISH_SECRET over a timestamp and the
 * exact body - the same scheme, and the same secret, as the free market read's publish route
 * (src/lib/updates/publish-auth.ts), because it is the same runner holding it. Everything the read
 * says is composed here from the world board; the one model-written note is checked by guardProse
 * inside composeRead (src/lib/circle/reads.ts). Each member gets each read once (sendCircleRead claims
 * each copy as it sends it). A circle switched off (no invite code) answers circle_off and sends nothing.
 */
const Body = z.object({
  kind: z.enum(['morning', 'evening']),
  /**
   * `accounts`: connected accounts, each at their own message times (`kind` then only counts in a rehearsal).
   * `goal`: the one goal message a day (`kind` does not count).
   */
  audience: z.enum(['circle', 'accounts', 'goal']).optional(),
  rehearsal: z.boolean().optional(),
  force: z.boolean().optional(),
  /** With `rehearsal` only: show the owners the short read while it is still switched off for everyone else. */
  short: z.boolean().optional(),
});

const refuse = (reason: string, status: number) => NextResponse.json({ ok: false, reason }, { status });

function appUrl(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim() || process.env.APP_BASE_URL?.trim();
  return (configured || request.nextUrl.origin).replace(/\/$/, '');
}

const updatesUrl = (request: NextRequest): string => `${appUrl(request)}/updates`;

/** The short reads for this firing, or nothing while SHORT_READS_ENABLED is off (src/lib/circle/short-reads.ts). `preview` is an owners' rehearsal that asked for them. */
const shortReads = (request: NextRequest, client: ReturnType<typeof createSupabaseServiceClient>, preview: boolean) =>
  shortReadsIo({ client, app: appUrl(request), filings: async (ms) => (await readSecFilings({ nowMs: ms, budgetMs: 8_000 })).rows }, preview);

/** The scanner's own latest prices. Never the sample book: without a live read there is nothing to screen. */
async function scannedPrices() {
  const data = await getDashboardData();
  if (data.mode !== 'supabase' || data.unavailable) return null;
  return data.signals.map((signal) => ({ symbol: signal.symbol, price: signal.close, day: signal.priceDay ?? null }));
}

export async function POST(request: NextRequest) {
  const secret = publishSecret();
  if (!secret || !circleStoreConfigured()) return refuse('not_configured', 503);
  if (!process.env.TELEGRAM_BOT_TOKEN) return refuse('no_bot', 503);

  const raw = await readTextCapped(request, 2_000);
  if (raw === null) return refuse('payload_too_large', 413);
  const signature = verifySignature(secret, request.headers.get(SIGNATURE_HEADER), raw);
  if (!signature.ok) return refuse(`signature_${signature.reason}`, 401);

  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(JSON.parse(raw));
  } catch {
    return refuse('bad_request', 400);
  }

  const config = circleConfigFromEnv();
  // Which step a failure came from: one of the fixed words in ReadStep, for the log and the caller.
  let step: ReadStep = 'start';
  try {
    if (body.audience === 'goal') {
      step = 'goal';
      const client = createSupabaseServiceClient();
      if (!client) return refuse('not_configured', 503);
      const checks = goalChecks({ store: new CircleStore(), client, emailOf: (userId) => confirmedEmail(client, userId), withoutStore: GOAL_RULE_STANDS });
      const nowMs = Date.now();
      const sent = await sendGoalMessages(
        nowMs,
        {
          client,
          claims: checks.claims,
          ownerIds: checks.ownerIds,
          send: sendTelegramMessage,
          picture: drawGoalPicture,
          sendPhoto: sendTelegramPhoto,
          count: (metric) => record({ type: 'goal_message', channel: 'telegram', metric }),
          ideaRows: (ms, date) => readGoalIdeaRows(client, ms, date),
          standing: (userId, plan, date, priceSource) => readStanding({ client, card: (id) => goalCard(client, id) }, userId, plan, date, priceSource),
          practice: (symbol) => (readPaperBotStart({ symbol }) ? paperBotHref(symbol) : null),
          appUrl: appUrl(request),
        },
        { rehearsal: body.rehearsal },
      );
      // Counts and outcomes only.
      const told = { ...sent, ...checks.used() };
      console.info(JSON.stringify({ at: 'goal.message', ...told }));
      return NextResponse.json({ ok: true, ...told, page: goalPage(told, nowMs) });
    }
    if (body.audience === 'accounts') {
      step = 'accounts';
      const client = createSupabaseServiceClient();
      if (!client) return refuse('not_configured', 503);
      const accountStore = new CircleStore();
      const sent = await sendAccountReads(
        Date.now(),
        {
          client,
          store: accountStore,
          claims: durableReadClaims(accountStore, client),
          send: sendTelegramMessage,
          count: (metric) => record({ type: 'market_read', channel: 'telegram', metric }),
          snapshot: () => getWorldSnapshot(),
          headlines: () => marketHeadlines(),
          ipos: () => ipoCalendar(),
          holdings: (symbols) => describeHoldings(symbols),
          updatesUrl: updatesUrl(request),
          appUrl: appUrl(request),
          short: shortReads(request, client, body.rehearsal === true && body.short === true),
        },
        { rehearsal: body.rehearsal ? body.kind : undefined },
      );
      // Counts and outcomes only.
      console.info(JSON.stringify({ at: 'account.reads', ...sent }));
      return NextResponse.json({ ok: true, ...sent });
    }
    // With no database there are no accounts, so nothing to ask.
    const accounts = createSupabaseServiceClient();
    const friendsStore = new CircleStore();
    const result = await sendCircleRead(
      body.kind,
      Date.now(),
      {
        step: (at) => {
          step = at;
        },
        store: friendsStore,
        claims: durableReadClaims(friendsStore, accounts),
        send: sendTelegramMessage,
        count: (read, metric) => record({ type: `circle_${read}`, channel: 'telegram', metric }),
        snapshot: () => getWorldSnapshot(),
        headlines: () => marketHeadlines(),
        ipos: () => ipoCalendar(),
        holdings: (symbols) => describeHoldings(symbols),
        scannedPrices,
        circleOn: circleIsOn(config),
        groupChatId: config.groupChatId,
        updatesUrl: updatesUrl(request),
        short: shortReads(request, accounts, body.rehearsal === true && body.short === true),
        held: accounts ? holdWithMemory(accounts, friendsStore) : undefined,
        cues: cuesOn()
          ? {
              events: async () => eventsFromBriefing((await getBriefings(1)).briefings[0]),
              count: (metric) => record({ type: 'cue', channel: 'telegram', metric }),
            }
          : undefined,
      },
      { rehearsal: body.rehearsal, force: body.force },
    );
    // The week's messaging numbers ride on Friday evening's call. A failure here never fails the read.
    if (body.kind === 'evening' && !body.rehearsal) {
      await sendWeeklyLoopReport({ ownerIds: () => new CircleStore().ownerIds(), send: sendTelegramMessage }).catch(() => 0);
    }
    // Counts and outcomes only - never a member, a ticker or the text.
    console.info(JSON.stringify({ at: 'circle.broadcast', ...result }));
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof CircleStoreUnavailable) return refuse('not_configured', 503);
    if (error instanceof ClaimUnanswered) {
      console.warn(JSON.stringify({ at: 'goal.message', event: 'claim_unanswered' }));
      return refuse('claim_unanswered', 503);
    }
    if (error instanceof CircleStoreUnreachable) {
      // The read was not finished; some copies may have gone. `page` is true on one firing per read, so the schedule pages once (src/lib/circle/store-away.ts).
      const away = await storeAwayAnswer(body, sydneyDate(Date.now()), createSupabaseServiceClient());
      console.warn(JSON.stringify({ at: 'circle.broadcast', event: 'store_unreachable', step, page: away.page }));
      return NextResponse.json({ ...away, step }, { status: 503 });
    }
    console.warn(JSON.stringify({ at: 'circle.broadcast', event: 'error', step, error: error instanceof Error ? error.name : 'unknown' }));
    return NextResponse.json({ ok: false, reason: 'error', step }, { status: 500 });
  }
}
