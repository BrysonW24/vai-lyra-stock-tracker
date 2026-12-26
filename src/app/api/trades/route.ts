import { latestDayAnywhere } from '@/lib/latest-day-anywhere';
import { EARLIEST_BUY_DAY, localDayIso, TOO_EARLY } from '@/lib/local-day';
import { validTimezone } from '@/lib/timezone';
import { accountTradeCurrency, normaliseSymbol, tradeCurrency } from '@/lib/symbols';
import { isTypedPair } from '@/lib/trading/trade-intent';
import { NextRequest, NextResponse } from 'next/server';
import { holdingSplit, knownSplits, longDate } from '@/lib/holding-splits';
import { readHoldingActions } from '@/lib/market/corporate-actions';
import { sessionDay } from '@/lib/saved-price-since';
import { readJsonCapped } from '@/lib/api/body';
import { saveRefused } from '@/lib/api/save-refused';
import { rateLimitShared } from '@/lib/ratelimit';
import { createSupabaseServerClient, createSupabaseServiceClient } from '@/lib/supabase/server';
import { lookupMarketQuote, lookupMarketQuoteUncached } from '@/lib/market/quote';
import { countTradeAfterMessage } from '@/lib/messaging/next-step';

interface LogTradeRequest {
  /** 'sell' records a sale the reader says they made (migration 149). Nothing here places an order. */
  side: 'buy' | 'sell';
  symbol: string;
  notional: number | string;
  /** The share count and price the reader typed. Sent together; the amount is their product. */
  shares?: number;
  price?: number;
  /** A brokerage fee and the day the reader typed with that count and price (YYYY-MM-DD). Kept with the lot on an account (migration 093). */
  fee?: number;
  tradedOn?: string;
  /** The reader does not know the day, so none is saved. Left out with no day, the database dates the buy today, as chat means it. */
  dayUnknown?: boolean;
  /** The reader's IANA zone (the browser's). "Today" and "the future" are decided in it, never in UTC. */
  timezone?: string;
  rawText?: string;
  source?: string;
}

interface UndoTradeRequest {
  id: string;
}

type SupabaseServerClient = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

const round6 = (n: number) => Math.round(n * 1_000_000) / 1_000_000;
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

const demoResponse = () =>
  NextResponse.json(
    {
      ok: false,
      demo: true,
      error: 'Supabase not configured - running in demo mode. Add Supabase env vars to enable trade logging.',
    },
    { status: 200 },
  );

const unauthenticated = () => NextResponse.json({ ok: false, error: 'Sign in to log trades.' }, { status: 401 });

/** One trade, with the sentence it was typed as: a few hundred bytes. */
const TRADE_BODY_BYTES = 16 * 1024;
/** The most of the typed sentence, and of where it came from, that is kept with a trade. */
const RAW_TEXT_CHARS = 2000;
const SOURCE_CHARS = 40;
/** Each person may log or undo this many trades a minute: far more than a hand can type. */
const CHANGES_A_MINUTE = { scope: 'trade-log', capacity: 30, windowMs: 60_000 };

const kept = (value: unknown, most: number): string | undefined => (typeof value === 'string' && value ? value.slice(0, most) : undefined);

/** The body, or the answer to give: too many in a minute, too big, or not readable. Nothing is saved on any of them. */
async function sent<T extends object>(request: NextRequest, userId: string): Promise<{ body: T; refusal?: undefined } | { body?: undefined; refusal: NextResponse }> {
  const limit = await rateLimitShared(`user:${userId}`, CHANGES_A_MINUTE);
  if (!limit.allowed) {
    return { refusal: NextResponse.json({ ok: false, code: 'too_many', error: 'That is a lot of trades in one minute, so nothing was changed: try again in a minute.' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }) };
  }
  const { body, tooLarge } = await readJsonCapped<T>(request, TRADE_BODY_BYTES);
  if (tooLarge) return { refusal: NextResponse.json({ ok: false, error: 'That is too much to send for one trade, so nothing was changed.' }, { status: 413 }) };
  if (!body || typeof body !== 'object') return { refusal: NextResponse.json({ ok: false, error: 'That could not be read, so nothing was changed.' }, { status: 400 }) };
  return { body };
}

