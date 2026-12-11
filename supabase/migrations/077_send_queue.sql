-- 077_send_queue.sql
-- One row per person, kind of message, slot and date: what makes a scheduled message go exactly once,
-- and what shows a slot that was missed (workers/stock_scanner/send_queue.py).
--
-- Only the workers write it (service role). A signed-in person can read their own rows. Deleting the
-- account deletes them (cascade from profiles). person_id is for the one-record-per-person work and
-- stays null until that lands. Before this migration was applied, workers continued without the queue.
-- Idempotent + additive (safe to re-run).

create table if not exists public.send_queue (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  slot text not null check (slot in ('morning', 'evening')),
  slot_date date not null,
  person_id uuid,
  due_at timestamptz not null,
  status text not null default 'due'
    check (status in ('due', 'claimed', 'sent', 'not_delivered', 'repeat', 'nothing', 'missed')),
  attempts integer not null default 0,
  claimed_at timestamptz,
  finished_at timestamptz,
  detail text,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, slot, slot_date)
);

create index if not exists idx_send_queue_open on public.send_queue (kind, due_at) where status in ('due', 'claimed');

alter table public.send_queue enable row level security;

drop policy if exists send_queue_owner_read on public.send_queue;
create policy send_queue_owner_read on public.send_queue
  for select to authenticated
  using (auth.uid() = user_id);
