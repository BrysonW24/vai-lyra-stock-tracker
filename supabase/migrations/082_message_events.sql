-- 082_message_events.sql
-- What happened to a logged message next (board row 105). Needs 081. Owner may read their own rows;
-- only the service role writes. Idempotent + additive (safe to re-run).

create table if not exists public.message_events (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.message_log(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- 'delivered' means the channel's service accepted it; no channel tells us it was read.
  kind text not null check (kind in ('delivered', 'rated', 'muted', 'stopped')),
  -- For 'rated': 'up' or 'down'. Never words anyone typed.
  value text check (value is null or char_length(value) <= 24),
  at timestamptz not null default now()
);
create index if not exists idx_message_events_message on public.message_events (message_id);
create index if not exists idx_message_events_user_time on public.message_events (user_id, at desc);

alter table public.message_events enable row level security;
drop policy if exists message_events_owner_read on public.message_events;
create policy message_events_owner_read on public.message_events for select to authenticated using (auth.uid() = user_id);
-- No write policies: the service role only.
