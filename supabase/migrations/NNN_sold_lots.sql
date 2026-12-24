-- NNN_sold_lots.sql
-- What a signed-in reader has sold: one row for each piece of a purchase a sale used. It is what lets the
-- return on Portfolio count shares no longer held, and gives each sale its twelve-month date.
--
-- Why a table: nothing keeps an account's sales. user_trade_logs takes buys only, a sale is an edit to the
-- holding, and a broker import matches each sale to the buys it used and then drops the match.
--
-- Shares are as counted on the day of the sale, in the currency they traded in. cost is what was paid for this
-- piece with its part of the buy fee; proceeds is what it brought in, less its part of the sale fee. The tax
-- dates are worked out from the two days when read, never stored.
--
-- A sale the record cannot match to a purchase is still one row, with bought_on or cost empty, so the page can
-- name it as left out instead of saying nothing.
--
-- Importing a file twice counts once. trade_number is the broker's own ("broker:number"), where the file has
-- one. fingerprint is always written: day, ticker, side, shares and price of the whole sale, and which of the
-- equal ones on that day it is (1, 2, ...), because two equal sales in a day can both be real. When both sales
-- have a number, the number alone decides: one broker's files can differ on the day and the price. So the database
-- refuses a repeated number, and a repeated fingerprint among sales with no number. A sale with a number beside
-- the same one without is for the app to match by fingerprint before it saves.
--
-- Nothing is deleted or rewritten: undoing a sale, or replacing it from a fuller file, sets undone_at, and a
-- signed-in reader can change no other column. Owner-only; every row goes when the account is deleted. Kept with
-- no time limit: a few rows a reader a year.
--
-- No existing row or table is touched. Until this is applied nothing reads or writes it. Idempotent + additive.

create table if not exists public.sold_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  symbol text not null check (symbol ~ '^[A-Z0-9.-]{1,12}$'),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  quantity numeric not null check (quantity > 0),
  bought_on date,
  cost numeric check (cost > 0),
  sold_on date not null,
  proceeds numeric not null,
  source text not null check (source in ('import', 'log')),
  trade_number text check (char_length(trade_number) between 1 and 120),
  fingerprint text not null check (char_length(fingerprint) between 1 and 200),
  -- The pieces of one sale, oldest purchase first.
  piece integer not null default 1 check (piece > 0),
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  constraint sold_lots_bought_first check (bought_on <= sold_on)
);

create unique index if not exists uq_sold_lots_fingerprint
  on public.sold_lots (user_id, fingerprint, piece) where undone_at is null and trade_number is null;
create unique index if not exists uq_sold_lots_trade_number
  on public.sold_lots (user_id, trade_number, piece) where undone_at is null and trade_number is not null;

create index if not exists idx_sold_lots_user_day
  on public.sold_lots (user_id, sold_on);

alter table public.sold_lots enable row level security;

drop policy if exists sold_lots_owner_sel on public.sold_lots;
create policy sold_lots_owner_sel on public.sold_lots
  for select using (auth.uid() = user_id);

drop policy if exists sold_lots_owner_ins on public.sold_lots;
create policy sold_lots_owner_ins on public.sold_lots
  for insert with check (auth.uid() = user_id);

drop policy if exists sold_lots_owner_upd on public.sold_lots;
create policy sold_lots_owner_upd on public.sold_lots
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Supabase grants every action on a new table to anon and authenticated. Only these are needed.
revoke all on public.sold_lots from anon, authenticated;
grant select, insert on public.sold_lots to authenticated;
grant update (undone_at) on public.sold_lots to authenticated;