async function ensureTicker(symbol: string, quote: Awaited<ReturnType<typeof lookupMarketQuote>>, currency: string, supabase: SupabaseServerClient) {
  const { data: existing } = await supabase.from('stock_tickers').select('symbol').eq('symbol', symbol).maybeSingle();
  if (existing?.symbol) return { ok: true };

  const admin = createSupabaseServiceClient();
  if (!admin) return { ok: false, error: 'Missing SUPABASE_SERVICE_ROLE_KEY for new ticker creation.' };

  const { error } = await admin.from('stock_tickers').upsert(
    {
      symbol,
      provider_symbol: quote.symbol,
      company_name: quote.name,
      exchange: quote.exchange,
      currency,
      country: symbol.endsWith('.AX') ? 'AU' : 'US',
      category: 'user_logged',
      is_active: true,
      scan_enabled: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'symbol' },
  );
  if (error) return { ok: false, error: saveRefused(error, 'trades.ticker', `Lyra could not add ${symbol} to its list of stocks, so this trade was not logged.`) };
  return { ok: true };
}

/** Persistent trade log - newest first, RLS-scoped to the signed-in user. Powers the Trade Log
 * surface so undo is not trapped inside an ephemeral chat bubble. */
export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return NextResponse.json({ ok: true, demo: true, logs: [] });

    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return NextResponse.json({ ok: false, error: 'Sign in to view your trade log.', logs: [] }, { status: 401 });

    const { data, error } = await supabase
      .from('user_trade_logs')
      .select('id, symbol, side, notional_value, quantity_delta, fill_price, cash_delta, status, source, created_at, undone_at, currency, traded_on, fee')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) return NextResponse.json({ ok: false, error: error.message, logs: [] }, { status: 400 });

    // Each trade goes out with the currency Lyra can stand behind, so every screen that lists them agrees. The row is left as saved.
    return NextResponse.json({ ok: true, logs: (data ?? []).map((log) => ({ ...log, currency: accountTradeCurrency(log.symbol, log.currency) })) });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error', logs: [] }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();
    const read = await sent<LogTradeRequest>(request, user.id);
    if (read.refusal) return read.refusal;

    // Cash is held in the saved currency, and the database reads a missing one as US dollars: so with none
    // saved the trade is declined here, never logged against cash in a currency the reader did not choose.
    const { data: profile, error: profileError } = await supabase.from('profiles').select('base_currency').eq('id', user.id).maybeSingle();
    if (!profileError && !profile?.base_currency) {
      return NextResponse.json({ ok: false, code: 'currency_not_set', error: "Your currency isn't set, so this trade was not logged (set it in Your money at /onboarding?beat=capital&only=1)." }, { status: 409 });
    }

    const body = { ...read.body, rawText: kept(read.body.rawText, RAW_TEXT_CHARS), source: kept(read.body.source, SOURCE_CHARS) };
    if (body.side !== 'buy' && body.side !== 'sell') return NextResponse.json({ ok: false, error: 'A trade is a buy or a sale.' }, { status: 400 });
    const selling = body.side === 'sell';

    const typed = body.shares !== undefined || body.price !== undefined ? { shares: Number(body.shares), price: Number(body.price) } : null;
    if (typed && !isTypedPair(typed.shares, typed.price)) {
      return NextResponse.json({ ok: false, error: 'Provide a positive share count and price.' }, { status: 400 });
    }
    // A sale is never worked out from an amount and a quote: the shares that left the holding have to be the reader's own count.
    if (selling && !typed) return NextResponse.json({ ok: false, error: 'A sale needs the shares you sold and the price of each, so nothing was logged.' }, { status: 400 });
    // A fee and a day only mean something with a typed count and price; sent alone they are ignored, as on Solo.
    let fee = 0;
    let tradedOn: string | null = null;
    if (typed) {
      if (body.fee !== undefined && body.fee !== null) {
        fee = Number(body.fee);
        if (!Number.isFinite(fee) || fee < 0) return NextResponse.json({ ok: false, error: 'A fee must be zero or more.' }, { status: 400 });
      }
      if (body.tradedOn) {
        const day = String(body.tradedOn);
        const parsed = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : Number.NaN;
        if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== day) {
          return NextResponse.json({ ok: false, error: 'The day must be a real date, as YYYY-MM-DD.' }, { status: 400 });
        }
        if (day > (validTimezone(body.timezone) ? localDayIso(new Date(), body.timezone) : latestDayAnywhere())) return NextResponse.json({ ok: false, error: 'A trade cannot be dated in the future.' }, { status: 400 });
        if (day < EARLIEST_BUY_DAY) return NextResponse.json({ ok: false, error: TOO_EARLY }, { status: 400 });
        tradedOn = day;
      }
    }
    const notional = typed ? round4(typed.shares * typed.price) : Number(String(body.notional).replace(/,/g, ''));
    const rawSymbol = normaliseSymbol(String(body.symbol || ''));
    if (!rawSymbol || !Number.isFinite(notional) || notional <= 0) {
      return NextResponse.json({ ok: false, error: 'Provide a symbol and positive notional value.' }, { status: 400 });
    }

    // Cache-bypassing on purpose: this price becomes the logged fill price (p_fill_price),
    // so it must not come from the 60s quote cache that serves previews.
    const quote = await lookupMarketQuoteUncached(rawSymbol);
    if (!quote.valid || !quote.symbol || !quote.price || quote.price <= 0) {
      return NextResponse.json({ ok: false, error: quote.error || `No market price found for ${rawSymbol}.` }, { status: 400 });
    }
    // The quote's own code, else .AX is AUD and a plain US symbol USD; any other name is not guessed as dollars.
    const currency = tradeCurrency(quote.symbol, quote.currency);
    if (currency === 'unknown') {
      return NextResponse.json({ ok: false, code: 'currency_unknown', error: `Lyra could not tell which currency ${quote.symbol} trades in, so this trade was not logged.` }, { status: 400 });
    }
    if (quote.sessionDate && !typed) return NextResponse.json({ ok: false, error: 'Only an ASX closing price is available. Enter the actual share count and fill price to log this trade.' }, { status: 400 });
    const symbol = quote.symbol.toUpperCase();

    if (selling && typed) {
      // A sale always carries its day: the reader's own today when none was typed, never the database's UTC date.
      if (body.dayUnknown === true) return NextResponse.json({ ok: false, error: 'A sale needs its day, so nothing was logged: leave the day out if you sold today.' }, { status: 400 });
      const day = tradedOn ?? (validTimezone(body.timezone) ? localDayIso(new Date(), body.timezone) : new Date().toISOString().slice(0, 10));
      return await logSale(supabase, user.id, { symbol, shares: round6(typed.shares), price: round4(typed.price), fee: round4(fee), tradedOn: day, currency, quotePrice: quote.price, source: body.source, rawText: body.rawText });
    }

    const ticker = await ensureTicker(symbol, quote, currency, supabase);
    if (!ticker.ok) return NextResponse.json({ ok: false, error: ticker.error }, { status: 400 });

    // A typed count and price are what the reader paid; the quote still has to know the name.
    const fillPrice = typed ? typed.price : quote.price;
    const quantity = round6(typed ? typed.shares : notional / quote.price);

    // Migration 138: the same buy, with no day saved in place of today.
    const dayUnknown = !!typed && !tradedOn && body.dayUnknown === true;
    const { data, error } = await supabase.rpc(dayUnknown ? 'log_buy_trade_day_unknown' : 'log_buy_trade', {
      p_symbol: symbol,
      p_notional: round4(notional),
      p_quantity_delta: quantity,
      p_fill_price: round4(fillPrice),
      p_source: body.source || 'chat',
      p_raw_text: body.rawText || null,
      // The RPC rejects a cross-currency trade (cash is held in the account base currency).
      p_currency: currency,
      // Only sent when there is one, so a deploy whose database is not on migration 093 yet still logs plain buys.
      ...(fee > 0 ? { p_fee: round4(fee) } : {}),
      ...(tradedOn ? { p_traded_on: tradedOn } : {}),
    });
    // A refusal by the database has a code. With none, its answer was lost on the way back, so the trade may be saved.
    if (error && !error.code) return NextResponse.json({ ok: false, error: 'Lyra could not confirm this was logged, so check your trade log before you try again.' }, { status: 503 });
    // The database has no such function yet (migration 138): nothing ran, so nothing was saved, and its own words mean nothing to a reader.
    if (error && dayUnknown && (error.code === 'PGRST202' || error.code === '42883')) {
      return NextResponse.json({ ok: false, error: "Lyra couldn't save this without a day, so nothing was saved." }, { status: 400 });
    }
    if (error) {
      // A buy with no day is first saved as today's (migration 138), so that is the day it can clash with.
      const words = error.code === '23505'
        ? `This trade was not logged and your cash is as it was, because Lyra already has ${symbol} saved at this price ${dayUnknown ? 'with today as its day' : 'on this day'}, perhaps from a buy you undid or a holding you removed.`
        : 'Lyra could not log this trade, so nothing was saved and your cash is as it was.';
      return NextResponse.json({ ok: false, error: saveRefused(error, 'trades.log', words) }, { status: 400 });
    }

    await countTradeAfterMessage(supabase, user.id);
    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
  }
}

