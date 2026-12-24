-- 134_paper_trade_ideas.sql
-- Two things for a pretend trade: why it was made and whether it paid, and a save that cannot count twice.
--
-- 1. paper_trade_ideas: one row for each pretend buy made from an idea. It holds where the idea came
--    from, the reader's own reason, stop and target, what Lyra read at the time, and later how the name
--    and an index fund moved. Results use the close on the 5th, 20th and 60th trading day after the buy.
--    Null means the day has not come or a price could not be read, never nought. Kept after a sale:
--    this asks whether the idea paid; what the reader made is paper_trades.realised_pnl.
--
--    Who writes what. The reader's own words and levels come from the reader. The price, score, status,
--    index, results and the days a stop or target was reached come from Lyra: a signed-in account has no
--    right to write those columns, so they can only be set by the server. The reader can read and delete
--    their rows and change none of them.
--    The reason is typed text. Nothing sends it to a model unless the reader asks.
--
-- 2. paper_trades.source_order_id, with a unique rule on it for each account, and save_paper_fill, which
--    saves the trade, the position, the order line and the idea together or not at all. The same order
--    saved again changes nothing and says so.
--
-- Rows already there: none change. They keep an empty source_order_id, and empty values never count as
-- repeats, so none can break the rule. No idea is made up for an earlier trade.
--
-- Small: one row of about 300 bytes a pretend buy. It goes with the trade and with the account. Nothing in
-- the app deletes a saved trade. A practice reset, if one is ever built, must close trades, not delete them.
-- Idempotent + additive.

alter table public.paper_trades add column if not exists source_order_id text;

comment on column public.paper_trades.source_order_id is
  'The approved order this fill came from. Set by save_paper_fill (134); empty on rows saved before it. Unique for each account.';

create unique index if not exists uq_paper_trades_source_order
  on public.paper_trades (user_id, source_order_id);

