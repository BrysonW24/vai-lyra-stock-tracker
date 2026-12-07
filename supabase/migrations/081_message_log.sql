-- 081_message_log.sql
-- One row per message sent to a person, per channel (board row 105): when, what kind, which rule or
-- schedule sent it, and why in a few words. Never the message text. Owner may read their own rows;
-- only the service role writes. Idempotent + additive (safe to re-run).

create table if not exists public.message_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- For the one-record-per-person work; nothing fills it yet.
  person_id uuid,
  sent_at timestamptz not null default now(),
  type text not null,
  channel text not null,
  -- 'rule:<name>', 'schedule:<name>' or 'request:<name>'.
  cause text not null,
  reason text not null check (char_length(reason) <= 160),
  -- The notification_events id when the router sent it. Null for a worker's own send.
  source_id text,
  unique (user_id, source_id, channel)
);
create index if not exists idx_message_log_user_time on public.message_log (user_id, sent_at desc);

alter table public.message_log enable row level security;
drop policy if exists message_log_owner_read on public.message_log;
create policy message_log_owner_read on public.message_log for select to authenticated using (auth.uid() = user_id);
-- No write policies: the service role only.