/**
 * Why a sale cannot be taken off this holding, or null. An account's holding stays in the shares it was bought in and
 * is only shown in today's (holding-splits-server.ts), while the database compares the typed count with the stored
 * one. So a sale is refused, saving nothing, when a share split may sit between the two counts: the holding is from
 * before a split, that cannot be told, the sale is dated before a split, or the split history could not be read.
 * A holding the database will refuse anyway (none, or more than one open lot) is left to it.
 */
async function splitInTheWay(supabase: SupabaseServerClient, symbol: string, saleDay: string, quotePrice: number): Promise<string | null> {
  const unread = `Lyra could not check ${symbol} for share splits right now, so this sale was not logged: try again in a minute.`;
  const { data: lots, error } = await supabase.from('portfolio_positions').select('quantity, average_buy_price, purchase_date').eq('symbol', symbol).eq('is_active', true);
  if (error) return unread;
  if (!lots || lots.length !== 1) return null;
  // Asked for again, never a list kept from earlier today: a split this morning would not be on it.
  const now = Date.now();
  const history = knownSplits((await readHoldingActions([symbol], now, fetch, now).catch(() => ({}) as Awaited<ReturnType<typeof readHoldingActions>>))[symbol]);
  if (!history) return unread;
  const today = sessionDay(new Date(now).toISOString(), symbol) ?? new Date(now).toISOString().slice(0, 10);
  const lot = lots[0] as { average_buy_price: number | null; purchase_date: string | null };
  const found = holdingSplit({ purchaseDate: lot.purchase_date, averagePrice: Number(lot.average_buy_price ?? 0) }, history, today, quotePrice);
  const since = found && found.state !== 'after' ? found.splits.at(-1) : history.splits.filter((each) => each.date <= today && each.date > saleDay).at(-1);
  if (!since) return null;
  return `${symbol} had a ${since.label} share split on ${longDate(since.date)}, and Lyra can't yet take a sale off shares counted from before a split, so nothing was logged: change the holding in Portfolio.`;
}

