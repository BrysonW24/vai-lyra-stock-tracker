import { timingSafeEqual } from 'node:crypto';
import { readAsxDirectory, readAsxQuote } from '@/lib/market/eodhd-asx';
import { sendEdition } from '@/lib/circle/send-edition';
import { sendTelegramMessage } from '@/lib/notifications/telegram';
import { readSecFilings } from '@/lib/sec/filings-live';
import { createSupabaseServiceClient } from '@/lib/supabase/server';
import { getWorldSnapshot } from '@/lib/world/fetch';
import { marketHeadlines } from '@/lib/world/news';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const reply = (result: string, status = 200) =>
  Response.json({ result }, { status, headers: { 'Cache-Control': 'private, no-store' } });

async function asx(ms: number) {
  // Only the two Australian data-centre names on Lyra's board, within the existing shared cap.
  if (!(await readAsxDirectory()).length) return [];
  const pair = await Promise.all(['NXT.AX', 'GMG.AX'].map((symbol) => readAsxQuote(symbol, new Date(ms))));
  return pair.filter((q) => q !== null);
}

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
    const quotes = await asx(Date.now());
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
  try {
    const client = createSupabaseServiceClient();
    if (!client || !process.env.TELEGRAM_BOT_TOKEN) return reply('unconfigured', 503);
    const result = await sendEdition({
      client,
      asx,
      now: Date.now,
      send: sendTelegramMessage,
      headlines: marketHeadlines,
      moves: async (ms) => (await getWorldSnapshot(ms)).moves,
      filings: async (ms) => (await readSecFilings({ nowMs: ms, budgetMs: 12_000 })).rows,
      app: 'https://lyra.vivacityai.com.au',
    });
    return reply(result, result === 'unavailable' ? 503 : 200);
  } catch {
    return reply('check_delivery', 503);
  }
}
