import { NextRequest, NextResponse } from 'next/server';
import { readJsonCapped, SETTINGS_SAVE_BYTES } from '@/lib/api/body';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { buildLiveSignal } from '@/lib/live-signals';
import { cleanReason, readingStillApplies, type TradeReason } from '@/lib/trade-journal';

/**
 * A signed-in person's trade reasons, through the cookie-aware client so row-level security limits
 * them to their own rows. `account: false` tells the screen to keep the reason on the device: no
 * database, signed out, or the trade_reasons table (migration 068) not applied yet.
 *
 * The engine reading is taken here, never accepted from the browser, and only for a trade less than
 * a day old. A saved reason is not edited: removing it and writing again records the new date.
 */

const MISSING_TABLE = new Set(['PGRST205', '42P01']);

async function session() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { supabase: null, owner: null };
  const { data } = await supabase.auth.getUser();
  return { supabase, owner: data.user?.id ?? null };
}

const onDevice = (owner: string | null) => NextResponse.json({ ok: true, account: false, owner, reasons: [] });
const refused = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

interface Row {
  trade_log_id: string;
  reason: string;
  engine_score: number | string | null;
  engine_status: string | null;
  created_at: string;
}

const fromRow = (row: Row): TradeReason => ({
  tradeLogId: row.trade_log_id,
  reason: row.reason,
  engineScore: row.engine_score === null ? null : Number(row.engine_score),
  engineStatus: row.engine_status,
  createdAt: row.created_at,
});

export async function GET() {
  const { supabase, owner } = await session();
  if (!supabase || !owner) return onDevice(owner);
  const { data, error } = await supabase
    .from('trade_reasons')
    .select('trade_log_id,reason,engine_score,engine_status,created_at')
    .eq('user_id', owner);
  if (error) return MISSING_TABLE.has(error.code) ? onDevice(owner) : refused('Could not load your saved reasons.', 500);
  return NextResponse.json({ ok: true, account: true, owner, reasons: ((data ?? []) as Row[]).map(fromRow) });
}

export async function POST(request: NextRequest) {
  const { body, tooLarge } = await readJsonCapped<{ tradeLogId?: unknown; reason?: unknown }>(request, SETTINGS_SAVE_BYTES);
  if (tooLarge) return refused('That is too much to save at once, so nothing was saved.', 413);
  const tradeLogId = typeof body?.tradeLogId === 'string' ? body.tradeLogId : '';
  const reason = cleanReason(body?.reason);
  if (!tradeLogId || !reason) return refused('A trade and a reason are required.', 400);

  const { supabase, owner } = await session();
  if (!supabase || !owner) return onDevice(owner);
  const trade = await supabase.from('user_trade_logs').select('symbol,created_at').eq('id', tradeLogId).eq('user_id', owner).maybeSingle();
  if (trade.error) return refused('Could not save your reason. Try again.', 500);
  if (!trade.data) return refused('That trade was not found.', 404);

  const reading = readingStillApplies(trade.data.created_at) ? await buildLiveSignal(trade.data.symbol).catch(() => null) : null;
  const { data, error } = await supabase
    .from('trade_reasons')
    .insert({
      trade_log_id: tradeLogId,
      user_id: owner,
      reason,
      engine_score: reading?.score ?? null,
      engine_status: reading?.status ?? null,
    })
    .select('trade_log_id,reason,engine_score,engine_status,created_at')
    .single();
  if (error) return MISSING_TABLE.has(error.code) ? onDevice(owner) : refused('Could not save your reason. Try again.', 500);
  return NextResponse.json({ ok: true, account: true, owner, saved: fromRow(data as Row) });
}

export async function DELETE(request: NextRequest) {
  const { body, tooLarge } = await readJsonCapped<{ tradeLogId?: unknown }>(request, SETTINGS_SAVE_BYTES);
  if (tooLarge) return refused('That is too much to read at once, so nothing was removed.', 413);
  const tradeLogId = typeof body?.tradeLogId === 'string' ? body.tradeLogId : '';
  if (!tradeLogId) return refused('A trade is required.', 400);
  const { supabase, owner } = await session();
  if (!supabase || !owner) return onDevice(owner);
  const { error } = await supabase.from('trade_reasons').delete().eq('user_id', owner).eq('trade_log_id', tradeLogId);
  if (error) return MISSING_TABLE.has(error.code) ? onDevice(owner) : refused('Could not remove your reason. Try again.', 500);
  return NextResponse.json({ ok: true, account: true, owner });
}
