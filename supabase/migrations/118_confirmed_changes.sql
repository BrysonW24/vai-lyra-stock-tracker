-- 118_confirmed_changes.sql
-- "Changes Lyra made" (/account/changes): one row each time a reader confirms an Ask card that adds a
-- name to their watchlist or portfolio. Trades confirmed in Ask are not stored here: user_trade_logs
-- already keeps them with source 'chat' and their own undone state.
--
-- Why a table: nothing else records that an add came from Ask. The watchlist and portfolio rows cannot
-- carry it, because re-adding a watchlist name reuses its old row (and resets created_at), and removing
-- a name by hand or replacing the book also switch a row off - which would read as an undo.
--
-- Small on purpose: written only when an Ask card is confirmed (a handful a reader a month, ~150 bytes
-- a row). Owner-only RLS; every row goes when the account is deleted. scripts/prune-old-rows.sql drops
-- rows older than 90 days once PRUNE_OLD_ROWS is set, and skips the table while it does not exist.
--
-- Until this is applied the app writes nothing here (each write is best-effort) and the page lists the
-- Ask trades alone. Idempotent + additive.

create table if not exists public.confirmed_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('add_watchlist', 'add_portfolio')),
  symbol text not null check (symbol ~ '^[A-Z0-9.-]{1,12}$'),
  -- The figures the reader typed on the card (portfolio adds only).
  quantity numeric check (quantity is null or quantity > 0),
  price numeric check (price is null or price > 0),
  -- The watchlist_items or portfolio_positions row the add made; Undo switches that row off.
  target_id uuid not null,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);

create index if not exists idx_confirmed_changes_user_time
  on public.confirmed_changes (user_id, created_at desc);

alter table public.confirmed_changes enable row level security;

drop policy if exists confirmed_changes_owner_sel on public.confirmed_changes;
create policy confirmed_changes_owner_sel on public.confirmed_changes
  for select using (auth.uid() = user_id);

drop policy if exists confirmed_changes_owner_ins on public.confirmed_changes;
create policy confirmed_changes_owner_ins on public.confirmed_changes
  for insert with check (auth.uid() = user_id);

drop policy if exists confirmed_changes_owner_upd on public.confirmed_changes;
create policy confirmed_changes_owner_upd on public.confirmed_changes
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