create table if not exists public.paper_trade_ideas (
  paper_trade_id uuid primary key references public.paper_trades(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  symbol text not null check (char_length(symbol) between 1 and 20),
  bought_at timestamptz not null default now(),

  -- From the reader.
  came_from text not null check (came_from in ('stock_page', 'radar', 'small_caps', 'ask', 'message', 'plan', 'own_idea')),
  reason text check (char_length(reason) between 1 and 300),
  stop_price numeric check (stop_price > 0),
  target_price numeric check (target_price > 0),

  -- From Lyra, on the server.
  currency text check (currency ~ '^[A-Z]{3}$'),
  -- The pretend fill price, with the slippage already in it. The fee is only in paper_trades.fees.
  entry_price numeric check (entry_price > 0),
  score_at_entry numeric,
  status_at_entry text,
  index_symbol text,
  -- The index fund's price at bought_at. Null when it could not be read, and then so are its returns.
  index_entry_price numeric check (index_entry_price > 0),
  -- The same fund's price when the shares were sold. Null while they are held, or when it could not be read.
  index_exit_price numeric check (index_exit_price > 0),
  -- The first trading day after the buy whose low reached the stop, and whose high reached the target. Where only a
  -- close is held, the close decides. A day that could not be read never marks one: it ends the check there until
  -- it can. Empty means not reached by levels_checked_to, the last day with every day up to it read; with that
  -- empty too, nothing has been checked. These mark a price. Nothing is sold and nobody is told.
  stop_reached_on date,
  target_reached_on date,
  levels_checked_to date,
  return_5d numeric,
  return_20d numeric,
  return_60d numeric,
  index_return_5d numeric,
  index_return_20d numeric,
  index_return_60d numeric,
  results_updated_at timestamptz,

  check (index_entry_price is not null or (index_return_5d is null and index_return_20d is null and index_return_60d is null)),
  check (index_exit_price is null or index_entry_price is not null),
  check (stop_reached_on is null or (stop_price is not null and levels_checked_to is not null and stop_reached_on <= levels_checked_to)),
  check (target_reached_on is null or (target_price is not null and levels_checked_to is not null and target_reached_on <= levels_checked_to))
);

comment on table public.paper_trade_ideas is
  'Why a pretend buy was made and how the name and an index fund moved 5, 20 and 60 trading days later, price only. Owner reads and deletes; Lyra''s own columns are written only by the server.';

create index if not exists idx_paper_trade_ideas_user
  on public.paper_trade_ideas (user_id, bought_at desc);
create index if not exists idx_paper_trade_ideas_open
  on public.paper_trade_ideas (bought_at)
  where return_60d is null;

alter table public.paper_trade_ideas enable row level security;

drop policy if exists paper_trade_ideas_owner_sel on public.paper_trade_ideas;
create policy paper_trade_ideas_owner_sel on public.paper_trade_ideas
  for select using (auth.uid() = user_id);

-- A row can be added only for a trade of the caller's own.
drop policy if exists paper_trade_ideas_owner_ins on public.paper_trade_ideas;
create policy paper_trade_ideas_owner_ins on public.paper_trade_ideas
  for insert with check (
    auth.uid() = user_id
    and exists (select 1 from public.paper_trades t where t.id = paper_trade_id and t.user_id = auth.uid())
  );

drop policy if exists paper_trade_ideas_owner_del on public.paper_trade_ideas;
create policy paper_trade_ideas_owner_del on public.paper_trade_ideas
  for delete using (auth.uid() = user_id);

-- No update for a signed-in account, and an insert may name only the reader's own columns.
revoke all on public.paper_trade_ideas from public, anon, authenticated;
grant select, delete on public.paper_trade_ideas to authenticated;
grant insert (paper_trade_id, user_id, symbol, came_from, reason, stop_price, target_price)
  on public.paper_trade_ideas to authenticated;
grant all on public.paper_trade_ideas to service_role;

-- Save one approved pretend buy for the caller. Security invoker: row-level security on every table
-- holds the caller to their own rows, and auth.uid() is the only account id used. It writes to the
-- paper tables and no others.
create or replace function public.save_paper_fill(
  p_account_id uuid,
  p_order_id text,
  p_symbol text,
  p_quantity numeric,
  p_fill_price numeric,
  p_fee numeric,
  p_slippage numeric,
  p_reason_code text,
  p_signal jsonb,
  p_risk jsonb,
  p_thesis jsonb,
  p_idea jsonb default null
)
returns table (saved_trade_id uuid, already_saved boolean)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_trade uuid;
begin
  if v_user is null then
    raise exception 'save_paper_fill: not signed in' using errcode = '28000';
  end if;
  if coalesce(btrim(p_order_id), '') = '' or coalesce(p_quantity, 0) <= 0 or coalesce(p_fill_price, 0) <= 0 then
    raise exception 'save_paper_fill: an order needs an id, a quantity and a price' using errcode = '22023';
  end if;
  if not exists (select 1 from public.paper_accounts a where a.id = p_account_id and a.user_id = v_user) then
    raise exception 'save_paper_fill: not the caller''s account' using errcode = '42501';
  end if;

  -- The rule on (user_id, source_order_id) decides, so two saves of one order at once leave one trade.
  insert into public.paper_trades (user_id, paper_account_id, symbol, entry_time, entry_price, quantity, fees, slippage, signal_snapshot, risk_snapshot, thesis_snapshot, source_order_id)
  values (v_user, p_account_id, p_symbol, now(), p_fill_price, p_quantity, p_fee, p_slippage, p_signal, p_risk, p_thesis, p_order_id)
  on conflict (user_id, source_order_id) do nothing
  returning id into v_trade;

  if v_trade is null then
    return query select t.id, true from public.paper_trades t where t.user_id = v_user and t.source_order_id = p_order_id;
    return;
  end if;

  -- Shares already held are averaged in. A position sold down to nothing starts again.
  insert into public.paper_positions as held (user_id, paper_account_id, symbol, quantity, average_price, opened_at, updated_at)
  values (v_user, p_account_id, p_symbol, p_quantity, round(p_fill_price, 2), now(), now())
  on conflict (paper_account_id, symbol) do update set
    average_price = case when held.quantity > 0
      then round((held.average_price * held.quantity + p_fill_price * p_quantity) / (held.quantity + p_quantity), 2)
      else excluded.average_price end,
    opened_at = case when held.quantity > 0 then held.opened_at else excluded.opened_at end,
    quantity = greatest(held.quantity, 0) + p_quantity,
    updated_at = now();

  insert into public.paper_orders (user_id, paper_account_id, symbol, side, order_type, quantity, status, reason_code, filled_at)
  values (v_user, p_account_id, p_symbol, 'buy', 'market', p_quantity, 'filled', p_reason_code, now());

  if p_idea is not null then
    insert into public.paper_trade_ideas (paper_trade_id, user_id, symbol, came_from, reason, stop_price, target_price)
    values (v_trade, v_user, p_symbol, p_idea->>'came_from', nullif(btrim(p_idea->>'reason'), ''),
      (p_idea->>'stop_price')::numeric, (p_idea->>'target_price')::numeric);
  end if;

  return query select v_trade, false;
end;
$$;

revoke all on function public.save_paper_fill(uuid, text, text, numeric, numeric, numeric, numeric, text, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_paper_fill(uuid, text, text, numeric, numeric, numeric, numeric, text, jsonb, jsonb, jsonb, jsonb) to authenticated;
