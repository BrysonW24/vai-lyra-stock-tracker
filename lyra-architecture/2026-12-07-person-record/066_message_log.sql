-- 066_message_log.sql (DRAFT - needs 064)
-- What was sent to each person, and what they did with it. Idempotent + additive.

create table if not exists public.message_log (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  channel text not null check (channel in ('telegram', 'email', 'push', 'whatsapp', 'slack')),
  message_type text not null,
  -- The occasion, e.g. 'morning:2026-12-07' or an alert's dedupe key. Unique per person, channel
  -- and type, so a retry cannot send twice (row 121 builds its queue on this).
  slot_key text not null,
  title text check (title is null or char_length(title) <= 200),
  body text check (body is null or char_length(body) <= 4000),
  reason text check (reason is null or char_length(reason) <= 300),
  generation_id uuid,
  provider_message_id text,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'blocked')),
  error text check (error is null or char_length(error) <= 300),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (person_id, channel, message_type, slot_key),
  unique (id, person_id)
);
create index if not exists idx_message_log_person on public.message_log (person_id, created_at desc);
create index if not exists idx_message_log_time on public.message_log (created_at);

create table if not exists public.message_events (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null,
  person_id uuid not null,
  event text not null check (event in ('rated_up', 'rated_down', 'opened', 'tapped', 'replied', 'stopped')),
  detail jsonb check (detail is null or pg_column_size(detail) <= 2048),
  created_at timestamptz not null default now(),
  -- The pair, so an event can never be filed under someone else's message.
  foreign key (message_id, person_id) references public.message_log (id, person_id) on delete cascade
);
create unique index if not exists idx_message_events_one_rating
  on public.message_events (message_id) where event in ('rated_up', 'rated_down');
create index if not exists idx_message_events_person on public.message_events (person_id, created_at desc);

alter table public.message_log enable row level security;
drop policy if exists message_log_own_select on public.message_log;
create policy message_log_own_select on public.message_log for select to authenticated
  using (person_id = public.current_person_id());

alter table public.message_events enable row level security;
drop policy if exists message_events_own_select on public.message_events;
create policy message_events_own_select on public.message_events for select to authenticated
  using (person_id = public.current_person_id());
-- No write policies: the server records, after it knows who tapped.
