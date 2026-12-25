/**
 * Why a pretend buy was made (paper_trade_ideas, migration 134). The reader's part is where the idea came
 * from, their own reason, their stop and their target. The price, score and index are Lyra's part: a
 * signed-in account has no right to write those columns, so they are written here with the server's own
 * client, from Lyra's own reading, and never from anything the browser sent.
 */
import { z } from 'zod';
import { getDashboardData } from '@/lib/data';
import { tradingCurrency } from '@/lib/fx';
import { markPrice } from '@/lib/mark-price';
import { priceDayOf } from '@/lib/price-as-of';
import { createSupabaseServiceClient } from '@/lib/supabase/server';
import { cleanBars } from '@/lib/world/compute';
import { fetchDailyBars } from '@/lib/world/fetch';
import type { PaperFill } from './paper-bot';

/** The same list and limits as the table's own rules. Anything else in the request is refused, not ignored. */
export const PaperIdeaInput = z
  .object({
    cameFrom: z.enum(['stock_page', 'radar', 'small_caps', 'ask', 'message', 'plan', 'own_idea', 'goal_card']),
    reason: z.string().trim().max(300).optional(),
    stopPrice: z.number().positive().finite().optional(),
    targetPrice: z.number().positive().finite().optional(),
  })
  .strict();
export type PaperIdea = z.infer<typeof PaperIdeaInput>;

/** The idea as save_paper_fill takes it. */
export function ideaForSave(idea: PaperIdea): Record<string, unknown> {
  return { came_from: idea.cameFrom, reason: idea.reason || null, stop_price: idea.stopPrice ?? null, target_price: idea.targetPrice ?? null };
}

/** What a name is measured against: STW for Australian shares, and QQQ for American ones, as in Track Record. */
export function indexFor(symbol: string): 'STW.AX' | 'QQQ' | null {
  const currency = tradingCurrency(symbol);
  return currency === 'AUD' ? 'STW.AX' : currency === 'USD' ? 'QQQ' : null;
}

/**
 * The index fund's price on the day the share's own price is from, so both are measured over the same days: from
 * the scan where Lyra scans the fund, else that day's close. Null when neither has that day.
 */
async function indexPriceOn(day: string, symbol: string): Promise<number | null> {
  const data = await getDashboardData();
  const row = data.signals.find((signal) => signal.symbol === symbol);
  const scanned = markPrice(row);
  if (row && scanned > 0 && priceDayOf(row) === day) return scanned;
  const bars = await fetchDailyBars(symbol);
  const { closes, days } = bars ? cleanBars(bars) : { closes: [], days: [] };
  return closes[days.indexOf(day)] ?? null;
}

/**
 * The index fund's price when a pretend trade is sold, so its result can be set against the index for the
 * same days. `priceDay` is the day the sale's own price is from. Written the same way as the rest of Lyra's
 * part, and a failure never undoes the sale. A trade with no index price from its buy is left alone.
 */
export async function noteIndexAtSale(input: { tradeIds: string[]; userId: string; symbol: string; priceDay: string | null }): Promise<void> {
  const index = indexFor(input.symbol);
  if (!index || !input.priceDay || input.tradeIds.length === 0) return;
  try {
    const service = createSupabaseServiceClient();
    const at = service ? await indexPriceOn(input.priceDay, index) : null;
    if (!service || !at) return;
    const { error } = await service
      .from('paper_trade_ideas')
      .update({ index_exit_price: at })
      .in('paper_trade_id', input.tradeIds)
      .eq('user_id', input.userId)
      .eq('index_symbol', index)
      .not('index_entry_price', 'is', null);
    if (error) console.warn(JSON.stringify({ event: 'lyra.paper_idea_index_at_sale_failed', code: error.code ?? 'unknown' }));
  } catch {
    console.warn(JSON.stringify({ event: 'lyra.paper_idea_index_at_sale_failed', code: 'threw' }));
  }
}

/**
 * Write Lyra's part beside the reader's. The trade and the idea are already kept, so a failure here never
 * undoes them and is not told as one: the columns stay empty, which reads as "not known".
 */
export async function noteLyrasReading(input: { tradeId: string; userId: string; fill: PaperFill; signal: Record<string, unknown> | null | undefined }): Promise<void> {
  try {
    const service = createSupabaseServiceClient();
    if (!service) return;
    const index = indexFor(input.fill.symbol);
    const priceDay = input.signal?.priceDay;
    const at = index && typeof priceDay === 'string' ? await indexPriceOn(priceDay, index).catch(() => null) : null;
    const score = input.signal?.score;
    const status = input.signal?.status;
    const { error } = await service
      .from('paper_trade_ideas')
      .update({
        currency: tradingCurrency(input.fill.symbol),
        entry_price: input.fill.fillPrice,
        score_at_entry: typeof score === 'number' ? score : null,
        status_at_entry: typeof status === 'string' ? status : null,
        index_symbol: index,
        index_entry_price: at,
      })
      .eq('paper_trade_id', input.tradeId)
      .eq('user_id', input.userId);
    if (error) console.warn(JSON.stringify({ event: 'lyra.paper_idea_reading_failed', code: error.code ?? 'unknown' }));
  } catch {
    console.warn(JSON.stringify({ event: 'lyra.paper_idea_reading_failed', code: 'threw' }));
  }
}