/** A sale the reader says they made (migration 149): shares off the holding, the money into cash, one log row. */
async function logSale(
  supabase: SupabaseServerClient,
  userId: string,
  sale: { symbol: string; shares: number; price: number; fee: number; tradedOn: string; currency: string; quotePrice: number; source?: string; rawText?: string },
) {
  const split = await splitInTheWay(supabase, sale.symbol, sale.tradedOn, sale.quotePrice);
  if (split) return NextResponse.json({ ok: false, code: 'sale_across_split', error: split }, { status: 400 });
  const { data, error } = await supabase.rpc('log_sell_trade', {
    p_symbol: sale.symbol,
    p_quantity: sale.shares,
    p_fill_price: sale.price,
    p_source: sale.source || 'chat',
    p_raw_text: sale.rawText || null,
    p_currency: sale.currency,
    ...(sale.fee > 0 ? { p_fee: sale.fee } : {}),
    p_traded_on: sale.tradedOn,
  });
  // A refusal by the database has a code. With none, its answer was lost on the way back, so the sale may be saved.
  if (error && !error.code) return NextResponse.json({ ok: false, error: 'Lyra could not confirm this was logged, so check your trade log before you try again.' }, { status: 503 });
  // The database has no such function yet: nothing ran, so nothing was saved.
  if (error && (error.code === 'PGRST202' || error.code === '42883')) {
    return NextResponse.json({ ok: false, code: 'sale_not_ready', error: "Lyra can't log a sale yet, so nothing was saved: you can change or remove the holding in Portfolio." }, { status: 400 });
  }
  if (error) return NextResponse.json({ ok: false, error: saveRefused(error, 'trades.sell', 'Lyra could not log this sale, so nothing was saved and your holding and cash are as they were.') }, { status: 400 });

  await countTradeAfterMessage(supabase, userId);
  return NextResponse.json({ ok: true, data });
}

export async function DELETE(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const read = await sent<UndoTradeRequest>(request, user.id);
    if (read.refusal) return read.refusal;
    const body = read.body;
    if (!body.id || typeof body.id !== 'string') return NextResponse.json({ ok: false, error: 'Missing trade log id.' }, { status: 400 });

    // A sale has its own undo (migration 149): the buy undo takes shares off, and refuses a sale's row.
    const { data: row } = await supabase.from('user_trade_logs').select('side').eq('id', body.id).maybeSingle();
    const { data, error } = await supabase.rpc((row as { side?: string } | null)?.side === 'sell' ? 'undo_sell_trade' : 'undo_trade_log', { p_log_id: body.id });
    if (error) {
      // No code: the answer was lost on the way back, so the trade may be undone.
      const words = error.code
        ? 'Lyra could not undo this trade, so nothing was changed.'
        : 'Lyra could not confirm this was undone, so check your trade log before you try again.';
      return NextResponse.json({ ok: false, error: saveRefused(error, 'trades.undo', words) }, { status: 400 });
    }

    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
  }
}
