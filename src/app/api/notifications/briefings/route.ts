import { timingSafeEqual } from 'node:crypto';
import { asxFeedPair } from '@/lib/circle/full-read-data';
import { livePulse } from '@/lib/circle/pulse-live';
import { sendEdition } from '@/lib/circle/send-edition';
import { getEconomySnapshot } from '@/lib/economy/snapshot';
import { checkNamesStillMatch } from '@/lib/notifications/names-to-check';
import { checkScanIsCurrent } from '@/lib/notifications/scan-late';
import { sendTelegramMessage } from '@/lib/notifications/telegram';
import { readSecFilings } from '@/lib/sec/filings-live';
import { createSupabaseServiceClient } from '@/lib/supabase/server';
import { describeHoldings, getWorldSnapshot } from '@/lib/world/fetch';
import { marketHeadlines } from '@/lib/world/news';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const reply = (result: string, status = 200) =>
  Response.json({ result }, { status, headers: { 'Cache-Control': 'private, no-store' } });

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  const expected = Buffer.from('Bearer ' + secret);
  const supplied = Buffer.from(req.headers.get('authorization') ?? '');
  return (
    process.env.VERCEL_ENV === 'production' &&
    !!secret &&
    secret.length >= 32 &&
    expected.length === supplied.length &&
    timingSafeEqual(expected, supplied)
  );
}

// Protected release check. No recipient lookup, message delivery or price data in the response.
export async function POST(req: Request) {
  if (!authorized(req)) return reply('unauthorized', 401);
  try {
    const quotes = await asxFeedPair(Date.now());
    return Response.json(
      { count: quotes.length, sessions: quotes.map((q) => q.sessionDate) },
      { status: quotes.length === 2 ? 200 : 503, headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch {
    return reply('unavailable', 503);
  }
}

export async function GET(req: Request) {
  if (!authorized(req)) return reply('unauthorized', 401);
  // Run beside the briefing, whatever the briefing does. They never reject, end within seconds, and change no reply.
  let ownerChecks: Promise<unknown> | undefined;
  try {
    const client = createSupabaseServiceClient();
    if (client) ownerChecks = Promise.all([checkScanIsCurrent(client, Date.now()), checkNamesStillMatch(client, Date.now())]);
    if (!client || !process.env.TELEGRAM_BOT_TOKEN) return reply('unconfigured', 503);
    const result = await sendEdition({
      client,
      now: Date.now,
      send: sendTelegramMessage,
      headlines: marketHeadlines,
      world: (ms) => getWorldSnapshot(ms),
      filings: async (ms) => (await readSecFilings({ nowMs: ms, budgetMs: 12_000 })).rows,
      // The companies that moved most, the week's largest contracts and the themes' places. Each drops out alone.
      pulse: livePulse(client),
      // The morning read prices each of the reader's names, and gives the latest Australian figures.
      prices: (symbols) => describeHoldings(symbols),
      economy: async () => (await getEconomySnapshot()).indicators,
      app: 'https://lyra.vivacityai.com.au',
    });
    return reply(result, result === 'unavailable' ? 503 : 200);
  } catch {
    return reply('check_delivery', 503);
  } finally {
    await ownerChecks;
  }
}
